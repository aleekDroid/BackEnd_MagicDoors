// src/controllers/aulasController.js
const pool = require('../config/db');
const { randomUUID: uuidv4 } = require('node:crypto');
const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'secreto';

// ─── HELPERS ──────────────────────────────────────────────────────────────────

// Maps DB aula + optional sesion → frontend Classroom shape
function mapAula(row, sesion) {
    let rowPos = 'bottom';
    let col = 1;

    // Derivar fila y columna del nombre del aula:
    //   "A-101" → fila por letra (A = top, resto = bottom), columna = últimos 2 dígitos
    //   "201"   → sin letra: fila por piso (1er dígito > 1 = top), columna = últimos 2 dígitos
    const nombre = row.nombre || '';
    const letterMatch = nombre.match(/^([a-zA-Z]+)-?(\d+)$/);
    const numericMatch = nombre.match(/^(\d)(\d{2})$/);
    if (letterMatch) {
        const letter = letterMatch[1].toUpperCase();
        const digits = letterMatch[2];
        rowPos = letter === 'A' ? 'top' : 'bottom';
        col = parseInt(digits.length >= 3 ? digits.slice(-2) : digits, 10) || 1;
    } else if (numericMatch) {
        rowPos = parseInt(numericMatch[1], 10) > 1 ? 'top' : 'bottom';
        col = parseInt(numericMatch[2], 10) || 1;
    }

    const statusMap = { disponible: 'inactive', ocupada: 'active', mantenimiento: 'maintenance' };
    const status = statusMap[row.estado] || 'inactive';

    const classroom = {
        id: String(row.id),
        name: row.nombre,
        label: `Aula ${row.nombre}`,
        status,
        row: rowPos,
        col, 
        capacity: row.capacidad || 30,
        piso: row.piso || 1,
        edificioId: String(row.edificio_id || ''),
        edificioNombre: row.edificio_nombre || '',
        edificioCodigo: row.edificio_codigo || '',
        tieneHardwareFisico: Boolean(row.tiene_hardware_fisico),
    };

    if (sesion && sesion.activa) {
        classroom.currentSession = {
            teacherId: String(sesion.profesor_id || ''),
            teacherName: sesion.profesor_nombre,
            subject: sesion.materia_nombre,
            subjectCode: sesion.materia_codigo,
            group: sesion.grupo_nombre,
            startTime: sesion.hora_inicio ? sesion.hora_inicio.substring(0, 5) : '',
            endTime: sesion.hora_fin ? sesion.hora_fin.substring(0, 5) : '',
            schedule: sesion.dias_semana || '',
        };
    }

    return classroom;
}

// ─── AULAS ────────────────────────────────────────────────────────────────────

