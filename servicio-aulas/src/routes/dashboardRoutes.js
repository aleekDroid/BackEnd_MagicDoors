// src/routes/dashboardRoutes.js
const express = require('express');
const router  = express.Router();

const dashboardCtrl = require('../controllers/dashboardController');
const { verificarToken, soloAdmin } = require('../middleware/authMiddleware');

// ── Dashboard General & Analítica ─────────────────────────────────────────────
router.get('/stats',            verificarToken, dashboardCtrl.obtenerEstadisticas);
router.get('/analytics',        verificarToken, dashboardCtrl.obtenerAnalitica);

// ── Respaldos y Depuración Automática (Admin) ─────────────────────────────────
router.get('/backups',          verificarToken, soloAdmin, dashboardCtrl.listarRespaldos);
router.post('/backups/run',     verificarToken, soloAdmin, dashboardCtrl.ejecutarRespaldoManual);

module.exports = router;
