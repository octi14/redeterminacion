const { Schema, model } = require('mongoose');
const ubicacionSchema = require('./ubicacionCementerio.schema');
const { TIPOS_MOVIMIENTO, TIPOS_UBICACION } = require('../config/cementerioLibro');

const movimientoCementerioSchema = new Schema({
  obitoId: { type: Schema.Types.ObjectId, ref: 'ObitoCementerio', required: true, index: true },
  tipo: { type: String, enum: TIPOS_MOVIMIENTO, required: true, index: true },
  fecha: { type: Date, required: true },

  // INHUMACION: ubicacionHacia. TRASLADO: ubicacionDesde + (ubicacionHacia | destinoExterno).
  // EXHUMACION: ubicacionDesde.
  ubicacionDesde: ubicacionSchema,
  ubicacionHacia: ubicacionSchema,
  destinoExterno: { type: String, trim: true },

  observaciones: { type: String, trim: true },

  // Cómo afectó este movimiento a los espacios disponibles: delta -1 ocupa un espacio, +1 lo devuelve.
  efectoEspacios: [{
    _id: false,
    tipo: { type: String, enum: TIPOS_UBICACION, required: true },
    delta: { type: Number, enum: [-1, 1], required: true },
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
