const Habilitacion = require('../models/habilitacion.model');
const HabilitacionService = require('../services/habilitacion.service');
const HabilitacionErrorLogService = require('../services/habilitacionErrorLog.service');
const TicketController = require('../controllers/ticket.controller');
const RbacService = require('../services/rbac.service');
const NotificacionesService = require('../services/notificaciones.service');
const mongoose = require('mongoose');
const { validarHabilitacion, tipoArchivoPermitido } = require('../utils/validarHabilitacion');

const MENSAJE_TIPO_ARCHIVO = 'Formato no permitido. Los documentos tienen que ser PDF o imagen (JPG, PNG, WEBP, HEIC o GIF).';
const ObjectId = mongoose.Types.ObjectId;
const {
  normalizeContentType,
  extensionFromContentType,
  slugifyDocumentoNombre,
  buildDocumentoKey,
  isSafeMongoBackupKey,
  toNumberOrUndefined,
} = require('../utils/s3Documentos');

const AWS = require('aws-sdk');

// Configurar AWS S3
const s3 = new AWS.S3({
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  region: process.env.AWS_REGION,
});

const TURNOS_HABILITACION_STATUSES = new Set([
  'Esperando inspección',
  'Inspeccionado',
  'Prórroga 1',
  'Prórroga 2',
  'Rechazada',
  'Esperando turno',
]);

async function requireHabilitacionUpdatePermissions(req, requirements) {
  const context = await RbacService.getCurrentUserContext(req);
  const missingRequirement = requirements.find((requirement) => {
    const alternatives = Array.isArray(requirement) ? requirement : [requirement];
    return !alternatives.some((permission) => RbacService.can(context.access.permissions, permission));
  });
  if (missingRequirement) {
    const error = new Error('No tiene permisos para realizar esta acción.');
    error.status = 403;
    error.permissions = Array.isArray(missingRequirement) ? missingRequirement : [missingRequirement];
    throw error;
  }
}

function permissionsForHabilitacionUpdate(habilitacion) {
  const requirements = [];
  if (Object.prototype.hasOwnProperty.call(habilitacion, 'visible')) {
    requirements.push('habilitaciones.visibilidad');
  }
  if (habilitacion.status === 'En revisión') {
    // Volver un trámite a "En revisión" es exclusivo del administrador del sitio:
    // '*' solo lo cumple quien tiene el comodín (rol admin o legacy admin/master).
    requirements.push('*');
  } else if (Object.prototype.hasOwnProperty.call(habilitacion, 'status')) {
    requirements.push(
      TURNOS_HABILITACION_STATUSES.has(habilitacion.status)
        ? ['habilitaciones.status', 'turnos.update']
        : 'habilitaciones.status'
    );
  }
  if (!requirements.length) {
    requirements.push('habilitaciones.update');
  }
  return requirements;
}

function canSeeInvisible(req) {
  return RbacService.can(req.access?.permissions || [], 'habilitaciones.visibilidad');
}

function visibleOnlyFilter(req) {
  return canSeeInvisible(req) ? {} : { visible: { $ne: false } };
}

function ensureVisibleAccess(req, habilitacion) {
  if (habilitacion && habilitacion.visible === false && !canSeeInvisible(req)) {
    const error = new Error('El tramite no esta disponible para este usuario.');
    error.status = 404;
    throw error;
  }
}

function safeErrorText(value, max = 2000) {
  if (value == null) return undefined;
  const text = typeof value === 'string' ? value : String(value);
  return text.length > max ? text.slice(0, max) : text;
}

