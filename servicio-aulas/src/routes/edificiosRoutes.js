// src/routes/edificiosRoutes.js
const express = require('express');
const router  = express.Router();
const ctrl    = require('../controllers/edificiosController');
const { verificarToken, soloAdmin } = require('../middleware/authMiddleware');

router.get('/',        verificarToken, ctrl.listar);
router.get('/:id',     verificarToken, ctrl.obtener);
router.post('/',       verificarToken, soloAdmin, ctrl.crear);
router.put('/:id',     verificarToken, soloAdmin, ctrl.actualizar);

module.exports = router;
