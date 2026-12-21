const MovimientoCementerio = require('../models/movimientoCementerio.model');
const AjusteEspacios = require('../models/ajusteEspaciosCementerio.model');
const User = require('../models/user.model');
const { TIPOS_UBICACION, ESPACIOS_INICIALES, MAX_ESPACIOS_POR_TIPO } = require('../config/cementerioLibro');
const { fail, texto } = require('./cementerioLibro.helpers');

async function nombresDeUsuarios(ids) {
  const unicos = [...new Set(ids.filter(Boolean).map(String))];
  if (!unicos.length) return new Map();
  const usuarios = await User.find({ _id: { $in: unicos } }).select('username').lean();
  return new Map(usuarios.map((item) => [String(item._id), item.username]));
}

// Espacios disponibles por tipo = valor base + espacios devueltos - espacios ocupados por los
// movimientos registrados desde la base. La base es el último ajuste manual del tipo o, si nunca
// se ajustó, el valor inicial hardcodeado.
exports.getEspacios = async function () {
  const ultimos = await AjusteEspacios.aggregate([
    { $sort: { createdAt: -1 } },
    { $group: { _id: '$tipo', ajuste: { $first: '$$ROOT' } } },
  ]);
  const ajustePorTipo = new Map(ultimos.map((item) => [item._id, item.ajuste]));
  const usuarios = await nombresDeUsuarios(ultimos.map((item) => item.ajuste.registradoPorUsuarioId));

  return Promise.all(TIPOS_UBICACION.map(async (tipo) => {
    const ajuste = ajustePorTipo.get(tipo);
    const base = ajuste ? ajuste.disponibles : ESPACIOS_INICIALES[tipo];
    const desde = ajuste ? ajuste.createdAt : new Date(0);

    const [acumulado] = await MovimientoCementerio.aggregate([
      { $match: { createdAt: { $gt: desde }, 'efectoEspacios.tipo': tipo } },
      { $unwind: '$efectoEspacios' },
      { $match: { 'efectoEspacios.tipo': tipo } },
      {
        $group: {
          _id: null,
          ocupados: { $sum: { $cond: [{ $lt: ['$efectoEspacios.delta', 0] }, { $abs: '$efectoEspacios.delta' }, 0] } },
          devueltos: { $sum: { $cond: [{ $gt: ['$efectoEspacios.delta', 0] }, '$efectoEspacios.delta', 0] } },
        },
      },
    ]);
    const ocupados = acumulado ? acumulado.ocupados : 0;
    const devueltos = acumulado ? acumulado.devueltos : 0;

    return {
      tipo,
      inicial: ESPACIOS_INICIALES[tipo],
      base,
      ocupadosDesdeBase: ocupados,
      devueltosDesdeBase: devueltos,
      disponibles: base - ocupados + devueltos,
      ultimoAjuste: ajuste
        ? {
          fecha: ajuste.createdAt,
          disponibles: ajuste.disponibles,
          disponiblesAnterior: ajuste.disponiblesAnterior,
          motivo: ajuste.motivo,
          registradoPor: usuarios.get(String(ajuste.registradoPorUsuarioId)) || null,
        }
        : null,
    };
  }));
};

// Fija la cantidad de espacios disponibles de uno o más tipos. A partir de este momento los
// movimientos suman y restan sobre el valor nuevo; el ajuste queda registrado con su motivo.
exports.ajustarEspacios = async function ({ ajustes, motivo } = {}, usuario) {
  const motivoLimpio = texto(motivo, 500);
  if (!motivoLimpio || motivoLimpio.length < 5) {
    throw fail(400, 'Indicá el motivo del ajuste (al menos 5 caracteres).');
  }
  if (!Array.isArray(ajustes) || !ajustes.length) throw fail(400, 'No hay ajustes para aplicar.');

  const vistos = new Set();
  const pedidos = ajustes.map((item) => {
    const tipo = item && texto(item.tipo, 30);
    if (!tipo || !TIPOS_UBICACION.includes(tipo)) throw fail(400, `Tipo de espacio inválido: ${tipo || ''}.`);
    if (vistos.has(tipo)) throw fail(400, `El tipo ${tipo} está repetido en los ajustes.`);
    vistos.add(tipo);
    const disponibles = Number(item.disponibles);
    if (item.disponibles === '' || item.disponibles === null || !Number.isInteger(disponibles) || disponibles < 0) {
      throw fail(400, `La cantidad de espacios de ${tipo} debe ser un número entero mayor o igual a 0.`);
    }
    if (disponibles > MAX_ESPACIOS_POR_TIPO) {
      throw fail(400, `La cantidad de espacios de ${tipo} no puede superar ${MAX_ESPACIOS_POR_TIPO}.`);
    }
    return { tipo, disponibles };
  });

  const actuales = new Map((await exports.getEspacios()).map((item) => [item.tipo, item.disponibles]));
  const cambios = pedidos.filter((item) => item.disponibles !== actuales.get(item.tipo));
  if (!cambios.length) {
    throw fail(400, 'Los valores indicados son iguales a los actuales; no hay nada para ajustar.');
  }

  await AjusteEspacios.insertMany(cambios.map((item) => ({
    ...item,
    disponiblesAnterior: actuales.get(item.tipo),
    motivo: motivoLimpio,
    registradoPorUsuarioId: usuario._id,
  })));

  return { ajustados: cambios.length, espacios: await exports.getEspacios() };
};

exports.listarAjustes = async function (query = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const filtro = TIPOS_UBICACION.includes(query.tipo) ? { tipo: query.tipo } : {};

  const [ajustes, total] = await Promise.all([
    AjusteEspacios.find(filtro).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    AjusteEspacios.countDocuments(filtro),
  ]);
  const usuarios = await nombresDeUsuarios(ajustes.map((item) => item.registradoPorUsuarioId));

  return {
    data: ajustes.map((item) => ({
      _id: item._id,
      tipo: item.tipo,
      disponibles: item.disponibles,
      disponiblesAnterior: item.disponiblesAnterior,
      motivo: item.motivo,
      fecha: item.createdAt,
      registradoPor: usuarios.get(String(item.registradoPorUsuarioId)) || null,
    })),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
};
