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
