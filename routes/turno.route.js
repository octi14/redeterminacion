const express = require("express");
const router = express.Router();

const TurnoController = require("../controllers/turno.controller");
const RbacService = require("../services/rbac.service");
// const turnoValidator = require("../validators/turno.validator");

// "/turnos" endpoints
router.get("/", RbacService.requirePermission("turnos.read"), TurnoController.getAll);
router.post("/", TurnoController.add);
router.get("/ocupados", TurnoController.getOcupados);
router.get("/:id", RbacService.requirePermission("turnos.read"), TurnoController.getById);
// Devuelve nombre, DNI y domicilio del turno: solo para pantallas internas.
// Las pantallas públicas (pedir turno, consulta de trámite) no lo usan.
router.get(
  "/nroTramite/:nroTramite",
  RbacService.requireAnyPermission(["turnos.read", "turnos.update", "habilitaciones.read"]),
  TurnoController.getByNroTramite
);
router.put("/:id", RbacService.requirePermission("turnos.update"), TurnoController.update);
router.delete("/:id", RbacService.requirePermission("turnos.update"), TurnoController.delete);

module.exports = router;
