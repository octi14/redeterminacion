const { Schema, model } = require("mongoose");

const tasaBalnearioImportacionSchema = new Schema(
  {
    fileName: { type: String, required: true },
    hash: String,
    anios: { type: [Number], default: [] },
    legajos: { type: Number, default: 0 },
    filas: { type: Number, default: 0 },
    estado: { type: String, enum: ["publicada", "reemplazada"], default: "publicada" },
    uploadedBy: String,
  },
  { versionKey: false, timestamps: true, collection: "tasabalnearioimportaciones" }
);

module.exports = model("tasaBalnearioImportacion", tasaBalnearioImportacionSchema);
