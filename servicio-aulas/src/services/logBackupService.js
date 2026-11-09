// src/services/logBackupService.js
const fs   = require('fs');
const path = require('path');
const zlib = require('zlib');
const pool = require('../config/db');

const BACKUP_DIR = path.join(__dirname, '../../../backups/logs');

// Asegurar existencia del directorio de respaldos
if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

/**
 * Ejecuta el proceso automático de respaldo, consolidación y purga de logs exitosos.
 * Mantener retención en caliente por defecto de 60 días.
 */
async function ejecutarRespaldoYPurga(diasRetencion = 60) {
    console.log(`\n📦 [LogBackup] Iniciando proceso de respaldo y depuración (Retención: ${diasRetencion} días)...`);

    try {
        // 1. Seleccionar registros exitosos mayores a `diasRetencion`
        const selectQuery = `
            SELECT ra.id, ra.timestamp, ra.accion, ra.motivo, ra.usuario_id, ra.aula_id,
                   a.nombre AS aula_nombre,
                   e.id     AS edificio_id,
                   e.nombre AS edificio_nombre
            FROM registro_accesos ra
            LEFT JOIN aulas a     ON a.id = ra.aula_id
            LEFT JOIN edificios e ON e.id = a.edificio_id
            WHERE ra.accion <> 'denegado'
              AND ra.timestamp < NOW() - ($1::int * INTERVAL '1 day')
            ORDER BY ra.timestamp ASC
        `;

        const recordsRes = await pool.query(selectQuery, [diasRetencion]);
        const records = recordsRes.rows;

        if (records.length === 0) {
            console.log(`ℹ️ [LogBackup] No hay registros exitosos mayores a ${diasRetencion} días para depurar.`);
            return { respaldados: 0, purgados: 0, archivo: null };
        }

        console.log(`🔍 [LogBackup] Se encontraron ${records.length} registros exitosos para respaldar.`);

        // 2. Generar archivo comprimido JSON.gz en disco
        const nowStr = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `backup_logs_${nowStr}.json.gz`;
        const filePath = path.join(BACKUP_DIR, filename);

        const jsonData = JSON.stringify({
            fechaGeneracion: new Date().toISOString(),
            diasRetencion,
            totalRegistros: records.length,
            registros: records,
        }, null, 2);

        const compressed = zlib.gzipSync(jsonData);
        fs.writeFileSync(filePath, compressed);

        console.log(`💾 [LogBackup] Archivo de respaldo generado: ${filename} (${(compressed.length / 1024).toFixed(2)} KB)`);

        // 3. Consolidar resúmenes en `historico_accesos_diario`
        const rollupQuery = `
            SELECT
                ra.timestamp::date AS fecha,
                ra.aula_id,
                a.edificio_id,
                COUNT(*) FILTER (WHERE ra.accion <> 'denegado') AS exitosos,
                COUNT(*) FILTER (WHERE ra.accion =  'denegado') AS denegados
            FROM registro_accesos ra
            LEFT JOIN aulas a ON a.id = ra.aula_id
            WHERE ra.accion <> 'denegado'
              AND ra.timestamp < NOW() - ($1::int * INTERVAL '1 day')
            GROUP BY ra.timestamp::date, ra.aula_id, a.edificio_id
        `;

        const rollupRes = await pool.query(rollupQuery, [diasRetencion]);

        for (const row of rollupRes.rows) {
            if (!row.aula_id) continue;
            await pool.query(
                `INSERT INTO historico_accesos_diario (fecha, aula_id, edificio_id, total_exitosos, total_denegados)
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (fecha, aula_id) DO UPDATE
                 SET total_exitosos = historico_accesos_diario.total_exitosos + EXCLUDED.total_exitosos,
                     total_denegados = historico_accesos_diario.total_denegados + EXCLUDED.total_denegados`,
                [row.fecha, row.aula_id, row.edificio_id, parseInt(row.exitosos, 10) || 0, parseInt(row.denegados, 10) || 0]
            );
        }

        // 4. Purgar registros exitosos procesados de `registro_accesos`
        const deleteQuery = `
            DELETE FROM registro_accesos
            WHERE accion <> 'denegado'
              AND timestamp < NOW() - ($1::int * INTERVAL '1 day')
        `;

        const deleteRes = await pool.query(deleteQuery, [diasRetencion]);

        console.log(`✅ [LogBackup] Proceso completado. ${deleteRes.rowCount} registros purgados de la BD (anomalías preservadas).\n`);

        return {
            respaldados: records.length,
            purgados: deleteRes.rowCount,
            archivo: filename,
        };

    } catch (error) {
        console.error('❌ [LogBackup] Error durante el respaldo y purga:', error);
        throw error;
    }
}

/**
 * Retorna la lista de archivos de respaldo comprimidos almacenados en disco.
 */
function listarArchivosRespaldo() {
    try {
        if (!fs.existsSync(BACKUP_DIR)) return [];
        const files = fs.readdirSync(BACKUP_DIR);
        return files
            .filter(f => f.endsWith('.json.gz') || f.endsWith('.json'))
            .map(f => {
                const stat = fs.statSync(path.join(BACKUP_DIR, f));
                return {
                    nombre: f,
                    tamanoBytes: stat.size,
                    tamanoKb: (stat.size / 1024).toFixed(2) + ' KB',
                    creadoEn: stat.birthtime,
                };
            })
            .sort((a, b) => b.creadoEn.getTime() - a.creadoEn.getTime());
    } catch (error) {
        console.error('[LogBackup] Error al listar archivos:', error);
        return [];
    }
}

module.exports = {
    ejecutarRespaldoYPurga,
    listarArchivosRespaldo,
    BACKUP_DIR,
};
