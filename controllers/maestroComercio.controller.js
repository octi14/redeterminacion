let MaestroComercioService = require("../services/maestroComercio.service");

// Solo números o texto de dígitos: un objeto en el cuerpo ({"$gt":0}) no pasa.
function aEnteroPositivo(valor) {
  if (typeof valor !== "number" && typeof valor !== "string") return null;
  const texto = String(valor).trim();
  if (!/^\d{1,15}$/.test(texto)) return null;
  const numero = Number(texto);
  return Number.isSafeInteger(numero) && numero > 0 ? numero : null;
}

exports.getAll = async function (req, res) {
  try {
    // const { sort, skip, limit } = req.pagination;
    let registros = await MaestroComercioService.findAll(
      // sort, skip, limit
      );
    return res.status(200).json({
      data: registros,
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};

exports.create = async function(req, res) {
  try {
    const fileContent = req.body.file;

    // Llamar al servicio para procesar el archivo CSV
    await MaestroComercioService.processCSV(fileContent);

    res.status(200).send('Archivo CSV procesado correctamente');
  } catch (error) {
    console.error(error);
    res.status(500).send('Error al procesar el archivo CSV');
  }
}

exports.update = async function (req, res) {
  try {
    const { id } = req.params;
    const {
      legajo,
      cuit,
      denominacion,
      mail,
      titular,
      telefono,
      dfe,
    } = req.body.maestro;

    const updated = await MaestroComercioService.update(id, {
      legajo,
      cuit,
      denominacion,
      mail,
      titular,
      telefono,
      dfe,
    });

    if (!updated) {
      return res.status(404).json({
        message: "Registro de maestro comercial no encontrado.",
      });
    }

    return res.status(200).json({
      message: "Registro de maestro comercial modificado.",
      data: updated,
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};

exports.delete = async function (req, res) {
  try {
    // TODO: validate req.params
    const { id } = req.params;

    await MaestroComercioService.delete(id);

    return res.status(200).json({
      message: "Registro de maestro comercial eliminado.",
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};

exports.getSingle = async function (req, res) {
  try {
    // Consulta pública (formulario de abierto anual): solo se aceptan números y
    // solo se responde si el comercio existe y su DFE. El resto del maestro
    // (titular, mail, teléfono) se lee con permiso por GET /maestro.
    const body = req.body || {};
    const cuit = aEnteroPositivo(body.cuit);
    const legajo = aEnteroPositivo(body.legajo);
    if (cuit == null || legajo == null) {
      return res.status(400).json({
        message: "CUIT o legajo inválidos.",
      });
    }
    const encontrados = await MaestroComercioService.search({ cuit, legajo });
    return res.status(200).json({
      data: encontrados.map((registro) => ({ dfe: registro.dfe })),
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};

exports.search = async function (req, res) {
  try {
    const { obra } = req.body;
    let certificados = await MaestroComercioService.search(obra);
    return res.status(200).json({
      data: certificados,
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};
