const mongoose = require('mongoose');
const ObitoCementerio = require('../models/obitoCementerio.model');
const MovimientoCementerio = require('../models/movimientoCementerio.model');
const ContadorCementerio = require('../models/contadorCementerio.model');
const User = require('../models/user.model');
const {
  TIPOS_MOVIMIENTO,
  TIPOS_UBICACION,
  ESTADOS_OBITO,
  ORIGENES_OBITO,
  ESTADOS_CIVILES,
  UBICACION_CAMPOS,
  TIPOS_SIN_CONSTANCIA,
  ENTRADA_LIBRE_CAMPOS,
  TIPOS_DOCUMENTO_FALLECIDO,
  TIPOS_CON_MODIFICACION_ESPACIOS,
  MAX_MODIFICACION_ESPACIOS,
} = require('../config/cementerioLibro');

const { fail, texto, normalizar, escapeRegex, normalizarDocumento } = require('./cementerioLibro.helpers');
const Declaraciones = require('./cementerioDeclaraciones.service');

// ---------- Helpers ----------
function enteroPositivo(value, etiqueta) {
  const numero = Number(value);
  if (!Number.isInteger(numero) || numero < 1) {
    throw fail(400, `${etiqueta} inválido: debe ser un número entero mayor a 0.`);
  }
  return numero;
}

// Las fechas sin hora se guardan a las 12:00 de Argentina (15:00 UTC) para que el día
// no se corra al mostrarlas en cualquier zona horaria.
const diaArgentina = (valor) => valor.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

// `noFutura`: el día (en Argentina) no puede ser posterior a hoy.
function fecha(value, etiqueta, { noFutura = false } = {}) {
  if (value === undefined || value === null || value === '') {
    throw fail(400, `Falta ${etiqueta}.`);
  }
  let resultado;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [anio, mes, dia] = value.split('-').map(Number);
    resultado = new Date(Date.UTC(anio, mes - 1, dia, 15));
    if (resultado.getUTCMonth() !== mes - 1 || resultado.getUTCDate() !== dia) {
      throw fail(400, `La fecha indicada en ${etiqueta} no existe.`);
    }
  } else {
    resultado = new Date(value);
  }
  if (Number.isNaN(resultado.getTime())) {
    throw fail(400, `La fecha indicada en ${etiqueta} no es válida.`);
  }
  if (noFutura && diaArgentina(resultado) > diaArgentina(new Date())) {
    throw fail(400, `La fecha indicada en ${etiqueta} no puede ser posterior a hoy.`);
  }
  return resultado;
}

function ubicacion(input, { requerida = false, etiqueta = '' } = {}) {
  const sinDatos = !input || typeof input !== 'object';
  const campos = {};
  if (!sinDatos) {
    UBICACION_CAMPOS.forEach((campo) => {
      const valor = texto(input[campo], 60);
      if (valor) campos[campo] = valor;
    });
  }
  const tipo = sinDatos ? undefined : texto(input.tipo, 30);
  if (!tipo) {
    if (requerida) throw fail(400, `Indicá el tipo de ubicación${etiqueta ? ` ${etiqueta}` : ''}.`);
    if (Object.keys(campos).length) throw fail(400, 'Indicá el tipo de ubicación.');
    return undefined;
  }
  const tipoNormalizado = tipo.toLowerCase();
  if (!TIPOS_UBICACION.includes(tipoNormalizado)) {
    throw fail(400, `Tipo de ubicación inválido: ${tipo}.`);
  }
  return { tipo: tipoNormalizado, ...campos };
}

