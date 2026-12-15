const { Schema, model } = require("mongoose");

const lineaSchema = new Schema(
  {
    mes: { type: Number, required: true },
    subcuota: { type: Number, required: true },
    vencimiento: { type: Date, required: true },
    importeCentavos: { type: Number, required: true },
    codigoBarra: { type: String, required: true },
  },
  { _id: false }
);

const tasaBalnearioBoletaSchema = new Schema(
  {
    legajo: { type: String, required: true },
    ta: { type: String, default: "28" },
    contribuyente: { type: String, required: true },
    balneario: { type: String, default: "" },
    anio: { type: Number, required: true },
    lineas: { type: [lineaSchema], required: true },
    importeCentavos: { type: Number, required: true },
    importacionId: { type: Schema.Types.ObjectId, ref: "tasaBalnearioImportacion", required: true },
    activa: { type: Boolean, default: false },
  },
  { timestamps: false, versionKey: false, collection: "tasabalnearioboletas" }
);

tasaBalnearioBoletaSchema.index(
  { legajo: 1, anio: 1 },
  { unique: true, partialFilterExpression: { activa: true } }
);
tasaBalnearioBoletaSchema.index({ importacionId: 1 });
tasaBalnearioBoletaSchema.index({ anio: 1, activa: 1 });

module.exports = model("tasaBalnearioBoleta", tasaBalnearioBoletaSchema);
