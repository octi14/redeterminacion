const { Schema, model } = require('mongoose');
const ubicacionSchema = require('./ubicacionCementerio.schema');
const { ESTADOS_OBITO, ESTADOS_CIVILES, ORIGENES_OBITO, TIPOS_DOCUMENTO_FALLECIDO } = require('../config/cementerioLibro');

const texto = { type: String, trim: true };

const obitoCementerioSchema = new Schema({
  numeroOrden: { type: Number, required: true, unique: true, min: 1 },
  foja: { type: Number, required: true, min: 1, index: true },
  libretaNumero: texto,

  fallecido: {
    apellido: { type: String, required: true, trim: true },
    nombre: { type: String, required: true, trim: true },
    tipoDocumento: { type: String, enum: TIPOS_DOCUMENTO_FALLECIDO },
    numeroDocumento: { type: String, trim: true, index: true },
    domicilio: texto,
    nacionalidad: texto,
    edad: texto,
    estadoCivil: { type: String, enum: ESTADOS_CIVILES },
  },
  fallecimiento: {
    fecha: Date,
    causa: texto,
    registroCivilActa: texto,
    facultativo: texto,
  },
  familiarResponsable: {
    nombre: texto,
    domicilio: texto,
    telefono: texto,
  },
  observaciones: texto,

  origen: { type: String, enum: ORIGENES_OBITO, required: true },

  // Declaración de la funeraria con la que se registró la inhumación. Una declaración va con un solo óbito.
  declaracionId: { type: Schema.Types.ObjectId, ref: 'CertificadoDefuncion', unique: true, sparse: true },

  // Estado y ubicación vigentes: se recalculan en cada movimiento.
  estado: { type: String, enum: ESTADOS_OBITO, required: true, index: true },
  ubicacionActual: ubicacionSchema,
  destinoExternoActual: texto,

  // Campos normalizados (minúsculas, sin tildes) para búsqueda y detección de duplicados.
  apellidoNormalizado: { type: String, index: true },
  busquedaNormalizada: String,

  creadoPorUsuarioId: { type: Schema.Types.ObjectId, ref: 'users' },

  // Última corrección de los datos del óbito (solo la hacen los administradores).
  ultimaEdicion: new Schema({
    usuarioId: { type: Schema.Types.ObjectId, ref: 'users' },
    fecha: Date,
  }, { _id: false }),
}, {
  timestamps: true,
  collection: 'obitosCementerio',
});

obitoCementerioSchema.index({ 'ubicacionActual.tipo': 1 });

module.exports = model('ObitoCementerio', obitoCementerioSchema);
