// src/controllers/edificiosController.js
const pool = require('../config/db');

/**
 * Genera automáticamente N aulas (1 a 10) distribuidas en filas A y B.
 */
async function syncBuildingClassrooms(edificioId, targetCount) {
    const count = Math.min(10, Math.max(1, parseInt(targetCount, 10) || 6));

    // Obtener aulas actuales
    const existingRes = await pool.query(
        `SELECT id, nombre FROM aulas WHERE edificio_id = $1 ORDER BY id ASC`,
        [edificioId]
    );
    const existing = existingRes.rows;
    const currentCount = existing.length;

    if (currentCount === count) return;

    if (currentCount < count) {
        // Generar nombres para las aulas faltantes
        // Fila A (A-101..A-105), Fila B (B-101..B-105)
        for (let i = currentCount; i < count; i++) {
            const isTopRow = i % 2 === 0;
            const colIndex = Math.floor(i / 2) + 1;
            const prefix = isTopRow ? 'A' : 'B';
            const roomName = `${prefix}-10${colIndex}`;

            await pool.query(
                `INSERT INTO aulas (nombre, edificio_id, piso, capacidad, estado)
                 VALUES ($1, $2, 1, 35, 'disponible')
                 ON CONFLICT (nombre, edificio_id) DO NOTHING`,
                [roomName, edificioId]
            );
        }
    } else if (currentCount > count) {
        // Eliminar las aulas sobrantes del final
        const toRemove = existing.slice(count);
        for (const room of toRemove) {
            await pool.query(`DELETE FROM aulas WHERE id = $1`, [room.id]);
        }
    }
}

// ── Listar edificios (con conteo de aulas) ────────────────────
exports.listar = async (req, res) => {
    try {
        const incluirInactivos = req.query.incluirInactivos === 'true' || req.query.all === 'true';

        let query = `
            SELECT e.*,
                   COUNT(a.id)::int AS total_aulas
            FROM edificios e
            LEFT JOIN aulas a ON a.edificio_id = e.id
        `;

        if (!incluirInactivos) {
            query += ` WHERE e.activo = true`;
        }

        query += ` GROUP BY e.id ORDER BY e.nombre`;

        const result = await pool.query(query);

        const buildings = result.rows.map(row => ({
            id:         String(row.id),
            nombre:     row.nombre,
            codigo:     row.codigo,
            direccion:  row.direccion || '',
            pisos:      row.pisos,
            activo:     row.activo,
            totalAulas: row.total_aulas,
            numAulas:   row.total_aulas,
        }));

        res.json(buildings);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// ── Obtener un edificio por ID ────────────────────────────────
exports.obtener = async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT e.*,
                   COUNT(a.id)::int AS total_aulas
            FROM edificios e
            LEFT JOIN aulas a ON a.edificio_id = e.id
            WHERE e.id = $1
            GROUP BY e.id
        `, [req.params.id]);

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Edificio no encontrado' });
        }

        const row = result.rows[0];
        res.json({
            id:         String(row.id),
            nombre:     row.nombre,
            codigo:     row.codigo,
            direccion:  row.direccion || '',
            pisos:      row.pisos,
            activo:     row.activo,
            totalAulas: row.total_aulas,
            numAulas:   row.total_aulas,
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// ── Crear edificio (admin) ────────────────────────────────────
exports.crear = async (req, res) => {
    const { nombre, codigo, direccion, pisos, numAulas } = req.body;
    const numPisos = Math.min(2, Math.max(1, parseInt(pisos, 10) || 1));
    const countAulas = Math.min(10, Math.max(1, parseInt(numAulas, 10) || 6));

    try {
        const result = await pool.query(
            `INSERT INTO edificios (nombre, codigo, direccion, pisos)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [nombre, codigo, direccion || '', numPisos]
        );

        const newBuilding = result.rows[0];
        await syncBuildingClassrooms(newBuilding.id, countAulas);

        res.status(201).json({
            id:         String(newBuilding.id),
            nombre:     newBuilding.nombre,
            codigo:     newBuilding.codigo,
            direccion:  newBuilding.direccion,
            pisos:      newBuilding.pisos,
            activo:     newBuilding.activo,
            totalAulas: countAulas,
            numAulas:   countAulas,
        });
    } catch (error) {
        if (error.code === '23505') {
            return res.status(409).json({ error: 'Ya existe un edificio con ese nombre o código' });
        }
        res.status(500).json({ error: error.message });
    }
};

// ── Actualizar edificio (admin) ───────────────────────────────
exports.actualizar = async (req, res) => {
    const { nombre, codigo, direccion, pisos, activo, numAulas } = req.body;
    const numPisos = pisos !== undefined ? Math.min(2, Math.max(1, parseInt(pisos, 10) || 1)) : undefined;

    try {
        const result = await pool.query(
            `UPDATE edificios
             SET nombre    = COALESCE($1, nombre),
                 codigo    = COALESCE($2, codigo),
                 direccion = COALESCE($3, direccion),
                 pisos     = COALESCE($4, pisos),
                 activo    = COALESCE($5, activo)
             WHERE id = $6
             RETURNING *`,
            [nombre, codigo, direccion, numPisos, activo, req.params.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Edificio no encontrado' });
        }

        const row = result.rows[0];

        if (numAulas !== undefined) {
            await syncBuildingClassrooms(row.id, numAulas);
        }

        // Obtener conteo final de aulas
        const countRes = await pool.query(
            `SELECT COUNT(id)::int AS total FROM aulas WHERE edificio_id = $1`,
            [row.id]
        );
        const finalCount = countRes.rows[0].total;

        res.json({
            id:         String(row.id),
            nombre:     row.nombre,
            codigo:     row.codigo,
            direccion:  row.direccion,
            pisos:      row.pisos,
            activo:     row.activo,
            totalAulas: finalCount,
            numAulas:   finalCount,
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};
