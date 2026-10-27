// « Mes téléchargements » : exports PDF / Excel d'un module, propres à chaque compte.
// - Droits : ceux de l'écran du module (EXPORT_PERMISSIONS), vérifiés à la création ET à chaque
//   téléchargement ou mise à jour : un compte qui a perdu l'accès au module ne relit plus ses exports.
// - Filtres : validés par le schéma de la liste de l'écran ; enregistrés avec l'export, ils servent à
//   le régénérer à l'identique (« Mettre à jour »). Les données, elles, sont celles du moment.
// - Nom : « Module - date » recalculé à chaque mise à jour, sauf s'il a été renommé.
// - Conservation : EXPORT_RETENTION_DAYS ; les fichiers échus sont purgés à la création suivante
//   et ne sont plus jamais servis entre-temps.
// - Journal d'audit : création, mise à jour, téléchargement et suppression (sortie de données).
const exportModel = require('../models/exportModel');
const audit = require('./auditService');
const { SOURCES } = require('./exportSources');
const { renderPdf, renderXlsx, formatDay } = require('./exportRenderService');
const { formatDateTime } = require('./exitDocumentPdfService');
const { EXPORT_LABELS } = require('../locales/exports');
const { hasPermission } = require('../config/permissions');
const { joiPrefs, formatJoiError } = require('../validations/joiMessages');
const { DEFAULT_LANGUAGE, LANGUAGES } = require('../constants/languages');
const {
  EXPORT_PERMISSIONS,
  EXPORT_MIME_TYPES,
  EXPORT_RETENTION_DAYS,
  MAX_EXPORT_ROWS,
  MAX_EXPORTS_PER_USER,
  MAX_EXPORT_BYTES,
  EXPORT_NAME_MAX,
} = require('../constants/exports');

const RESOURCE = 'user_exports';
const DAY_MS = 24 * 60 * 60 * 1000;
const fr = (value) => new Intl.NumberFormat('fr-FR').format(value).replace(/[  ]/g, ' ');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

const languageOf = (user) => (LANGUAGES.includes(user?.language) ? user.language : DEFAULT_LANGUAGE);
const expiryFrom = (date) => new Date(date.getTime() + EXPORT_RETENTION_DAYS * DAY_MS);

/** Nom automatique : « Conteneurs - 24/10/2026 11:02 » (langue du compte, heure de Douala). */
function defaultName(module, language, date) {
  const labels = EXPORT_LABELS[language] ?? EXPORT_LABELS.fr;
  return `${labels.modules[module]} - ${formatDateTime(date, language)}`.slice(0, EXPORT_NAME_MAX);
}

/** Nom de fichier : le nom de l'export, sans caractère interdit, avec son extension. */
function fileNameOf(exportRow) {
  const base = exportRow.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim() || exportRow.module;
  return `${base}.${exportRow.format}`;
}

function assertModuleAccess(user, module) {
  if (!hasPermission(user, EXPORT_PERMISSIONS[module])) {
    throw httpError(403, 'Accès refusé : vous ne pouvez pas exporter ce module.');
  }
}

/**
 * Filtres de l'écran, validés par son schéma (valeurs inconnues retirées, pagination ignorée).
 * @returns {object} filtres nettoyés, sans valeur vide
 */
function prepareFilters(module, user, raw = {}) {
  const { error, value } = SOURCES[module].schema.validate(raw ?? {}, { ...joiPrefs, abortEarly: false, stripUnknown: true });
  if (error) throw httpError(400, formatJoiError(error));
  const { page, limit, ...filters } = value;
  const cleaned = Object.fromEntries(Object.entries(filters).filter(([, item]) => item !== undefined && item !== null && item !== ''));
  // Les transactions suspectes (détection de fraude) : responsables seulement, comme l'écran.
  if (module === 'fuel' && cleaned.suspicious && !hasPermission(user, 'fuel:anomalies')) {
    throw httpError(403, 'Accès refusé : seuls un administrateur ou un superviseur voient les anomalies.');
  }
  return cleaned;
}

/** Filtres en clair pour l'en-tête du document : « Statut : En retard », « Client : ALPHA ». */
function describeFilters(module, filters, names, language) {
  const L = EXPORT_LABELS[language] ?? EXPORT_LABELS.fr;
  const tables = SOURCES[module].filterValues ?? {};
  return Object.entries(filters).map(([key, value]) => {
    let text;
    if (names[key]) text = names[key];
    else if (tables[key] === 'boolean' || typeof value === 'boolean') text = value ? L.yes : L.no;
    else if (key === 'date_from' || key === 'date_to') text = formatDay(value) ?? String(value);
    else if (key === 'search') text = `« ${value} »`;
    else text = L.values[tables[key]]?.[value] ?? String(value);
    // Typographie : espace avant les deux-points en français seulement.
    return `${L.filters[key] ?? key}${language === 'en' ? ':' : ' :'} ${text}`;
  });
}

/** Génère le fichier d'un export (même code pour la création et la mise à jour). */
async function generate({ module, format, filters, user, language, date }) {
  const source = SOURCES[module];
  const { rows, total } = await source.load(filters);
  if (total > MAX_EXPORT_ROWS) {
    throw httpError(400, `Trop d'enregistrements à exporter (${fr(total)}) : affinez les filtres pour en exporter ${fr(MAX_EXPORT_ROWS)} au plus.`);
  }
  const [summary, names] = await Promise.all([source.summary(filters, user), exportModel.lookupNames(filters)]);
  const input = {
    module,
    language,
    columns: source.columns(user),
    rows,
    summary,
    filters: describeFilters(module, filters, names, language),
    generatedAt: date,
    generatedBy: user.full_name ?? null,
  };
  const content = format === 'pdf' ? await renderPdf(input) : await renderXlsx(input);
  if (content.length > MAX_EXPORT_BYTES) throw httpError(400, 'Le fichier dépasserait 20 Mo : affinez les filtres.');
  return { content, rowCount: rows.length };
}

