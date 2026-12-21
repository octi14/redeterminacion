const User = require("../models/user.model");
const RbacRole = require("../models/rbacRole.model");
const UserRole = require("../models/userRole.model");
const { PERMISSIONS, LEGACY_ROLE_PERMISSIONS, IMPLIED_PERMISSIONS } = require("../config/permissions");

const LEGACY_COLLECTIONS = {
  roles: "experimental_roles",
  userRoles: "experimental_user_roles",
};

async function collectionExists(name) {
  const collections = await RbacRole.db.db.listCollections({ name }, { nameOnly: true }).toArray();
  return collections.length > 0;
}

/**
 * Copia una sola vez los datos de las colecciones anteriores a las definitivas.
 * Es idempotente y conserva las colecciones de origen como respaldo.
 */
exports.migrateLegacyCollections = async function () {
  if (await collectionExists(LEGACY_COLLECTIONS.roles)) {
    const roles = await RbacRole.db.db.collection(LEGACY_COLLECTIONS.roles).find({}).toArray();
    if (roles.length) {
      await RbacRole.bulkWrite(roles.map(({ _id, updatedAt, ...role }) => ({
        updateOne: {
          filter: { key: role.key },
          update: { $setOnInsert: role },
          upsert: true,
        },
      })));
    }
  }

  if (await collectionExists(LEGACY_COLLECTIONS.userRoles)) {
    const assignments = await UserRole.db.db.collection(LEGACY_COLLECTIONS.userRoles).find({}).toArray();
    if (assignments.length) {
      await UserRole.bulkWrite(assignments.map(({ _id, updatedAt, ...assignment }) => ({
        updateOne: {
          filter: { userId: assignment.userId, roleKey: assignment.roleKey },
          update: { $setOnInsert: assignment },
          upsert: true,
        },
      })));
    }
  }
};

function unique(values) {
  return Array.from(new Set(values.filter(Boolean)));
}

function legacyPermissionsFor(admin) {
  return LEGACY_ROLE_PERMISSIONS[admin] || [];
}

// Agrega los permisos incluidos por otros (por ejemplo boletas.admin incluye boletas.manage).
function withImplied(permissions) {
  const implied = permissions.flatMap((permission) => IMPLIED_PERMISSIONS[permission] || []);
  return unique([...permissions, ...implied]);
}

function can(permissions, permission) {
  return permissions.includes("*") || permissions.includes(permission);
}

exports.resolveForUser = async function (user) {
  if (!user) {
    return {
      roles: [],
      permissions: [],
      source: "none",
    };
  }

  const assignments = await UserRole
    .find({ userId: user._id, active: true })
    .lean();
  const roleKeys = assignments.map((assignment) => assignment.roleKey);
  const assignedRoles = roleKeys.length
    ? await RbacRole.find({ key: { $in: roleKeys }, active: true }).lean()
    : [];

  const permissions = assignedRoles.flatMap((role) => role.permissions || []);
  const legacyPermissions = legacyPermissionsFor(user.admin);

  return {
    roles: assignedRoles.map((role) => ({
      key: role.key,
      name: role.name,
      description: role.description,
      permissions: role.permissions,
    })),
    roleKeys: assignedRoles.map((role) => role.key),
    permissions: withImplied(unique([...legacyPermissions, ...permissions])),
    legacyAdmin: user.admin,
    source: assignedRoles.length ? "rbac+legacy" : "legacy",
  };
};

exports.getCurrentUserContext = async function (req) {
  // express-jwt 8 deja el payload del token en req.auth.
  const userId = req.auth && req.auth.sub;
  if (!userId) {
    const error = new Error("Autenticacion requerida.");
    error.status = 401;
    throw error;
  }

  const user = await User.findById(userId).select("-password");
  if (!user) {
    const error = new Error("Usuario no encontrado.");
    error.status = 401;
    throw error;
  }

  const access = await exports.resolveForUser(user);
  return { user, access };
};

exports.requirePermission = function (permission) {
  return async function (req, res, next) {
    try {
      const context = await exports.getCurrentUserContext(req);
      req.currentUser = context.user;
      req.access = context.access;

      if (!can(context.access.permissions, permission)) {
        return res.status(403).json({
          message: "No tiene permisos para realizar esta accion.",
          permission,
        });
      }

      return next();
    } catch (error) {
      return res.status(error.status || 500).json({ message: error.message });
    }
  };
};

exports.requireAnyPermission = function (permissions) {
  return async function (req, res, next) {
    try {
      const context = await exports.getCurrentUserContext(req);
      req.currentUser = context.user;
      req.access = context.access;

      if (!permissions.some((permission) => can(context.access.permissions, permission))) {
        return res.status(403).json({
          message: "No tiene permisos para realizar esta accion.",
          permissions,
        });
      }

      return next();
    } catch (error) {
      return res.status(error.status || 500).json({ message: error.message });
    }
  };
};

