const mongoose = require("mongoose");
const config = require("./config.js");
const app = require("./app");
const { loadConfigs, getCachedConfig } = require("./services/configs.service");
const RbacService = require("./services/rbac.service");

mongoose.set("strictQuery", true);

// Se imprime solo el host para verificar la conexion sin exponer credenciales.
const mongoHost = config.MONGO_URL && config.MONGO_URL.match(/@([^/]+)/)?.[1];

// Deja listo el esquema de cuentas de tasa urbana y arranca el publicador programado.
// Si falla no impide levantar el resto del sistema: se registra y se sigue.
async function iniciarTasaUrbana() {
  try {
    const {
      asegurarEsquemaCuentas,
      iniciarPublicadorUrbana,
    } = require("./services/tasaUrbanaPublicacion.service");
    await asegurarEsquemaCuentas();
    iniciarPublicadorUrbana();
  } catch (err) {
    console.error("No se pudo iniciar la publicacion de tasa urbana:", err.message);
  }
}

async function startServer() {
  try {
    await mongoose.connect(config.MONGO_URL);

    console.log("Successfully Established Connection with MongoDB");
    console.log("MongoDB host:", mongoHost || "(no detectado)");

    await RbacService.migrateLegacyCollections();
    console.log("Colecciones de roles verificadas.");

    await loadConfigs();
    console.log("Configuraciones globales cargadas.");

    if (getCachedConfig("maintenanceMode")) {
      console.log("El modo de mantenimiento esta activado.");
    }

    await iniciarTasaUrbana();

    app.listen(config.PORT, config.HOST, function () {
      console.log(`App listening on http://${config.HOST}:${config.PORT}`);
    });
  } catch (err) {
    console.error("Error al iniciar el servidor:", err.message);
    process.exit(1);
  }
}

startServer();