async function registrarErrorTramite(payload) {
  try {
    await HabilitacionErrorLogService.create({
      origen: payload.origen || 'back',
      paso: payload.paso || 'desconocido',
      nroSolicitud: Number.isFinite(Number(payload.nroSolicitud))
        ? Number(payload.nroSolicitud)
        : undefined,
      httpStatus: payload.httpStatus,
      codigoError: safeErrorText(payload.codigoError, 200),
      mensaje: safeErrorText(payload.mensaje, 1000),
      detalle: safeErrorText(payload.detalle, 4000),
      contexto: payload.contexto,
    });
  } catch (logErr) {
    console.error('No se pudo guardar HabilitacionErrorLog:', logErr);
  }
}

/** Endpoint público para que el front registre fallos del flujo de alta. */
exports.logError = async function (req, res) {
  try {
    const body = req.body || {};
    await registrarErrorTramite({
      origen: 'front',
      paso: body.paso || 'front',
      nroSolicitud: body.nroSolicitud,
      httpStatus: body.httpStatus,
      codigoError: body.codigoError,
      mensaje: body.mensaje,
      detalle: body.detalle,
      contexto: body.contexto,
    });
    return res.status(201).json({ message: 'Error registrado.' });
  } catch (e) {
    console.error('Error en logError habilitacion:', e);
    return res.status(500).json({ message: 'No se pudo registrar el error.' });
  }
};

exports.getAll = async function (req, res) {
  try {
    const habilitacions = await HabilitacionService.findAll(visibleOnlyFilter(req));
    return res.status(200).json({
      data: habilitacions,
    });
  } catch (e) {
    return res.status(e.status || 400).json({
      message: e.message,
    });
  }
};

const BUCKET = 'haciendagesell';
const PRESIGN_EXPIRES_SECONDS = 60 * 60;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

function publicObjectUrl(key) {
  const region = process.env.AWS_REGION || 'us-east-1';
  return `https://${BUCKET}.s3.${region}.amazonaws.com/${key}`;
}

function signPutUrl(key, contentType) {
  return s3.getSignedUrl('putObject', {
    Bucket: BUCKET,
    Key: key,
    ContentType: contentType,
    Expires: PRESIGN_EXPIRES_SECONDS,
  });
}

function mapUploads(files, nroTramite) {
  return files.map((file) => {
    const nombreDocumento = file.nombreDocumento;
    if (!nombreDocumento) {
      throw new Error('Cada archivo requiere nombreDocumento.');
    }
    const contentType = normalizeContentType(file.contentType);
    const key = buildDocumentoKey(nombreDocumento, nroTramite, contentType);
    return {
      campo: file.campo || null,
      nombreDocumento,
      contentType,
      key,
      uploadUrl: signPutUrl(key, contentType),
      url: publicObjectUrl(key),
    };
  });
}

/** Extrae la key S3 de una URL pública o firmada (sin mutar el objeto). */
function keyFromStoredUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const path = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
    return path || null;
  } catch (_) {
    return null;
  }
}

/**
 * Resuelve la key S3 del documento (solo lectura: list/head).
 * Preferencia: URL guardada en Mongo → prefijo por nombre + nroTramite.
 */
