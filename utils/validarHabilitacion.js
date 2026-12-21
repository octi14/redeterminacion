// Validación del alta pública de trámites comerciales (mismo criterio que el formulario).

const TIPOS_SOLICITUD = ['Habilitación', 'Baja', 'Renovación', 'Reempadronamiento', 'Cambio de Titular', 'Cambio de Domicilio'];

const TIPOS_ARCHIVO_PERMITIDOS = new Set([
  'application/pdf',
  'application/x-pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/gif',
]);

const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const LARGOS = {
  solicitante: {
    nombre: 100,
    apellido: 100,
    razonSocial: 150,
    domicilioReal: 200,
    localidad: 100,
    provincia: 60,
    mail: 150,
    dni: 12,
    codigoPostal: 4,
  },
  inmueble: {
    localidad: 60,
    calle: 150,
    nroLocal: 20,
    nombreFantasia: 150,
    rubro: 200,
    descripcionRubro: 1000,
    otrosServicios: 1000,
  },
};

function soloDigitos(valor) {
  return String(valor == null ? '' : valor).replace(/\D/g, '');
}

function cuitValido(valor) {
  const digitos = soloDigitos(valor);
  if (!/^\d{11}$/.test(digitos)) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((acc, peso, i) => acc + peso * Number(digitos[i]), 0);
  const resto = 11 - (suma % 11);
  const verificador = resto === 11 ? 0 : resto === 10 ? 9 : resto;
  return verificador === Number(digitos[10]);
}

/**
 * Tipo de archivo aceptado en la subida de documentos. Sin tipo informado (algunos
 * teléfonos con HEIC) o con el genérico binario se deja pasar: lo filtra el formulario
 * por extensión.
 */
function tipoArchivoPermitido(contentType) {
  const base = String(contentType || '').split(';')[0].trim().toLowerCase();
  if (!base || base === 'application/octet-stream') return true;
  return TIPOS_ARCHIVO_PERMITIDOS.has(base);
}

/** Devuelve [{ campo, mensaje }]; vacío si el trámite se puede guardar. */
function validarHabilitacion(habilitacion) {
  const errores = [];
  const error = (campo, mensaje) => errores.push({ campo, mensaje });
  const solicitante = (habilitacion && habilitacion.solicitante) || {};
  const inmueble = (habilitacion && habilitacion.inmueble) || {};

  if (!TIPOS_SOLICITUD.includes(solicitante.tipoSolicitud)) {
    error('solicitante.tipoSolicitud', 'El tipo de solicitud no es válido.');
  }

  for (const campo of ['nombre', 'apellido', 'dni', 'domicilioReal', 'codigoPostal', 'localidad', 'provincia', 'mail']) {
    if (!String(solicitante[campo] == null ? '' : solicitante[campo]).trim()) {
      error(`solicitante.${campo}`, 'Dato obligatorio.');
    }
  }
  for (const campo of ['localidad', 'calle', 'rubro']) {
    if (!String(inmueble[campo] == null ? '' : inmueble[campo]).trim()) {
      error(`inmueble.${campo}`, 'Dato obligatorio.');
    }
  }

  for (const [grupo, datos] of [['solicitante', solicitante], ['inmueble', inmueble]]) {
    for (const [campo, max] of Object.entries(LARGOS[grupo])) {
      if (datos[campo] != null && String(datos[campo]).length > max) {
        error(`${grupo}.${campo}`, `No puede tener más de ${max} caracteres.`);
      }
    }
  }

  if (!cuitValido(solicitante.cuit)) {
    error('solicitante.cuit', 'El CUIT debe tener 11 números y ser válido.');
  }
  const cuitPJ = solicitante.cuitPersonaJuridica;
  if (cuitPJ != null && cuitPJ !== '' && !cuitValido(cuitPJ)) {
    error('solicitante.cuitPersonaJuridica', 'El CUIT de la persona jurídica debe tener 11 números y ser válido.');
  }

  const dni = String(solicitante.dni == null ? '' : solicitante.dni).trim();
  if (dni && !/^\d{7,9}$/.test(dni) && !(/^[A-Za-z0-9]{6,12}$/.test(dni) && /[A-Za-z]/.test(dni))) {
    error('solicitante.dni', 'El DNI debe tener entre 7 y 9 números (o ser un número de pasaporte).');
  }

  const telefono = soloDigitos(solicitante.telefono);
  if (telefono.length < 6 || telefono.length > 15) {
    error('solicitante.telefono', 'El teléfono debe tener entre 6 y 15 números.');
  }

  const codigoPostal = String(solicitante.codigoPostal == null ? '' : solicitante.codigoPostal).trim();
  if (codigoPostal && !/^\d{4}$/.test(codigoPostal)) {
    error('solicitante.codigoPostal', 'El código postal debe tener 4 números.');
  }

  const mail = String(solicitante.mail == null ? '' : solicitante.mail).trim();
  if (mail && !MAIL.test(mail)) {
    error('solicitante.mail', 'El correo electrónico no es válido.');
  }

  if (!/^\d{1,6}$/.test(String(inmueble.nro == null ? '' : inmueble.nro).trim())) {
    error('inmueble.nro', 'La altura de la calle debe ser un número entero.');
  }

  return errores;
}

module.exports = { validarHabilitacion, tipoArchivoPermitido, cuitValido, TIPOS_SOLICITUD };
