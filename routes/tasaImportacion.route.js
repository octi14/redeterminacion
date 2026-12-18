const express = require("express");
const Controller = require("../controllers/tasaImportacion.controller");
const RbacService = require("../services/rbac.service");
const xlsxTemporal = require("../middleware/xlsxTemporal.middleware");

const router = express.Router();

// boletas.manage alcanza para la gestion diaria; las acciones marcadas con requireAdmin
// exigen ademas boletas.admin (en master eran solo de admin/master).
const requireAdmin = RbacService.requirePermission("boletas.admin");

router.use(RbacService.requirePermission("boletas.manage"));
router.get("/tipos", Controller.listarTipos);
router.get("/", Controller.listar);
router.get("/periodos", Controller.listarPeriodos);
router.put("/periodos/:importacionId/estado", requireAdmin, Controller.cambiarEstadoPeriodo);
router.get("/configuracion", Controller.obtenerConfiguracion);
router.put("/configuracion", requireAdmin, Controller.actualizarConfiguracion);
router.get("/:id/progreso", Controller.progreso);
router.get("/:id", Controller.obtener);
router.get("/:id/reporte", Controller.reporte);
router.get("/:id/original", requireAdmin, Controller.archivoOriginal);
router.put("/:id/deshabilitar", requireAdmin, Controller.deshabilitar);
router.post("/analizar", xlsxTemporal, Controller.analizar);
router.post("/:id/publicar", xlsxTemporal, Controller.publicar);

module.exports = router;
