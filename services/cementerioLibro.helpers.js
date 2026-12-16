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
