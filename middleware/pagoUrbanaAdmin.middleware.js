const fs = require("fs");
const RbacService = require("../services/rbac.service");

function cleanupArchivoTemporal(req) {
  const filePath = req.archivoTemporal && req.archivoTemporal.path;
  if (!filePath) return;
  fs.promises.unlink(filePath).catch(() => {});
  req.archivoTemporal = null;
}

// Administracion de boletas urbanas y pago online: exige el permiso boletas.manage.
// No se reemplaza por RbacService.requirePermission porque, al rechazar, hay que
// borrar el XLSX temporal que xlsxTemporal ya dejo en disco.
module.exports = async function requirePagoUrbanaAdmin(req, res, next) {
  const fail = (status, body) => {
    cleanupArchivoTemporal(req);
    return res.status(status).json(body);
  };

  try {
    const { user, access } = await RbacService.getCurrentUserContext(req);
    if (!RbacService.can(access.permissions, "boletas.manage")) {
      return fail(403, {
        message: "Esta operación requiere permisos de boletas.",
        permission: "boletas.manage",
      });
    }

    req.currentUser = user;
    req.access = access;
    req.authenticatedUser = user;
    return next();
  } catch (error) {
    if (error.status) return fail(error.status, { message: error.message });
    return fail(500, { message: "No se pudieron verificar los permisos." });
  }
};
