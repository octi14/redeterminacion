const fs = require("fs");
const ExcelJS = require("exceljs");
const mongoose = require("mongoose");
const Config = require("../models/configs.model");
const TasaBalnearioBoleta = require("../models/tasaBalnearioBoleta.model");
const TasaBalnearioImportacion = require("../models/tasaBalnearioImportacion.model");

const CONFIG_PUBLICA = "boletaCanonBalnearioPublica";
const MAX_OBS = 80;
const MESES = new Set([1, 2]);

function texto(value) {
  return String(value == null ? "" : value).trim().replace(/\s+/g, " ");
}

function encabezado(value) {
  return texto(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function valorCelda(cell) {
  if (!cell) return "";
  const value = cell.value;
  if (value && typeof value === "object" && "result" in value) return value.result;
  if (value && typeof value === "object" && Array.isArray(value.richText)) {
    return value.richText.map((item) => item.text).join("");
  }
  if (value && typeof value === "object" && value.text) return value.text;
  return value == null ? "" : value;
}

function importeCentavos(value) {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value * 100);
  let normalized = String(value).replace(/[^\d,.-]/g, "");
  const comma = normalized.lastIndexOf(",");
  const dot = normalized.lastIndexOf(".");
  if (comma > -1 && dot > -1) {
    normalized = dot > comma ? normalized.replace(/,/g, "") : normalized.replace(/\./g, "").replace(",", ".");
  } else if (comma > -1) {
    normalized = normalized.replace(",", ".");
  }
  const number = Number(normalized);
  return Number.isFinite(number) ? Math.round(number * 100) : null;
}

function fecha(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
  }
  if (typeof value === "number" && value > 20000 && value < 80000) {
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86400000);
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  }
  const raw = texto(value);
  let match = raw.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (match) return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  match = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (!match) return null;
  return new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1])));
}

function detectarColumnas(worksheet) {
  const limite = Math.min(worksheet.rowCount || 1, 8);
  for (let rowNumber = 1; rowNumber <= limite; rowNumber += 1) {
    const mapa = {};
    worksheet.getRow(rowNumber).eachCell({ includeEmpty: false }, (cell, col) => {
      const nombre = encabezado(valorCelda(cell));
      if (nombre === "ta") mapa.ta = col;
      else if (nombre === "legajo") mapa.legajo = col;
      else if (nombre === "contribuyente") mapa.contribuyente = col;
      else if (nombre === "balneario") mapa.balneario = col;
      else if (nombre === "cuota") mapa.cuota = col;
      else if (nombre.startsWith("venc")) mapa.vencimiento = col;
      else if (nombre === "capital") mapa.capital = col;
      else if (nombre.startsWith("codigo de barras") || nombre.startsWith("codbarra")) mapa.codigoBarra = col;
    });
    const faltan = ["ta", "legajo", "contribuyente", "balneario", "cuota", "vencimiento", "capital", "codigoBarra"]
      .filter((key) => !mapa[key]);
    if (!faltan.length) return { headerRow: rowNumber, columnas: mapa, faltan: [] };
    if (mapa.legajo && mapa.cuota) return { headerRow: rowNumber, columnas: mapa, faltan };
  }
  return { headerRow: 1, columnas: {}, faltan: ["legajo", "cuota", "capital", "codigoBarra"] };
}

function agregar(lista, fila, mensaje) {
  if (lista.length < MAX_OBS) lista.push({ fila, mensaje });
}

