// src/config/db.js (Servicio Usuarios - DB Unificada)
require('dotenv').config();
const { Pool } = require('pg');
const databaseConfig = require('../../../config/database');

const pool = new Pool(databaseConfig());

pool.connect()
  .then(client => {
    console.log(`✅ Conectado a la base de datos unificada (${process.env.DB_NAME || 'magic_doors'}) [Servicio Usuarios]`);
    client.release();
  })
  .catch(err => console.error('❌ Error DB (Usuarios):', err.message));

pool.on('error', (error) => {
  console.error('PG pool error', error);
});

module.exports = pool;