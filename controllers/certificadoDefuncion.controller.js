const CertificadoDefuncion = require('../models/certificadoDefuncion.model');
const Service = require('../services/certificadoDefuncion.service');
const PeriodoCementerio = require('../models/periodoCementerio.model');
const PeriodoService = require('../services/periodoCementerio.service');
const AuthService = require('../services/cementerioAuth.service');
const StorageService = require('../services/cementerioStorage.service');
const DeclaracionesService = require('../services/cementerioDeclaraciones.service');
const CuposService = require('../services/cementerioCupos.service');
const FunerariaService = require('../services/cementerioFuneraria.service');
const { PRECIOS_SEPULTURA } = require('../config/cementerioSepulturas');

const DOCUMENTOS_OBLIGATORIOS = {
  certificadoDefuncion: 'el certificado de defunción',
  comprobantePagoTasa: 'el comprobante de pago o de exención',
};

// Devuelve los archivos listos para subir; falla si falta alguno o no es PDF o imagen.
function archivosObligatorios(documentos) {
  return Object.keys(DOCUMENTOS_OBLIGATORIOS).map((nombre) => {
    const contenido = documentos && documentos[nombre] && documentos[nombre].contenido;
    if (!contenido || !contenido.data) throw new Error(`Falta adjuntar ${DOCUMENTOS_OBLIGATORIOS[nombre]}.`);
    const archivo = { nombre, contentType: contenido.contentType, data: contenido.data };
    StorageService.validarArchivo(archivo);
    return archivo;
  });
}

exports.getCupos = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requireAnyPermission(user, ['cementerio.read', 'cementerio.update', 'cementerio.admin']);
    const cupos = await CuposService.getCupos();
    return res.status(200).json({ data: cupos });
  } catch (e) {
    return res.status(e.status || 400).json({ message: e.message });
  }
};


exports.getAll = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requireAnyPermission(user, ['cementerio.read', 'cementerio.review', 'cementerio.admin']);
    const filter = AuthService.canAccessAllCemetery(user) ? {} : { funerariaId: user.funerariaId };
    const items = await Service.findAll(filter);
    return res.status(200).json({ data: items });
  } catch (e) {
    return res.status(e.status || 400).json({ message: e.message });
  }
};

// Crea un certificado, sube documentos a S3 y guarda URLs
exports.add = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requirePermission(user, 'cementerio.update');
    const recibido = req.body && req.body.certificado || {};
    const funerariaId = AuthService.resolveFunerariaId(user, recibido.funerariaId);

    const funeraria = await FunerariaService.exigirActiva(funerariaId);
    const faltantes = FunerariaService.camposFaltantes(funeraria);
    if (faltantes.length) {
      return res.status(409).json({
        message: 'Completá los datos de la funeraria antes de cargar fallecidos.',
        code: 'FUNERARIA_DATOS_INCOMPLETOS',
        faltantes,
      });
    }

    // Todo se valida antes de subir archivos: si algo falla no quedan huérfanos en S3.
    const formData = Service.camposEditables(recibido);
    Service.validarCampos(formData, { completo: true });
    const archivos = archivosObligatorios(recibido.documentos);

    const periodo = await PeriodoService.getOrCreateOpenPeriod(funerariaId);
    if (periodo.estado !== 'ABIERTO') return res.status(409).json({ message: 'No hay un período abierto para la funeraria.' });

    if (await CuposService.isAgotado(formData.tipoSepultura)) {
      return res.status(409).json({ message: 'No quedan cupos disponibles para el tipo de sepultura seleccionado.' });
    }

    formData.precioAplicado = PRECIOS_SEPULTURA[formData.tipoSepultura];
    formData.funerariaId = funerariaId;
    formData.periodoId = periodo._id;
    formData.creadoPorUsuarioId = user._id;
    formData.modificadoPorUsuarioId = user._id;
    formData.estadoRevisionPago = 'PENDIENTE';
    formData.documentos = { documentos: [] };

    for (const archivo of archivos) {
      const url = await StorageService.uploadBase64({ folder: `cementerio/fallecidos/${periodo._id}`, ...archivo });
      formData.documentos.documentos.push({ nombreDocumento: archivo.nombre, url });
    }

    const created = await Service.create(formData);
    return res.status(201).json({ message: 'éxito.', data: created._id });
  } catch (e) {
    return res.status(e.status || 400).json({ message: e.message });
  }
};

