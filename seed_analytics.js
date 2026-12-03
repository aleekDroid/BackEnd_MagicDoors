// seed_analytics.js — Población de datos de prueba para el Dashboard Analítico
require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    user:     process.env.DB_USER     || 'postgres',
    host:     process.env.DB_HOST     || 'localhost',
    database: process.env.DB_NAME     || 'magic_doors',
    password: process.env.DB_PASSWORD || 'admin123',
    port:     parseInt(process.env.DB_PORT) || 5432,
});

async function seedAnalytics() {
    try {
        console.log('🌱 Generando registros analíticos de prueba para el Dashboard...\n');

        // 1. Obtener IDs de usuarios, edificios y aulas existentes
        const usersRes     = await pool.query('SELECT id, nombre FROM usuarios ORDER BY id ASC');
        const buildingsRes = await pool.query('SELECT id, nombre, codigo FROM edificios ORDER BY id ASC');
        const roomsRes     = await pool.query('SELECT id, nombre, edificio_id FROM aulas ORDER BY id ASC');

        if (roomsRes.rows.length === 0) {
            console.error('❌ No se encontraron aulas. Por favor ejecuta migration_v2_cloud.sql primero.');
            return;
        }

        const users = usersRes.rows;
        const rooms = roomsRes.rows;

        // 2. Marcar 3 aulas como "ocupadas" para mostrar ocupación real en el dashboard
        if (rooms.length >= 3) {
            await pool.query(`UPDATE aulas SET estado = 'ocupada' WHERE id IN ($1, $2, $3)`, [rooms[0].id, rooms[1].id, rooms[4].id || rooms[2].id]);
            await pool.query(`UPDATE aulas SET estado = 'disponible' WHERE id NOT IN ($1, $2, $3)`, [rooms[0].id, rooms[1].id, rooms[4].id || rooms[2].id]);
        }

        // 3. Limpiar registros de prueba anteriores (opcional o complementario)
        await pool.query('DELETE FROM registro_accesos WHERE motivo LIKE $1', ['%prueba_dashboard%']);

        // 4. Generar accesos durante los últimos 14 días
        const motivosDenegados = ['fuera_de_ventana', 'llegada_tarde', 'sin_sesion_programada', 'aula_ocupada_otro_profesor'];
        const motivosExitosos  = ['acceso_autorizado', 'sesion_activa', 'llave_maestra_admin'];

        const horasPico = [7, 8, 8, 9, 10, 11, 14, 14, 16, 17, 17, 17, 18, 19, 21];
        let totalInsertados = 0;

        for (let diaOffset = 0; diaOffset < 14; diaOffset++) {
            // Generar de 6 a 12 accesos por día
            const accesosPorDia = Math.floor(Math.random() * 7) + 6;

            for (let i = 0; i < accesosPorDia; i++) {
                const isDenegado = Math.random() < 0.20; // 20% denegados
                const accion     = isDenegado ? 'denegado' : (i % 2 === 0 ? 'entrada' : 'permitido');
                const motivo     = isDenegado
                    ? motivosDenegados[Math.floor(Math.random() * motivosDenegados.length)] + ' (prueba_dashboard)'
                    : motivosExitosos[Math.floor(Math.random() * motivosExitosos.length)] + ' (prueba_dashboard)';

                const room = rooms[Math.floor(Math.random() * rooms.length)];
                const user = users[Math.floor(Math.random() * users.length)];
                const hora = horasPico[Math.floor(Math.random() * horasPico.length)];
                const minuto = Math.floor(Math.random() * 59);

                // Calcular timestamp
                const fecha = new Date();
                fecha.setDate(fecha.getDate() - diaOffset);
                fecha.setHours(hora, minuto, Math.floor(Math.random() * 59));

                await pool.query(
                    `INSERT INTO registro_accesos (aula_id, usuario_id, accion, motivo, estado_aula_snapshot, timestamp)
                     VALUES ($1, $2, $3, $4, $5, $6)`,
                    [room.id, user ? user.id : null, accion, motivo, 'disponible', fecha.toISOString()]
                );

                totalInsertados++;
            }
        }

        console.log(`✅ ${totalInsertados} registros de accesos analíticos creados exitosamente.`);
        console.log('   - Distribución de los últimos 14 días completada.');
        console.log('   - 3 Aulas marcadas como activas ("ocupada").');
        console.log('   - Datos disponibles en /api/dashboard/stats y /api/dashboard/analytics.\n');

    } catch (error) {
        console.error('❌ Error al poblar datos analíticos:', error);
    } finally {
        await pool.end();
    }
}

seedAnalytics();
