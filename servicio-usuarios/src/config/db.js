// src/config/db.js (Servicio Usuarios - DB Unificada)
require('dotenv').config();
const { Pool } = require('pg');

const poolConfig = process.env.DATABASE_URL 
    ? { 
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false } 
      }
    : {
        user:     process.env.DB_USER     || 'postgres',
        host:     process.env.DB_HOST     || 'localhost',
        database: process.env.DB_NAME     || 'magic_doors',
        password: process.env.DB_PASSWORD || 'admin123',
        port:     parseInt(process.env.DB_PORT) || 5432,
    };

const pool = new Pool(poolConfig);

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