function datosObito(input, { exigirFechaFallecimiento }) {
  if (!input || typeof input !== 'object') {
    throw fail(400, 'Faltan los datos del óbito.');
  }
  const numeroOrden = enteroPositivo(input.numeroOrden, 'El Nº de orden');
  const foja = enteroPositivo(input.foja, 'La foja');

  const fallecidoIn = input.fallecido || {};
  const apellido = texto(fallecidoIn.apellido, 120);
  const nombre = texto(fallecidoIn.nombre, 120);
  if (!apellido || !nombre) {
    throw fail(400, 'El apellido y el nombre del fallecido son obligatorios.');
  }
  const estadoCivil = texto(fallecidoIn.estadoCivil, 30);
  if (estadoCivil && !ESTADOS_CIVILES.includes(estadoCivil)) {
    throw fail(400, 'Estado civil inválido.');
  }

  const tipoDocumento = texto(fallecidoIn.tipoDocumento, 30);
  if (tipoDocumento && !TIPOS_DOCUMENTO_FALLECIDO.includes(tipoDocumento)) {
    throw fail(400, 'Tipo de documento inválido.');
  }

  const fallecimientoIn = input.fallecimiento || {};
  const fechaFallecimiento = fallecimientoIn.fecha
    ? fecha(fallecimientoIn.fecha, 'la fecha de fallecimiento', { noFutura: true })
    : undefined;
  if (exigirFechaFallecimiento && !fechaFallecimiento) {
    throw fail(400, 'La fecha de fallecimiento es obligatoria.');
  }

  const familiarIn = input.familiarResponsable || {};

  return {
    numeroOrden,
    foja,
    libretaNumero: texto(input.libretaNumero, 40),
    fallecido: {
      apellido,
      nombre,
      tipoDocumento,
      numeroDocumento: texto(normalizarDocumento(fallecidoIn.numeroDocumento), 30),
      domicilio: texto(fallecidoIn.domicilio),
      nacionalidad: texto(fallecidoIn.nacionalidad, 60),
      edad: texto(fallecidoIn.edad, 30),
      estadoCivil,
    },
    fallecimiento: {
      fecha: fechaFallecimiento,
      causa: texto(fallecimientoIn.causa, 200),
      registroCivilActa: texto(fallecimientoIn.registroCivilActa, 60),
      facultativo: texto(fallecimientoIn.facultativo, 120),
    },
    familiarResponsable: {
      nombre: texto(familiarIn.nombre, 120),
      domicilio: texto(familiarIn.domicilio),
      telefono: texto(familiarIn.telefono, 40),
    },
    observaciones: texto(input.observaciones, 1000),
  };
}

// Una inhumación o un traslado hacia una sepultura ocupa un espacio de ese tipo;
// una exhumación o un traslado desde una sepultura lo devuelve.
// `origenDescontado`: false cuando la sepultura de origen nunca se descontó de los espacios (óbito cargado
// por relevamiento que sigue en la ubicación con la que se dio de alta); en ese caso dejarla no suma un lugar.
function efectoEspacios(tipo, desde, hacia, { origenDescontado = true } = {}) {
  const efecto = [];
  if (origenDescontado && desde && desde.tipo && (tipo === 'TRASLADO' || tipo === 'EXHUMACION')) efecto.push({ tipo: desde.tipo, delta: 1 });
  if (hacia && hacia.tipo && (tipo === 'INHUMACION' || tipo === 'TRASLADO')) efecto.push({ tipo: hacia.tipo, delta: -1 });
  return efecto;
}

// Espacios que quien carga una observación o una entrada libre suma (delta positivo) o resta (negativo).
function modificacionesEspacios(payload, tipo) {
  const lista = payload.modificacionesEspacios;
  if (lista === undefined || lista === null) return [];
  if (!Array.isArray(lista)) throw fail(400, 'Las modificaciones de espacios no son válidas.');
  if (lista.length && !TIPOS_CON_MODIFICACION_ESPACIOS.includes(tipo)) {
    throw fail(400, 'Solo las observaciones y las entradas libres pueden modificar los espacios a mano.');
  }
  const vistos = new Set();
  return lista.map((item) => {
    const tipoEspacio = item && texto(item.tipo, 30);
    if (!TIPOS_UBICACION.includes(tipoEspacio)) throw fail(400, 'Elegí el tipo de sepultura en cada modificación de espacios.');
    if (vistos.has(tipoEspacio)) throw fail(400, 'Hay un tipo de sepultura repetido en las modificaciones de espacios.');
    vistos.add(tipoEspacio);
    const { delta } = item;
    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > MAX_MODIFICACION_ESPACIOS) {
      throw fail(400, `La cantidad de cada modificación de espacios debe ser un número entero entre 1 y ${MAX_MODIFICACION_ESPACIOS}.`);
    }
    return { tipo: tipoEspacio, delta };
  });
}

function camposDeEstado({ estado, ubicacionActual, destinoExternoActual }) {
  const $set = { estado };
  const $unset = {};
  if (ubicacionActual) $set.ubicacionActual = ubicacionActual; else $unset.ubicacionActual = '';
  if (destinoExternoActual) $set.destinoExternoActual = destinoExternoActual; else $unset.destinoExternoActual = '';
  return { $set, $unset };
}

