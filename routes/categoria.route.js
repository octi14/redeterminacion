const express = require("express");
const router = express.Router();
// const paginationMiddleware = require("express-pagination-middleware");

const CategoriaController = require("../controllers/categoria.controller");
const RbacService = require("../services/rbac.service");
// const {
//   userValidationMiddleware: UserValidator,
// } = require("../validators/middleware");
// const FilePagination = paginationMiddleware({
//   sort: {
//     validKeys: ["createdAt", "name"],
//     default: "-createdAt",
//   },
// });

// Las categorias se usan en obras e indices: las lee quien lee cualquiera de los dos.
const puedeLeer = RbacService.requireAnyPermission(["hacienda.obras.read", "hacienda.indices.read"]);
const puedeEscribir = RbacService.requireAnyPermission(["hacienda.obras.update", "hacienda.indices.update"]);

router.get("/", puedeLeer, CategoriaController.getAll);
router.post("/", puedeEscribir, CategoriaController.add);
router.put("/:id", puedeEscribir, CategoriaController.update);
router.delete("/:id", puedeEscribir, CategoriaController.delete);
router.get("/:id", puedeLeer, CategoriaController.getById);
// router.post("/search", CertificadoController.search);
module.exports = router;
