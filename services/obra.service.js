let Obra = require("../models/obra.model");

const transformSort = (sort) => {
  const result = {};
  Object.entries(sort).forEach((entry) => {
    const [key, value] = entry;
    result[key] = value ? 1 : -1;
  });
  return result;
};

exports.findAll = async function () {
  try {
    // const transformedSort = transformSort(sort);
    return await Obra.find()
    // .sort(transformedSort).skip(skip).limit(limit);
  } catch (e) {
    console.error(e);
    throw Error("Error getting objects.");
  }
};

exports.create = async function (obraData) {
  const file = new Obra(obraData);
  await file.save();
  return file;
};

exports.update = async function (id, update) {
  return Obra.findOneAndUpdate({ _id: id }, update, {
    new: true,
  });
};

// Elimina la obra con sus certificados y redeterminaciones, como avisa el cartel de la pantalla.
// Antes se borraba solo la obra y lo demás quedaba suelto en la base.
exports.delete = async function (id) {
  const Certificado = require("../models/certificado.model");
  const Redeterminacion = require("../models/redeterminacion.model");
  const obra = await Obra.findById(id);
  if (!obra) return { deletedCount: 0 };
  await Redeterminacion.deleteMany({ obra: obra._id });
  await Certificado.deleteMany({ obra: obra._id });
  return Obra.deleteOne({ _id: obra._id });
};

exports.getById = async function (id) {
  return Obra.findById(id);
};

exports.getByObjeto = async function (objeto) {
  return Obra.find({ objeto: objeto });
};

exports.getMany = async function (ids) {
  return Obra.find().where("_id").in(ids);
};

exports.search = async function (expediente, objeto, adjudicado) {
  let query = {};
  // if (expediente) {
  //   // // busca cualquier obra por el expediente
  //   query.expediente = { $regex: expediente, $options: "i" };
  // }
  if (objeto) {
    // busca cualquier obra por el objeto
    query.objeto = { $regex: objeto, $options: "i" };
  }
  // if (adjudicado) {
  //   // busca cualquier obra por el expediente
  //   query.adjudicado = { $regex: adjudicado, $options: "i" };
  // }
  return Obra.find(query);
};
