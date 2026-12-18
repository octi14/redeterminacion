const express = require('express');
const router = express.Router();

const correoController = require('../controllers/correo.controller');
const RbacService = require('../services/rbac.service');

// Envio manual de un correo (boton "Enviar prueba" de configuraciones generales).
// Los correos automaticos salen desde el backend (notificaciones.service), no por esta ruta.
router.post('/mailer', RbacService.requirePermission('system.config.admin'), correoController.enviarCorreo);
router.get('/mailer/templates', RbacService.requirePermission('system.config.admin'), correoController.listarPlantillas);
router.put('/mailer/templates/:key', RbacService.requirePermission('system.config.admin'), correoController.actualizarPlantilla);
router.post('/mailer/templates/:key/preview', RbacService.requirePermission('system.config.admin'), correoController.previsualizarPlantilla);

module.exports = router;
