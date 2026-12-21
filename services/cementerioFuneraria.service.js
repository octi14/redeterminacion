const Funeraria = require('../models/funeraria.model');

// Datos que la funeraria tiene que tener completos antes de poder cargar fallecidos.
const CAMPOS_OBLIGATORIOS = ['nombre', 'cuit', 'responsable', 'telefono', 'mail'];

const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TELEFONO = /^[\d\s+()-]{6,25}$/;

function falla(status, message, extra = {}) {
  return Object.assign(new Error(message), { status, ...extra });
}

exports.camposFaltantes = function (funeraria) {
  return CAMPOS_OBLIGATORIOS.filter((campo) => !String((funeraria && funeraria[campo]) || '').trim());
};

exports.presentar = function (funeraria) {
  const plano = typeof funeraria.toObject === 'function' ? funeraria.toObject() : funeraria;
  const faltantes = exports.camposFaltantes(plano);
  return { ...plano, id: plano._id, datosCompletos: faltantes.length === 0, faltantes };
};

exports.obtener = async function (funerariaId) {
  const funeraria = await Funeraria.findById(funerariaId);
  if (!funeraria) throw falla(404, 'Funeraria no encontrada.');
  return funeraria;
};

// Una funeraria desactivada puede consultar sus declaraciones, pero no cargar, modificar, confirmar ni corregir nada.
exports.exigirActiva = async function (funerariaId) {
  const funeraria = await exports.obtener(funerariaId);
  if (funeraria.activa === false) {
    throw falla(403, 'La funeraria está inactiva: no puede cargar ni modificar declaraciones. Comunicate con Recaudaciones.');
  }
  return funeraria;
};

// Lo que carga el municipio al dar de alta o editar una funeraria. Cualquier otro campo del pedido se descarta
// (el formulario manda `id` vacío en el alta, y Mongoose lo tomaba como `_id`).
const CAMPOS_ADMINISTRABLES = ['nombre', 'cuit', 'responsable', 'telefono', 'mail'];

exports.datosAdministrables = function (datos = {}) {
  const campos = {};
  CAMPOS_ADMINISTRABLES.forEach((campo) => {
    if (datos[campo] !== undefined && datos[campo] !== null) campos[campo] = String(datos[campo]).trim();
  });
  if (datos.activa !== undefined) campos.activa = datos.activa === true || datos.activa === 'true';

  // Teléfono y mail son opcionales en el alta (los puede completar después la funeraria), pero si vienen tienen que ser válidos.
  if (campos.telefono && !TELEFONO.test(campos.telefono)) {
    throw falla(400, 'Indicá un teléfono válido (solo números, espacios, +, - y paréntesis).');
  }
  if (campos.mail && !MAIL.test(campos.mail)) throw falla(400, 'Indicá un correo electrónico válido.');
  return campos;
};

// La funeraria completa los datos de contacto de su ficha. El nombre y el CUIT los define el municipio.
exports.actualizarContacto = async function (funerariaId, datos = {}) {
  const responsable = String(datos.responsable || '').trim();
  const telefono = String(datos.telefono || '').trim();
  const mail = String(datos.mail || '').trim();

  if (!responsable) throw falla(400, 'Indicá el nombre del responsable de la funeraria.');
  if (!TELEFONO.test(telefono)) throw falla(400, 'Indicá un teléfono válido (solo números, espacios, +, - y paréntesis).');
  if (!MAIL.test(mail)) throw falla(400, 'Indicá un correo electrónico válido.');

  const funeraria = await exports.obtener(funerariaId);
  funeraria.responsable = responsable.slice(0, 120);
  funeraria.telefono = telefono;
  funeraria.mail = mail.slice(0, 120);
  await funeraria.save();
  return funeraria;
};
