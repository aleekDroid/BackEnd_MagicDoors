// src/controllers/dashboardController.js
const pool = require('../config/db');
const { ejecutarRespaldoYPurga, listarArchivosRespaldo } = require('../services/logBackupService');

const toInt = (value) => parseInt(value, 10) || 0;

function mapRegistro(row) {
    return {
        id:          row.id,
        aula_nombre: row.aula_nombre,
        accion:      row.accion,
        motivo:      row.motivo,
        timestamp:   row.timestamp,
    };
}

// ─── GET /api/dashboard/stats ─────────────────────────────────────────────────
exports.obtenerEstadisticas = async (req, res) => {
    try {
        const [
            aulasRes,
            edificiosRes,
            usuariosRes,
            anomaliasHoyRes,
            ocupacionRes,
            anomaliasRecientesRes,
            ultimosAccesosRes,
        ] = await Promise.all([
            pool.query(`
                SELECT
                    COUNT(*)                                              AS total,
                    COUNT(*) FILTER (WHERE estado = 'ocupada')            AS en_clase,
                    COUNT(*) FILTER (WHERE estado = 'disponible')         AS libres,
                    COUNT(*) FILTER (WHERE estado = 'mantenimiento')      AS mantenimiento,
                    COUNT(*) FILTER (WHERE tiene_hardware_fisico = true)  AS con_hardware
                FROM aulas
            `),
            pool.query(`SELECT COUNT(*) AS total FROM edificios WHERE activo = true`),
            pool.query(`SELECT COUNT(*) AS total FROM usuarios WHERE activo = true`),
            pool.query(`
                SELECT COUNT(*) AS total
                FROM registro_accesos
                WHERE accion = 'denegado'
                  AND timestamp::date = CURRENT_DATE
            `),
            pool.query(`
                SELECT
                    e.id,
                    e.nombre,
                    e.codigo,
                    COUNT(a.id)                                     AS total_aulas,
                    COUNT(a.id) FILTER (WHERE a.estado = 'ocupada') AS ocupadas
                FROM edificios e
                LEFT JOIN aulas a ON a.edificio_id = e.id
                WHERE e.activo = true
                GROUP BY e.id, e.nombre, e.codigo
                ORDER BY e.nombre ASC
            `),
            pool.query(`
                SELECT ra.id, a.nombre AS aula_nombre, ra.accion, ra.motivo, ra.timestamp
                FROM registro_accesos ra
                JOIN aulas a ON a.id = ra.aula_id
                WHERE ra.accion = 'denegado'
                ORDER BY ra.timestamp DESC
                LIMIT 8
            `),
            pool.query(`
                SELECT ra.id, a.nombre AS aula_nombre, ra.accion, ra.motivo, ra.timestamp
                FROM registro_accesos ra
                JOIN aulas a ON a.id = ra.aula_id
                WHERE ra.accion <> 'denegado'
                ORDER BY ra.timestamp DESC
                LIMIT 8
            `),
        ]);

        const aulas = aulasRes.rows[0];

        const ocupacionPorEdificio = ocupacionRes.rows.map(row => {
            const totalAulas = toInt(row.total_aulas);
            const ocupadas   = toInt(row.ocupadas);
            return {
                edificioId:          String(row.id),
                edificioNombre:      row.nombre,
                edificioCodigo:      row.codigo,
                totalAulas,
                ocupadas,
                porcentajeOcupacion: totalAulas > 0 ? Math.round((ocupadas / totalAulas) * 100) : 0,
            };
        });

        res.json({
            kpis: {
                totalAulas:         toInt(aulas.total),
                aulasEnClase:       toInt(aulas.en_clase),
                aulasLibres:        toInt(aulas.libres),
                aulasMantenimiento: toInt(aulas.mantenimiento),
                totalEdificios:     toInt(edificiosRes.rows[0].total),
                aulasConHardware:   toInt(aulas.con_hardware),
                totalUsuarios:      toInt(usuariosRes.rows[0].total),
                anomaliasHoy:       toInt(anomaliasHoyRes.rows[0].total),
            },
            ocupacionPorEdificio,
            anomaliasRecientes: anomaliasRecientesRes.rows.map(mapRegistro),
            ultimosAccesos:     ultimosAccesosRes.rows.map(mapRegistro),
        });
    } catch (error) {
        console.error('[dashboard] obtenerEstadisticas error:', error);
        res.status(500).json({ error: error.message });
    }
};

