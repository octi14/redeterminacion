const { Schema } = require('mongoose');
const { TIPOS_UBICACION } = require('../config/cementerioLibro');

const texto = { type: String, trim: true };

module.exports = new Schema({
  tipo: { type: String, enum: TIPOS_UBICACION, required: true },
  clase: texto,
  numero: texto,
  manzana: texto,
  lote: texto,
  cuadra: texto,
  letra: texto,
  seccion: texto,
  sector: texto,
  placa: texto,
  ataud: texto,
  catreTablon: texto,
}, { _id: false });