exports.listarAulas = async (req, res) => {
    const { edificio_id } = req.query;
    try {
        let query = `
            SELECT a.*,
                   e.nombre AS edificio_nombre,
                   e.codigo AS edificio_codigo,
                   s.id            AS sesion_id,
                   s.profesor_id,   s.profesor_nombre,
                   s.materia_id,    s.materia_nombre, s.materia_codigo,
                   s.grupo_id,      s.grupo_nombre,
                   s.hora_inicio,   s.hora_fin,       s.dias_semana,
                   s.activa
            FROM aulas a
            JOIN edificios e ON e.id = a.edificio_id
            LEFT JOIN sesiones_aula s ON s.aula_id = a.id AND s.activa = true
        `;
        const params = [];
        if (edificio_id) {
            query += ` WHERE a.edificio_id = $1`;
            params.push(edificio_id);
        }
        query += ` ORDER BY a.nombre ASC`;

        const result = await pool.query(query, params);
        let classrooms = result.rows.map(row => mapAula(row, row.activa ? row : null));

        classrooms.sort((a, b) => a.col - b.col);

        res.json(classrooms);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.obtenerAula = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT a.*,
                   e.nombre AS edificio_nombre,
                   e.codigo AS edificio_codigo,
                   s.id AS sesion_id, s.profesor_id, s.profesor_nombre,
                   s.materia_id, s.materia_nombre, s.materia_codigo,
                   s.grupo_id, s.grupo_nombre,
                   s.hora_inicio, s.hora_fin, s.dias_semana, s.activa
            FROM aulas a
            JOIN edificios e ON e.id = a.edificio_id
            LEFT JOIN sesiones_aula s ON s.aula_id = a.id AND s.activa = true
            WHERE a.id = $1
        `, [req.params.id]);

        if (result.rows.length === 0) return res.status(404).json({ error: 'Aula no encontrada' });
        res.json(mapAula(result.rows[0], result.rows[0].activa ? result.rows[0] : null));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.crearAula = async (req, res) => {
    const { nombre, edificio_id, piso, capacidad, tiene_hardware_fisico } = req.body;
    try {
        const insertResult = await pool.query(
            `INSERT INTO aulas(nombre, edificio_id, piso, capacidad, estado, tiene_hardware_fisico)
             VALUES($1, $2, $3, $4, 'disponible', $5)
             RETURNING *`,
            [nombre, edificio_id || 1, piso || 1, capacidad || 30, tiene_hardware_fisico || false]
        );
        const newId = insertResult.rows[0].id;

        const full = await pool.query(
            `SELECT a.*, e.nombre as edificio_nombre, e.codigo as edificio_codigo
             FROM aulas a JOIN edificios e ON e.id = a.edificio_id
             WHERE a.id = $1`,
            [newId]
        );
        res.status(201).json(mapAula(full.rows[0], null));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.actualizarAula = async (req, res) => {
    const { nombre, edificio_id, piso, capacidad, tiene_hardware_fisico } = req.body;
    try {
        const result = await pool.query(
            `UPDATE aulas
             SET nombre                = COALESCE($1, nombre),
                 edificio_id          = COALESCE($2, edificio_id),
                 piso                 = COALESCE($3, piso),
                 capacidad            = COALESCE($4, capacidad),
                 tiene_hardware_fisico = COALESCE($5, tiene_hardware_fisico)
             WHERE id = $6
             RETURNING *`,
            [nombre, edificio_id, piso, capacidad, tiene_hardware_fisico, req.params.id]
        );
        if (result.rows.length === 0) return res.status(404).json({ error: 'Aula no encontrada' });

        const full = await pool.query(
            `SELECT a.*, e.nombre as edificio_nombre, e.codigo as edificio_codigo
             FROM aulas a JOIN edificios e ON e.id = a.edificio_id
             WHERE a.id = $1`,
            [req.params.id]
        );
        res.json(mapAula(full.rows[0], null));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// ── Status update (open/close force) ─────────────────────────────────────────
exports.actualizarEstado = async (req, res) => {
    const { status } = req.body; // 'active' | 'inactive' | 'maintenance'
    const dbStatusMap = { active: 'ocupada', inactive: 'disponible', maintenance: 'mantenimiento' };
    const dbStatus = dbStatusMap[status];

    if (!dbStatus) return res.status(400).json({ error: 'Estado inválido' });

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // Update aula estado
        const aulaResult = await client.query(
            `UPDATE aulas SET estado = $1 WHERE id = $2 RETURNING *`,
            [dbStatus, req.params.id]
        );
        if (aulaResult.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Aula no encontrada' });
        }

        // If closing: deactivate any active session
        if (status === 'inactive' || status === 'maintenance') {
            await client.query(
                `UPDATE sesiones_aula SET activa = false WHERE aula_id = $1 AND activa = true`,
                [req.params.id]
            );
        }

        await client.query('COMMIT');

        // Fetch the full classroom to return
        const full = await pool.query(`
            SELECT a.*,
                   e.nombre AS edificio_nombre, e.codigo AS edificio_codigo,
                   s.profesor_id, s.profesor_nombre,
                   s.materia_nombre, s.materia_codigo,
                   s.grupo_nombre, s.hora_inicio, s.hora_fin, s.dias_semana, s.activa
            FROM aulas a
            JOIN edificios e ON e.id = a.edificio_id
            LEFT JOIN sesiones_aula s ON s.aula_id = a.id AND s.activa = true
            WHERE a.id = $1
        `, [req.params.id]);

        const aulaRow = full.rows[0];
        if (aulaRow.tiene_hardware_fisico) {
            console.log(`🔌 [HARDWARE FÍSICO] Orden ejecutada en aula ${aulaRow.nombre}: ${status}`);
        } else {
            console.log(`🤖 [SIMULACIÓN] Chapa magnética virtual para aula ${aulaRow.nombre}: ${status}`);
        }

        res.json(mapAula(aulaRow, aulaRow.activa ? aulaRow : null));
    } catch (error) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: error.message });
    } finally {
        client.release();
    }
};

// ── QR Generation ──────────────────────────────────────────────────────────────
exports.generarQR = async (req, res) => {
    const aulaId = req.params.id;
    try {
        const aula = await pool.query('SELECT * FROM aulas WHERE id = $1', [aulaId]);
        if (aula.rows.length === 0) return res.status(404).json({ error: 'Aula no encontrada' });

        const sessionId = `session-${uuidv4()}`;
        const qrData = JSON.stringify({
            classroomId: aulaId,
            name: aula.rows[0].nombre,
            sessionId,
            timestamp: new Date().toISOString(),
        });

        // Registrar el QR en la BD
        await pool.query(`UPDATE qr_dinamicos SET activo = false WHERE aula_id = $1`, [aulaId]);

        await pool.query(
            `INSERT INTO qr_dinamicos (aula_id, codigo, expiracion)
             VALUES ($1, $2, (CURRENT_TIMESTAMP AT TIME ZONE 'America/Mexico_City') + INTERVAL '24 hours')`,
            [aulaId, qrData]
        );

        res.json({ qrData });
    } catch (error) {
        console.error('❌ Error al generar y guardar QR:', error);
        res.status(500).json({ error: error.message });
    }
};  

exports.generarQRAula = async (req, res) => {
    const aulaId = req.params.id;
    const force = req.body.force === true;

    try {
        const aula = await pool.query('SELECT * FROM aulas WHERE id = $1', [aulaId]);
        if (aula.rows.length === 0) return res.status(404).json({ error: 'Aula no encontrada' });

        if (!force) {
            const activeQr = await pool.query(
                `SELECT codigo FROM qr_dinamicos WHERE aula_id = $1 AND activo = true AND expiracion > NOW() LIMIT 1`,
                [aulaId]
            );
            if (activeQr.rows.length > 0) {
                return res.json({ activeQrData: activeQr.rows[0].codigo });
            }
        }

        const sessionId = `session-${uuidv4()}`;
        const qrData = JSON.stringify({
            classroomId: aulaId,
            name: aula.rows[0].nombre,
            sessionId,
            timestamp: new Date().toISOString(),
        });

        await pool.query(`UPDATE qr_dinamicos SET activo = false WHERE aula_id = $1`, [aulaId]);

        await pool.query(
            `INSERT INTO qr_dinamicos (aula_id, codigo, expiracion)
             VALUES ($1, $2, NOW() + INTERVAL '24 hours')
             RETURNING *`,
            [aulaId, qrData]
        );

        res.json({ qrData });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.obtenerQRActivo = async (req, res) => {
    try {
        const activeQr = await pool.query(
            `SELECT codigo FROM qr_dinamicos WHERE aula_id = $1 AND activo = true AND expiracion > NOW() LIMIT 1`,
            [req.params.id]
        );
        if (activeQr.rows.length > 0) {
            return res.json({ activeQrData: activeQr.rows[0].codigo });
        }
        res.status(404).json({ error: 'No hay QR activo' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.verificarQRDinamico = async (req, res) => {
    const { codigo_qr } = req.body;
    if (!codigo_qr) return res.status(400).json({ error: 'codigo_qr es requerido' });

    try {
        const result = await pool.query(
            `SELECT d.*, a.nombre as aula_nombre, a.tiene_hardware_fisico
             FROM qr_dinamicos d
             JOIN aulas a ON a.id = d.aula_id
             WHERE d.codigo = $1 AND d.activo = true AND d.expiracion > NOW()`,
            [codigo_qr]
        );

        if (result.rows.length === 0) {
            return res.json({ abrir: false, motivo: 'QR_INVALIDO_O_EXPIRADO' });
        }

        const qrDataDB = result.rows[0];

        return res.json({
            abrir: true,
            motivo: 'QR_VALIDO',
            aula_id: qrDataDB.aula_id,
            aula_nombre: qrDataDB.aula_nombre,
            tiene_hardware_fisico: qrDataDB.tiene_hardware_fisico
        });

    } catch (error) {
        console.error('❌ verificarQRDinamico error:', error);
        res.status(500).json({ error: error.message });
    }
};

/**
 * POST /aulas/:id/sesion
 */
exports.activarSesion = async (req, res) => {
    const {
        profesor_id, profesor_nombre,
        materia_id, materia_nombre, materia_codigo,
        grupo_id, grupo_nombre,
        hora_inicio, hora_fin,
        dias_semana,
    } = req.body;
    const aulaId = req.params.id;

    const diasNuevos = Array.isArray(dias_semana)
        ? dias_semana.map(String)
        : String(dias_semana).split(',').map(s => s.trim());

    if (diasNuevos.length === 0) {
        return res.status(400).json({ error: 'Debes seleccionar al menos un día' });
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const conflictos = await client.query(`
            SELECT id, aula_id, profesor_id, hora_inicio, hora_fin, dias_semana
            FROM sesiones_aula
            WHERE activa = true
              AND (aula_id = $1 OR profesor_id = $2)
        `, [aulaId, profesor_id]);

        const horaToMinutes = (t) => {
            const [h, m] = t.substring(0, 5).split(':').map(Number);
            return h * 60 + m;
        };

        const nuevaInicio = horaToMinutes(hora_inicio);
        const nuevaFin = horaToMinutes(hora_fin);

        for (const sesion of conflictos.rows) {
            const diasExistentes = String(sesion.dias_semana).split(',').map(s => s.trim());
            const diasComunes = diasNuevos.filter(d => diasExistentes.includes(d));

            if (diasComunes.length === 0) continue;

            const existeInicio = horaToMinutes(sesion.hora_inicio);
            const existeFin = horaToMinutes(sesion.hora_fin);

            const haySolapamiento = nuevaInicio < existeFin && nuevaFin > existeInicio;
            if (!haySolapamiento) continue;

            await client.query('ROLLBACK');

            if (String(sesion.aula_id) === String(aulaId)) {
                return res.status(409).json({
                    error: 'El aula ya está ocupada en ese horario',
                    dias_conflicto: diasComunes,
                });
            } else {
                return res.status(409).json({
                    error: 'El profesor ya tiene una clase asignada en ese horario',
                    dias_conflicto: diasComunes,
                });
            }
        }

        await client.query(
            `UPDATE sesiones_aula SET activa = false WHERE aula_id = $1 AND activa = true`,
            [aulaId]
        );

        const diasString = diasNuevos.join(',');

        await client.query(
            `INSERT INTO sesiones_aula
             (aula_id, profesor_id, profesor_nombre, materia_id, materia_nombre, materia_codigo,
              grupo_id, grupo_nombre, hora_inicio, hora_fin, dias_semana, activa)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true)`,
            [
                aulaId, profesor_id, profesor_nombre,
                materia_id, materia_nombre, materia_codigo,
                grupo_id, grupo_nombre,
                hora_inicio, hora_fin, diasString,
            ]
        );

        await client.query(`UPDATE aulas SET estado = 'ocupada' WHERE id = $1`, [aulaId]);
        await client.query('COMMIT');

        res.json({ mensaje: 'Sesión activada correctamente' });

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('❌ activarSesion error:', error);
        res.status(500).json({ error: error.message });
    } finally {
        client.release();
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /aulas/acceso-iot
// ─────────────────────────────────────────────────────────────────────────────
exports.accesoIot = async (req, res) => {
    const { qr_token, aula_id } = req.body;

    if (!qr_token || !aula_id) {
        return res.json({ abrir: false, motivo: 'DATOS_INCOMPLETOS' });
    }

    let payload;
    try {
        payload = jwt.verify(qr_token, JWT_SECRET);
    } catch (err) {
        console.warn('⚠️ IoT: QR inválido o expirado:', err.message);
        return res.json({ abrir: false, motivo: 'QR_INVALIDO' });
    }

    const { profesor_id } = payload;
    if (!profesor_id) {
        return res.json({ abrir: false, motivo: 'QR_INVALIDO' });
    }

    try {
        const tiempoRes = await pool.query(`
            SELECT
                CURRENT_TIME               AS ahora,
                EXTRACT(DOW FROM NOW())    AS dow
        `);
        const { ahora, dow } = tiempoRes.rows[0];
        const diaActual = String(parseInt(dow, 10));

        const horaToMinutes = (t) => {
            const [h, m] = t.substring(0, 5).split(':').map(Number);
            return h * 60 + m;
        };
        const ahoraMin = horaToMinutes(ahora);

        const sesionRes = await pool.query(`
            SELECT s.id, s.hora_inicio, s.hora_fin, s.dias_semana, s.materia_nombre, s.grupo_nombre,
                   a.nombre AS aula_nombre, a.tiene_hardware_fisico
            FROM sesiones_aula s
            JOIN aulas a ON a.id = s.aula_id
            WHERE s.profesor_id = $1
              AND s.aula_id     = $2
              AND s.activa      = true
        `, [profesor_id, aula_id]);

        if (sesionRes.rows.length === 0) {
            return res.json({ abrir: false, motivo: 'SIN_SESION_EN_ESTE_AULA' });
        }

        const sesion = sesionRes.rows[0];

        const diasSesion = String(sesion.dias_semana).split(',').map(s => s.trim());
        if (!diasSesion.includes(diaActual)) {
            return res.json({ abrir: false, motivo: 'FUERA_DE_HORARIO' });
        }

        const TOLERANCIA_MIN = 15;
        const inicioPermitido = horaToMinutes(sesion.hora_inicio) - TOLERANCIA_MIN;
        const finPermitido = horaToMinutes(sesion.hora_fin) + TOLERANCIA_MIN;

        if (ahoraMin < inicioPermitido || ahoraMin > finPermitido) {
            return res.json({ abrir: false, motivo: 'FUERA_DE_HORARIO' });
        }

        console.log(`✅ IoT: Acceso autorizado. Profesor ${profesor_id} → Aula ${aula_id} (Hardware físico: ${sesion.tiene_hardware_fisico})`);
        return res.json({
            abrir: true,
            motivo: 'ACCESO_AUTORIZADO',
            simulacion: !sesion.tiene_hardware_fisico,
            sesion: {
                materia: sesion.materia_nombre,
                grupo: sesion.grupo_nombre,
            },
        });

    } catch (error) {
        console.error('❌ accesoIot error:', error);
        return res.json({ abrir: false, motivo: 'ERROR_INTERNO' });
    }
};

/**
 * POST /aulas/:id/validar-acceso
 */
exports.validarAccesoQR = async (req, res) => {
    const aulaId = parseInt(req.params.id, 10);
    const usuarioId = parseInt(req.body?.usuario_id, 10);

    if (!usuarioId || isNaN(usuarioId)) {
        return res.status(400).json({ error: 'usuario_id requerido en el body' });
    }

    let client;

    try {
        client = await pool.connect();
        await client.query('BEGIN');

        // Leer estado actual del aula
        const aulaRes = await client.query(
            `SELECT id, nombre, estado, tiene_hardware_fisico FROM aulas WHERE id = $1 FOR UPDATE`,
            [aulaId]
        );

        if (aulaRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Aula no encontrada' });
        }

        const aula = aulaRes.rows[0];
        const esSimulacion = !aula.tiene_hardware_fisico;

        // ── LLAVE MAESTRA (Administradores) ───────────────────────────────────────
        if (req.usuario && req.usuario.rol_id === 1) {
            const nuevoEstado = aula.estado === 'ocupada' ? 'disponible' : 'ocupada';
            const comando = aula.estado === 'ocupada' ? 'CLOSE_DOOR' : 'OPEN_DOOR';

            await client.query(`UPDATE aulas SET estado = $1 WHERE id = $2`, [nuevoEstado, aulaId]);

            if (nuevoEstado === 'disponible') {
                await client.query(
                    `UPDATE sesiones_aula SET activa = false WHERE aula_id = $1 AND activa = true`,
                    [aulaId]
                );
            }

            await client.query('COMMIT');

            await _registrarAcceso(pool, {
                aulaId,
                usuarioId,
                accion: comando === 'OPEN_DOOR' ? 'entrada' : 'salida',
                motivo: 'llave_maestra_admin',
                aulaEstado: nuevoEstado,
            });

            let mensajeFinal;
            if (esSimulacion) {
                mensajeFinal = comando === 'OPEN_DOOR'
                    ? 'Llave maestra utilizada. Simulación de aula abierta.'
                    : 'Llave maestra utilizada. Simulación de aula cerrada.';
            } else {
                mensajeFinal = `Llave maestra utilizada. Hardware activado: ${nuevoEstado}.`;
            }

            return res.json({
                acceso: comando === 'OPEN_DOOR' ? 'entrada' : 'salida',
                comando: comando,
                delayMs: (comando === 'CLOSE_DOOR' && !esSimulacion) ? 60_000 : 0,
                aula: aula.nombre,
                simulacion: esSimulacion,
                mensaje: mensajeFinal,
            });
        }

        // Mantenimiento
        if (aula.estado === 'mantenimiento') {
            await client.query('ROLLBACK');
            await _registrarAcceso(pool, {
                aulaId, usuarioId,
                accion: 'denegado',
                motivo: 'aula_en_mantenimiento',
                aulaEstado: aula.estado,
            });
            return res.status(403).json({
                acceso: 'denegado',
                motivo: 'El aula está en mantenimiento',
            });
        }

        const tiempoRes = await client.query(`SELECT CURRENT_TIME AS ahora`);
        const ahora = tiempoRes.rows[0].ahora;

        const sesionRes = await client.query(
            `SELECT id, hora_inicio, hora_fin, materia_nombre, grupo_nombre, profesor_nombre
             FROM sesiones_aula
             WHERE aula_id     = $1
               AND profesor_id = $2
               AND activa      = true`,
            [aulaId, usuarioId]
        );

        // RAMA: aula OCUPADA (Salida del profesor)
        if (aula.estado === 'ocupada') {
            if (sesionRes.rows.length === 0) {
                await client.query('ROLLBACK');
                await _registrarAcceso(pool, {
                    aulaId, usuarioId,
                    accion: 'denegado',
                    motivo: 'aula_ocupada_otro_profesor',
                    aulaEstado: aula.estado,
                });
                return res.status(403).json({
                    acceso: 'denegado',
                    motivo: 'El aula está ocupada por otra clase',
                });
            }

            const sesion = sesionRes.rows[0];

            await client.query(
                `UPDATE aulas SET estado = 'disponible' WHERE id = $1`,
                [aulaId]
            );

            await client.query(
                `UPDATE sesiones_aula SET activa = false WHERE id = $1`,
                [sesion.id]
            );

            await client.query('COMMIT');

            await _registrarAcceso(pool, {
                aulaId, usuarioId,
                accion: 'salida',
                motivo: 'fin_clase_voluntario',
                aulaEstado: 'disponible',
                sesionId: sesion.id,
            });

            const mensajeFinal = esSimulacion
                ? 'Clase finalizada. Simulación de aula cerrada.'
                : 'Clase finalizada. La puerta cerrará en 60 segundos.';

            return res.json({
                acceso: 'salida',
                comando: 'CLOSE_DOOR',
                delayMs: esSimulacion ? 0 : 60_000,
                aula: aula.nombre,
                profesor: sesion.profesor_nombre,
                materia: sesion.materia_nombre,
                grupo: sesion.grupo_nombre,
                simulacion: esSimulacion,
                mensaje: mensajeFinal,
            });
        }

        // RAMA: aula DISPONIBLE
        if (sesionRes.rows.length === 0) {
            await client.query('ROLLBACK');
            await _registrarAcceso(pool, {
                aulaId, usuarioId,
                accion: 'denegado',
                motivo: 'sin_sesion_programada',
                aulaEstado: aula.estado,
            });
            return res.status(403).json({
                acceso: 'denegado',
                motivo: 'No tienes clase programada en este aula',
            });
        }

        const sesion = sesionRes.rows[0];

        const ventanaRes = await client.query(`
            SELECT
                ($1::time < $2::time) AS muy_temprano,
                ($1::time BETWEEN $2::time AND ($2::time + interval '10 minutes')) AS en_ventana_entrada,
                ($1::time BETWEEN ($2::time + interval '10 minutes')
                               AND ($2::time + interval '15 minutes')) AS llegada_tarde,
                ($1::time > ($2::time + interval '15 minutes')) AS fuera_de_ventana,
                ($1::time > $3::time) AS clase_terminada
        `, [ahora, sesion.hora_inicio, sesion.hora_fin]);

        const v = ventanaRes.rows[0];

        if (v.muy_temprano) {
            await client.query('ROLLBACK');
            await _registrarAcceso(pool, {
                aulaId, usuarioId,
                accion: 'denegado',
                motivo: 'llegada_anticipada',
                aulaEstado: aula.estado,
                sesionId: sesion.id,
            });
            return res.status(403).json({
                acceso: 'denegado',
                motivo: `Aún no es hora. Tu clase inicia a las ${sesion.hora_inicio.substring(0, 5)}`,
            });
        }

        if (v.llegada_tarde) {
            await client.query('ROLLBACK');
            await _registrarAcceso(pool, {
                aulaId, usuarioId,
                accion: 'denegado',
                motivo: 'llegada_tarde',
                aulaEstado: aula.estado,
                sesionId: sesion.id,
            });
            return res.status(403).json({
                acceso: 'denegado',
                motivo: 'Acceso denegado: llegada fuera del rango permitido (máx. 10 min)',
                anomalia: true,
            });
        }

        if (v.fuera_de_ventana || v.clase_terminada) {
            await client.query('ROLLBACK');
            await _registrarAcceso(pool, {
                aulaId, usuarioId,
                accion: 'denegado',
                motivo: v.clase_terminada ? 'clase_ya_terminada' : 'fuera_de_ventana',
                aulaEstado: aula.estado,
                sesionId: sesion.id,
            });
            return res.status(403).json({
                acceso: 'denegado',
                motivo: v.clase_terminada
                    ? 'Tu clase ya terminó'
                    : 'Fuera del horario permitido de entrada',
            });
        }

        // ENTRADA VÁLIDA
        await client.query(
            `UPDATE aulas SET estado = 'ocupada' WHERE id = $1`,
            [aulaId]
        );

        await client.query('COMMIT');

        await _registrarAcceso(pool, {
            aulaId, usuarioId,
            accion: 'entrada',
            motivo: 'acceso_autorizado',
            aulaEstado: 'ocupada',
            sesionId: sesion.id,
        });

        const mensajeFinal = esSimulacion
            ? 'Simulación de aula abierta'
            : 'Acceso autorizado. ¡Buen inicio de clase!';

        return res.json({
            acceso: 'entrada',
            comando: 'OPEN_DOOR',
            aula: aula.nombre,
            profesor: sesion.profesor_nombre,
            materia: sesion.materia_nombre,
            grupo: sesion.grupo_nombre,
            horario: `${sesion.hora_inicio.substring(0, 5)} – ${sesion.hora_fin.substring(0, 5)}`,
            simulacion: esSimulacion,
            mensaje: mensajeFinal,
        });

    } catch (error) {
        if (client) await client.query('ROLLBACK');
        console.error('❌ validarAccesoQR error:', error);
        res.status(500).json({ error: error.message });
    } finally {
        if (client) client.release();
    }
};

exports.actualizarSesion = async (req, res) => {
    const { id } = req.params;
    const { profesor_nombre, materia_nombre, hora_inicio, hora_fin, dias_semana } = req.body;
    
    try {
        const result = await pool.query(
            `UPDATE sesiones_aula 
             SET profesor_nombre = $1, materia_nombre = $2, 
                 hora_inicio = $3, hora_fin = $4, dias_semana = $5
             WHERE id = $6 RETURNING *`,
            [profesor_nombre, materia_nombre, hora_inicio, hora_fin, dias_semana, id]
        );

        if (result.rows.length === 0) return res.status(404).json({ error: 'Sesión no encontrada' });
        res.json({ mensaje: 'Sesión actualizada', sesion: result.rows[0] });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

exports.eliminarSesion = async (req, res) => {
    const { id } = req.params;
    try {
        const result = await pool.query('DELETE FROM sesiones_aula WHERE id = $1 RETURNING aula_id', [id]);
        
        if (result.rows.length === 0) return res.status(404).json({ error: 'Sesión no encontrada' });

        await pool.query(`UPDATE aulas SET estado = 'disponible' WHERE id = $1`, [result.rows[0].aula_id]);
        
        res.json({ mensaje: 'Sesión eliminada correctamente' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// ─── HISTORIAL DE ACCESOS ─────────────────────────────────────────────────────
exports.obtenerHistorial = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT ra.id, ra.timestamp, a.nombre AS aula, ra.usuario_id,
                   ra.accion, ra.motivo, ra.estado_aula_snapshot
            FROM registro_accesos ra
            JOIN aulas a ON a.id = ra.aula_id
            ORDER BY ra.timestamp DESC
            LIMIT 50
        `);
        res.json(result.rows);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// ─── Cierre Automático ──────────────────────────────────
