// src/controllers/edificiosController.js
const pool = require('../config/db');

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
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// ── Crear edificio (admin) ────────────────────────────────────
exports.crear = async (req, res) => {
    const { nombre, codigo, direccion, pisos } = req.body;
    try {
        const result = await pool.query(
            `INSERT INTO edificios (nombre, codigo, direccion, pisos)
             VALUES ($1, $2, $3, $4)
             RETURNING *`,
            [nombre, codigo, direccion || '', pisos || 1]
        );
        res.status(201).json({
            id:        String(result.rows[0].id),
            nombre:    result.rows[0].nombre,
            codigo:    result.rows[0].codigo,
            direccion: result.rows[0].direccion,
            pisos:     result.rows[0].pisos,
            activo:    result.rows[0].activo,
            totalAulas: 0,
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
    const { nombre, codigo, direccion, pisos, activo } = req.body;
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
            [nombre, codigo, direccion, pisos, activo, req.params.id]
        );
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Edificio no encontrado' });
        }
        const row = result.rows[0];
        res.json({
            id:        String(row.id),
            nombre:    row.nombre,
            codigo:    row.codigo,
            direccion: row.direccion,
            pisos:     row.pisos,
            activo:    row.activo,
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};
