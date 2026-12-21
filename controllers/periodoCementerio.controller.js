const PeriodoCementerio = require('../models/periodoCementerio.model');
const CertificadoDefuncion = require('../models/certificadoDefuncion.model');
const PeriodoService = require('../services/periodoCementerio.service');
const AuthService = require('../services/cementerioAuth.service');
const StorageService = require('../services/cementerioStorage.service');
const Funeraria = require('../models/funeraria.model');
const FunerariaService = require('../services/cementerioFuneraria.service');

const sendError = (res, error) => res.status(error.status || 400).json({ message: error.message });
const fail = (status, message) => Object.assign(new Error(message), { status });

const MAX_MOTIVO = 500;

// Un rechazo siempre lleva motivo: es lo que la funeraria lee para saber qué corregir.
function leerRevision(body = {}) {
  const { estado } = body;
  if (!['APROBADO', 'RECHAZADO'].includes(estado)) throw fail(400, 'Estado de revisión inválido.');
  if (estado === 'APROBADO') return { estado };
  const motivo = typeof body.observacion === 'string' ? body.observacion.trim() : '';
  if (!motivo) throw fail(400, 'Escribí el motivo del rechazo.');
  if (motivo.length > MAX_MOTIVO) throw fail(400, `El motivo no puede superar los ${MAX_MOTIVO} caracteres.`);
  return { estado, motivo };
}

// La funeraria solo corrige períodos propios que Recaudaciones le devolvió.
async function obtenerPeriodoDevuelto(req) {
  const user = await AuthService.getUser(req);
  AuthService.requirePermission(user, 'cementerio.confirm');
  const periodo = await PeriodoCementerio.findById(req.params.periodoId);
  if (!periodo) throw fail(404, 'Período no encontrado.');
  AuthService.ensureFunerariaAccess(user, periodo.funerariaId);
  await FunerariaService.exigirActiva(periodo.funerariaId);
  if (periodo.estado !== 'RECHAZADO') throw fail(409, 'El período no está devuelto para corregir.');
  return { user, periodo };
}

async function subirComprobante(folder, comprobante) {
  if (!comprobante || !comprobante.data) throw fail(400, 'Falta adjuntar el comprobante nuevo.');
  const { nombre, contentType, data } = comprobante;
  return StorageService.uploadBase64({ folder, nombre, contentType, data });
}

