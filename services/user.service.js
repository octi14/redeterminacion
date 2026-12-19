const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const config = require("../config");
const RbacService = require("./rbac.service");
let User = require("../models/user.model");

exports.getAll = async function () {
  return User.find().select('-password').populate('funerariaId')
}

exports.authenticate = async function ({ username, password }) {
  // Mismo mensaje para usuario inexistente y contraseña incorrecta: no se revela
  // qué usuarios existen.
  const CREDENCIALES_INVALIDAS = "Usuario o contraseña incorrectos";
  if (typeof username !== "string" || typeof password !== "string" || !username || !password) {
    throw new Error(CREDENCIALES_INVALIDAS);
  }
  const user = await User.findOne({ username });
  if (!user) {
    throw new Error(CREDENCIALES_INVALIDAS);
  }
  if (user && bcrypt.compareSync(password, user.password)) {
    const token = jwt.sign({ sub: user.id }, config.TOKEN_SECRET, {
      expiresIn: config.TOKEN_TIMEOUT,
    });

    // borro la contraseña para no devolverla en la respuesta
    const responseUser = user.toJSON();
    delete responseUser.password;

    const access = await RbacService.resolveForUser(user);

    return {
      ...responseUser,
      roles: access.roles,
      permissions: access.permissions,
      accessSource: access.source,
      token,
    };
  } else {
    throw new Error(CREDENCIALES_INVALIDAS);
  }
};

exports.create = async function ({ username, password, admin }) {
  // validate
  if (await User.findOne({ username })) {
    throw "El usuario [" + username + "] ya existe";
  }
  if (!password) {
    throw "La contraseña es requerida";
  }

  const user = await User.create({
    username,
    password: bcrypt.hashSync(password),
    admin,
  });

  // borro la contraseña para no devolverla en la respuesta
  const responseUser = user.toJSON();
  delete responseUser.password;

  return responseUser;
};

exports.getById = async function (id) {
  return User.findById(id, { password: false });
};

exports.getMe = async function (req) {
  const { user, access } = await RbacService.getCurrentUserContext(req);
  const responseUser = user.toJSON();
  delete responseUser.password;

  return {
    ...responseUser,
    roles: access.roles,
    permissions: access.permissions,
    accessSource: access.source,
  };
};

exports.changePassword = async function(userId, oldPassword, newPassword) {
  try {
    const user = await User.findById(userId);

    if (!user) {
      throw new Error('Usuario no encontrado');
    }

    if (typeof oldPassword !== 'string' || !bcrypt.compareSync(oldPassword, user.password)) {
      throw new Error('La contraseña actual no es correcta');
    }

    if (typeof newPassword !== 'string' || !newPassword.trim()) {
      throw new Error('La nueva contraseña no puede estar vacía');
    }

    user.password = bcrypt.hashSync(newPassword);
    await user.save();

    return true; // Retorna true si el cambio de contraseña fue exitoso
  } catch (error) {
    throw error; // Propaga el error si ocurre algún problema durante el cambio de contraseña
  }
};

exports.update = async function ({ id, username }) {
  return User.findByIdAndUpdate(
    id,
    { username },
    {
      returnDocument: "after",
    }
  );
};

exports.checkTokenValidity = async function(token) {
  try {
    const decodedToken = jwt.verify(token, config.TOKEN_SECRET);
    return !decodedToken.exp || Date.now() <= decodedToken.exp * 1000;
  } catch (error) {
    return false;
  }
}
