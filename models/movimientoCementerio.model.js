const { Schema, model } = require('mongoose');
const ubicacionSchema = require('./ubicacionCementerio.schema');
const { TIPOS_MOVIMIENTO, TIPOS_UBICACION, ENTRADA_LIBRE_CAMPOS } = require('../config/cementerioLibro');

const entradaLibreSchema = new Schema(
  Object.fromEntries(ENTRADA_LIBRE_CAMPOS.map((campo) => [campo, { type: String, trim: true }])),
  { _id: false },
);

const movimientoCementerioSchema = new Schema({
  // Las entradas libres son las únicas que no pertenecen a un óbito.
  obitoId: {
    type: Schema.Types.ObjectId,
    ref: 'ObitoCementerio',
    required() { return this.tipo !== 'LIBRE'; },
    index: true,
  },
  tipo: { type: String, enum: TIPOS_MOVIMIENTO, required: true, index: true },
  fecha: { type: Date, required: true },

  // INHUMACION: ubicacionHacia. TRASLADO: ubicacionDesde + (ubicacionHacia | destinoExterno).
  // EXHUMACION: ubicacionDesde.
  ubicacionDesde: ubicacionSchema,
  ubicacionHacia: ubicacionSchema,
  destinoExterno: { type: String, trim: true },

  observaciones: { type: String, trim: true },

  // LIBRE: los datos tal como se escribieron, y el mismo texto normalizado para el buscador.
  libre: entradaLibreSchema,
  libreBusqueda: String,

  // Cómo afectó este movimiento a los espacios disponibles: delta negativo los ocupa, positivo los devuelve.
  // En OBSERVACION y LIBRE es lo que indicó quien lo cargó; en el resto sale de las ubicaciones (-1 o +1).
  efectoEspacios: [{
    _id: false,
    tipo: { type: String, enum: TIPOS_UBICACION, required: true },
    delta: {
      type: Number,
      required: true,
      validate: { validator: (valor) => Number.isInteger(valor) && valor !== 0, message: 'El efecto sobre los espacios debe ser un entero distinto de 0.' },
    },
  }],

  // El óbito se dio de alta junto con este movimiento, a partir del libro en papel.
  altaPorRelevamiento: { type: Boolean, default: false },

  registradoPorUsuarioId: { type: Schema.Types.ObjectId, ref: 'users' },

  // Constancia impresa del movimiento: se numera la primera vez que se emite; las siguientes son reimpresiones.
  constanciaNumero: { type: String, index: true, sparse: true },
  constanciaEmitidaEn: Date,
  constanciaEmitidaPorUsuarioId: { type: Schema.Types.ObjectId, ref: 'users' },
}, {
  timestamps: true,
  collection: 'movimientosCementerio',
});

movimientoCementerioSchema.index({ fecha: -1, createdAt: -1 });

module.exports = model('MovimientoCementerio', movimientoCementerioSchema);
