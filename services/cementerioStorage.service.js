const AWS = require('aws-sdk');

const s3 = new AWS.S3({
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  region: process.env.AWS_REGION,
});

const allowedMimeTypes = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/bmp',
]);

function isAllowedDocument({ nombre, contentType }) {
  const type = String(contentType || '').toLowerCase();
  const name = String(nombre || '').toLowerCase();
  return allowedMimeTypes.has(type)
    || type.startsWith('image/')
    || /\.(pdf|jpe?g|png|gif|webp|bmp)$/.test(name);
}

// Mismo tope que muestra la pantalla. Se controla acá porque todo lo que se sube pasa por `uploadBase64`.
const MAX_ARCHIVO_MB = 15;

// Tamaño real de un archivo que llega en base64 (4 caracteres cada 3 bytes, menos el relleno).
function pesoEnBytes(data) {
  const texto = String(data);
  const relleno = texto.endsWith('==') ? 2 : texto.endsWith('=') ? 1 : 0;
  return Math.floor(texto.length * 3 / 4) - relleno;
}

exports.validarArchivo = function ({ nombre, contentType, data }) {
  if (!data) throw new Error('El archivo no contiene datos.');
  if (pesoEnBytes(data) > MAX_ARCHIVO_MB * 1024 * 1024) {
    throw new Error(`El archivo supera el máximo de ${MAX_ARCHIVO_MB} MB.`);
  }
  if (!isAllowedDocument({ nombre, contentType })) {
    throw new Error('Solo se permiten archivos PDF o imagen.');
  }
};

exports.uploadBase64 = async function ({ folder = 'cementerio', nombre, contentType, data }) {
  exports.validarArchivo({ nombre, contentType, data });
  const safeName = String(nombre || 'archivo').replace(/[^a-zA-Z0-9._-]/g, '_');
  const result = await s3.upload({
    Bucket: process.env.AWS_BUCKET || 'haciendagesell',
    Key: `${folder}/${Date.now()}_${safeName}`,
    Body: Buffer.from(data, 'base64'),
    ContentType: contentType || 'application/octet-stream',
  }).promise();
  return result.Location;
};

exports.keyFromUrl = function (url) {
  if (!url) return null;
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\/+/, ''));
  } catch (error) {
    return null;
  }
};

exports.getSignedUrl = function (url, expires = 60 * 10) {
  const key = exports.keyFromUrl(url);
  if (!key) return url;
  return s3.getSignedUrl('getObject', {
    Bucket: process.env.AWS_BUCKET || 'haciendagesell',
    Key: key,
    Expires: expires,
  });
};