async function resolveDocumentoS3Key(documento, nroSolicitud) {
  const fromUrl = keyFromStoredUrl(documento.url);
  if (fromUrl) {
    try {
      await s3.headObject({ Bucket: BUCKET, Key: fromUrl }).promise();
      return fromUrl;
    } catch (_) {
      // URL vieja/rota: caer al listado por prefijo (mismo comportamiento histórico).
    }
  }

  const sanitizedNombre = documento.nombreDocumento;
  const altSanitizedNombre =
    documento.nombreDocumento?.replace(/\//g, '_') || 'archivo_desconocido';
  const slugNombre = slugifyDocumentoNombre(documento.nombreDocumento);
  const prefixes = [
    `mongo-backup/${sanitizedNombre}_${nroSolicitud || 'tramite_desconocido'}`,
    `mongo-backup/${altSanitizedNombre}_${nroSolicitud || 'tramite_desconocido'}`,
    `mongo-backup/${slugNombre}_${nroSolicitud || 'tramite_desconocido'}`,
  ];

  for (const prefix of prefixes) {
    const listResponse = await s3
      .listObjectsV2({ Bucket: BUCKET, Prefix: prefix })
      .promise();
    if (listResponse.Contents && listResponse.Contents.length > 0) {
      return listResponse.Contents[0].Key;
    }
  }

  throw new Error(
    `No se encontraron archivos para el prefijo: ${prefixes[0]} ni para ${prefixes[1]}`
  );
}

/**
 * Reserva nro de trámite (salvo que ya venga nroSolicitud) y firma URLs PUT a S3.
 * El navegador sube los binarios directo a S3 (no pasan por la RAM del dyno).
 *
 * CORS del bucket `haciendagesell` (requerido para el PUT desde el browser):
 * AllowedOrigins: https://haciendavgesell.gob.ar, https://www.haciendavgesell.gob.ar
 *   (y el front de Heroku si sigue en uso)
 * AllowedMethods: PUT, GET, HEAD, POST
 * AllowedHeaders: Content-Type, *
 * ExposeHeaders: ETag
 * Si CORS no cubre el origen, el front cae a POST /habilitaciones/upload-proxy.
 */
exports.presignDocumentos = async function (req, res) {
  try {
    const files = req.body.files;
    if (!Array.isArray(files) || files.length === 0) {
      return res.status(400).json({
        message: 'Se requiere files: [{ nombreDocumento, contentType }].',
      });
    }

    // Se controla antes de reservar el número de trámite.
    const noPermitido = files.find((file) => !tipoArchivoPermitido(file && file.contentType));
    if (noPermitido) {
      return res.status(400).json({
        message: MENSAJE_TIPO_ARCHIVO,
        nombreDocumento: noPermitido.nombreDocumento,
      });
    }

    let nroTramite;
    const existingNro = req.body.nroSolicitud;
    if (existingNro != null && existingNro !== '') {
      nroTramite = Number(existingNro);
      if (!Number.isFinite(nroTramite)) {
        return res.status(400).json({
          message: 'nroSolicitud inválido.',
        });
      }
    } else {
      nroTramite = await TicketController.getCurrent();
      if (nroTramite == null || typeof nroTramite === 'string') {
        await registrarErrorTramite({
          origen: 'back',
          paso: 'presign-ticket',
          httpStatus: 500,
          mensaje: 'No se pudo reservar el número de trámite.',
          detalle: typeof nroTramite === 'string' ? nroTramite : 'ticket null',
        });
        return res.status(500).json({
          message: 'No se pudo reservar el número de trámite.',
        });
      }
    }

    const uploads = mapUploads(files, nroTramite);

    return res.status(200).json({
      data: { nroTramite, uploads },
    });
  } catch (e) {
    console.error('Error presign documentos:', e);
    await registrarErrorTramite({
      origen: 'back',
      paso: 'presign',
      nroSolicitud: req.body && req.body.nroSolicitud,
      httpStatus: 400,
      codigoError: e.code || e.name,
      mensaje: e.message,
      detalle: e.stack,
      contexto: {
        filesCount: Array.isArray(req.body && req.body.files) ? req.body.files.length : 0,
      },
    });
    return res.status(400).json({
      message: e.message,
    });
  }
};

/**
 * Fallback si el PUT directo a S3 falla (CORS, 403, red).
 * Recibe UN archivo binario (máx. 15 MB). No usa base64.
 */
exports.uploadProxy = async function (req, res) {
  try {
    const nroSolicitud = req.headers['x-nro-solicitud'];
    const nombreHeader = req.headers['x-nombre-documento'] || '';
    const keyHeader = req.headers['x-s3-key'] || '';
    let nombreDocumento = String(nombreHeader);
    let keyFromClient = String(keyHeader);
    try {
      nombreDocumento = decodeURIComponent(nombreDocumento);
    } catch (_) {
      /* header ya decodificado */
    }
    try {
      keyFromClient = decodeURIComponent(keyFromClient);
    } catch (_) {
      /* header ya decodificado */
    }

    const contentType = normalizeContentType(
      req.headers['x-content-type'] || req.headers['content-type']
    );
    const body = req.body;

    if (!tipoArchivoPermitido(req.headers['x-content-type'] || req.headers['content-type'])) {
      return res.status(400).json({ message: MENSAJE_TIPO_ARCHIVO });
    }

    if (!nroSolicitud || !nombreDocumento) {
      return res.status(400).json({
        message: 'Faltan x-nro-solicitud o x-nombre-documento.',
      });
    }
    if (!body || !Buffer.isBuffer(body) || body.length === 0) {
      return res.status(400).json({ message: 'Archivo vacío.' });
    }
    if (body.length > MAX_UPLOAD_BYTES) {
      return res.status(413).json({ message: 'El archivo supera el límite permitido.' });
    }

    const key = keyFromClient
      ? keyFromClient
      : buildDocumentoKey(nombreDocumento, nroSolicitud, contentType);
    if (!isSafeMongoBackupKey(key)) {
      return res.status(400).json({ message: 'Key S3 inválida.' });
    }

    await s3
      .upload({
        Bucket: BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
      })
      .promise();

    return res.status(200).json({
      data: { key, url: publicObjectUrl(key) },
    });
  } catch (e) {
    console.error('Error upload-proxy:', e);
    await registrarErrorTramite({
      origen: 'back',
      paso: 'upload-proxy',
      nroSolicitud: req.headers['x-nro-solicitud'],
      httpStatus: 500,
      codigoError: e.code || e.name,
      mensaje: e.message,
      detalle: e.stack,
      contexto: {
        nombreDocumento: req.headers['x-nombre-documento'],
        contentType: req.headers['x-content-type'] || req.headers['content-type'],
      },
    });
    return res.status(500).json({ message: 'No se pudo subir el archivo.' });
  }
};

function digitsToNumber(value) {
  if (value == null || value === '') return undefined;
  const digits = String(value).replace(/\D/g, '');
  if (!digits) return undefined;
  const n = Number(digits);
  return Number.isFinite(n) ? n : undefined;
}

// Crea la habilitación. Los archivos ya deben estar en S3 (flujo presign + PUT).
// No acepta base64 en el body para evitar R14 por payloads enormes.
exports.add = async function (req, res) {
  try {
    const formData = req.body.habilitacion || {};
    const documentos = formData.documentos || {};
    const nroTramite = formData.nroSolicitud;

    if (nroTramite == null || nroTramite === '') {
      await registrarErrorTramite({
        origen: 'back',
        paso: 'create-validacion',
        httpStatus: 400,
        mensaje: 'Falta nroSolicitud.',
      });
      return res.status(400).json({
        message: 'Falta nroSolicitud. Primero solicite URLs de subida (POST /habilitaciones/presign).',
      });
    }

    const erroresDatos = validarHabilitacion(formData);
    if (erroresDatos.length > 0) {
      await registrarErrorTramite({
        origen: 'back',
        paso: 'create-validacion',
        nroSolicitud: nroTramite,
        httpStatus: 400,
        mensaje: 'Datos del trámite inválidos.',
        contexto: { errores: erroresDatos },
      });
      return res.status(400).json({
        message: 'Hay datos del trámite que no son válidos: ' + erroresDatos.map((e) => e.campo).join(', ') + '.',
        errores: erroresDatos,
      });
    }

    formData.documentos = { documentos: [] };

    for (const campo of Object.keys(documentos)) {
      const documento = documentos[campo];
      if (!documento) continue;

      if (documento.contenido && documento.contenido.data) {
        await registrarErrorTramite({
          origen: 'back',
          paso: 'create-validacion',
          nroSolicitud: nroTramite,
          httpStatus: 400,
          mensaje: 'Alta con base64 no soportada.',
          contexto: { campo, nombreDocumento: documento.nombreDocumento },
        });
        return res.status(400).json({
          message: 'El alta con archivos en base64 ya no está soportada. Use la subida directa a S3.',
        });
      }

      if (!documento.url) {
        await registrarErrorTramite({
          origen: 'back',
          paso: 'create-validacion',
          nroSolicitud: nroTramite,
          httpStatus: 400,
          mensaje: `Falta url de S3 para ${documento.nombreDocumento || campo}.`,
          contexto: { campo, nombreDocumento: documento.nombreDocumento },
        });
        return res.status(400).json({
          message: `Falta url de S3 para el documento ${documento.nombreDocumento || campo}.`,
        });
      }

      formData.documentos.documentos.push({
        nombreDocumento: documento.nombreDocumento || campo,
        url: documento.url,
      });
    }

    formData.nroSolicitud = Number(nroTramite);
    const nroLegajo = toNumberOrUndefined(formData.nroLegajo);
    if (nroLegajo === undefined) {
      delete formData.nroLegajo;
    } else {
      formData.nroLegajo = nroLegajo;
    }

    if (formData.solicitante) {
      const cuit = digitsToNumber(formData.solicitante.cuit);
      const telefono = digitsToNumber(formData.solicitante.telefono);
      const cuitPersonaJuridica = digitsToNumber(formData.solicitante.cuitPersonaJuridica);
      if (cuit !== undefined) formData.solicitante.cuit = cuit;
      if (telefono !== undefined) formData.solicitante.telefono = telefono;
      if (cuitPersonaJuridica !== undefined) formData.solicitante.cuitPersonaJuridica = cuitPersonaJuridica;
      else delete formData.solicitante.cuitPersonaJuridica;
    }

    if (formData.inmueble) {
      const nro = toNumberOrUndefined(formData.inmueble.nro);
      if (nro !== undefined) formData.inmueble.nro = nro;
      if (Array.isArray(formData.inmueble.serviciosHoteleria)) {
        formData.inmueble.serviciosHoteleria = formData.inmueble.serviciosHoteleria.map(
          ({ servicio, value }) => ({ servicio, value })
        );
      }
    }

    await HabilitacionService.create(formData);

    // El mail de confirmación sale desde el backend: el front solo indica la plantilla.
    const { notificacion } = req.body;
    if (notificacion?.templateKey) {
      NotificacionesService.notificar(formData.solicitante?.mail, notificacion.templateKey, {
        ...notificacion.context,
        nroTramite: formData.nroSolicitud,
      });
    }

    return res.status(201).json({
      message: 'Habilitación creada con éxito.',
      data: formData.nroSolicitud,
    });
  } catch (e) {
    console.error('Error creando habilitación:', e);
    const formData = (req.body && req.body.habilitacion) || {};
    await registrarErrorTramite({
      origen: 'back',
      paso: 'create',
      nroSolicitud: formData.nroSolicitud,
      httpStatus: 400,
      codigoError: e.code || e.name,
      mensaje: e.message,
      detalle: e.stack,
      contexto: {
        tipoSolicitud: formData.solicitante && formData.solicitante.tipoSolicitud,
        cuit: formData.solicitante && formData.solicitante.cuit,
        nroLegajo: formData.nroLegajo,
        docsCount: formData.documentos
          ? Object.keys(formData.documentos).length
          : 0,
      },
    });
    return res.status(400).json({
      message: e.message,
    });
  }
};

exports.delete = async function (req, res) {
  try {
    const { id } = req.params;
    await Habilitacion.findByIdAndDelete(id);
    return res.status(200).json({
      message: 'Habilitacion deleted.',
    });
  } catch (e) {
    return res.status(e.status || 400).json({
      message: e.message,
    });
  }
};

exports.getById = async function (req, res) {
  try {
    const { id } = req.params;
    const habilitacion = await Habilitacion.findById(id).select('-documentos');
    ensureVisibleAccess(req, habilitacion);
    return res.status(200).json({
      data: habilitacion,
    });
  } catch (e) {
    return res.status(e.status || 400).json({
      message: e.message,
    });
  }
};

/**
 * Devuelve metadatos + URL firmada GET por documento.
 * Solo lectura: no getObject del body, no delete, no escribe Mongo/S3.
 * El binario lo baja el browser directo desde S3 (evita R14 en el dyno).
 */
exports.getDocumentosById = async (req, res) => {
  try {
    const { id } = req.params;
    const habilitacion = await Habilitacion.findById(id).select('documentos');
    const datosHab = await Habilitacion.findById(id).select('-documentos');
    ensureVisibleAccess(req, datosHab);

    if (!habilitacion) {
      return res.status(404).json({
        message: 'Habilitación no encontrada.',
      });
    }

    const documentosArray = habilitacion.documentos?.documentos || [];
    const documentosObtenidos = {};

    for (const documento of documentosArray) {
      // Tras borrar los documentos de un tramite quedan entradas nulas en el arreglo.
      if (!documento) continue;
      try {
        const fileKey = await resolveDocumentoS3Key(
          documento,
          datosHab.nroSolicitud
        );
        const head = await s3
          .headObject({ Bucket: BUCKET, Key: fileKey })
          .promise();
        const contentType =
          head.ContentType || 'application/octet-stream';
        const extension =
          (fileKey.split('.').pop() || extensionFromContentType(contentType)).replace(
            /[^a-zA-Z0-9]+/g,
            ''
          ) || 'bin';
        const url = s3.getSignedUrl('getObject', {
          Bucket: BUCKET,
          Key: fileKey,
          Expires: 4 * 60 * 60,
          ResponseContentType: contentType,
        });

        documentosObtenidos[documento.nombreDocumento] = {
          url,
          contentType,
          filename: `${documento.nombreDocumento}.${extension}`,
          key: fileKey,
        };
      } catch (error) {
        console.error(
          `Error resolviendo documento S3 ${documento.nombreDocumento}:`,
          error.message
        );
        documentosObtenidos[documento.nombreDocumento] = {
          error: `Archivo no encontrado en S3.`,
        };
      }
    }

    return res.status(200).json({
      data: documentosObtenidos,
    });
  } catch (e) {
    return res.status(e.status || 400).json({
      message: e.message,
    });
  }
};

/**
 * Fallback: streamea UN archivo (si el browser no puede GET directo a S3 por CORS).
 * Solo lectura; no modifica S3 ni Mongo.
 */
exports.downloadDocumentoByNombre = async (req, res) => {
  try {
    const { id, nombreDocumento } = req.params;
    const habilitacion = await Habilitacion.findById(id).select('documentos');
    const datosHab = await Habilitacion.findById(id).select('-documentos');
    if (!habilitacion) {
      return res.status(404).json({ message: 'Habilitación no encontrada.' });
    }
    ensureVisibleAccess(req, datosHab);
    const documento = (habilitacion.documentos?.documentos || []).find(
      (d) => d.nombreDocumento === nombreDocumento
    );
    if (!documento) {
      return res.status(404).json({ message: 'Documento no encontrado.' });
    }
    const fileKey = await resolveDocumentoS3Key(documento, datosHab.nroSolicitud);
    const head = await s3.headObject({ Bucket: BUCKET, Key: fileKey }).promise();
    res.setHeader(
      'Content-Type',
      head.ContentType || 'application/octet-stream'
    );
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(nombreDocumento)}"`
    );
    s3.getObject({ Bucket: BUCKET, Key: fileKey })
      .createReadStream()
      .on('error', (err) => {
        console.error('Error streaming S3:', err.message);
        if (!res.headersSent) res.status(500).end();
        else res.end();
      })
      .pipe(res);
  } catch (e) {
    return res.status(e.status || 400).json({ message: e.message });
  }
};


