const { Schema, model } = require('mongoose');

// Contadores correlativos del cementerio (por ejemplo, el número de constancia de cada año).
const contadorCementerioSchema = new Schema({
  _id: { type: String, required: true },
  valor: { type: Number, default: 0 },
}, {
  collection: 'contadoresCementerio',
});

module.exports = model('ContadorCementerio', contadorCementerioSchema);