exports.can = can;

/**
 * Para endpoints publicos que amplian lo que ve un usuario con permiso:
 * devuelve false (sin cortar la request) si no hay sesion o no alcanza el permiso.
 */
exports.requestHasPermission = async function (req, permission) {
  if (!req.auth || !req.auth.sub) return false;
  try {
    const { access } = await exports.getCurrentUserContext(req);
    return can(access.permissions, permission);
  } catch (error) {
    if (error.status === 401) return false;
    throw error;
  }
};

exports.listRoles = async function () {
  return RbacRole.find().sort({ key: 1 }).lean();
};

exports.listUsersWithAccess = async function () {
  const users = await User.find().select("-password").sort({ username: 1 }).lean();
  return Promise.all(users.map(async (user) => {
    const access = await exports.resolveForUser(user);
    return {
      id: user._id,
      username: user.username,
      admin: user.admin,
      roles: access.roles,
      permissions: access.permissions,
      accessSource: access.source,
      funerariaId: user.funerariaId,
    };
  }));
};

function roleError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function normalizeRoleKey(key) {
  return String(key === undefined || key === null ? "" : key).trim().toLowerCase();
}

// Nombre obligatorio, al menos un permiso y solo permisos del catalogo.
// Los permisos que el rol ya tenia guardados se aceptan aunque no esten en el catalogo
// (por ejemplo el comodin "*" del rol admin), para no impedir que se lo edite.
function validateRoleData({ name, permissions }, storedPermissions = []) {
  const cleanName = String(name === undefined || name === null ? "" : name).trim();
  if (!cleanName) {
    throw roleError("El rol tiene que tener un nombre.");
  }
  if (!Array.isArray(permissions)) {
    throw roleError("Los permisos del rol tienen que ser una lista.");
  }
  const cleanPermissions = unique(permissions.map((permission) => String(permission || "").trim()));
  if (!cleanPermissions.length) {
    throw roleError("El rol tiene que tener al menos un permiso.");
  }
  const known = new Set([...Object.values(PERMISSIONS), ...storedPermissions]);
  const unknown = cleanPermissions.filter((permission) => !known.has(permission));
  if (unknown.length) {
    throw roleError(`Permisos que no existen: ${unknown.join(", ")}.`);
  }
  return { name: cleanName, permissions: cleanPermissions };
}

// Alta: nunca pisa un rol que ya existe (activo o inactivo).
exports.createRole = async function ({ key, name, description = "", permissions = [], active = true }) {
  const cleanKey = normalizeRoleKey(key);
  if (!/^[a-z0-9_]+$/.test(cleanKey)) {
    throw roleError("La clave del rol solo puede tener letras minusculas, numeros y guion bajo.");
  }
  const existing = await RbacRole.findOne({ key: cleanKey }).lean();
  if (existing) {
    throw roleError(
      `Ya existe un rol con la clave "${cleanKey}"${existing.active ? "" : " (esta inactivo)"}. Para modificarlo, elegilo en "Editar rol existente".`,
      409
    );
  }
  const data = validateRoleData({ name, permissions });
  const role = await RbacRole.create({
    key: cleanKey,
    name: data.name,
    description: String(description || ""),
    permissions: data.permissions,
    active: active !== false,
  });
  return role.toObject();
};

// Edicion: el rol tiene que existir; si no se manda "active" conserva el estado que tenia.
exports.updateRole = async function ({ key, name, description, permissions, active }) {
  const cleanKey = normalizeRoleKey(key);
  const existing = await RbacRole.findOne({ key: cleanKey });
  if (!existing) {
    throw roleError(`No existe un rol con la clave "${cleanKey}".`, 404);
  }
  const data = validateRoleData({ name, permissions }, existing.permissions || []);
  existing.name = data.name;
  existing.permissions = data.permissions;
  if (description !== undefined) existing.description = String(description || "");
  if (typeof active === "boolean") existing.active = active;
  await existing.save();
  return existing.toObject();
};

exports.assignRole = async function ({ userId, roleKey, assignedBy }) {
  const key = String(roleKey).trim().toLowerCase();
  const role = await RbacRole.findOne({ key, active: true });
  if (!role) {
    const error = new Error("El rol no existe o no esta activo.");
    error.status = 404;
    throw error;
  }

  return UserRole.findOneAndUpdate(
    { userId, roleKey: key },
    {
      userId,
      roleKey: key,
      active: true,
      assignedBy,
    },
    { new: true, upsert: true, runValidators: true }
  ).lean();
};

exports.removeRole = async function ({ userId, roleKey }) {
  return UserRole.findOneAndUpdate(
    { userId, roleKey: String(roleKey).trim().toLowerCase() },
    { active: false },
    { new: true }
  ).lean();
};
