const { Schema, model } = require('mongoose');
const { TIPOS_UBICACION } = require('../config/cementerioLibro');

// Registro de cada vez que se fijó a mano la cantidad de espacios disponibles de un tipo.
// A partir de su fecha, los movimientos del libro suman o restan sobre este valor.
const ajusteEspaciosCementerioSchema = new Schema({
  tipo: { type: String, enum: TIPOS_UBICACION, required: true, index: true },
  disponibles: { type: Number, required: true, min: 0 },
  // Lo que el sistema calculaba justo antes del ajuste (puede ser negativo si se registraron más inhumaciones que espacios).
  disponiblesAnterior: { type: Number, required: true },
  motivo: { type: String, required: true, trim: true },
  registradoPorUsuarioId: { type: Schema.Types.ObjectId, ref: 'users' },
}, {
  timestamps: true,
  collection: 'ajustesEspaciosCementerio',
});

ajusteEspaciosCementerioSchema.index({ tipo: 1, createdAt: -1 });

module.exports = model('AjusteEspaciosCementerio', ajusteEspaciosCementerioSchema);
