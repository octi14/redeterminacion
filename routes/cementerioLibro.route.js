const express = require('express');
const router = express.Router();

const RbacService = require('../services/rbac.service');
const { PERMISSIONS } = require('../config/permissions');
const Controller = require('../controllers/cementerioLibro.controller');

const puedeLeer = RbacService.requirePermission(PERMISSIONS.CEMENTERIO_LIBRO_READ);
const puedeEscribir = RbacService.requirePermission(PERMISSIONS.CEMENTERIO_LIBRO_WRITE);
const puedeEditarObitos = RbacService.requirePermission(PERMISSIONS.CEMENTERIO_LIBRO_OBITOS_EDIT);
const puedeAjustarEspacios =RbacService.requirePermission(PERMISSIONS.CEMENTERIO_LIBRO_ESPACIOS);

router.get('/obitos', puedeLeer, Controller.listarObitos);
router.get('/obitos/siguiente-numero-orden', puedeLeer, Controller.siguienteNumeroOrden);
router.get('/obitos/:id', puedeLeer, Controller.obtenerObito);
router.put('/obitos/:id', puedeEditarObitos, Controller.actualizarObito);

// Fallecidos declarados por las funerarias que todavía no están en el libro.
router.get('/declaraciones', puedeEscribir, Controller.buscarDeclaraciones);

router.get('/movimientos', puedeLeer, Controller.listarMovimientos);
router.post('/movimientos', puedeEscribir, Controller.registrarMovimiento);

// Es POST porque numera el movimiento la primera vez que se emite.
router.post('/constancias', puedeLeer, Controller.emitirConstancias);

router.get('/espacios', puedeLeer, Controller.obtenerEspacios);
router.get('/espacios/ajustes', puedeLeer, Controller.listarAjustesEspacios);
router.post('/espacios/ajustes', puedeAjustarEspacios, Controller.ajustarEspacios);

module.exports = router;
