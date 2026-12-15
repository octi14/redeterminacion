const fs = require("fs");
const path = require("path");
const fontkit = require("@pdf-lib/fontkit");
const bwipjs = require("bwip-js");
const { PDFDocument, rgb } = require("pdf-lib");
const TasaPdfTemplate = require("./tasaPdfTemplate.service");

const BLACK = rgb(0.08, 0.12, 0.11);
const FONT_REGULAR_PATH = path.join(__dirname, "..", "assets", "fonts", "DejaVuSansCondensed.ttf");
const FONT_BOLD_PATH = path.join(__dirname, "..", "assets", "fonts", "DejaVuSansCondensed-Bold.ttf");
const MESES = { 1: "Enero", 2: "Febrero" };

function texto(value) {
  return value == null ? "" : String(value).trim();
}

function fecha(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

function dinero(centavos) {
  return `$ ${new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format((centavos || 0) / 100)}`;
}

function drawText(page, font, value, x, y, options = {}) {
  const size = options.size || 9;
  const maxWidth = options.maxWidth;
  let result = texto(value);
  if (!result) return;
  if (maxWidth) {
    while (result.length > 1 && font.widthOfTextAtSize(result, size) > maxWidth) result = result.slice(0, -1);
    if (result !== texto(value)) result = `${result.slice(0, -3)}...`;
  }
  page.drawText(result, { x, y, size, font, color: options.color || BLACK });
}

function drawRight(page, font, value, right, y, size = 9) {
  const result = texto(value);
  page.drawText(result, { x: right - font.widthOfTextAtSize(result, size), y, size, font, color: BLACK });
}

function lineasMes(boleta, mes) {
  return (boleta.lineas || []).filter((linea) => linea.mes === mes).sort((a, b) => a.subcuota - b.subcuota);
}

function etiqueta(linea, lineas) {
  if ((lineas || []).length < 2) return "Canon";
  return linea.subcuota === 0 ? "Canon" : "Adicional";
}

function drawHeader(page, regular, bold, boleta) {
  drawText(page, regular, "Contribuyente:", 28, 870);
  drawText(page, bold, boleta.contribuyente, 98, 870, { maxWidth: 190 });
  drawText(page, regular, "Balneario:", 28, 858);
  drawText(page, bold, boleta.balneario || "-", 82, 858, { maxWidth: 200 });
  drawText(page, regular, `Legajo: ${boleta.legajo}`, 28, 846);
  drawText(page, regular, `Año: ${boleta.anio}`, 28, 834);

  drawText(page, bold, "Canon de balneario", 306, 870);
  drawText(page, regular, "Se emite una vez al año.", 306, 856, { size: 8.5 });
  drawText(page, regular, "Se abona en enero y febrero.", 306, 844, { size: 8.5 });
  drawText(page, regular, "Cada talón corresponde a un código de barras.", 306, 832, { size: 8.5, maxWidth: 270 });

  drawText(page, bold, "Sr. Contribuyente:", 28, 787, { size: 8.5 });
  drawText(page, regular, "Conserve esta boleta como comprobante. Aboná enero y febrero con el talón de cada mes.", 28, 776, { size: 8.2, maxWidth: 540 });
  drawText(page, regular, "Municipalidad de Villa Gesell - Departamento de Recaudaciones.", 28, 764, { size: 8.2 });
}

function drawPeriodSummary(page, regular, bold, boleta, column, lineas) {
  if (!lineas.length) return;
  const mes = lineas[0].mes;
  const x = column === 0 ? 28 : 306;
  const right = x + 250;
  const total = lineas.reduce((sum, linea) => sum + linea.importeCentavos, 0);
  drawText(page, bold, `${MESES[mes]} | Año ${boleta.anio}`, x, 681);
  drawText(page, regular, `Legajo: ${boleta.legajo}`, x, 669);
  lineas.forEach((linea, index) => {
    const y = 646 - index * 16;
    drawText(page, regular, etiqueta(linea, lineas), x, y);
    drawRight(page, regular, dinero(linea.importeCentavos), right, y);
  });
  drawText(page, bold, "TOTAL", x, 418);
  drawText(page, regular, fecha(lineas[0].vencimiento), x + 70, 418);
  drawRight(page, bold, dinero(total), right, 418);
}

async function barcodePng(value) {
  return bwipjs.toBuffer({
    bcid: "code128",
    text: texto(value),
    scale: 2,
    height: 10,
    includetext: false,
    padding: 0,
  });
}

async function drawTalon(page, pdf, regular, bold, boleta, column, linea, upper) {
  if (!linea || !linea.codigoBarra) return;
  const x = column === 0 ? 28 : 334;
  const titleX = column === 0 ? 58 : 364;
  const centerX = column === 0 ? 167 : 473;
  const layout = upper
    ? { titleY: 320, nameY: 294, barcodeY: 257, detailY: 228, barcodeHeight: 28 }
    : { titleY: 136, nameY: 111, barcodeY: 75, detailY: 45, barcodeHeight: 26 };
  const barcode = await pdf.embedPng(await barcodePng(linea.codigoBarra));
  const barcodeWidth = Math.min(218, barcode.width * (layout.barcodeHeight / barcode.height));
  const name = texto(boleta.contribuyente);
  const mes = MESES[linea.mes] || "";

  drawText(page, bold, `Talón ${etiqueta(linea, lineasMes(boleta, linea.mes))} · ${mes}`, titleX, layout.titleY, { size: 10 });
  drawText(page, bold, name, centerX - Math.min(110, bold.widthOfTextAtSize(name, 10) / 2), layout.nameY, { size: 10, maxWidth: 220 });
  page.drawImage(barcode, { x: centerX - barcodeWidth / 2, y: layout.barcodeY, width: barcodeWidth, height: layout.barcodeHeight });
  drawText(page, regular, linea.codigoBarra, centerX - 109, layout.barcodeY - 8, { size: 6.2, maxWidth: 218 });
  drawText(page, bold, `Canon de balneario ${boleta.anio}`, x, layout.detailY, { size: 8.8 });
  drawText(page, regular, `Vencimiento: ${fecha(linea.vencimiento)}  ${dinero(linea.importeCentavos)}`, x, layout.detailY - 11, { size: 8.3, maxWidth: 260 });
  drawText(page, regular, `Legajo ${boleta.legajo}`, x, layout.detailY - 22, { size: 8.3, maxWidth: 260 });
}

exports.generar = async function generar(boletas) {
  const output = await PDFDocument.create();
  output.registerFontkit(fontkit);
  const regular = await output.embedFont(fs.readFileSync(FONT_REGULAR_PATH));
  const bold = await output.embedFont(fs.readFileSync(FONT_BOLD_PATH));

  for (const boleta of boletas) {
    const periodos = [];
    for (const linea of boleta.lineas || []) {
      const clave = new Date(linea.vencimiento).toISOString().slice(0, 10);
      let grupo = periodos.find((item) => item.clave === clave);
      if (!grupo) {
        grupo = { clave, lineas: [] };
        periodos.push(grupo);
      }
      grupo.lineas.push(linea);
    }
    periodos.sort((a, b) => a.clave.localeCompare(b.clave));
    for (let index = 0; index < periodos.length; index += 2) {
      const page = await TasaPdfTemplate.crearPagina(output, "BALNEARIO");
      const pair = periodos.slice(index, index + 2);
      drawHeader(page, regular, bold, boleta);
      for (let column = 0; column < pair.length; column += 1) {
        const lineas = pair[column].lineas.sort((a, b) => a.subcuota - b.subcuota);
        drawPeriodSummary(page, regular, bold, boleta, column, lineas);
        await drawTalon(page, output, regular, bold, boleta, column, lineas[0], true);
        await drawTalon(page, output, regular, bold, boleta, column, lineas[1], false);
      }
    }
  }

  return Buffer.from(await output.save());
};
