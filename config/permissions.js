const PERMISSIONS = {
  USERS_READ: "users.read",
  USERS_MANAGE: "users.manage",
  ROLES_READ: "roles.read",
  ROLES_MANAGE: "roles.manage",

  HABILITACIONES_READ: "habilitaciones.read",
  HABILITACIONES_STATUS: "habilitaciones.status",
  HABILITACIONES_EXPORT: "habilitaciones.export",
  HABILITACIONES_VISIBILIDAD: "habilitaciones.visibilidad",

  TURNOS_READ: "turnos.read",
  TURNOS_UPDATE: "turnos.update",

  PAGOS_DOBLES_READ: "pagosDobles.read",
  PAGOS_DOBLES_UPDATE: "pagosDobles.update",
  PAGOS_DOBLES_EXPORT: "pagosDobles.export",

  CEMENTERIO_READ: "cementerio.read",
  CEMENTERIO_UPDATE: "cementerio.update",
  CEMENTERIO_CONFIRM: "cementerio.confirm",
  CEMENTERIO_REVIEW: "cementerio.review",
  CEMENTERIO_ADMIN: "cementerio.admin",
  CEMENTERIO_LIBRO_READ: "cementerio.libro.read",
  CEMENTERIO_LIBRO_WRITE: "cementerio.libro.write",
  CEMENTERIO_LIBRO_ESPACIOS: "cementerio.libro.espacios",
  // Editar los datos de un óbito ya cargado. No se asigna a ningún rol: solo lo tienen los administradores ('*').
  CEMENTERIO_LIBRO_OBITOS_EDIT: "cementerio.libro.obitos.edit",

  COMPRAS_ORDENES_READ: "compras.ordenes.read",
  COMPRAS_ORDENES_UPDATE: "compras.ordenes.update",
  COMPRAS_ORDENES_DELETE: "compras.ordenes.delete",
  COMPRAS_VALES_READ: "compras.vales.read",
  COMPRAS_VALES_UPDATE: "compras.vales.update",
  COMPRAS_VEHICULOS_MANAGE: "compras.vehiculos.manage",
  COMPRAS_DASHBOARD: "compras.dashboard",
  COMPRAS_COMBUSTIBLE_ESTADISTICAS: "compras.combustible.estadisticas",

  HACIENDA_OBRAS_READ: "hacienda.obras.read",
  HACIENDA_OBRAS_UPDATE: "hacienda.obras.update",
  HACIENDA_OBRAS_EXPORT: "hacienda.obras.export",

  HACIENDA_INDICES_READ: "hacienda.indices.read",
  HACIENDA_INDICES_UPDATE: "hacienda.indices.update",

  PAGOS_READ: "pagos.read",

  ABIERTO_ANUAL_READ: "abiertoAnual.read",
  ABIERTO_ANUAL_UPDATE: "abiertoAnual.update",
  ABIERTO_ANUAL_EXPORT: "abiertoAnual.export",
  ABIERTO_ANUAL_ADMIN: "abiertoAnual.admin",

  MAESTRO_COMERCIAL_READ: "maestroComercial.read",
  MAESTRO_COMERCIAL_UPDATE: "maestroComercial.update",

  DASHBOARD_READ: "dashboard.read",
  ACTIVITIES_READ: "activities.read",
  SYSTEM_CONFIG_ADMIN: "system.config.admin",

  // Gestion diaria de boletas: importar, analizar, publicar y programar.
  BOLETAS_MANAGE: "boletas.manage",
  // Todo lo anterior y ademas: habilitar/deshabilitar periodos y cargas, cambiar la
  // configuracion (switches publicos, guardado de original) y descargar el archivo original.
  BOLETAS_ADMIN: "boletas.admin",

  MODERNIZACION_READ: "modernizacion.read",
  MODERNIZACION_UPDATE: "modernizacion.update",
};

const LEGACY_ROLE_PERMISSIONS = {
  admin: [
    "*",
  ],
  master: [
    "*",
  ],
  true: [
    "*",
  ],
};

// Permisos que incluyen a otros: quien tiene la clave tambien tiene los de la lista.
const IMPLIED_PERMISSIONS = {
  "boletas.admin": ["boletas.manage"],
};

module.exports = {
  PERMISSIONS,
  LEGACY_ROLE_PERMISSIONS,
  IMPLIED_PERMISSIONS,
};