exports.getAll = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requireAnyPermission(user, ['cementerio.review', 'cementerio.admin']);
    if (AuthService.canAccessAllCemetery(user)) {
      const funerarias = await Funeraria.find({ activa: true }).select('_id');
      await Promise.all(funerarias.map(item => PeriodoService.getOrCreateOpenPeriod(item._id)));
    }
    return res.status(200).json({ data: await PeriodoService.getPeriods() });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.getMine = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requireAnyPermission(user, ['cementerio.read', 'cementerio.update', 'cementerio.admin']);
    const funerariaId = AuthService.canAccessAllCemetery(user) ? req.query.funerariaId : user.funerariaId;
    if (!funerariaId) throw Object.assign(new Error('Debe seleccionar o tener asociada una funeraria.'), { status: 400 });
    // A una funeraria inactiva no se le abre un período nuevo: solo consulta lo que ya tiene.
    const funeraria = await FunerariaService.obtener(funerariaId);
    if (funeraria.activa !== false) await PeriodoService.getOrCreateOpenPeriod(funerariaId);
    return res.status(200).json({ data: await PeriodoService.getPeriods({ funerariaId }) });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.getById = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requireAnyPermission(user, ['cementerio.read', 'cementerio.review', 'cementerio.admin']);
    const periodo = await PeriodoService.getPeriodWithDetails(req.params.id);
    if (!periodo) return res.status(404).json({ message: 'Período no encontrado.' });
    AuthService.ensureFunerariaAccess(user, periodo.funerariaId);
    return res.status(200).json({ data: periodo });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.confirm = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requirePermission(user, 'cementerio.confirm');
    const periodo = await PeriodoCementerio.findById(req.params.id);
    if (!periodo) return res.status(404).json({ message: 'Período no encontrado.' });
    AuthService.ensureFunerariaAccess(user, periodo.funerariaId);
    await FunerariaService.exigirActiva(periodo.funerariaId);
    if (periodo.estado !== 'PENDIENTE_CONFIRMACION') {
      return res.status(409).json({ message: 'El período no está listo para confirmar.' });
    }

    const comprobante = req.body.comprobantePagoMensual;
    if (!comprobante || !comprobante.data) return res.status(400).json({ message: 'Debe adjuntar el comprobante mensual.' });
    const url = await StorageService.uploadBase64({
      folder: `cementerio/periodos/${periodo._id}`,
      nombre: comprobante.nombre,
      contentType: comprobante.contentType,
      data: comprobante.data,
    });
    const fallecidos = await CertificadoDefuncion.find({ periodoId: periodo._id }).lean();
    const resumen = PeriodoService.calculateSummary(fallecidos);
    periodo.comprobantePagoMensual = { nombre: comprobante.nombre, contentType: comprobante.contentType, url };
    periodo.resumenConfirmado = resumen.detalle;
    periodo.totalConfirmado = resumen.total;
    periodo.estado = 'EN_PROCESO';
    periodo.estadoRevisionPagoMensual = 'PENDIENTE';
    periodo.fechaConfirmacion = new Date();
    periodo.confirmadoPorUsuarioId = user._id;
    await periodo.save();
    return res.status(200).json({ data: await PeriodoService.getPeriodWithDetails(periodo._id) });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.reviewIndividual = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requirePermission(user, 'cementerio.review');
    const periodo = await PeriodoCementerio.findById(req.params.periodoId);
    if (!periodo || periodo.estado !== 'EN_PROCESO') return res.status(409).json({ message: 'El período no está en proceso.' });
    const { estado, motivo } = leerRevision(req.body);
    const fallecido = await CertificadoDefuncion.findOne({ _id: req.params.fallecidoId, periodoId: periodo._id });
    if (!fallecido) return res.status(404).json({ message: 'Fallecido no encontrado en el período.' });
    fallecido.estadoRevisionPago = estado;
    fallecido.observacionRevisionPago = motivo;
    fallecido.revisadoPorUsuarioId = user._id;
    fallecido.fechaRevisionPago = new Date();
    // Los certificados anteriores a los datos ampliados del responsable no tienen todos los campos obligatorios.
    await fallecido.save({ validateModifiedOnly: true });
    return res.status(200).json({ data: fallecido });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.reviewMonthly = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requirePermission(user, 'cementerio.review');
    const { estado, motivo } = leerRevision(req.body);
    const periodo = await PeriodoCementerio.findOneAndUpdate(
      { _id: req.params.periodoId, estado: 'EN_PROCESO' },
      motivo
        ? { $set: { estadoRevisionPagoMensual: estado, observacionPagoMensual: motivo } }
        : { $set: { estadoRevisionPagoMensual: estado }, $unset: { observacionPagoMensual: '' } },
      { new: true },
    );
    if (!periodo) return res.status(409).json({ message: 'El período no está en proceso.' });
    return res.status(200).json({ data: periodo });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.resolve = async function (req, res) {
  try {
    const user = await AuthService.getUser(req);
    AuthService.requirePermission(user, 'cementerio.review');
    const periodo = await PeriodoCementerio.findById(req.params.id);
    if (!periodo || periodo.estado !== 'EN_PROCESO') return res.status(409).json({ message: 'El período no está en proceso.' });
    const estado = req.body.estado;
    if (!['APROBADO', 'RECHAZADO'].includes(estado)) return res.status(400).json({ message: 'Estado final inválido.' });
    if (estado === 'APROBADO') {
      const pendientes = await CertificadoDefuncion.countDocuments({ periodoId: periodo._id, estadoRevisionPago: { $ne: 'APROBADO' } });
      if (pendientes || periodo.estadoRevisionPagoMensual !== 'APROBADO') {
        return res.status(409).json({ message: 'Deben aprobarse todos los comprobantes antes de aprobar el período.' });
      }
    } else {
      const rechazados = await CertificadoDefuncion.find({ periodoId: periodo._id, estadoRevisionPago: 'RECHAZADO' })
        .select('observacionRevisionPago').lean();
      const motivos = rechazados.map(item => item.observacionRevisionPago);
      if (periodo.estadoRevisionPagoMensual === 'RECHAZADO') motivos.push(periodo.observacionPagoMensual);
      if (!motivos.length) {
        return res.status(409).json({ message: 'Para devolver el período tenés que rechazar al menos un comprobante.' });
      }
      if (motivos.some(motivo => !motivo)) {
        return res.status(409).json({ message: 'Hay comprobantes rechazados sin motivo. Escribilo antes de devolver el período.' });
      }
    }
    periodo.estado = estado;
    periodo.fechaResolucion = new Date();
    periodo.resueltoPorUsuarioId = user._id;
    periodo.observacionResolucion = req.body.observacion;
    await periodo.save();
    return res.status(200).json({ data: await PeriodoService.getPeriodWithDetails(periodo._id) });
  } catch (error) {
    return sendError(res, error);
  }
};

