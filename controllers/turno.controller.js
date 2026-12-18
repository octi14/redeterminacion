let TurnoService = require("../services/turno.service");
const RbacService = require("../services/rbac.service");
const HabilitacionService = require("../services/habilitacion.service");
const NotificacionesService = require("../services/notificaciones.service");

async function requireTurnoUpdatePermission(req) {
  const context = await RbacService.getCurrentUserContext(req);
  if (!RbacService.can(context.access.permissions, "turnos.update")) {
    const error = new Error("No tiene permisos para modificar turnos.");
    error.status = 403;
    error.permission = "turnos.update";
    throw error;
  }
}

exports.getAll = async function (req, res) {
  try {
    let turnos = await TurnoService.findAll();
    return res.status(200).json({
      data: turnos,
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};

const ZONA_HORARIA = "America/Argentina/Buenos_Aires";

function fechaLocal(fecha) {
  return new Date(fecha).toLocaleDateString("es-AR", { timeZone: ZONA_HORARIA });
}

// Público: el formulario de reserva lo usa para saber qué días y horarios están completos.
exports.getOcupados = async function (req, res) {
  try {
    const ocupados = await TurnoService.findOcupados();
    return res.status(200).json({
      data: ocupados,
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
    const { dia, horario, nombre, dni, domicilio, nroTramite, tipoTramite } = req.body.turno || {};

    // Verificar si alguno de los campos está vacío o es null
    if (!dia || !horario || !nombre || !dni || !domicilio || !nroTramite || !tipoTramite) {
      return res.status(400).json({
        message: "Todos los campos son requeridos",
      });
    }

    if (Number.isNaN(new Date(dia).getTime())) {
      return res.status(400).json({
        message: "La fecha del turno no es válida",
      });
    }

    // La reserva es pública (sin sesión): solo se acepta para un trámite que está
    // esperando turno, y el paso del trámite a "Esperando inspección" se hace acá.
    const habilitacion = await HabilitacionService.getEstadoByNroTramite(nroTramite);
    if (!habilitacion) {
      return res.status(404).json({
        message: "No se encontró el trámite.",
      });
    }
    const observaciones = habilitacion.observaciones || "";
    const reservada = await HabilitacionService.updateSiEstado(habilitacion._id, "Esperando turno", {
      status: "Esperando inspección",
      observaciones: observaciones + " - " + "Turno solicitado el día " + fechaLocal(new Date()) +
        " - " + "Se debe inspeccionar el comercio el día " + fechaLocal(dia) + " a las " + horario,
    });
    if (!reservada) {
      return res.status(409).json({
        message: "El trámite no está esperando un turno de inspección.",
      });
    }

    const turnoData = {
      dia, horario, nombre, dni, domicilio, nroTramite, tipoTramite
    }

    let createdTurno;
    try {
      createdTurno = await TurnoService.create(turnoData);
    } catch (e) {
      // Sin turno guardado, el trámite vuelve a quedar esperando turno.
      await HabilitacionService.updateSiEstado(habilitacion._id, "Esperando inspección", {
        status: "Esperando turno",
        observaciones,
      });
      throw e;
    }

    const { notificacion } = req.body;
    if (notificacion?.templateKey) {
      HabilitacionService.getMailByNroTramite(nroTramite)
        .then((mail) => NotificacionesService.notificar(mail, notificacion.templateKey, notificacion.context || {}))
        .catch((err) => console.error('No se pudo resolver el destinatario del turno:', err.message));
    }

    return res.status(201).json({
      message: "Created",
      data: createdTurno,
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
    let turno = await TurnoService.getById(id);
    return res.status(200).json({
      data: turno,
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};

exports.getByNroTramite = async function (req, res) {
  try {
    // TODO: validate req.params
    const { nroTramite } = req.params;
    let turno = await TurnoService.getByNroTramite(nroTramite);
    return res.status(200).json({
      data: turno,
    });
  } catch (e) {
    return res.status(400).json({
      message: e.message,
    });
  }
};

exports.update = async function (req, res) {
  try {
    const { id } = req.params;
    const camposActualizados = req.body.turno;

    await requireTurnoUpdatePermission(req);

    const updated = await TurnoService.update(id, camposActualizados);

    const { notificacion } = req.body;
    if (notificacion?.templateKey && updated?.nroTramite) {
      HabilitacionService.getMailByNroTramite(updated.nroTramite)
        .then((mail) => NotificacionesService.notificar(mail, notificacion.templateKey, notificacion.context || {}))
        .catch((err) => console.error('No se pudo resolver el destinatario del turno:', err.message));
    }

    return res.status(200).json({
      message: "Turno modificado.",
      data: updated,
    });
  } catch (e) {
    return res.status(e.status || 400).json({
      message: e.message,
      permission: e.permission,
    });
  }
};

exports.delete = async function (req, res) {
  try {
    const { id } = req.params;
    await requireTurnoUpdatePermission(req);

    await TurnoService.delete(id);

    return res.status(200).json({
      message: "Turno eliminado",
    });
  } catch (e) {
    return res.status(e.status || 400).json({
      message: e.message || "No se pudo eliminar",
      permission: e.permission,
    });
  }
};
