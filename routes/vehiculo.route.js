const express = require("express");
const router = express.Router();

const VehiculoController = require("../controllers/vehiculo.controller");
const RbacService = require("../services/rbac.service");

// Leer vehiculos: quien los administra o quien puede ver vales (los vales los referencian).
const lecturaVehiculos = RbacService.requireAnyPermission(["compras.vehiculos.manage", "compras.vales.read"]);

router.get("/", lecturaVehiculos, VehiculoController.getAll);
router.post("/", RbacService.requirePermission("compras.vehiculos.manage"), VehiculoController.add);
router.put("/:id", RbacService.requirePermission("compras.vehiculos.manage"), VehiculoController.update);
router.delete("/:id", RbacService.requirePermission("compras.vehiculos.manage"), VehiculoController.delete);
router.get("/dominio/:dominio", lecturaVehiculos, VehiculoController.getByDominio);
router.get("/:id", lecturaVehiculos, VehiculoController.getById);
router.post("/search", lecturaVehiculos, VehiculoController.search);

module.exports = router;
