const Funeraria = require('../models/funeraria.model');
const User = require('../models/user.model');
const AuthService = require('../services/cementerioAuth.service');
const FunerariaService = require('../services/cementerioFuneraria.service');

const sendError = (res, error) => {
  if (error.code === 11000) return res.status(409).json({ message: 'Ya hay una funeraria registrada con ese CUIT.' });
  if (error.name === 'ValidationError') {
    return res.status(400).json({ message: Object.values(error.errors).map((item) => item.message).join(' ') });
  }
  return res.status(error.status || 400).json({ message: error.message });
};

exports.getAll = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requirePermission(user, 'cementerio.admin');
    return res.status(200).json({ data: await Funeraria.find().sort({ nombre: 1 }) });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.create = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requirePermission(user, 'cementerio.admin');
    const funeraria = await Funeraria.create(FunerariaService.datosAdministrables(req.body.funeraria || req.body));
    return res.status(201).json({ data: funeraria });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.update = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requirePermission(user, 'cementerio.admin');
    const datos = FunerariaService.datosAdministrables(req.body.funeraria || req.body);
    const funeraria = await Funeraria.findByIdAndUpdate(req.params.id, datos, { new: true, runValidators: true });
    if (!funeraria) return res.status(404).json({ message: 'Funeraria no encontrada.' });
    return res.status(200).json({ data: funeraria });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.listUsers = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requirePermission(user, 'cementerio.admin');
    const users = await User.find().select('_id username admin funerariaId').sort({ username: 1 });
    return res.status(200).json({ data: users });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.associateUser = async function (req, res) {
  try {
    const currentUser = await AuthService.getUser(req);
    AuthService.requirePermission(currentUser, 'cementerio.admin');
    const funeraria = await Funeraria.findById(req.params.id);
    if (!funeraria) return res.status(404).json({ message: 'Funeraria no encontrada.' });
    const user = await User.findById(req.params.userId).select('-password');
    if (!user) return res.status(404).json({ message: 'Usuario no encontrado.' });
    
    user.funerariaId = funeraria._id;
    await user.save();
    return res.status(200).json({ data: user });
  } catch (error) {
    return sendError(res, error);
  }
};

// La funeraria del usuario logueado: ver y completar sus propios datos de contacto.
function funerariaDelUsuario(user) {
  if (!user.funerariaId) {
    throw Object.assign(new Error('El usuario no tiene una funeraria asociada.'), { status: 400 });
  }
  return user.funerariaId;
}

exports.getMine = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requireAnyPermission(user, ['cementerio.read', 'cementerio.update']);
    const funeraria = await FunerariaService.obtener(funerariaDelUsuario(user));
    return res.status(200).json({ data: FunerariaService.presentar(funeraria) });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.updateMine = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requirePermission(user, 'cementerio.update');
    const funeraria = await FunerariaService.actualizarContacto(funerariaDelUsuario(user), req.body.funeraria || req.body);
    return res.status(200).json({ data: FunerariaService.presentar(funeraria) });
  } catch (error) {
    return sendError(res, error);
  }
};
