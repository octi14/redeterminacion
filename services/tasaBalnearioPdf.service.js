const fs = require("fs");
const path = require("path");
const fontkit = require("@pdf-lib/fontkit");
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

function etiqueta(linea, lineas) {
  if ((lineas || []).length < 2) return "Canon";
  return linea.subcuota === 0 ? "Canon" : "Adicional";
}

const AVISO_CANON = [
  "La Municipalidad de Villa Gesell recuerda que el vencimiento de la primera cuota del canon correspondiente a las Unidades Turísticas Fiscales se fija conforme lo establecido en los Pliegos de Bases y Condiciones de las distintas adjudicaciones para el día 15 de enero de 2027.",
  "De igual manera el vencimiento de la segunda cuota del canon será el 10 de febrero de 2027.",
  "Se recuerda tener al día el pago del canon establecido para la temporada 2026/2027, como asimismo haber suscripto la adenda contractual por el incremento establecido conforme el aumento de las tarifas de explotación y la garantía contractual por el mismo concepto, siendo estas cuestiones habilitantes de la caducidad de la concesión.",
];

function wrapLines(font, value, size, maxWidth) {
  const words = texto(value).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (current && font.widthOfTextAtSize(next, size) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawHeader(page, regular, bold, boleta) {
  const y0 = 884;
  const paso = 9;
  drawText(page, regular, "Contribuyente:", 28, y0);
  drawText(page, bold, boleta.contribuyente, 98, y0, { maxWidth: 470 });
  drawText(page, regular, "Balneario:", 28, y0 - paso);
  drawText(page, bold, boleta.balneario || "-", 82, y0 - paso, { maxWidth: 480 });
  drawText(page, regular, `Legajo: ${boleta.legajo}`, 28, y0 - paso * 2);
  drawText(page, regular, `Año: ${boleta.anio}`, 28, y0 - paso * 3);

  const size = 7.4;
  const leading = 8.6;
  let y = y0 - paso * 3 - 14;
  AVISO_CANON.forEach((parrafo, index) => {
    if (index) y -= 3;
    wrapLines(regular, parrafo, size, 556).forEach((line) => {
      drawText(page, regular, line, 28, y, { size });
      y -= leading;
    });
  });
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
      }
    }
  }

  return Buffer.from(await output.save());
};
