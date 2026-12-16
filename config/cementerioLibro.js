// Constantes del libro digital de cementerio (registro de movimientos de óbitos).
// Mantener en sync con Redeterminacion-front/config/cementerioLibro.js.
const { TIPOS_SEPULTURA_KEYS } = require("./cementerioSepulturas");

exports.TIPOS_MOVIMIENTO = ["INHUMACION", "TRASLADO", "EXHUMACION", "OBSERVACION"];

// La ubicación usa los mismos tipos que las sepulturas con precio y cupos (la fila va dentro del tipo).
exports.TIPOS_UBICACION = TIPOS_SEPULTURA_KEYS;

exports.ESTADOS_OBITO = ["INHUMADO", "EXHUMADO", "TRASLADADO_EXTERNO"];

exports.ORIGENES_OBITO = ["INHUMACION", "RELEVAMIENTO"];

exports.ESTADOS_CIVILES = ["soltero", "casado", "viudo", "divorciado", "union_convivencial", "no_consta"];

exports.UBICACION_CAMPOS = [
  "clase", "numero", "manzana", "lote", "cuadra",
  "letra", "seccion", "sector", "placa", "ataud", "catreTablon",
];

// Espacios disponibles por tipo antes de cualquier ajuste manual.
// PROVISORIO: reemplazar por los valores reales o fijarlos desde "Actualizar espacios" en el libro.
// Cada inhumación descuenta un espacio, cada exhumación o traslado hacia afuera lo devuelve,
// y un traslado interno devuelve el espacio de origen y descuenta el de destino.
exports.ESPACIOS_INICIALES = {
  urna: 100,
  nicho_fila_1: 100,
  nicho_fila_2: 100,
  nicho_fila_3: 100,
  nicho_fila_4: 100,
  fosa: 100,
};
