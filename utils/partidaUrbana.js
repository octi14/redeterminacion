const LONGITUD_PARTIDA = 8;
const LONGITUD_MAXIMA = 16;

// Claves con las que se busca una partida en la base.
// Una partida de solo números se trata como número: los ceros a la izquierda no cuentan,
// ni en lo que escribe el contribuyente ni en como quedó guardada al importar.
function clavesPartidaParaBusqueda(value) {
  const clave = String(value || "").replace(/\s/g, "").toUpperCase();
  if (!clave) return [];
  const sinCeros = clave.replace(/^0+/, "") || "0";

  if (/^\d+$/.test(clave)) {
    const claves = [];
    for (let largo = sinCeros.length; largo <= LONGITUD_MAXIMA; largo += 1) {
      claves.push(sinCeros.padStart(largo, "0"));
    }
    return claves;
  }

  const padded =
    sinCeros.length < LONGITUD_PARTIDA
      ? sinCeros.padStart(LONGITUD_PARTIDA, "0")
      : clave.length < LONGITUD_PARTIDA
        ? clave.padStart(LONGITUD_PARTIDA, "0")
        : clave;
  return [...new Set([clave, sinCeros, padded])];
}

module.exports = { LONGITUD_PARTIDA, clavesPartidaParaBusqueda };
