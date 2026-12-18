exports.fail = function fail(status, message, extra = {}) {
  const error = new Error(message);
  error.status = status;
  Object.assign(error, extra);
  return error;
};

exports.texto = function texto(value, max = 300) {
  if (value === undefined || value === null) return undefined;
  const limpio = String(value).trim();
  if (!limpio) return undefined;
  return limpio.slice(0, max);
};

exports.normalizar = function normalizar(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
};

exports.escapeRegex = function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

// Documento sin puntos, guiones ni espacios, para que el mismo número coincida se escriba como se escriba.
exports.normalizarDocumento = function normalizarDocumento(value) {
  return String(value || '').replace(/[\s.-]/g, '').toUpperCase();
};
