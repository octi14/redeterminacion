const { Schema, model } = require('mongoose');
const { TIPOS_SEPULTURA_KEYS } = require('../config/cementerioSepulturas');
const {
  TIPOS_DOCUMENTO_RESPONSABLE, TIPOS_DOCUMENTO_OBITO, PROVINCIAS, PAISES, PAIS_ARGENTINA,
  mensajeDocumentoInvalido, mensajeDocumentoObitoInvalido, mensajeCodigoPostalInvalido,
} = require('../config/cementerioResponsable');

const documentoSchema = new Schema(
  {
    documentos: [{
      nombreDocumento: { type: String },
      url: { type: String },
    }]
  },
  { autoIndex: false }
);

// Persona responsable del óbito (no de la funeraria: los datos de la funeraria viven en su ficha, `Funeraria`).
const responsableObitoSchema = new Schema({
  tipoDocumento: { type: String, enum: TIPOS_DOCUMENTO_RESPONSABLE, required: true },
  numeroDocumento: {
    type: String,
    required: true,
    validate: {
      // Mongoose usa el mensaje de la excepción como mensaje del error de validación.
      validator(valor) {
        const mensaje = mensajeDocumentoInvalido(this.tipoDocumento, valor);
        if (mensaje) throw new Error(mensaje);
        return true;
      },
    },
  },
  nombre: { type: String, required: true },
  // Mismas reglas que el formulario: teléfono solo con números y un correo con formato válido.
  telefono: { type: String, required: true, match: [/^\d+$/, 'El teléfono del responsable debe tener solo números.'] },
  mail: { type: String, required: true, match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'El correo electrónico del responsable no es válido.'] },
  pais: { type: String, enum: PAISES, required: true },
  // Solo se informa para Argentina; para el resto del mundo ciudad, código postal y dirección alcanzan.
  provincia: {
    type: String,
    required() { return this.pais === PAIS_ARGENTINA; },
    validate: {
      validator(valor) {
        if (this.pais === PAIS_ARGENTINA) {
          if (!PROVINCIAS.includes(valor)) throw new Error('La provincia no es válida.');
        } else if (valor) {
          throw new Error('La provincia solo se informa para Argentina.');
        }
        return true;
      },
    },
  },
  ciudad: { type: String, required: true },
  codigoPostal: {
    type: String,
    required: true,
    validate: {
      validator(valor) {
        const mensaje = mensajeCodigoPostalInvalido(this.pais, valor);
        if (mensaje) throw new Error(mensaje);
        return true;
      },
    },
  },
  direccion: { type: String, required: true },
}, { _id: false });

const obitoSchema = new Schema({
  apellido: { type: String, required: true },
  nombre: { type: String, required: true },
  tipoDocumento: {
    type: String,
    required: true,
    enum: { values: TIPOS_DOCUMENTO_OBITO, message: 'El tipo de documento del fallecido no es válido.' },
  },
  numeroDocumento: {
    type: String,
    required: true,
    validate: {
      // El formato depende del tipo de documento (mismas reglas que el formulario).
      validator(valor) {
        const mensaje = mensajeDocumentoObitoInvalido(this.tipoDocumento, valor);
        if (mensaje) throw new Error(mensaje);
        return true;
      },
    },
  },
  fechaDefuncion: {
    type: Date,
    required: true,
    validate: {
      // Un día de margen: la fecha llega sin hora y el servidor puede estar en otro huso horario.
      validator: (valor) => !valor || valor.getTime() <= Date.now() + 24 * 60 * 60 * 1000,
      message: 'La fecha de defunción no puede ser posterior a hoy.',
    },
  },
});

const certificadoDefuncionSchema = new Schema({
  responsableObito: { type: responsableObitoSchema, required: true },
  funerariaId: { type: Schema.Types.ObjectId, ref: 'Funeraria', index: true },
  periodoId: { type: Schema.Types.ObjectId, ref: 'PeriodoCementerio', index: true },
  obito: obitoSchema,
  documentos: documentoSchema,
  tipoSepultura: {
    type: String,
    enum: { values: TIPOS_SEPULTURA_KEYS, message: 'El tipo de sepultura no es válido.' },
    required: [true, 'Indicá el tipo de sepultura.'],
  },
  precioAplicado: { type: Number, required: true },
  condicionPago: { type: String, enum: { values: ['PAGO', 'EXENTO'], message: 'La condición de pago no es válida.' }, default: 'PAGO' },
  estadoRevisionPago: { type: String, enum: ['PENDIENTE', 'APROBADO', 'RECHAZADO'], default: 'PENDIENTE' },
  observacionRevisionPago: String,
  // Comprobantes que Recaudaciones rechazó y la funeraria ya reemplazó.
  rechazosPago: [new Schema({
    motivo: String,
    url: String,
    fechaCorreccion: Date,
    corregidoPorUsuarioId: { type: Schema.Types.ObjectId, ref: 'users' },
  }, { _id: false })],
  revisadoPorUsuarioId: { type: Schema.Types.ObjectId, ref: 'users' },
  fechaRevisionPago: Date,
  creadoPorUsuarioId: { type: Schema.Types.ObjectId, ref: 'users' },
  modificadoPorUsuarioId: { type: Schema.Types.ObjectId, ref: 'users' },
  creadoPorSeed: { type: Boolean, default: false },
  estado: { type: String, default: 'En revisión' },
}, {
  timestamps: true,
  collection: 'certificadosDefuncion'
});

module.exports = model('CertificadoDefuncion', certificadoDefuncionSchema);