function resumenObito(obito) {
  return {
    id: obito._id,
    numeroOrden: obito.numeroOrden,
    foja: obito.foja,
    apellido: obito.fallecido && obito.fallecido.apellido,
    nombre: obito.fallecido && obito.fallecido.nombre,
    estado: obito.estado,
  };
}

// ---------- Duplicados ----------
async function verificarDuplicados(datos, { confirmarPosibleDuplicado }) {
  const existente = await ObitoCementerio.findOne({ numeroOrden: datos.numeroOrden })
    .select('numeroOrden foja fallecido')
    .lean();
  if (existente) {
    throw fail(
      409,
      `El Nº de orden ${datos.numeroOrden} ya está registrado (${existente.fallecido.apellido}, ${existente.fallecido.nombre}, foja ${existente.foja}).`,
      { code: 'NUMERO_ORDEN_DUPLICADO' },
    );
  }

  if (confirmarPosibleDuplicado) return;
  const apellidoNorm = normalizar(datos.fallecido.apellido);
  const primerNombre = normalizar(datos.fallecido.nombre).split(' ')[0];
  const coincidencias = [{
    apellidoNormalizado: apellidoNorm,
    busquedaNormalizada: new RegExp(`^${escapeRegex(`${apellidoNorm} ${primerNombre}`)}`),
  }];
  const { numeroDocumento } = datos.fallecido;
  if (numeroDocumento) coincidencias.push({ 'fallecido.numeroDocumento': numeroDocumento });
  const similares = await ObitoCementerio.find({ $or: coincidencias }).select('numeroOrden foja fallecido estado').limit(5).lean();

  if (similares.length) {
    throw fail(
      409,
      'Ya hay óbitos registrados con el mismo documento o con un apellido y nombre parecidos. Revisá que no sea el mismo antes de continuar.',
      { code: 'POSIBLE_DUPLICADO', candidatos: similares.map(resumenObito) },
    );
  }
}

// El documento va al final: la detección de duplicados compara desde el comienzo del texto.
function camposBusqueda({ apellido, nombre, numeroDocumento }) {
  return {
    apellidoNormalizado: normalizar(apellido),
    busquedaNormalizada: normalizar([apellido, nombre, numeroDocumento].filter(Boolean).join(' ')),
  };
}

async function crearObito(datos, extra, usuario) {
  try {
    return await ObitoCementerio.create({
      ...datos,
      ...extra,
      ...camposBusqueda(datos.fallecido),
      creadoPorUsuarioId: usuario && usuario._id,
    });
  } catch (error) {
    if (error && error.code === 11000) {
      if (error.keyPattern && error.keyPattern.declaracionId) {
        throw fail(409, 'La declaración elegida ya está vinculada a otro óbito del libro.');
      }
      throw fail(409, `El Nº de orden ${datos.numeroOrden} ya está registrado.`, { code: 'NUMERO_ORDEN_DUPLICADO' });
    }
    throw error;
  }
}

// ---------- Movimientos ----------
// Un traslado o una exhumación parten de la ubicación actual: no pueden ser anteriores al movimiento que la definió.
async function verificarOrdenDeFechas(obitoId, fechaMovimiento) {
  const ultimo = await MovimientoCementerio.findOne({ obitoId, tipo: { $ne: 'OBSERVACION' } })
    .sort({ fecha: -1 })
    .select('tipo fecha')
    .lean();
  if (!ultimo || diaArgentina(fechaMovimiento) >= diaArgentina(ultimo.fecha)) return;
  const nombre = { INHUMACION: 'a la inhumación', TRASLADO: 'al último traslado', EXHUMACION: 'a la exhumación' }[ultimo.tipo];
  const [anio, mes, dia] = diaArgentina(ultimo.fecha).split('-');
  throw fail(400, `La fecha no puede ser anterior ${nombre} (${dia}/${mes}/${anio}).`);
}

// La fecha de una entrada libre es texto. Si se reconoce como día/mes/año ordena y filtra por ella;
// si no, por el día en que se cargó.
function fechaDeTextoLibre(value) {
  const partes = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value || '');
  if (!partes) return new Date();
  const [, dia, mes, anio] = partes.map(Number);
  const resultado = new Date(Date.UTC(anio, mes - 1, dia, 15));
  return resultado.getUTCMonth() === mes - 1 && resultado.getUTCDate() === dia ? resultado : new Date();
}

