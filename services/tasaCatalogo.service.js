const TASAS = [
  {
    codigo: "AUTOMOTORES",
    nombre: "Automotores",
    descripcion: "Boletas asociadas al dominio de un vehículo.",
    identificador: "dominio",
    icono: "car-front-fill",
    formatos: ["completo", "simplificado"],
    importacionHabilitada: true,
    tema: {
      principal: "#13875e",
      oscuro: "#075e4a",
      suave: "#e3f5ed",
    },
  },
  {
    codigo: "BALNEARIO",
    nombre: "Canon de balneario",
    descripcion: "Boleta anual asociada al legajo del balneario.",
    identificador: "legajo",
    icono: "umbrella",
    formatos: ["completo"],
    importacionHabilitada: true,
    tema: {
      principal: "#13875e",
      oscuro: "#075e4a",
      suave: "#e3f5ed",
    },
  },
  {
    codigo: "URBANA",
    nombre: "Tasas urbanas",
    descripcion: "Boletas asociadas a la partida municipal.",
    identificador: "partida",
    icono: "buildings",
    formatos: ["completo"],
    importacionHabilitada: true,
    tema: {
      principal: "#13875e",
      oscuro: "#075e4a",
      suave: "#e3f5ed",
    },
  },
];

function listar() {
  return TASAS.map((tasa) => ({ ...tasa }));
}

function obtener(codigo) {
  return TASAS.find((tasa) => tasa.codigo === String(codigo || "").toUpperCase()) || null;
}

function requerir(codigo, { importable = false } = {}) {
  const tasa = obtener(codigo);
  if (!tasa) throw Object.assign(new Error("El tipo de tasa solicitado no existe."), { status: 400 });
  if (importable && !tasa.importacionHabilitada) {
    throw Object.assign(new Error(`La importación de ${tasa.nombre} todavía no está habilitada.`), { status: 409 });
  }
  return tasa;
}

module.exports = { listar, obtener, requerir };
