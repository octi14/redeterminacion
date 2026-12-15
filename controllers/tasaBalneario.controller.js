const fs = require("fs");
const User = require("../models/user.model");
const TasaBalnearioBoleta = require("../models/tasaBalnearioBoleta.model");
const TasaBalnearioPdf = require("../services/tasaBalnearioPdf.service");
const TasaBalnearioImportacion = require("../services/tasaBalnearioImportacion.service");

const ROLES_VER = ["admin", "master", "true", "boletas", "hacienda"];
const ROLES_IMPORTAR = ROLES_VER;
const ROLES_CONFIG = ["admin", "master", "true"];

function legajoDe(req, res) {
  const legajo = String(req.params.legajo || "").replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(legajo)) {
    res.status(400).json({ message: "Ingresá un legajo válido." });
    return null;
  }
  return legajo;
}

async function usuario(req) {
  if (!req.auth || !req.auth.sub) return null;
  return User.findById(req.auth.sub).select("username admin").lean();
}

function rol(user) {
  return String(user && user.admin || "").trim().toLowerCase();
}

async function exigir(req, res, roles) {
  const user = await usuario(req);
  if (!user) {
    res.status(401).json({ message: "Autenticación requerida." });
    return null;
  }
  if (!roles.includes(rol(user))) {
    res.status(403).json({ message: "No tenés permisos para esta operación." });
    return null;
  }
  return user;
}

async function puedeConsultar(req) {
  const user = await usuario(req);
  if (user && ROLES_VER.includes(rol(user))) return true;
  return TasaBalnearioImportacion.publicaHabilitada();
}

function clavePeriodo(linea) {
  const date = new Date(linea.vencimiento);
  return `${String(date.getUTCMonth() + 1).padStart(2, "0")}/${date.getUTCFullYear()}`;
}

function periodosDe(boleta) {
  const grupos = new Map();
  for (const linea of boleta.lineas || []) {
    const clave = clavePeriodo(linea);
    if (!grupos.has(clave)) {
      grupos.set(clave, {
        periodo: clave,
        anio: new Date(linea.vencimiento).getUTCFullYear(),
        cuota: new Date(linea.vencimiento).getUTCMonth() + 1,
        importeCentavos: 0,
        vencimiento: linea.vencimiento,
      });
    }
    grupos.get(clave).importeCentavos += linea.importeCentavos;
  }
  return [...grupos.values()].sort((a, b) => a.anio - b.anio || a.cuota - b.cuota);
}

function nombreArchivo(req) {
  try {
    return decodeURIComponent(req.get("x-file-name") || "canon-balneario.xlsx").slice(0, 180);
  } catch (_) {
    return "canon-balneario.xlsx";
  }
}

function limpiarTemporal(archivo) {
  if (archivo) return fs.promises.unlink(archivo.path).catch(() => {});
  return Promise.resolve();
}

exports.configuracion = async function configuracion(_req, res) {
  try {
    const habilitada = await TasaBalnearioImportacion.publicaHabilitada();
    return res.status(200).json({ data: { habilitada } });
  } catch (error) {
    return res.status(500).json({ message: "No se pudo consultar la configuración." });
  }
};

exports.actualizarConfiguracion = async function actualizarConfiguracion(req, res) {
  try {
    if (!(await exigir(req, res, ROLES_CONFIG))) return;
    const habilitada = await TasaBalnearioImportacion.actualizarPublica(req.body && req.body.habilitada);
    return res.status(200).json({ data: { habilitada } });
  } catch (error) {
    return res.status(500).json({ message: "No se pudo guardar la configuración." });
  }
};

exports.listarImportaciones = async function listarImportaciones(req, res) {
  try {
    if (!(await exigir(req, res, ROLES_IMPORTAR))) return;
    const data = await TasaBalnearioImportacion.listarImportaciones();
    return res.status(200).json({ data });
  } catch (error) {
    return res.status(500).json({ message: "No se pudo consultar el historial." });
  }
};