// Guarda lo que se haya escrito, sin validar: no da de alta un óbito y solo mueve los espacios que se indiquen a mano.
async function registrarEntradaLibre(payload, modificaciones, usuario) {
  const entrada = payload.libre && typeof payload.libre === 'object' ? payload.libre : {};
  const libre = {};
  ENTRADA_LIBRE_CAMPOS.forEach((campo) => {
    const valor = texto(entrada[campo]);
    if (valor) libre[campo] = valor;
  });
  const observaciones = texto(payload.observaciones, 1000);
  if (!Object.keys(libre).length && !observaciones) {
    throw fail(400, 'Completá al menos un dato antes de guardar la entrada.');
  }
  const movimiento = await MovimientoCementerio.create({
    tipo: 'LIBRE',
    fecha: fechaDeTextoLibre(libre.fecha),
    libre,
    libreBusqueda: normalizar([...Object.values(libre), observaciones].filter(Boolean).join(' ')),
    observaciones,
    efectoEspacios: modificaciones,
    registradoPorUsuarioId: usuario._id,
  });
  return { obito: null, movimiento };
}

exports.registrarMovimiento = async function (payload = {}, usuario) {
  const tipo = (texto(payload.tipo, 20) || '').toUpperCase();
  if (!TIPOS_MOVIMIENTO.includes(tipo)) throw fail(400, 'Tipo de movimiento inválido.');
  const modificaciones = modificacionesEspacios(payload, tipo);
  if (tipo === 'LIBRE') return registrarEntradaLibre(payload, modificaciones, usuario);

  const observaciones = texto(payload.observaciones, 1000);
  const fechaMovimiento = tipo === 'OBSERVACION' && !payload.fecha
    ? new Date()
    : fecha(payload.fecha, 'la fecha del movimiento', { noFutura: true });
  const confirmarPosibleDuplicado = payload.confirmarPosibleDuplicado === true;

  // --- Inhumación: da de alta el óbito junto con su sepultura ---
  if (tipo === 'INHUMACION') {
    if (payload.obitoId) throw fail(400, 'La inhumación da de alta un óbito nuevo; no se puede asociar a uno existente.');
    const datos = datosObito(payload.obito, { exigirFechaFallecimiento: true });
    if (diaArgentina(fechaMovimiento) < diaArgentina(datos.fallecimiento.fecha)) {
      throw fail(400, 'La fecha de inhumación no puede ser anterior a la de fallecimiento.');
    }
    const hacia = ubicacion(payload.ubicacionHacia, { requerida: true, etiqueta: 'de la sepultura' });
    const declaracionId = payload.declaracionId ? await Declaraciones.validarDisponible(payload.declaracionId) : undefined;
    await verificarDuplicados(datos, { confirmarPosibleDuplicado });

    const obito = await crearObito(datos, {
      declaracionId,
      origen: 'INHUMACION',
      estado: 'INHUMADO',
      ubicacionActual: hacia,
    }, usuario);
    try {
      const movimiento = await MovimientoCementerio.create({
        obitoId: obito._id,
        tipo,
        fecha: fechaMovimiento,
        ubicacionHacia: hacia,
        efectoEspacios: efectoEspacios(tipo, undefined, hacia),
        observaciones,
        registradoPorUsuarioId: usuario._id,
      });
      return { obito, movimiento };
    } catch (error) {
      await ObitoCementerio.deleteOne({ _id: obito._id });
      throw error;
    }
  }

  // --- Traslado, exhumación y observación: óbito registrado o no registrado ---
  let obitoExistente = null;
  let datosNuevos = null;
  let previo;
  let origenDescontado = true;

  if (payload.obitoId) {
    if (!mongoose.isValidObjectId(payload.obitoId)) throw fail(400, 'Identificador de óbito inválido.');
    obitoExistente = await ObitoCementerio.findById(payload.obitoId).lean();
    if (!obitoExistente) throw fail(404, 'El óbito indicado no existe.');
    previo = {
      estado: obitoExistente.estado,
      ubicacionActual: obitoExistente.ubicacionActual || undefined,
    };
    // Un óbito de relevamiento ocupa un lugar que el sistema nunca descontó, salvo que después
    // se lo haya trasladado a otra sepultura del cementerio (ese traslado sí descontó el destino).
    if (obitoExistente.origen === 'RELEVAMIENTO') {
      origenDescontado = Boolean(await MovimientoCementerio.exists({
        obitoId: obitoExistente._id,
        tipo: 'TRASLADO',
        'ubicacionHacia.tipo': { $exists: true },
      }));
    }
  } else {
    if (!payload.obito) {
      throw fail(400, 'Elegí un óbito registrado o completá los datos del óbito no registrado.');
    }
    datosNuevos = datosObito(payload.obito, { exigirFechaFallecimiento: false });
    const etiqueta = { TRASLADO: 'de origen', EXHUMACION: 'de la sepultura', OBSERVACION: 'actual' }[tipo];
    const desde = ubicacion(payload.ubicacionDesde, { requerida: true, etiqueta });
    previo = { estado: 'INHUMADO', ubicacionActual: desde };
    origenDescontado = false;
    await verificarDuplicados(datosNuevos, { confirmarPosibleDuplicado });
  }

  let siguiente = null; // null: el movimiento no cambia el estado del óbito
  let ubicacionDesde;
  let ubicacionHacia;
  let destinoExterno;

  if (tipo === 'TRASLADO') {
    if (previo.estado === 'TRASLADADO_EXTERNO') {
      throw fail(409, 'El óbito figura trasladado fuera del cementerio; no se puede volver a trasladar.');
    }
    ubicacionDesde = previo.ubicacionActual;
    const hacia = ubicacion(payload.ubicacionHacia, { requerida: false });
    const externo = texto(payload.destinoExterno, 300);
    if ((hacia && externo) || (!hacia && !externo)) {
      throw fail(400, 'Indicá el destino del traslado: una ubicación dentro del cementerio o un destino externo.');
    }
    if (hacia) {
      ubicacionHacia = hacia;
      siguiente = { estado: 'INHUMADO', ubicacionActual: hacia };
    } else {
      destinoExterno = externo;
      siguiente = { estado: 'TRASLADADO_EXTERNO', destinoExternoActual: externo };
    }
  } else if (tipo === 'EXHUMACION') {
    if (previo.estado === 'EXHUMADO') throw fail(409, 'El óbito ya figura como exhumado.');
    if (previo.estado === 'TRASLADADO_EXTERNO') throw fail(409, 'El óbito figura trasladado fuera del cementerio.');
    ubicacionDesde = previo.ubicacionActual;
    siguiente = { estado: 'EXHUMADO' };
  } else if (tipo === 'OBSERVACION' && !observaciones) {
    throw fail(400, 'Escribí la observación.');
  }
  if (siguiente && obitoExistente) await verificarOrdenDeFechas(obitoExistente._id, fechaMovimiento);

  const datosMovimiento = {
    tipo,
    fecha: fechaMovimiento,
    ubicacionDesde,
    ubicacionHacia,
    destinoExterno,
    efectoEspacios: tipo === 'OBSERVACION' ? modificaciones : efectoEspacios(tipo, ubicacionDesde, ubicacionHacia, { origenDescontado }),
    observaciones,
    registradoPorUsuarioId: usuario._id,
  };

  // Óbito no registrado: se crea ya en su estado resultante y el movimiento queda marcado.
  if (datosNuevos) {
    const estadoInicial = siguiente || { estado: 'INHUMADO', ubicacionActual: previo.ubicacionActual };
    const obito = await crearObito(datosNuevos, { origen: 'RELEVAMIENTO', ...estadoInicial }, usuario);
    try {
      const movimiento = await MovimientoCementerio.create({
        ...datosMovimiento,
        obitoId: obito._id,
        altaPorRelevamiento: true,
      });
      return { obito, movimiento };
    } catch (error) {
      await ObitoCementerio.deleteOne({ _id: obito._id });
      throw error;
    }
  }

  // Óbito registrado sin cambio de estado (observación).
  if (!siguiente) {
    const movimiento = await MovimientoCementerio.create({ ...datosMovimiento, obitoId: obitoExistente._id });
    return { obito: await ObitoCementerio.findById(obitoExistente._id), movimiento };
  }

  // Óbito registrado con cambio de estado: se actualiza solo si nadie lo modificó entre medio.
  const actualizado = await ObitoCementerio.findOneAndUpdate(
    { _id: obitoExistente._id, estado: previo.estado },
    camposDeEstado(siguiente),
    { new: true },
  );
  if (!actualizado) {
    throw fail(409, 'El óbito cambió mientras se cargaba el movimiento. Actualizá la pantalla e intentá de nuevo.');
  }
  try {
    const movimiento = await MovimientoCementerio.create({ ...datosMovimiento, obitoId: obitoExistente._id });
    return { obito: actualizado, movimiento };
  } catch (error) {
    await ObitoCementerio.updateOne({ _id: obitoExistente._id }, camposDeEstado({
      estado: obitoExistente.estado,
      ubicacionActual: obitoExistente.ubicacionActual,
      destinoExternoActual: obitoExistente.destinoExternoActual,
    }));
    throw error;
  }
};

