const { getEspacios } = require('./cementerioEspacios.service');

// Cupos para las funerarias = espacios disponibles del libro de cementerio. Es un único contador:
// lo mueve el personal del cementerio al registrar inhumaciones, exhumaciones y traslados (o un ajuste
// manual), y las funerarias solo lo consultan. Declarar un fallecido no descuenta otro espacio,
// porque sería contar dos veces el mismo entierro.
exports.getCupos = async function () {
  const espacios = await getEspacios();
  return espacios.reduce((acc, espacio) => {
    acc[espacio.tipo] = {
      disponibles: espacio.disponibles,
      agotado: espacio.disponibles <= 0,
    };
    return acc;
  }, {});
};

exports.isAgotado = async function (tipoSepultura) {
  const cupos = await exports.getCupos();
  return Boolean(cupos[tipoSepultura] && cupos[tipoSepultura].agotado);
};