exports.getByNroTramite = async function (req, res) {
  try {
    const { nroTramite } = req.body;
    const numero = Number(nroTramite);
    if (!Number.isInteger(numero) || numero <= 0) {
      return res.status(200).json({ data: null });
    }
    const habilitacion = await Habilitacion.findOne({ 'nroSolicitud': numero }).select('-documentos');

    // La consulta es publica (el contribuyente consulta su estado y pide turno con el numero).
    // Sin sesion interna solo se devuelve lo que esas pantallas usan: nunca datos personales.
    let esInterno = false;
    for (const permiso of ['habilitaciones.read', 'turnos.read', 'turnos.update']) {
      if (await RbacService.requestHasPermission(req, permiso)) { esInterno = true; break; }
    }
    if (!habilitacion || esInterno) {
      return res.status(200).json({ data: habilitacion });
    }
    return res.status(200).json({
      data: {
        nroSolicitud: habilitacion.nroSolicitud,
        status: habilitacion.status,
        visible: habilitacion.visible,
        nroExpediente: habilitacion.nroExpediente,
        solicitante: { tipoSolicitud: habilitacion.solicitante && habilitacion.solicitante.tipoSolicitud },
        inmueble: { localidad: habilitacion.inmueble && habilitacion.inmueble.localidad },
        createdAt: habilitacion.createdAt,
        updatedAt: habilitacion.updatedAt,
      },
    });
  } catch (e) {
    return res.status(400).json({
      message: "Error" + e.message,
    });
  }
};