// ---------- Corrección de un período devuelto ----------
exports.correctIndividual = async function (req, res) {
  try {
    const { user, periodo } = await obtenerPeriodoDevuelto(req);
    const fallecido = await CertificadoDefuncion.findOne({ _id: req.params.fallecidoId, periodoId: periodo._id });
    if (!fallecido) throw fail(404, 'Fallecido no encontrado en el período.');
    if (fallecido.estadoRevisionPago !== 'RECHAZADO') throw fail(409, 'Solo se pueden reemplazar los comprobantes rechazados.');

    const url = await subirComprobante(`cementerio/fallecidos/${periodo._id}`, req.body.comprobante);
    if (!fallecido.documentos) fallecido.documentos = { documentos: [] };
    const { documentos } = fallecido.documentos;
    const actual = documentos.find(item => item.nombreDocumento === 'comprobantePagoTasa');
    fallecido.rechazosPago.push({
      motivo: fallecido.observacionRevisionPago,
      url: actual && actual.url,
      fechaCorreccion: new Date(),
      corregidoPorUsuarioId: user._id,
    });
    if (actual) actual.url = url;
    else documentos.push({ nombreDocumento: 'comprobantePagoTasa', url });
    fallecido.estadoRevisionPago = 'PENDIENTE';
    fallecido.observacionRevisionPago = undefined;
    fallecido.revisadoPorUsuarioId = undefined;
    fallecido.fechaRevisionPago = undefined;
    await fallecido.save({ validateModifiedOnly: true });
    return res.status(200).json({ message: 'El comprobante fue reemplazado.' });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.correctMonthly = async function (req, res) {
  try {
    const { user, periodo } = await obtenerPeriodoDevuelto(req);
    if (periodo.estadoRevisionPagoMensual !== 'RECHAZADO') throw fail(409, 'Solo se pueden reemplazar los comprobantes rechazados.');

    const { comprobante } = req.body;
    const url = await subirComprobante(`cementerio/periodos/${periodo._id}`, comprobante);
    const anterior = periodo.comprobantePagoMensual || {};
    periodo.rechazosPagoMensual.push({
      motivo: periodo.observacionPagoMensual,
      nombre: anterior.nombre,
      contentType: anterior.contentType,
      url: anterior.url,
      fechaCorreccion: new Date(),
      corregidoPorUsuarioId: user._id,
    });
    periodo.comprobantePagoMensual = { nombre: comprobante.nombre, contentType: comprobante.contentType, url };
    periodo.estadoRevisionPagoMensual = 'PENDIENTE';
    periodo.observacionPagoMensual = undefined;
    await periodo.save();
    return res.status(200).json({ message: 'El comprobante fue reemplazado.' });
  } catch (error) {
    return sendError(res, error);
  }
};

exports.resend = async function (req, res) {
  try {
    const { periodo } = await obtenerPeriodoDevuelto(req);
    const rechazados = await CertificadoDefuncion.countDocuments({ periodoId: periodo._id, estadoRevisionPago: 'RECHAZADO' });
    if (rechazados || periodo.estadoRevisionPagoMensual === 'RECHAZADO') {
      throw fail(409, 'Todavía quedan comprobantes rechazados sin reemplazar.');
    }
    periodo.estado = 'EN_PROCESO';
    periodo.fechaReenvio = new Date();
    periodo.fechaResolucion = undefined;
    periodo.resueltoPorUsuarioId = undefined;
    periodo.observacionResolucion = undefined;
    await periodo.save();
    return res.status(200).json({ data: await PeriodoService.getPeriodWithDetails(periodo._id) });
  } catch (error) {
    return sendError(res, error);
  }
};