// ─── GET /api/dashboard/analytics?dias=7 ──────────────────────────────────────
exports.obtenerAnalitica = async (req, res) => {
    const dias = Math.min(Math.max(parseInt(req.query.dias, 10) || 7, 1), 90);

    try {
        const [
            panoramaRes,
            evolucionRes,
            porPuertaRes,
            porEdificioRes,
            horasRes,
            registroRes,
        ] = await Promise.all([
            pool.query(`
                SELECT
                    COUNT(*) FILTER (WHERE accion <> 'denegado') AS exitosos,
                    COUNT(*) FILTER (WHERE accion =  'denegado') AS denegados
                FROM registro_accesos
                WHERE timestamp >= CURRENT_DATE - ($1::int - 1) * INTERVAL '1 day'
            `, [dias]),

            pool.query(`
                SELECT
                    TO_CHAR(d, 'YYYY-MM-DD')     AS dia,
                    TO_CHAR(d, 'Dy DD')          AS fecha,
                    COUNT(ra.id)                 AS total
                FROM generate_series((CURRENT_DATE - ($1::int - 1) * INTERVAL '1 day')::timestamp, CURRENT_DATE::timestamp, INTERVAL '1 day') AS d
                LEFT JOIN registro_accesos ra ON ra.timestamp::date = d::date
                GROUP BY d
                ORDER BY d ASC
            `, [dias]),

            pool.query(`
                SELECT a.nombre AS aula, e.codigo AS edificio_codigo, COUNT(*) AS denegados
                FROM registro_accesos ra
                JOIN aulas a     ON a.id = ra.aula_id
                JOIN edificios e ON e.id = a.edificio_id
                WHERE ra.accion = 'denegado'
                  AND ra.timestamp >= CURRENT_DATE - ($1::int - 1) * INTERVAL '1 day'
                GROUP BY a.id, a.nombre, e.codigo
                ORDER BY denegados DESC, a.nombre ASC
                LIMIT 8
            `, [dias]),

            pool.query(`
                SELECT e.nombre AS edificio, e.codigo, COUNT(ra.id) AS denegados
                FROM edificios e
                LEFT JOIN aulas a ON a.edificio_id = e.id
                LEFT JOIN registro_accesos ra
                       ON ra.aula_id = a.id
                      AND ra.accion = 'denegado'
                      AND ra.timestamp >= CURRENT_DATE - ($1::int - 1) * INTERVAL '1 day'
                WHERE e.activo = true
                GROUP BY e.id, e.nombre, e.codigo
                ORDER BY e.nombre ASC
            `, [dias]),

            pool.query(`
                SELECT h AS hora, COUNT(ra.id) AS trafico
                FROM generate_series(0, 23) AS h
                LEFT JOIN registro_accesos ra
                       ON EXTRACT(HOUR FROM ra.timestamp) = h
                      AND ra.timestamp >= CURRENT_DATE - ($1::int - 1) * INTERVAL '1 day'
                GROUP BY h
                ORDER BY h ASC
            `, [dias]),

            pool.query(`
                SELECT ra.id, ra.timestamp, ra.accion, ra.motivo, ra.usuario_id,
                       u.nombre AS usuario_nombre,
                       a.nombre AS aula_nombre,
                       e.nombre AS edificio_nombre,
                       e.codigo AS edificio_codigo
                FROM registro_accesos ra
                JOIN aulas a      ON a.id = ra.aula_id
                JOIN edificios e  ON e.id = a.edificio_id
                LEFT JOIN usuarios u ON u.id = ra.usuario_id
                ORDER BY ra.timestamp DESC
                LIMIT 15
            `),
        ]);

        const panorama = panoramaRes.rows[0];

        res.json({
            analytics: {
                periodoDias: dias,
                panoramaAccesos: {
                    exitosos:  toInt(panorama ? panorama.exitosos : 0),
                    denegados: toInt(panorama ? panorama.denegados : 0),
                },
                evolucionUso: evolucionRes.rows.map(r => ({
                    dia:   r.dia,
                    fecha: r.fecha,
                    total: toInt(r.total),
                })),
                denegadosPorPuerta: porPuertaRes.rows.map(r => ({
                    aula:      `${r.aula} (Edif. ${r.edificio_codigo})`,
                    denegados: toInt(r.denegados),
                })),
                denegadosPorEdificio: porEdificioRes.rows.map(r => ({
                    edificio:  r.edificio,
                    codigo:    r.codigo,
                    denegados: toInt(r.denegados),
                })),
                horasPico: horasRes.rows.map(r => ({
                    hora:    toInt(r.hora),
                    trafico: toInt(r.trafico),
                })),
                registroReciente: registroRes.rows.map(r => ({
                    id:              r.id,
                    timestamp:       r.timestamp,
                    usuario:         r.usuario_nombre || (r.usuario_id ? `Usuario #${r.usuario_id}` : 'Desconocido'),
                    aula_nombre:     r.aula_nombre,
                    edificio_nombre: r.edificio_nombre,
                    edificio_codigo: r.edificio_codigo,
                    accion:          r.accion,
                    motivo:          r.motivo,
                    estado:          r.accion === 'denegado' ? 'Bloqueado' : 'Permitido',
                })),
            },
        });
    } catch (error) {
        console.error('[dashboard] obtenerAnalitica error:', error);
        res.status(500).json({ error: error.message });
    }
};

// ─── POST /api/dashboard/backups/run (admin) ──────────────────────────────────
exports.ejecutarRespaldoManual = async (req, res) => {
    try {
        const diasRetencion = parseInt(req.body.diasRetencion, 10) || 60;
        const resultado = await ejecutarRespaldoYPurga(diasRetencion);
        res.json({
            mensaje: 'Proceso de respaldo y depuración completado exitosamente',
            resultado,
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// ─── GET /api/dashboard/backups (admin) ───────────────────────────────────────
exports.listarRespaldos = async (req, res) => {
    try {
        const archivos = listarArchivosRespaldo();
        res.json({ archivos });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};
