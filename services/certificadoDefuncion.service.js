let CertificadoDefuncion = require("../models/certificadoDefuncion.model");

exports.findAll = async function (filter = {}) {
  try {
    return await CertificadoDefuncion.find(filter).select('-documentos');
  } catch (e) {
    throw Error("Error getting objects.");
  }
};

exports.create = async function (formData) {
  try {
    const item = new CertificadoDefuncion(formData);
    const created = await item.save();
    return created;
  } catch (e) {
    throw new Error('No se pudo crear el formulario. Detalles: ' + e.message);
  }
};

// Lo único que carga la funeraria. El resto (precio, período, revisión) lo define el servidor.
const CAMPOS_EDITABLES = ['responsableObito', 'obito', 'tipoSepultura', 'condicionPago'];

exports.camposEditables = function (datos) {
  const campos = {};
  CAMPOS_EDITABLES.forEach((campo) => {
    if (datos && datos[campo] !== undefined) campos[campo] = datos[campo];
  });
  return campos;
};

// `findOneAndUpdate` no corre los validadores del esquema, y en el alta hay que validar antes de subir archivos:
// por eso los campos recibidos se validan acá. Con `completo` (alta) también se controla que no falte ninguno.
exports.validarCampos = function (campos, { completo = false } = {}) {
  if (completo && !campos.obito) throw new Error('Faltan los datos del fallecido.');
  if (completo && !campos.responsableObito) throw new Error('Faltan los datos del responsable del óbito.');
  const error = new CertificadoDefuncion(campos).validateSync(completo ? CAMPOS_EDITABLES : Object.keys(campos));
  if (error) {
    const mensajes = Object.values(error.errors).map((e) => (e.reason && e.reason.message) || e.message);
    throw new Error(mensajes.join(' '));
  }
};

exports.update = async function (id, update) {
  return CertificadoDefuncion.findOneAndUpdate({ _id: id }, update, { new: true });
};

exports.updateLazy = async function (id, update) {
  return CertificadoDefuncion.findOneAndUpdate({ _id: id }, update, { new: true }).select('-documentos');
};

exports.delete = async function (id) {
  return CertificadoDefuncion.deleteOne({ _id: id });
};

exports.getById = async function (id) {
  return CertificadoDefuncion.findById(id);
};




