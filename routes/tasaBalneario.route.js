const express = require("express");
const Controller = require("../controllers/tasaBalneario.controller");
const xlsxTemporal = require("../middleware/xlsxTemporal.middleware");

const router = express.Router();

router.get("/configuracion", Controller.configuracion);
router.put("/configuracion", Controller.actualizarConfiguracion);
router.get("/importaciones", Controller.listarImportaciones);
router.post("/importaciones/analizar", xlsxTemporal, Controller.analizar);
router.post("/importaciones/publicar", xlsxTemporal, Controller.publicar);
router.get("/:legajo", Controller.buscar);
router.post("/:legajo/pdf", Controller.descargar);

module.exports = router;
