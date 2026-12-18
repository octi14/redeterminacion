const { Schema, model } = require('mongoose');

const funerariaSchema = new Schema({
  nombre: { type: String, required: [true, 'Indicá el nombre de la funeraria.'] },
  cuit: {
    type: String,
    required: [true, 'Indicá el CUIT de la funeraria.'],
    unique: true,
    // Se guarda sin guiones ni espacios para que el mismo CUIT no se cargue dos veces.
    set: (valor) => (typeof valor === 'string' ? valor.replace(/[\s.-]/g, '') : valor),
    match: [/^\d{11}$/, 'El CUIT debe tener 11 dígitos.'],
  },
  responsable: { type: String },
  telefono: { type: String },
  mail: { type: String },
  responsableCierreUsuarioId: { type: Schema.Types.ObjectId, ref: 'users', default: null },
  activa: { type: Boolean, default: true },
}, {
  timestamps: true,
  collection: 'funerarias',
});

module.exports = model('Funeraria', funerariaSchema);