exports.update = async (req, res) => {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requirePermission(user, 'cementerio.update');
    const { id } = req.params;
    const payload = Service.camposEditables(req.body && (req.body.certificado || req.body));
    const current = await CertificadoDefuncion.findById(id);
    if (!current) return res.status(404).json({ error: 'Documento no encontrado' });
    AuthService.ensureFunerariaAccess(user, current.funerariaId);
    await FunerariaService.exigirActiva(current.funerariaId);
    const periodo = await PeriodoCementerio.findById(current.periodoId);
    if (!periodo || periodo.estado !== 'ABIERTO') {
      return res.status(409).json({ message: 'El período está cerrado y no admite modificaciones.' });
    }
    Service.validarCampos(payload);
    if (payload.tipoSepultura && payload.tipoSepultura !== String(current.tipoSepultura)) {
      if (await CuposService.isAgotado(payload.tipoSepultura)) {
        return res.status(409).json({ message: 'No quedan cupos disponibles para el tipo de sepultura seleccionado.' });
      }
      // Si el tipo no cambia se conserva el precio con el que se declaró.
      payload.precioAplicado = PRECIOS_SEPULTURA[payload.tipoSepultura];
    }
    payload.modificadoPorUsuarioId = user._id;
    const updated = await Service.update(id, payload);
    if (!updated) return res.status(404).json({ error: 'Documento no encontrado' });
    return res.status(200).json(updated);
  } catch (e) {
    return res.status(e.status || 400).json({ message: e.message });
  }
};

exports.updateLazy = async (req, res) => {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requirePermission(user, '*');
    const { id } = req.params;
    const payload = req.body && (req.body.certificado || req.body);
    const updated = await Service.updateLazy(id, payload);
    if (!updated) return res.status(404).json({ error: 'Documento no encontrado' });
    return res.status(200).json(updated);
  } catch (e) {
    return res.status(e.status || 400).json({ message: e.message });
  }
};

exports.delete = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requirePermission(user, 'cementerio.update');
    const { id } = req.params;
    const item = await CertificadoDefuncion.findById(id);
    if (!item) return res.status(404).json({ message: 'Registro no encontrado.' });
    AuthService.ensureFunerariaAccess(user, item.funerariaId);
    await FunerariaService.exigirActiva(item.funerariaId);
    const periodo = await PeriodoCementerio.findById(item.periodoId);
    if (!periodo || periodo.estado !== 'ABIERTO') return res.status(409).json({ message: 'El período está cerrado.' });
    if (await DeclaracionesService.obitoVinculado(id)) {
      return res.status(409).json({ message: 'No se puede eliminar: el cementerio ya registró la inhumación de este fallecido.' });
    }
    await CertificadoDefuncion.findByIdAndDelete(id);
    return res.status(200).json({ message: 'CertificadoDefuncion eliminado.' });
  } catch (e) {
    return res.status(e.status || 400).json({ message: e.message });
  }
};

exports.getById = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requireAnyPermission(user, ['cementerio.read', 'cementerio.review', 'cementerio.admin']);
    const { id } = req.params;
    const item = await CertificadoDefuncion.findById(id).select('-documentos');
    if (!item) return res.status(404).json({ message: 'Registro no encontrado.' });
    AuthService.ensureFunerariaAccess(user, item.funerariaId);
    return res.status(200).json({ data: item });
  } catch (e) {
    return res.status(e.status || 400).json({ message: e.message });
  }
};

exports.getDocumentosById = async (req, res) => {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requireAnyPermission(user, ['cementerio.read', 'cementerio.review', 'cementerio.admin']);
    const { id } = req.params;
    const item = await CertificadoDefuncion.findById(id).select('documentos funerariaId');
    if (!item) return res.status(404).json({ message: 'no encontrada.' });
    AuthService.ensureFunerariaAccess(user, item.funerariaId);
    const documentosArray = (item.documentos && item.documentos.documentos) || [];
    const documentos = {};
    documentosArray.forEach(doc => {
      documentos[doc.nombreDocumento] = { url: StorageService.getSignedUrl(doc.url) };
    });
    return res.status(200).json({ data: documentos });
  } catch (e) {
    return res.status(e.status || 400).json({ message: e.message });
  }
};


