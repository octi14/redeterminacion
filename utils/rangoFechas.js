function fechaConsulta(valor) {
  if (!valor) return null;
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

function rangoDesdeQuery(query = {}) {
  const desde = fechaConsulta(query.desde);
  const hasta = fechaConsulta(query.hasta);
  if ((query.desde && !desde) || (query.hasta && !hasta)) {
    const error = new Error("Rango de fechas inválido.");
    error.status = 400;
    throw error;
  }
  return { desde, hasta };
}

function filtroCampoFecha(campo, { desde, hasta }) {
  if (!desde && !hasta) return null;
  const rango = {};
  if (desde) rango.$gte = desde;
  if (hasta) rango.$lte = hasta;
  return { [campo]: rango };
}

module.exports = {
  rangoDesdeQuery,
  filtroCampoFecha,
};