exports.cierreAutomatico = async () => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const result = await client.query(`
            UPDATE sesiones_aula
            SET activa = false
            WHERE activa = true AND hora_fin < (CURRENT_TIMESTAMP AT TIME ZONE 'America/Mexico_City')::time
            RETURNING id, aula_id, profesor_id
        `);

        if (result.rows.length > 0) {
            const aulasIds = result.rows.map(row => row.aula_id);

            await client.query(`
                UPDATE aulas 
                SET estado = 'disponible' 
                WHERE id = ANY($1::int[])
            `, [aulasIds]);

            for (const row of result.rows) {
                await _registrarAcceso(pool, {
                    aulaId: row.aula_id,
                    usuarioId: row.profesor_id,
                    sesionId: row.id,
                    accion: 'salida',
                    motivo: 'cierre_automatico_sistema',
                    aulaEstado: 'disponible'
                });
            }
            console.log(`🧹 Barrendero ejecutado: Se liberaron automáticamente ${result.rows.length} aulas.`);
        }

        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('❌ Error en el barrendero automático:', error.message);
    } finally {
        client.release();
    }
};

exports.listarTodasSesiones = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                s.id,
                a.nombre          AS aula_nombre,
                a.id              AS aula_id,
                s.profesor_id,
                s.profesor_nombre,
                s.materia_id,
                s.materia_nombre,
                s.materia_codigo,
                s.grupo_id,
                s.grupo_nombre,
                s.hora_inicio,
                s.hora_fin,
                s.dias_semana,
                s.activa
            FROM sesiones_aula s
            JOIN aulas a ON a.id = s.aula_id
            ORDER BY s.activa DESC, a.nombre ASC, s.hora_inicio ASC
        `);
 
        const sesiones = result.rows.map(row => ({
            id:              row.id,
            aulaId:          String(row.aula_id),
            aulaNombre:      row.aula_nombre,
            profesorId:      String(row.profesor_id),
            profesorNombre:  row.profesor_nombre,
            materiaId:       String(row.materia_id),
            materiaNombre:   row.materia_nombre,
            materiaCodigo:   row.materia_codigo,
            grupoId:         String(row.grupo_id),
            grupoNombre:     row.grupo_nombre,
            horaInicio:      row.hora_inicio ? row.hora_inicio.substring(0, 5) : '',
            horaFin:         row.hora_fin    ? row.hora_fin.substring(0, 5)    : '',
            diasSemana:      row.dias_semana ?? '',
            activa:          row.activa,
        }));
 
        res.json(sesiones);
    } catch (error) {
        console.error('❌ listarTodasSesiones error:', error);
        res.status(500).json({ error: error.message });
    }
};

exports.listarAnomalias = async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT * FROM v_anomalias ORDER BY timestamp DESC LIMIT 10`
        );
        let anomalias = result.rows;

        try {
            const baseUrl = `${req.protocol}://${req.get('host')}`;
            
            const response = await fetch(`${baseUrl}/api/usuarios`, {
                headers: { 'Authorization': req.headers['authorization'] }
            });

            if (response.ok) {
                const usuarios = await response.json();
                anomalias = anomalias.map(a => {
                    const user = usuarios.find(u => String(u.id) === String(a.usuario_id));
                    return {
                        ...a,
                        usuario_nombre: user ? user.nombre : `Usuario ID: ${a.usuario_id}`
                    };
                });
            } else {
                console.warn(`⚠️ Fetch a usuarios devolvió status: ${response.status}`);
            }
        } catch (err) {
            console.warn('⚠️ No se pudo conectar a la ruta de usuarios para traer nombres:', err.message);
        }

        res.json(anomalias);
    } catch (error) {
        console.error('❌ listarAnomalias error:', error);
        res.status(500).json({ error: error.message });
    }
};

// HELPER PRIVADO — registra cada intento en registro_accesos
async function _registrarAcceso(pool, { aulaId, usuarioId, accion, motivo, aulaEstado, sesionId = null }) {
    try {
        await pool.query(
            `INSERT INTO registro_accesos
                (aula_id, usuario_id, sesion_id, accion, motivo, estado_aula_snapshot)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [aulaId, usuarioId, sesionId, accion, motivo, aulaEstado]
        );
    } catch (err) {
        console.error('⚠️ Error al registrar acceso (no crítico):', err.message);
    }
}
