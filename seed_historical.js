// seed_historical.js — Inserción de registros históricos multi-período (7 a 180 días atrás)
require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
    user:     process.env.DB_USER     || 'postgres',
    host:     process.env.DB_HOST     || 'localhost',
    database: process.env.DB_NAME     || 'magic_doors',
    password: process.env.DB_PASSWORD || 'admin123',
    port:     parseInt(process.env.DB_PORT) || 5432,
});

async function generateHistoricalData() {
    try {
        console.log('🌱 Generando registros históricos de accesos en múltiples períodos (7 a 180 días atrás)...\n');

        const usersRes = await pool.query('SELECT id, nombre FROM usuarios ORDER BY id ASC');
        const roomsRes = await pool.query('SELECT a.id, a.nombre, e.codigo AS edificio_codigo FROM aulas a JOIN edificios e ON e.id = a.edificio_id ORDER BY a.id ASC');

        if (roomsRes.rows.length === 0) {
            console.error('❌ No se encontraron aulas. Por favor inicializa la base de datos.');
            return;
        }

        const users = usersRes.rows;
        const rooms = roomsRes.rows;

        // Definir periodos de tiempo (días atrás)
        const periodos = [
            { nombre: 'Período 1 (Reciente - 7 a 30 días)',  minDias: 7,   maxDias: 30,  cantidad: 50 },
            { nombre: 'Período 2 (Histórico - 65 a 90 días)', minDias: 65,  maxDias: 90,  cantidad: 80 },
            { nombre: 'Período 3 (Antiguo - 100 a 130 días)', minDias: 100, maxDias: 130, cantidad: 100 },
            { nombre: 'Período 4 (Remoto - 150 a 180 días)',  minDias: 150, maxDias: 180, cantidad: 120 },
        ];

        const accionesValidas = ['entrada', 'salida', 'permitido'];
        const motivosExitosos = ['acceso_autorizado', 'sesion_activa', 'llave_maestra_admin', 'fin_clase_voluntario'];
        const motivosDenegados = ['fuera_de_ventana', 'llegada_tarde', 'sin_sesion_programada', 'aula_ocupada_otro_profesor'];

        let grandTotal = 0;

        for (const p of periodos) {
            console.log(`📅 Poblando ${p.nombre}...`);
            let countPeriodo = 0;

            for (let i = 0; i < p.cantidad; i++) {
                // Seleccionar un día dentro del rango del periodo
                const diaOffset = Math.floor(Math.random() * (p.maxDias - p.minDias + 1)) + p.minDias;
                const hora = Math.floor(Math.random() * 14) + 7; // 7 a 20 hrs
                const minuto = Math.floor(Math.random() * 59);

                const fecha = new Date();
                fecha.setDate(fecha.getDate() - diaOffset);
                fecha.setHours(hora, minuto, Math.floor(Math.random() * 59));

                const isDenegado = Math.random() < 0.15; // 15% denegados
                const accion     = isDenegado ? 'denegado' : accionesValidas[Math.floor(Math.random() * accionesValidas.length)];
                const motivo     = isDenegado
                    ? motivosDenegados[Math.floor(Math.random() * motivosDenegados.length)]
                    : motivosExitosos[Math.floor(Math.random() * motivosExitosos.length)];

                const room = rooms[Math.floor(Math.random() * rooms.length)];
                const user = users[Math.floor(Math.random() * users.length)];

                await pool.query(
                    `INSERT INTO registro_accesos (aula_id, usuario_id, accion, motivo, estado_aula_snapshot, timestamp)
                     VALUES ($1, $2, $3, $4, $5, $6)`,
                    [room.id, user ? user.id : null, accion, motivo, 'disponible', fecha.toISOString()]
                );

                countPeriodo++;
                grandTotal++;
            }

            console.log(`   └─ ${countPeriodo} registros insertados.`);
        }

        console.log(`\n✅ Inserción completada: ${grandTotal} registros históricos generados en total.`);

    } catch (error) {
        console.error('❌ Error al generar datos históricos:', error);
    } finally {
        await pool.end();
    }
}

generateHistoricalData();
