let MultimediaService = require("../services/multimedia.service");

// Nombre, enlace y categoría son obligatorios, y el enlace tiene que ser una dirección web:
// antes se guardaba cualquier texto, incluso uno con código (`javascript:`).
const ENLACE_VALIDO = /^https?:\/\/\S+$/i;

function validarMultimedia(multimedia) {
  const texto = (valor) => (typeof valor === "string" ? valor.trim() : "");
  const datos = {
    nombre: texto(multimedia?.nombre),
    link: texto(multimedia?.link),
    categoria: texto(multimedia?.categoria),
  };
  if (!datos.nombre || !datos.link || !datos.categoria) {
    throw new Error("Faltan datos: nombre, enlace y categoría son obligatorios.");
  }
  if (!ENLACE_VALIDO.test(datos.link)) {
    throw new Error("El enlace tiene que empezar con http:// o https://");
  }
  return datos;
}

exports.getMultimedias = async function (req, res) {
  try {
    let multimedias = await MultimediaService.findAll();
    return res.status(200).json({
      data: multimedias,
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};

exports.add = async function (req, res) {
  try {
    // TODO: validate req.body
    const multimediaData = validarMultimedia(req.body.multimedia);

    const createdMultimedia = await MultimediaService.create(multimediaData);
    return res.status(201).json({
      message: "Created",
      data: createdMultimedia,
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};

exports.update = async function (req, res) {
  try {
    // TODO: validate req.params and req.body
    const { id } = req.params;
    // const multimedia = await MultimediaService.getById(id);
    const updated = await MultimediaService.update(id, validarMultimedia(req.body.multimedia));

    return res.status(200).json({
      message: "Multimedia modificado.",
      data: updated,
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};

exports.getById = async function (req, res) {
  try {
    // TODO: validate req.params
    const { id } = req.params;
    let multimedia = await MultimediaService.getById(id);
    return res.status(200).json({
      data: multimedia,
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};

exports.delete = async function (req, res) {
  try {
    // TODO: validate req.params and req.body
    const { id } = req.params;

    await MultimediaService.delete(id);

    return res.status(200).json({
      message: "Multimedia eliminado",
    });
  } catch (e) {
    return res.status(400).json({
      message: "No se pudo eliminar",
    });
  }
};

exports.getByCategoria = async function (req, res) {
  try {
    // TODO: validate req.params
    const { categoria } = req.body;
    let multimedia = await MultimediaService.getByCategoria(categoria);
    return res.status(200).json({
      data: multimedia,
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};
