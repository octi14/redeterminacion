// Fuente de verdad para los tipos de sepultura y su precio: el que se cobra sale de acá, nunca del navegador.
// Debe mantenerse en sync con TIPOS_SEPULTURA en Redeterminacion-front/config/cementerio.js (ahí solo se muestra).
exports.PRECIOS_SEPULTURA = {
  urna: 3000,
  nicho_fila_1: 23900,
  nicho_fila_2: 31750,
  nicho_fila_3: 23900,
  nicho_fila_4: 13000,
  fosa: 23300,
};

exports.TIPOS_SEPULTURA_KEYS = Object.keys(exports.PRECIOS_SEPULTURA);
