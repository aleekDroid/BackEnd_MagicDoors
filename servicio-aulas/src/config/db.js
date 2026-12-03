// src/config/db.js (Servicio Aulas - DB Unificada)
require('dotenv').config();
const { Pool } = require('pg');
const databaseConfig = require('../../../config/database');

const pool = new Pool(databaseConfig());

// Verify connection on startup
pool.connect()
    .then(client => {
        console.log(`✅ Conectado a la base de datos unificada (${process.env.DB_NAME || 'magic_doors'}) [Servicio Aulas]`);
        client.release();
    })
    .catch(err => console.error('❌ Error DB (Aulas):', err.message));

module.exports = pool;