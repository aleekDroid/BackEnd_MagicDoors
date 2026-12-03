// server-prod.js
require('dotenv').config();
const express = require('express');
const cors = require('cors');

if (process.env.NODE_ENV === 'production') {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
        throw new Error('JWT_SECRET debe tener al menos 32 caracteres en producción');
    }
    if (!process.env.BREVO_API_KEY || !process.env.BREVO_SENDER_EMAIL) {
        throw new Error('BREVO_API_KEY y BREVO_SENDER_EMAIL son obligatorios en producción');
    }
    if (!process.env.DATABASE_URL) {
        throw new Error('DATABASE_URL es obligatoria en producción');
    }
}

const app = express();

// 1. Configuraciones globales
app.use(cors());
app.use(express.json());

// 2. Importamos las rutas directamente desde las carpetas de tus microservicios
const usuariosRoutes  = require('./servicio-usuarios/src/routes/usuariosRoutes');
const aulasRoutes     = require('./servicio-aulas/src/routes/aulasRoutes');
const edificiosRoutes = require('./servicio-aulas/src/routes/edificiosRoutes');
const materiasRoutes  = require('./servicio-aulas/src/routes/materiasRoutes');
const gruposRoutes    = require('./servicio-aulas/src/routes/gruposRoutes');
const dashboardRoutes = require('./servicio-aulas/src/routes/dashboardRoutes');
const { cierreAutomatico } = require('./servicio-aulas/src/controllers/aulasController');

// 3. Montamos TODO bajo /api
app.use('/api/usuarios',  usuariosRoutes);
app.use('/api/aulas',     aulasRoutes);
app.use('/api/edificios', edificiosRoutes);
app.use('/api/materias',  materiasRoutes);
app.use('/api/grupos',    gruposRoutes);
app.use('/api/dashboard', dashboardRoutes);

app.get('/api/health', (req, res) => res.json({ status: 'ok', modo: 'fusion-produccion' }));

// 4. Tareas programadas (Cron jobs)
setInterval(() => {
    if (new Date().getMinutes() === 10) cierreAutomatico();
}, 60 * 1000); 
cierreAutomatico();

// 5. Levantamos el servidor en el puerto asignado
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`🚀 Súper-Servidor de Producción corriendo en puerto ${PORT}`);
});
