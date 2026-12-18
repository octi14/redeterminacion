const Service = require('../services/cementerioLibro.service');
const Espacios = require('../services/cementerioEspacios.service');
const Declaraciones = require('../services/cementerioDeclaraciones.service');

function responderError(res, error) {
  if (error && error.name === 'ValidationError') {
    return res.status(400).json({ message: error.message });
  }
  const status = error && error.status ? error.status : 500;
  const body = { message: status === 500 ? 'No se pudo completar la operación.' : error.message };
  if (error.code && typeof error.code === 'string') body.code = error.code;
  if (error.candidatos) body.candidatos = error.candidatos;
  if (status === 500) console.error('[cementerioLibro]', error);
  return res.status(status).json(body);
}

exports.listarObitos = async function (req, res) {
  try {
    return res.status(200).json(await Service.listarObitos(req.query));
  } catch (error) {
    return responderError(res, error);
  }
};

exports.siguienteNumeroOrden = async function (req, res) {
  try {
    return res.status(200).json({ data: { numeroOrden: await Service.siguienteNumeroOrden() } });
  } catch (error) {
    return responderError(res, error);
  }
};

exports.obtenerObito = async function (req, res) {
  try {
    return res.status(200).json({ data: await Service.obtenerObito(req.params.id) });
  } catch (error) {
    return responderError(res, error);
  }
};

exports.actualizarObito = async function (req, res) {
  try {
    const data = await Service.actualizarObito(req.params.id, req.body, req.currentUser);
    return res.status(200).json({ message: 'Óbito actualizado.', data });
  } catch (error) {
    return responderError(res, error);
  }
};

exports.emitirConstancias = async function (req, res) {
  try {
    const data = await Service.emitirConstancias(req.body && req.body.ids, req.currentUser);
    return res.status(200).json({ data });
  } catch (error) {
    return responderError(res, error);
  }
};

exports.buscarDeclaraciones = async function (req, res) {
  try {
    return res.status(200).json({ data: await Declaraciones.buscarDisponibles(req.query) });
  } catch (error) {
    return responderError(res, error);
  }
};

exports.listarMovimientos = async function (req, res) {
  try {
    return res.status(200).json(await Service.listarMovimientos(req.query));
  } catch (error) {
    return responderError(res, error);
  }
};

exports.registrarMovimiento = async function (req, res) {
  try {
    const resultado = await Service.registrarMovimiento(req.body, req.currentUser);
    return res.status(201).json({ message: 'Movimiento registrado.', data: resultado });
  } catch (error) {
    return responderError(res, error);
  }
};

exports.obtenerEspacios = async function (req, res) {
  try {
    return res.status(200).json({ data: await Espacios.getEspacios() });
  } catch (error) {
    return responderError(res, error);
  }
};

exports.listarAjustesEspacios = async function (req, res) {
  try {
    return res.status(200).json(await Espacios.listarAjustes(req.query));
  } catch (error) {
    return responderError(res, error);
  }
};

exports.ajustarEspacios = async function (req, res) {
  try {
    const resultado = await Espacios.ajustarEspacios(req.body, req.currentUser);
    return res.status(201).json({ message: 'Espacios actualizados.', data: resultado });
  } catch (error) {
    return responderError(res, error);
  }
};