/** Métadonnées renvoyées à l'écran : l'export, et s'il est encore accessible au compte. */
const present = (user) => (row) => (row ? { ...row, available: hasPermission(user, EXPORT_PERMISSIONS[row.module]) } : row);

/**
 * Crée un export : vérifie l'accès, génère le fichier, l'enregistre dans « Mes téléchargements ».
 * @param {import('express').Request} req
 * @param {{ module: string, format: 'pdf'|'xlsx', filters?: object }} body
 */
async function create(req, { module, format, filters: raw }) {
  const { user } = req;
  assertModuleAccess(user, module);
  const filters = prepareFilters(module, user, raw);

  await exportModel.purgeExpired();
  if ((await exportModel.countOwn(user.id)) >= MAX_EXPORTS_PER_USER) {
    throw httpError(409, `Vous conservez déjà ${MAX_EXPORTS_PER_USER} téléchargements : supprimez-en un pour en créer un nouveau.`);
  }

  const date = new Date();
  const language = languageOf(user);
  const { content, rowCount } = await generate({ module, format, filters, user, language, date });
  const created = await audit.record(
    req,
    {
      action: 'export.create',
      resource: RESOURCE,
      details: (row) => ({ module: row.module, format: row.format, filters: row.filters, rows: row.row_count }),
    },
    (trx) =>
      exportModel.create(
        {
          user_id: user.id,
          module,
          format,
          name: defaultName(module, language, date),
          filters,
          language,
          content,
          size_bytes: content.length,
          row_count: rowCount,
          generated_at: date,
          expires_at: expiryFrom(date),
        },
        trx
      )
  );
  return present(user)(created);
}

/**
 * « Mes téléchargements » : exports conservés du compte, les plus récents d'abord, avec leurs
 * filtres écrits en clair dans la langue du compte (`filters_text`).
 */
async function list(user, filters = {}) {
  const { data, pagination, facets } = await exportModel.findOwn(user.id, { page: 1, limit: 10, ...filters });
  const language = languageOf(user);
  const exports = await Promise.all(
    data.map(async (row) => ({
      ...present(user)(row),
      filters_text: describeFilters(row.module, row.filters ?? {}, await exportModel.lookupNames(row.filters ?? {}), language),
    }))
  );
  return { exports, pagination, facets };
}

/** Un export accessible du compte (404 s'il n'existe pas, 403 si le module n'est plus accessible). */
async function accessible(user, id, options) {
  const row = await exportModel.findOwnById(id, user.id, options);
  if (!row) return null;
  if (!hasPermission(user, EXPORT_PERMISSIONS[row.module])) {
    throw httpError(403, 'Vous n’avez plus accès à ce module : ce téléchargement n’est plus disponible.');
  }
  return row;
}

/** Le fichier d'un export, pour le téléchargement. null s'il est introuvable ou expiré. */
async function download(req, id) {
  const row = await accessible(req.user, id, { withContent: true });
  if (!row) return null;
  await audit.logSafely({
    userId: req.user.id,
    action: 'export.download',
    resource: RESOURCE,
    resourceId: id,
    details: { module: row.module, format: row.format, rows: row.row_count },
    ip: req.ip,
  });
  return { fileName: fileNameOf(row), mimeType: EXPORT_MIME_TYPES[row.format], content: row.content };
}

/**
 * Mettre à jour : régénère le fichier avec les mêmes filtres et les données du moment ; la
 * conservation repart de zéro ; le nom automatique prend la nouvelle date.
 */
async function refresh(req, id) {
  const { user } = req;
  const row = await accessible(user, id);
  if (!row) return null;
  let filters;
  try {
    filters = prepareFilters(row.module, user, row.filters);
  } catch (err) {
    if (err.status !== 400) throw err;
    throw httpError(409, 'Les filtres de ce téléchargement ne sont plus valables : créez un nouvel export depuis le module.');
  }

  const date = new Date();
  const language = languageOf(user);
  const { content, rowCount } = await generate({ module: row.module, format: row.format, filters, user, language, date });
  const updated = await audit.record(
    req,
    {
      action: 'export.refresh',
      resource: RESOURCE,
      resourceId: id,
      details: (result) => ({ module: result.module, format: result.format, rows: result.row_count }),
    },
    (trx) =>
      exportModel.update(
        id,
        user.id,
        {
          content,
          size_bytes: content.length,
          row_count: rowCount,
          language,
          generated_at: date,
          expires_at: expiryFrom(date),
          ...(row.name_customized ? {} : { name: defaultName(row.module, language, date) }),
        },
        trx
      )
  );
  return present(user)(updated);
}

/** Renomme un export ; le nom choisi n'est plus recalculé à la mise à jour. */
async function rename(user, id, name) {
  const row = await exportModel.findOwnById(id, user.id);
  if (!row) return null;
  return present(user)(await exportModel.update(id, user.id, { name, name_customized: true }));
}

/** Supprime un export du compte ; rien d'autre n'est touché. */
async function remove(req, id) {
  return audit.record(
    req,
    {
      action: 'export.delete',
      resource: RESOURCE,
      resourceId: id,
      details: (row) => ({ module: row.module, format: row.format, name: row.name }),
    },
    (trx) => exportModel.remove(id, req.user.id, trx)
  );
}

module.exports = { create, list, download, refresh, rename, remove, defaultName, fileNameOf, describeFilters, prepareFilters };
