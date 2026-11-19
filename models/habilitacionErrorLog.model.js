const mongoose = require('mongoose');

const habilitacionErrorLogSchema = new mongoose.Schema(
  {
    origen: { type: String, enum: ['front', 'back'], required: true },
    paso: { type: String, required: true },
    nroSolicitud: { type: Number },
    httpStatus: { type: Number },
    codigoError: { type: String },
    mensaje: { type: String },
    detalle: { type: String },
    contexto: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true }
);

module.exports = mongoose.model('HabilitacionErrorLog', habilitacionErrorLogSchema);
