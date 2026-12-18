const mongoose = require('mongoose');
const CertificadoDefuncion = require('../models/certificadoDefuncion.model');
const Funeraria = require('../models/funeraria.model');
const ObitoCementerio = require('../models/obitoCementerio.model');
const { fail, texto, normalizar, escapeRegex, normalizarDocumento } = require('./cementerioLibro.helpers');

// Vínculo entre los fallecidos que declaran las funerarias y los óbitos del libro de cementerio.
// El óbito guarda `declaracionId`; una declaración se vincula con un solo óbito.

const MAX_RESULTADOS = 8;
const VARIANTES = { a: 'aáàäâã', e: 'eéèëê', i: 'iíìïî', o: 'oóòöôõ', u: 'uúùüû', n: 'nñ', c: 'cç' };

// Las declaraciones no tienen un campo normalizado: la búsqueda acepta las letras con o sin tilde.
function regexSinTildes(token) {
  const patron = [...token].map((letra) => (VARIANTES[letra] ? `[${VARIANTES[letra]}]` : escapeRegex(letra))).join('');
  return new RegExp(patron, 'i');
}

// Declaraciones sin óbito en el libro. Solo devuelve lo que se copia al registrar la inhumación:
// ni el correo, ni el documento del responsable, ni los archivos, ni el pago.
exports.buscarDisponibles = async function (query = {}) {
  const tokens = normalizar(texto(query.search, 120)).split(' ').filter(Boolean);
  if (!tokens.length) return [];

  const condiciones = tokens.map((token) => {
    const alternativas = [{ 'obito.apellido': regexSinTildes(token) }, { 'obito.nombre': regexSinTildes(token) }];
    const documento = normalizarDocumento(token);
    if (documento) alternativas.push({ 'obito.numeroDocumento': new RegExp(`^${escapeRegex(documento)}`, 'i') });
    return { $or: alternativas };
  });

  const declaraciones = await CertificadoDefuncion.aggregate([
    { $match: { $and: condiciones } },
    { $sort: { 'obito.fechaDefuncion': -1, _id: -1 } },
    { $lookup: { from: ObitoCementerio.collection.name, localField: '_id', foreignField: 'declaracionId', as: 'enLibro' } },
    { $match: { enLibro: { $size: 0 } } },
    { $limit: MAX_RESULTADOS },
    { $lookup: { from: Funeraria.collection.name, localField: 'funerariaId', foreignField: '_id', as: 'funeraria' } },
    {
      $project: {
        tipoSepultura: 1,
        funeraria: { $arrayElemAt: ['$funeraria.nombre', 0] },
        fallecido: {
          apellido: '$obito.apellido',
          nombre: '$obito.nombre',
          tipoDocumento: '$obito.tipoDocumento',
          numeroDocumento: '$obito.numeroDocumento',
          // Como día y no como instante: las funerarias la guardan a las 00:00 UTC, que en Argentina es el día anterior.
          fechaFallecimiento: { $dateToString: { date: '$obito.fechaDefuncion', format: '%Y-%m-%d' } },
        },
        responsable: {
          nombre: '$responsableObito.nombre',
          telefono: '$responsableObito.telefono',
          direccion: '$responsableObito.direccion',
          ciudad: '$responsableObito.ciudad',
          provincia: '$responsableObito.provincia',
          pais: '$responsableObito.pais',
        },
      },
    },
  ]);
  return declaraciones;
};

exports.obitoVinculado = async function (declaracionId) {
  return ObitoCementerio.findOne({ declaracionId }).select('numeroOrden').lean();
};

// Controla que la declaración elegida exista y siga sin óbito en el libro.
exports.validarDisponible = async function (id) {
  if (!mongoose.isValidObjectId(id)) throw fail(400, 'Identificador de declaración inválido.');
  if (!(await CertificadoDefuncion.exists({ _id: id }))) {
    throw fail(404, 'La declaración elegida ya no existe. Quitala y volvé a buscar, o cargá los datos a mano.');
  }
  const obito = await exports.obitoVinculado(id);
  if (obito) throw fail(409, `La declaración elegida ya está vinculada al óbito Nº de orden ${obito.numeroOrden}.`);
  return id;
};

// Datos de la declaración para mostrar en el detalle del óbito.
exports.resumen = async function (declaracionId) {
  if (!declaracionId) return null;
  const declaracion = await CertificadoDefuncion.findById(declaracionId).select('funerariaId tipoSepultura createdAt').lean();
  if (!declaracion) return null;
  const funeraria = await Funeraria.findById(declaracion.funerariaId).select('nombre').lean();
  return {
    funeraria: funeraria ? funeraria.nombre : null,
    tipoSepultura: declaracion.tipoSepultura,
    fecha: declaracion.createdAt,
  };
};
