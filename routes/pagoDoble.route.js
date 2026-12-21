const express = require("express");
const router = express.Router();

const PagoDobleController = require("../controllers/pagoDoble.controller");
const RbacService = require("../services/rbac.service");

// endpoints
router.get("/", RbacService.requirePermission("pagosDobles.read"), PagoDobleController.getAll);
router.post("/", PagoDobleController.add);
router.put("/:id", RbacService.requirePermission("pagosDobles.update"), PagoDobleController.update);
router.put("/lazy/:id", RbacService.requirePermission("pagosDobles.update"), PagoDobleController.updateLazy);
// Elimina el reclamo junto con sus archivos del bucket: solo el administrador del sitio (comodín).
router.delete("/:id", RbacService.requirePermission("*"), PagoDobleController.delete);
router.get("/:id", RbacService.requirePermission("pagosDobles.read"), PagoDobleController.getById);
router.get("/documentos/:id", RbacService.requirePermission("pagosDobles.read"), PagoDobleController.getDocumentosById);
// Borra del bucket los archivos del reclamo: solo el administrador del sitio (comodín).
router.post("/documentos/delete/:id", RbacService.requirePermission("*"), PagoDobleController.deleteDocumentosById);
// Devuelve datos personales del solicitante: solo para personal con lectura de pagos dobles.
router.post("/nroTramite", RbacService.requirePermission("pagosDobles.read"), PagoDobleController.getByNroTramite);
module.exports = router;
