const HabilitacionErrorLog = require('../models/habilitacionErrorLog.model');

exports.create = async function (payload) {
  const log = new HabilitacionErrorLog(payload);
  return log.save();
};