exports.analizar = async function analizar(req, res) {
  const archivo = req.archivoTemporal;
  try {
    if (!(await exigir(req, res, ROLES_IMPORTAR))) return;
    const leido = await TasaBalnearioImportacion.leerArchivo(archivo.path);
    const datos = TasaBalnearioImportacion.resumen(leido.boletas, leido.filas);
    return res.status(200).json({
      data: {
        fileName: nombreArchivo(req),
        ...datos,
        errores: leido.errores,
        advertencias: leido.advertencias,
        listo: leido.errores.length === 0 && leido.boletas.length > 0,
      },
    });
  } catch (error) {
    return res.status(500).json({ message: "No se pudo analizar el archivo." });
  } finally {
    await limpiarTemporal(archivo);
  }
};

exports.publicar = async function publicar(req, res) {
  const archivo = req.archivoTemporal;
  try {
    const user = await exigir(req, res, ROLES_IMPORTAR);
    if (!user) return;
    const resultado = await TasaBalnearioImportacion.publicar({
      filePath: archivo.path,
      fileName: nombreArchivo(req),
      hash: archivo.hash,
      uploadedBy: user.username || "",
    });
    return res.status(200).json({
      data: {
        importacionId: resultado.importacion._id,
        legajos: resultado.legajos,
        filas: resultado.filas,
        anios: resultado.anios,
        advertencias: resultado.advertencias,
      },
    });
  } catch (error) {
    const status = error.status || 500;
    return res.status(status).json({
      message: error.message || "No se pudo publicar el archivo.",
      errores: error.detalle ? error.detalle.errores : undefined,
    });
  } finally {
    await limpiarTemporal(archivo);
  }
};

exports.buscar = async function buscar(req, res) {
  try {
    if (!(await puedeConsultar(req))) {
      return res.status(403).json({ message: "La descarga de canon de balneario no se encuentra disponible." });
    }
    const legajo = legajoDe(req, res);
    if (!legajo) return;
    const boletas = await TasaBalnearioBoleta.find({ legajo, activa: true }).sort({ anio: 1 }).lean();
    if (!boletas.length) return res.status(404).json({ message: "No encontramos un canon activo para ese legajo." });
    const primera = boletas[0];
    return res.status(200).json({
      data: {
        legajo,
        contribuyente: primera.contribuyente,
        balneario: primera.balneario,
        maxPeriodosPorDescarga: 5,
        periodos: boletas.flatMap(periodosDe),
      },
    });
  } catch (error) {
    return res.status(500).json({ message: "No se pudieron consultar las boletas." });
  }
};

exports.descargar = async function descargar(req, res) {
  try {
    if (!(await puedeConsultar(req))) {
      return res.status(403).json({ message: "La descarga de canon de balneario no se encuentra disponible." });
    }
    const legajo = legajoDe(req, res);
    if (!legajo) return;
    const pedidos = [...new Set(Array.isArray(req.body.periodos) ? req.body.periodos.map(String) : [])];
    if (!pedidos.length) return res.status(400).json({ message: "Seleccioná al menos un período para generar el PDF." });
    const anios = [...new Set(pedidos.map((periodo) => Number(String(periodo).split("/")[1])).filter((anio) => anio > 2000))];
    const boletas = await TasaBalnearioBoleta.find({ legajo, anio: { $in: anios }, activa: true }).sort({ anio: 1 }).lean();
    const seleccionadas = boletas.map((boleta) => ({
      ...boleta,
      lineas: (boleta.lineas || []).filter((linea) => pedidos.includes(clavePeriodo(linea))),
    })).filter((boleta) => boleta.lineas.length);
    const encontradas = new Set(seleccionadas.flatMap((boleta) => boleta.lineas.map(clavePeriodo)));
    if (pedidos.some((periodo) => !encontradas.has(periodo))) {
      return res.status(404).json({ message: "Uno o más períodos seleccionados ya no están disponibles." });
    }
    const pdf = await TasaBalnearioPdf.generar(seleccionadas);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="canon-balneario-${legajo}.pdf"`);
    return res.send(pdf);
  } catch (error) {
    console.error("Error al generar boleta de balneario:", error);
    return res.status(500).json({ message: "No se pudo generar el PDF de la boleta." });
  }
};
