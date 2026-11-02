// src/routes/dashboardRoutes.js
const express = require('express');
const router  = express.Router();

const dashboardCtrl = require('../controllers/dashboardController');
const { verificarToken } = require('../middleware/authMiddleware');

// ── Dashboard General ─────────────────────────────────────────────────────────
router.get('/stats',     verificarToken, dashboardCtrl.obtenerEstadisticas);
router.get('/analytics', verificarToken, dashboardCtrl.obtenerAnalitica);

module.exports = router;
