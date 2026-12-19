const express = require("express");
const router = express.Router();
// const paginationMiddleware = require("express-pagination-middleware");

const RedeterminacionController = require("../controllers/redeterminacion.controller");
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

// Las redeterminaciones son parte de una obra: mismos permisos que /obras.
const puedeLeer = RbacService.requirePermission("hacienda.obras.read");
const puedeEscribir = RbacService.requirePermission("hacienda.obras.update");

router.get("/", puedeLeer, RedeterminacionController.getAll);
router.post("/", puedeEscribir, RedeterminacionController.add);
router.put("/:id", puedeEscribir, RedeterminacionController.update);
router.delete("/:name", puedeEscribir, RedeterminacionController.delete);
router.get("/:id", puedeLeer, RedeterminacionController.getById);
router.post("/search", puedeLeer, RedeterminacionController.search);
router.post("/searchByObra", puedeLeer, RedeterminacionController.searchByObra);
module.exports = router;