function armarBoletas(filas, errores, advertencias) {
  const grupos = new Map();
  for (const fila of filas) {
    const clave = `${fila.legajo}|${fila.anio}`;
    if (!grupos.has(clave)) grupos.set(clave, []);
    grupos.get(clave).push(fila);
  }

  const boletas = [];
  for (const grupo of grupos.values()) {
    const base = grupo[0];
    const distintas = grupo.some((fila) =>
      fila.contribuyente !== base.contribuyente || fila.balneario !== base.balneario || fila.ta !== base.ta
    );
    if (distintas) {
      agregar(errores, base.fila, `El legajo ${base.legajo} tiene titular, balneario o Ta distintos en el mismo año.`);
      continue;
    }

    const clavesLinea = new Set();
    const lineas = [];
    let duplicada = false;
    for (const fila of grupo) {
      const claveLinea = `${fila.mes}|${fila.subcuota}`;
      if (clavesLinea.has(claveLinea)) {
        duplicada = true;
        agregar(errores, fila.fila, `La cuota ${fila.cuotaTexto} está repetida para el legajo ${fila.legajo}.`);
        continue;
      }
      clavesLinea.add(claveLinea);
      lineas.push({
        mes: fila.mes,
        subcuota: fila.subcuota,
        vencimiento: fila.vencimiento,
        importeCentavos: fila.importeCentavos,
        codigoBarra: fila.codigoBarra,
      });
    }
    if (duplicada) continue;

    for (const mes of [1, 2]) {
      const delMes = lineas.filter((linea) => linea.mes === mes);
      const nombreMes = mes === 1 ? "enero" : "febrero";
      if (!delMes.length) {
        agregar(errores, base.fila, `Al legajo ${base.legajo} le falta la cuota de ${nombreMes}.`);
      } else if (!delMes.some((linea) => linea.subcuota === 0)) {
        agregar(advertencias, base.fila, `La cuota de ${nombreMes} del legajo ${base.legajo} está cargada como (1).`);
      }
    }
    const tieneCanon = (mes) => lineas.some((linea) => linea.mes === mes && linea.subcuota === 0);
    const tieneAdicional = (mes) => lineas.some((linea) => linea.mes === mes && linea.subcuota === 1);
    if (tieneCanon(1) && tieneCanon(2) && tieneAdicional(1) !== tieneAdicional(2)) {
      agregar(advertencias, base.fila, `El legajo ${base.legajo} tiene adicional (1) solo en un mes.`);
    }
    if (!base.balneario) agregar(advertencias, base.fila, `El legajo ${base.legajo} no tiene nombre de balneario.`);

    lineas.sort((a, b) => a.mes - b.mes || a.subcuota - b.subcuota);
    boletas.push({
      legajo: base.legajo,
      ta: base.ta || "28",
      contribuyente: base.contribuyente,
      balneario: base.balneario,
      anio: base.anio,
      lineas,
      importeCentavos: lineas.reduce((total, linea) => total + linea.importeCentavos, 0),
    });
  }
  return boletas;
}

async function leerArchivo(filePath) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const worksheet = workbook.worksheets[0];
  const errores = [];
  const advertencias = [];
  if (!worksheet) {
    agregar(errores, null, "El archivo no tiene hojas.");
    return { boletas: [], errores, advertencias, filas: 0 };
  }

  const detected = detectarColumnas(worksheet);
  if (detected.faltan.length) {
    agregar(errores, detected.headerRow, `Faltan columnas: ${detected.faltan.join(", ")}.`);
    return { boletas: [], errores, advertencias, filas: 0 };
  }

  const filas = [];
  let taDistinta = 0;
  const { columnas } = detected;
  for (let rowNumber = detected.headerRow + 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const tomar = (key) => valorCelda(row.getCell(columnas[key]));
    const crudos = ["legajo", "contribuyente", "cuota", "capital", "codigoBarra"].map(tomar);
    if (crudos.every((value) => texto(value) === "" && !(typeof value === "number"))) continue;

    const legajo = texto(tomar("legajo")).replace(/\s/g, "").toUpperCase();
    const contribuyente = texto(tomar("contribuyente"));
    const balneario = texto(tomar("balneario"));
    const ta = texto(tomar("ta"));
    const cuotaTexto = texto(tomar("cuota")).replace(/\s/g, "");
    const codigoRaw = tomar("codigoBarra");
    const codigoBarra = texto(codigoRaw).toUpperCase();
    const cuota = cuotaTexto.match(/^(\d{4})-(\d{2})\((\d)\)$/);
    const vencimiento = fecha(tomar("vencimiento"));
    const centavos = importeCentavos(tomar("capital"));
    let filaInvalida = false;

    if (!/^[A-Z0-9]{4,12}$/.test(legajo)) {
      agregar(errores, rowNumber, "Legajo inválido.");
      filaInvalida = true;
    }
    if (!contribuyente) {
      agregar(errores, rowNumber, "Falta el contribuyente.");
      filaInvalida = true;
    }
    if (!cuota) {
      agregar(errores, rowNumber, `Cuota inválida (${cuotaTexto || "vacía"}). Se espera AAAA-MM(0) o AAAA-MM(1).`);
      filaInvalida = true;
    } else if (!MESES.has(Number(cuota[2])) || !["0", "1"].includes(cuota[3])) {
      agregar(errores, rowNumber, `La cuota ${cuotaTexto} no es enero/febrero ni subcuota 0 o 1.`);
      filaInvalida = true;
    }
    if (!vencimiento || Number.isNaN(vencimiento.getTime())) {
      agregar(errores, rowNumber, "Vencimiento inválido.");
      filaInvalida = true;
    }
    if (centavos == null || centavos <= 0) {
      agregar(errores, rowNumber, "Capital inválido.");
      filaInvalida = true;
    }
    if (typeof codigoRaw === "number") {
      agregar(errores, rowNumber, "El código de barras llegó como número y puede haber perdido dígitos.");
      filaInvalida = true;
    } else if (!/^[A-Z0-9]{20,80}$/.test(codigoBarra)) {
      agregar(errores, rowNumber, "Código de barras inválido.");
      filaInvalida = true;
    }
    if (ta && ta !== "28") taDistinta += 1;
    if (filaInvalida || !cuota) continue;

    filas.push({
      fila: rowNumber,
      legajo,
      ta: ta || "28",
      contribuyente,
      balneario,
      anio: Number(cuota[1]),
      mes: Number(cuota[2]),
      subcuota: Number(cuota[3]),
      cuotaTexto,
      vencimiento,
      importeCentavos: centavos,
      codigoBarra,
    });
  }

  if (taDistinta) agregar(advertencias, null, `${taDistinta} filas tienen Ta distinto de 28.`);
  if (!filas.length && !errores.length) agregar(errores, null, "El archivo no tiene filas de canon.");

  const boletas = armarBoletas(filas, errores, advertencias);
  return { boletas, errores, advertencias, filas: filas.length };
}