exports.getAprobados = async function (req, res) {
  try {
    const { status } = req.body;
    const habilitaciones = await Habilitacion.find({ 'status': status }).select('-documentos');
    return res.status(200).json({
      data: habilitaciones,
    });
  } catch (e) {
    return res.status(400).json({
      message: "Error" + e.message,
    });
  }
};

exports.getByTipoSolicitud = async function (req, res) {
  try {
    const { tipoSolicitud } = req.params;
    const habilitacions = await Habilitacion.find({ 'solicitante.tipoSolicitud': tipoSolicitud }).select('-documentos');
    return res.status(200).json({
      data: habilitacions,
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};

/* se usó una sola vez para mantener la referencia de los documentos cambiando de model.
   actualmente los documentos están en amazon s3, y esto dejaría de servir.
exports.migrarHabilitacion = async function (req, res) {
  try {
    const { id } = req.params;
    const habilitacion = await Habilitacion.findById(id).select('documentos');

    if (!habilitacion) {
      return;
    }

    const documentosNuevos = [];

    // Copiar los datos del modelo viejo al nuevo
    // Supongamos que habilitacion.documentos es un objeto convertido a String
    let documentosString = String(habilitacion.documentos);

    // Utilizamos una expresión regular para extraer los ObjectId
    const objectIdRegex = /ObjectId\("([a-fA-F0-9]{24})"\)/g;
    let match;
    const objectIdArray = [];

    while ((match = objectIdRegex.exec(documentosString)) !== null) {
      objectIdArray.push(new ObjectId(match[1]));
    }

    // Utilizamos una expresión regular para extraer los nombres de las propiedades
    const propertyNameRegex = /\s*([^\s:]+)\s*:/g;
    let othermatch;
    const propertyNames = [];

    while ((othermatch = propertyNameRegex.exec(documentosString)) !== null) {
      const propertyName = othermatch[1];
      if (propertyName !== '_id' && propertyName !== 'documentos') {
          propertyNames.push(propertyName);
      }
    }

    for( var i = 0; i < propertyNames.length; i++){
      documentosNuevos.push({ nombreDocumento: propertyNames[i], contenido: objectIdArray[i] });
    };
    // Actualiza la habilitación con el nuevo modelo
    habilitacion.documentos = {
      documentos: documentosNuevos,
    };
    await habilitacion.save();
    // Devuelve un código de estado 200 si la migración fue exitosa
    return res.status(200).json({
       message: 'Migración completada para la habilitación con ID:' + habilitacion._id,
       data: habilitacion
    });
  } catch (error) {
      return res.status(500).json({
         message: 'Error en la migración:' + String(error)
      })
  }
};*/

// Elimina los documentos de la habilitación: borra en S3 si tienen url; limpia referencias en MongoDB.
function s3KeyFromUrl(url) {
  try {
    const pathname = new URL(url).pathname;
    const parts = pathname.split('/').filter(Boolean);
    return parts[0] === 'haciendagesell' ? parts.slice(1).join('/') : pathname.replace(/^\//, '');
  } catch (_) {
    return null;
  }
}

exports.deleteDocumentosById = async function (req, res) {
  try {
    const { id } = req.params;
    let habilitacion;
    try {
      habilitacion = await Habilitacion.findById(new mongoose.Types.ObjectId(id)).select('documentos').exec();
    } catch (e) {
      return res.status(400).json({ message: e.message });
    }

    if (!habilitacion) {
      return res.status(404).json({ message: 'La habilitación no se encontró en la base de datos' });
    }

    const documentos = habilitacion.documentos.documentos.toObject();

    const promises = Object.keys(documentos).map(async (campo) => {
      if (campo === '_id') return;
      const doc = documentos[campo];
      if (!doc) return;

      if (doc.url) {
        const key = s3KeyFromUrl(doc.url);
        if (key) {
          try {
            await s3.deleteObject({ Bucket: 'haciendagesell', Key: key }).promise();
          } catch (e) {
            console.log(`Error borrando en S3 key ${key}:`, e.message);
          }
        }
      }
      documentos[campo] = null;
    });

    await Promise.all(promises);

    habilitacion.documentos.documentos = documentos;
    await habilitacion.save();

    return res.status(200).json({ message: 'Documentos eliminados con éxito.' });
  } catch (e) {
    return res.status(400).json({ message: e.message });
  }
};

exports.update = async (req, res) => {
  try {
    const { id } = req.params;
    const camposActualizados = req.body || {};
    const habilitacion = camposActualizados.habilitacion || {};
    await requireHabilitacionUpdatePermissions(req, permissionsForHabilitacionUpdate(habilitacion));

    const documentoActualizado = await HabilitacionService.update(id, habilitacion);

    if (!documentoActualizado) {
      return res.status(404).json({ error: 'Documento no encontrado' });
    }

    const { notificacion } = camposActualizados;
    if (notificacion?.templateKey) {
      NotificacionesService.notificar(documentoActualizado.solicitante?.mail, notificacion.templateKey, notificacion.context || {});
    }

    return res.status(200).json(documentoActualizado);
  } catch (error) {
    return res.status(error.status || 400).json({
      message: error.message,
      permission: error.permission,
      permissions: error.permissions,
    });
  }
};

exports.updateLazy = async (req, res) => {
  try {
    const { id } = req.params;
    const camposActualizados = req.body || {};
    const habilitacion = camposActualizados.habilitacion || {};
    await requireHabilitacionUpdatePermissions(req, permissionsForHabilitacionUpdate(habilitacion));

    const documentoActualizado = await HabilitacionService.updateLazy(id, habilitacion);

    if (!documentoActualizado) {
      return res.status(404).json({ error: 'Documento no encontrado' });
    }

    const { notificacion } = camposActualizados;
    if (notificacion?.templateKey) {
      NotificacionesService.notificar(documentoActualizado.solicitante?.mail, notificacion.templateKey, notificacion.context || {});
    }

    return res.status(200).json(documentoActualizado);
  } catch (error) {
    return res.status(error.status || 400).json({
      message: error.message,
      permission: error.permission,
      permissions: error.permissions,
    });
  }
};
