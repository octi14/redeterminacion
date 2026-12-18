// Fuente de verdad backend para los datos del responsable del óbito.
// Debe mantenerse en sync con TIPOS_DOCUMENTO_RESPONSABLE y PROVINCIAS en Redeterminacion-front/config/cementerio.js.
exports.TIPOS_DOCUMENTO_RESPONSABLE = ['DNI', 'CUIT/CUIL', 'Pasaporte'];

exports.PROVINCIAS = [
  'Buenos Aires',
  'Ciudad Autónoma de Buenos Aires',
  'Catamarca',
  'Chaco',
  'Chubut',
  'Córdoba',
  'Corrientes',
  'Entre Ríos',
  'Formosa',
  'Jujuy',
  'La Pampa',
  'La Rioja',
  'Mendoza',
  'Misiones',
  'Neuquén',
  'Río Negro',
  'Salta',
  'San Juan',
  'San Luis',
  'Santa Cruz',
  'Santa Fe',
  'Santiago del Estero',
  'Tierra del Fuego',
  'Tucumán',
];

// Países como códigos ISO 3166-1 alpha-2 (el nombre se resuelve al mostrarlo). Sync con PAISES_CODIGOS del front.
exports.PAIS_ARGENTINA = 'AR';
// Sin FK, GS ni AQ: Malvinas, Georgias del Sur y la Antártida no se ofrecen como países aparte.
exports.PAISES = ('AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ '
  + 'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FM FO FR '
  + 'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP '
  + 'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ '
  + 'NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW '
  + 'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ '
  + 'UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' ');

// El formato del código postal depende del país: el argentino es estricto, el resto es libre dentro de límites razonables.
const REGLAS_CODIGO_POSTAL = {
  AR: { regex: /^[A-Za-z0-9]{4,8}$/, mensaje: 'El código postal debe tener entre 4 y 8 letras o números.' },
  EXTERIOR: { regex: /^[A-Za-z0-9][A-Za-z0-9 -]{1,11}$/, mensaje: 'El código postal debe tener entre 2 y 12 letras, números, espacios o guiones.' },
};

exports.mensajeCodigoPostalInvalido = function (pais, codigo) {
  const regla = pais === 'AR' ? REGLAS_CODIGO_POSTAL.AR : REGLAS_CODIGO_POSTAL.EXTERIOR;
  return regla.regex.test(String(codigo || '')) ? null : regla.mensaje;
};

const REGLAS_DOCUMENTO = {
  DNI: { regex: /^\d{7,8}$/, mensaje: 'El DNI debe tener 7 u 8 dígitos, sin puntos.' },
  'CUIT/CUIL': { regex: /^\d{11}$/, mensaje: 'El CUIT/CUIL debe tener 11 dígitos, sin guiones.' },
  Pasaporte: { regex: /^[A-Za-z0-9]{6,15}$/, mensaje: 'El pasaporte debe tener entre 6 y 15 letras o números.' },
};

exports.mensajeDocumentoInvalido = function (tipo, numero) {
  const regla = REGLAS_DOCUMENTO[tipo];
  if (!regla) return null;
  return regla.regex.test(String(numero || '')) ? null : regla.mensaje;
};
