const express = require("express");
const router = express.Router();
// const paginationMiddleware = require("express-pagination-middleware");

const HabilitacionController = require("../controllers/habilitacion.controller");

// endpoints
router.get("/", HabilitacionController.getAll);
router.post("/presign", HabilitacionController.presignDocumentos);
router.post(
  "/upload-proxy",
  express.raw({ type: '*/*', limit: '16mb' }),
  HabilitacionController.uploadProxy
);
router.post("/error-log", HabilitacionController.logError);
router.post("/", HabilitacionController.add);
router.put("/:id", HabilitacionController.update);
router.put("/lazy/:id", HabilitacionController.updateLazy);
// router.delete("/:id", ObraController.delete);
router.get("/:id", HabilitacionController.getById);
router.get("/documentos/:id", HabilitacionController.getDocumentosById);
router.get(
  "/documentos/:id/file/:nombreDocumento",
  HabilitacionController.downloadDocumentoByNombre
);
router.post("/documentos/delete/:id", HabilitacionController.deleteDocumentosById);
router.post("/nroTramite", HabilitacionController.getByNroTramite);
// router.post("/search", ObraController.search);
// router.post("/migrar/:id", HabilitacionController.migrarHabilitacion);
module.exports = router;
