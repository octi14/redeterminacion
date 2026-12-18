const fs = require("fs");
const RbacService = require("../services/rbac.service");

function cleanupArchivoTemporal(req) {
  const filePath = req.archivoTemporal && req.archivoTemporal.path;
  if (!filePath) return;
  fs.promises.unlink(filePath).catch(() => {});
  req.archivoTemporal = null;
}

// Administracion de boletas urbanas y pago online. No se reemplaza por
// RbacService.requirePermission porque, al rechazar, hay que borrar el XLSX temporal
// que xlsxTemporal ya dejo en disco.
const crear = (permission) => async function requirePagoUrbanaAdmin(req, res, next) {
  const fail = (status, body) => {
    cleanupArchivoTemporal(req);
    return res.status(status).json(body);
  };

  try {
    const { user, access } = await RbacService.getCurrentUserContext(req);
    if (!RbacService.can(access.permissions, permission)) {
      return fail(403, {
        message: "Esta operación requiere permisos de boletas.",
        permission,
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

// Gestion diaria: boletas.manage. Periodos y archivo original: boletas.admin.
module.exports = crear("boletas.manage");
module.exports.admin = crear("boletas.admin");