// ---------- Edición de óbitos ----------
// Corrige los datos del óbito (registro, fallecido, fallecimiento y familiar). La ubicación y el estado
// salen de los movimientos y no se tocan acá: cambiarlos alteraría los espacios disponibles.
exports.actualizarObito = async function (id, payload = {}, usuario) {
  if (!mongoose.isValidObjectId(id)) throw fail(400, 'Identificador de óbito inválido.');
  const obito = await ObitoCementerio.findById(id);
  if (!obito) throw fail(404, 'El óbito indicado no existe.');

  const datos = datosObito(payload, { exigirFechaFallecimiento: obito.origen === 'INHUMACION' });

  if (datos.numeroOrden !== obito.numeroOrden) {
    const otro = await ObitoCementerio.findOne({ numeroOrden: datos.numeroOrden, _id: { $ne: obito._id } })
      .select('numeroOrden foja fallecido')
      .lean();
    if (otro) {
      throw fail(
        409,
        `El Nº de orden ${datos.numeroOrden} ya está registrado (${otro.fallecido.apellido}, ${otro.fallecido.nombre}, foja ${otro.foja}).`,
        { code: 'NUMERO_ORDEN_DUPLICADO' },
      );
    }
  }

  if (datos.fallecimiento.fecha) {
    const inhumacion = await MovimientoCementerio.findOne({ obitoId: obito._id, tipo: 'INHUMACION' }).select('fecha').lean();
    if (inhumacion && diaArgentina(datos.fallecimiento.fecha) > diaArgentina(inhumacion.fecha)) {
      const [anio, mes, dia] = diaArgentina(inhumacion.fecha).split('-');
      throw fail(400, `La fecha de fallecimiento no puede ser posterior a la de inhumación (${dia}/${mes}/${anio}).`);
    }
  }

  obito.set({
    ...datos,
    ...camposBusqueda(datos.fallecido),
    ultimaEdicion: { usuarioId: usuario && usuario._id, fecha: new Date() },
  });
  try {
    await obito.save();
  } catch (error) {
    if (error && error.code === 11000) {
      throw fail(409, `El Nº de orden ${datos.numeroOrden} ya está registrado.`, { code: 'NUMERO_ORDEN_DUPLICADO' });
    }
    throw error;
  }
  return exports.obtenerObito(id);
};