function resumen(boletas, filas) {
  const anios = [...new Set(boletas.map((boleta) => boleta.anio))].sort();
  const conAdicional = boletas.filter((boleta) => boleta.lineas.some((linea) => linea.subcuota === 1)).length;
  return { filas, legajos: boletas.length, anios, conAdicional };
}

async function publicaHabilitada() {
  const config = await Config.findOne({ key: CONFIG_PUBLICA });
  return Boolean(config && config.value === true);
}

async function actualizarPublica(habilitada) {
  await Config.findOneAndUpdate(
    { key: CONFIG_PUBLICA },
    { key: CONFIG_PUBLICA, value: Boolean(habilitada), description: "Muestra la descarga pública del canon de balneario." },
    { upsert: true, new: true }
  );
  return Boolean(habilitada);
}

async function publicar({ filePath, fileName, hash, uploadedBy }) {
  const leido = await leerArchivo(filePath);
  if (leido.errores.length || !leido.boletas.length) {
    const error = new Error("El archivo tiene errores y no se puede publicar.");
    error.status = 400;
    error.detalle = leido;
    throw error;
  }

  const datos = resumen(leido.boletas, leido.filas);
  const session = await mongoose.startSession();
  let importacion;
  try {
    await session.withTransaction(async () => {
      const creadas = await TasaBalnearioImportacion.create([{
        fileName,
        hash,
        anios: datos.anios,
        legajos: datos.legajos,
        filas: datos.filas,
        estado: "publicada",
        uploadedBy,
      }], { session });
      importacion = creadas[0];
      await TasaBalnearioBoleta.updateMany(
        { anio: { $in: datos.anios }, activa: true },
        { $set: { activa: false } },
        { session }
      );
      await TasaBalnearioBoleta.insertMany(leido.boletas.map((boleta) => ({
        ...boleta,
        importacionId: importacion._id,
        activa: true,
      })), { session });
      await TasaBalnearioImportacion.updateMany(
        { _id: { $ne: importacion._id }, estado: "publicada", anios: { $in: datos.anios } },
        { $set: { estado: "reemplazada" } },
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  return { importacion, ...datos, advertencias: leido.advertencias };
}

async function listarImportaciones() {
  return TasaBalnearioImportacion.find().sort({ createdAt: -1 }).limit(30).lean();
}

module.exports = {
  leerArchivo,
  resumen,
  publicaHabilitada,
  actualizarPublica,
  publicar,
  listarImportaciones,
};
