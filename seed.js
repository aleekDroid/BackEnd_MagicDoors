// seed.js — Create test users with bcrypt-hashed passwords
// Run: node seed.js
require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcrypt');

const pool = new Pool({
    user:     process.env.DB_USER     || 'postgres',
    host:     process.env.DB_HOST     || 'localhost',
    database: process.env.DB_NAME     || 'magic_doors',
    password: process.env.DB_PASSWORD || 'admin123',
    port:     parseInt(process.env.DB_PORT) || 5432,
});

async function seed() {
    try {
        console.log('🌱 Creando usuarios de prueba...\n');

        const adminHash   = await bcrypt.hash('admin123', 10);
        const docenteHash = await bcrypt.hash('docente123', 10);

        const users = [
            ['Administrador MagicDoors', 'admin@magicdoors.com',        adminHash,   1, '4421234567', 'Sistemas'],
            ['Dr. Juan Pérez García',    'juan.perez@magicdoors.com',   docenteHash, 2, '4429876543', 'Ingeniería en Software'],
            ['Dra. Laura Sánchez',       'laura.sanchez@magicdoors.com',docenteHash, 2, '4421112233', 'Ciencias Básicas'],
        ];

        for (const [nombre, email, password, rol_id, telefono, departamento] of users) {
            await pool.query(
                `INSERT INTO usuarios (nombre, email, password, rol_id, telefono, departamento)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 ON CONFLICT (email) DO NOTHING`,
                [nombre, email, password, rol_id, telefono, departamento]
            );
        }

        console.log('✅ Seed completado. Credenciales:\n');
        console.log('   Admin:   admin@magicdoors.com      / admin123');
        console.log('   Docente: juan.perez@magicdoors.com  / docente123');
        console.log('   Docente: laura.sanchez@magicdoors.com / docente123\n');

    } catch (error) {
        console.error('❌ Seed error:', error.message);
    } finally {
        await pool.end();
    }
}

seed();
