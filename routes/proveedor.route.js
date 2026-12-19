const express = require("express");
const router = express.Router();

const ProveedorController = require("../controllers/proveedor.controller");
const RbacService = require("../services/rbac.service");

// Proveedores de combustible: los lee quien trabaja con ordenes o vales.
const puedeLeer = RbacService.requireAnyPermission([
  "compras.ordenes.read",
  "compras.ordenes.update",
  "compras.vales.read",
  "compras.vales.update",
  "compras.dashboard",
]);

router.get("/", puedeLeer, ProveedorController.getAll);
module.exports = router;
