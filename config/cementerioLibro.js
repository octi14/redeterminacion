// Constantes del libro digital de cementerio (registro de movimientos de óbitos).
// Mantener en sync con Redeterminacion-front/config/cementerioLibro.js.
const { TIPOS_SEPULTURA_KEYS } = require("./cementerioSepulturas");

exports.TIPOS_MOVIMIENTO = ["INHUMACION", "TRASLADO", "EXHUMACION", "OBSERVACION", "LIBRE"];

// Los mismos tipos que ofrece la declaración de la funeraria.
exports.TIPOS_DOCUMENTO_FALLECIDO = ["DNI", "Pasaporte", "Otro"];

// Las observaciones no generan constancia.
exports.TIPOS_SIN_CONSTANCIA = ["OBSERVACION"];

// Movimientos en los que quien carga indica a mano cuántos espacios suma o resta de cada tipo.
// En el resto, el efecto sale de las ubicaciones del movimiento.
exports.TIPOS_CON_MODIFICACION_ESPACIOS = ["OBSERVACION", "LIBRE"];
exports.MAX_MODIFICACION_ESPACIOS = 999;

// Tope del valor que se puede fijar por tipo desde "Actualizar espacios" (evita errores de tipeo).
exports.MAX_ESPACIOS_POR_TIPO = 120;

// La ubicación usa los mismos tipos que las sepulturas con precio y cupos (la fila va dentro del tipo).
exports.TIPOS_UBICACION = TIPOS_SEPULTURA_KEYS;

exports.ESTADOS_OBITO = ["INHUMADO", "EXHUMADO", "TRASLADADO_EXTERNO"];

exports.ORIGENES_OBITO = ["INHUMACION", "RELEVAMIENTO"];

exports.ESTADOS_CIVILES = ["soltero", "casado", "viudo", "divorciado", "union_convivencial", "no_consta"];

exports.UBICACION_CAMPOS = [
  "clase", "numero", "manzana", "lote", "cuadra",
  "letra", "seccion", "sector", "placa", "ataud", "catreTablon",
];

// Entrada libre (a prueba): todos los datos del libro como texto, sin validar ni crear un óbito.
// Sirve para ver qué carga el personal y detectar usos que los demás movimientos no cubren.
exports.ENTRADA_LIBRE_CAMPOS = [
  "movimiento", "fecha", "numeroOrden", "foja", "libretaNumero",
  "apellido", "nombre", "documento", "domicilio", "nacionalidad", "edad", "estadoCivil",
  "fechaFallecimiento", "registroCivilActa", "causa", "facultativo",
  "familiarNombre", "familiarDomicilio", "familiarTelefono",
  "ubicacionTipo", ...exports.UBICACION_CAMPOS, "origenDestino",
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
