const express = require("express");
const router = express.Router();
// const paginationMiddleware = require("express-pagination-middleware");

const CertificadoController = require("../controllers/certificado.controller");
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

// Los certificados son parte de una obra: mismos permisos que /obras.
const puedeLeer = RbacService.requirePermission("hacienda.obras.read");
const puedeEscribir = RbacService.requirePermission("hacienda.obras.update");

router.get("/", puedeLeer, CertificadoController.getAll);
router.post("/", puedeEscribir, CertificadoController.add);
router.put("/:id", puedeEscribir, CertificadoController.update);
router.delete("/:name", puedeEscribir, CertificadoController.delete);
router.get("/:id", puedeLeer, CertificadoController.getById);
router.post("/search", puedeLeer, CertificadoController.search);
module.exports = router;