// ---------- Constancias ----------
const MAX_CONSTANCIAS = 50;

function anioArgentina(fechaEmision) {
  return fechaEmision.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).slice(0, 4);
}

async function numeroNuevoConstancia(fechaEmision) {
  const anio = anioArgentina(fechaEmision);
  const contador = await ContadorCementerio.findOneAndUpdate(
    { _id: `constancia-${anio}` },
    { $inc: { valor: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();
  return `${anio}-${String(contador.valor).padStart(6, '0')}`;
}

// Numera el movimiento la primera vez que se emite su constancia; después solo la reimprime.
async function asegurarNumeroConstancia(movimiento, usuario) {
  if (movimiento.constanciaNumero) return { movimiento, reimpresion: true };

  const ahora = new Date();
  const numero = await numeroNuevoConstancia(ahora);
  const emitido = await MovimientoCementerio.findOneAndUpdate(
    { _id: movimiento._id, constanciaNumero: { $exists: false } },
    { $set: { constanciaNumero: numero, constanciaEmitidaEn: ahora, constanciaEmitidaPorUsuarioId: usuario && usuario._id } },
    { new: true },
  ).lean();
  if (emitido) return { movimiento: emitido, reimpresion: false };

  // Otra solicitud lo numeró primero.
  return { movimiento: await MovimientoCementerio.findById(movimiento._id).lean(), reimpresion: true };
}

exports.emitirConstancias = async function (ids, usuario) {
  if (!Array.isArray(ids) || !ids.length) throw fail(400, 'Indicá al menos un movimiento.');
  const unicos = [...new Set(ids.map(String))];
  if (unicos.length > MAX_CONSTANCIAS) {
    throw fail(400, `Se pueden emitir hasta ${MAX_CONSTANCIAS} constancias por vez.`);
  }
  if (unicos.some((id) => !mongoose.isValidObjectId(id))) throw fail(400, 'Identificador de movimiento inválido.');

  const movimientos = await MovimientoCementerio.find({ _id: { $in: unicos } }).lean();
  if (movimientos.length !== unicos.length) throw fail(404, 'Alguno de los movimientos indicados no existe.');
  if (movimientos.some((item) => TIPOS_SIN_CONSTANCIA.includes(item.tipo))) {
    throw fail(400, 'Las observaciones no generan constancia.');
  }
  const porId = new Map(movimientos.map((item) => [String(item._id), item]));

  const constancias = [];
  for (const id of unicos) {
    const { movimiento, reimpresion } = await asegurarNumeroConstancia(porId.get(id), usuario);
    const datosConstancia = { numero: movimiento.constanciaNumero, emitidaEn: movimiento.constanciaEmitidaEn, reimpresion };

    // Una entrada libre no tiene óbito ni historial: su constancia sale solo de lo que se escribió.
    if (movimiento.tipo === 'LIBRE') {
      const autor = await User.findById(movimiento.registradoPorUsuarioId).select('username').lean();
      constancias.push({
        ...datosConstancia,
        movimiento: { ...movimiento, registradoPor: autor ? autor.username : null },
        obito: null,
        historial: [],
      });
      continue;
    }

    const { movimientos: historialDesc, ...obito } = await exports.obtenerObito(movimiento.obitoId);
    const historial = [...historialDesc].reverse();
    const propio = historial.find((item) => String(item._id) === String(movimiento._id));
    constancias.push({
      ...datosConstancia,
      movimiento: { ...movimiento, registradoPor: propio ? propio.registradoPor : null },
      obito,
      historial,
    });
  }
  return constancias;
};

// ---------- Consultas ----------
function paginacion(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit };
}

// Arma el filtro de óbitos; `prefijo` permite aplicarlo sobre el óbito ya unido a un movimiento.
function filtroObitos(query, prefijo = '') {
  const campo = (nombre) => `${prefijo}${nombre}`;
  const filtro = {};
  const condiciones = [];

  normalizar(query.search).split(' ').filter(Boolean).forEach((token) => {
    const alternativas = [{ [campo('busquedaNormalizada')]: new RegExp(escapeRegex(token)) }];
    if (/^\d+$/.test(token)) alternativas.push({ [campo('numeroOrden')]: Number(token) });
    // Documento escrito con puntos: se guarda sin ellos.
    if (/^\d{1,3}(\.\d{3})+$/.test(token)) alternativas.push({ [campo('fallecido.numeroDocumento')]: normalizarDocumento(token) });
    condiciones.push({ $or: alternativas });
  });
  if (condiciones.length) filtro.$and = condiciones;

  if (ESTADOS_OBITO.includes(query.estado)) filtro[campo('estado')] = query.estado;
  if (TIPOS_UBICACION.includes(query.tipoUbicacion)) filtro[campo('ubicacionActual.tipo')] = query.tipoUbicacion;
  if (ORIGENES_OBITO.includes(query.origen)) filtro[campo('origen')] = query.origen;
  ['foja', 'numeroOrden'].forEach((nombre) => {
    if (query[nombre] !== undefined && query[nombre] !== '') {
      const numero = Number(query[nombre]);
      if (Number.isInteger(numero)) filtro[campo(nombre)] = numero;
    }
  });
  return filtro;
}

exports.listarObitos = async function (query = {}) {
  const { page, limit } = paginacion(query);
  const filtro = filtroObitos(query);
  const [data, total] = await Promise.all([
    ObitoCementerio.find(filtro)
      .select('-apellidoNormalizado -busquedaNormalizada')
      .sort({ numeroOrden: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ObitoCementerio.countDocuments(filtro),
  ]);
  return { data, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
};

exports.siguienteNumeroOrden = async function () {
  const ultimo = await ObitoCementerio.findOne().sort({ numeroOrden: -1 }).select('numeroOrden').lean();
  return (ultimo ? ultimo.numeroOrden : 0) + 1;
};

exports.obtenerObito = async function (id) {
  if (!mongoose.isValidObjectId(id)) throw fail(400, 'Identificador de óbito inválido.');
  const obito = await ObitoCementerio.findById(id).select('-apellidoNormalizado -busquedaNormalizada').lean();
  if (!obito) throw fail(404, 'El óbito indicado no existe.');

  const movimientos = await MovimientoCementerio.find({ obitoId: obito._id })
    .sort({ fecha: -1, createdAt: -1, _id: -1 })
    .lean();
  const usuarios = await User.find({ _id: { $in: movimientos.map((item) => item.registradoPorUsuarioId).filter(Boolean) } })
    .select('username')
    .lean();
  const nombres = new Map(usuarios.map((item) => [String(item._id), item.username]));

  return {
    ...obito,
    declaracion: await Declaraciones.resumen(obito.declaracionId),
    movimientos: movimientos.map((item) => ({
      ...item,
      registradoPor: nombres.get(String(item.registradoPorUsuarioId)) || null,
    })),
  };
};

exports.listarMovimientos = async function (query = {}) {
  const { page, limit } = paginacion(query);

  const filtroMovimiento = {};
  if (TIPOS_MOVIMIENTO.includes(query.tipo)) filtroMovimiento.tipo = query.tipo;
  if (query.obitoId) {
    if (!mongoose.isValidObjectId(query.obitoId)) throw fail(400, 'Identificador de óbito inválido.');
    filtroMovimiento.obitoId = new mongoose.Types.ObjectId(query.obitoId);
  }
  if (query.fechaDesde || query.fechaHasta) {
    filtroMovimiento.fecha = {};
    if (query.fechaDesde) filtroMovimiento.fecha.$gte = fecha(query.fechaDesde, 'la fecha "desde"');
    if (query.fechaHasta) {
      const hasta = fecha(query.fechaHasta, 'la fecha "hasta"');
      hasta.setUTCHours(23, 59, 59, 999);
      filtroMovimiento.fecha.$lte = hasta;
    }
  }

  const resultado = await MovimientoCementerio.aggregate([
    { $match: filtroMovimiento },
    { $lookup: { from: ObitoCementerio.collection.name, localField: 'obitoId', foreignField: '_id', as: 'obito' } },
    { $unwind: { path: '$obito', preserveNullAndEmptyArrays: true } },
    { $match: { $or: [{ tipo: 'LIBRE' }, { obito: { $exists: true } }] } },
    // Una entrada libre no tiene óbito: se arma uno con lo que se escribió para buscarla y listarla igual que al resto.
    {
      $addFields: {
        obito: {
          $cond: [
            { $eq: ['$tipo', 'LIBRE'] },
            {
              numeroOrden: '$libre.numeroOrden',
              foja: '$libre.foja',
              fallecido: { apellido: '$libre.apellido', nombre: '$libre.nombre' },
              busquedaNormalizada: '$libreBusqueda',
            },
            '$obito',
          ],
        },
      },
    },
    { $match: filtroObitos(query, 'obito.') },
    { $lookup: { from: User.collection.name, localField: 'registradoPorUsuarioId', foreignField: '_id', as: 'usuario' } },
    { $sort: { fecha: -1, createdAt: -1, _id: -1 } },
    {
      $facet: {
        data: [
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $project: {
              obitoId: 1,
              tipo: 1,
              fecha: 1,
              ubicacionDesde: 1,
              ubicacionHacia: 1,
              destinoExterno: 1,
              observaciones: 1,
              libre: 1,
              efectoEspacios: 1,
              altaPorRelevamiento: 1,
              createdAt: 1,
              registradoPor: { $arrayElemAt: ['$usuario.username', 0] },
              obito: {
                id: '$obito._id',
                numeroOrden: '$obito.numeroOrden',
                foja: '$obito.foja',
                apellido: '$obito.fallecido.apellido',
                nombre: '$obito.fallecido.nombre',
                estado: '$obito.estado',
              },
            },
          },
        ],
        total: [{ $count: 'cantidad' }],
      },
    },
  ]);

  const data = resultado[0].data;
  const total = resultado[0].total[0] ? resultado[0].total[0].cantidad : 0;
  return { data, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
};
