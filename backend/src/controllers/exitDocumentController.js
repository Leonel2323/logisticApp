const exitDocuments = require('../models/exitDocumentModel');
const exitDocumentService = require('../services/exitDocumentService');
const { renderExitDocument, pdfFileName } = require('../services/exitDocumentPdfService');
const audit = require('../services/auditService');
const { success, failure } = require('../utils/apiResponse');

const notFound = (res) => failure(res, 'Bon de sortie introuvable.', 404);

/** Envoie le PDF : jamais mis en cache (un bon annulé doit se voir comme tel), nom de fichier sûr. */
function sendPdf(res, document, buffer, { download = false } = {}) {
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Length': String(buffer.length),
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${pdfFileName(document)}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  return res.status(200).end(buffer);
}

// ─── Utilisateurs connectés ───────────────────────────────────────────────────

async function detail(req, res, next) {
  try {
    const document = await exitDocuments.findById(req.params.id);
    if (!document) return notFound(res);
    return success(res, document);
  } catch (err) {
    return next(err);
  }
}

async function pdf(req, res, next) {
  try {
    const document = await exitDocuments.findByIdWithCode(req.params.id);
    if (!document) return notFound(res);
    // Langue du PDF : celle demandée, sinon celle du compte, sinon celle du bon.
    const buffer = await renderExitDocument(document, {
      language: req.query.lang ?? req.user?.language,
      issuerName: document.snapshot?.issuer?.name,
    });
    return sendPdf(res, document, buffer, { download: req.query.download === true });
  } catch (err) {
    return next(err);
  }
}

async function destinations(req, res, next) {
  try {
    return success(res, await exitDocuments.suggestDestinations(req.query.q));
  } catch (err) {
    return next(err);
  }
}

async function listLinks(req, res, next) {
  try {
    const links = await exitDocumentService.listShareLinks(req.params.id);
    if (!links) return notFound(res);
    return success(res, links);
  } catch (err) {
    return next(err);
  }
}

// Le jeton n'apparaît que dans cette réponse ; le journal garde le lien (id, durée), jamais le jeton.
async function createLink(req, res, next) {
  try {
    const result = await audit.record(
      req,
      {
        action: 'exit_document.share',
        resource: 'exit_documents',
        resourceId: req.params.id,
        details: ({ link, document_number: number }) => ({
          document_number: number,
          link_id: link.id,
          expires_at: link.expires_at,
          language: link.language,
          label: number,
        }),
      },
      (trx) => exitDocumentService.createShareLink(req.user, Number(req.params.id), req.body, trx)
    );
    if (!result) return notFound(res);
    res.set('Cache-Control', 'no-store');
    return success(res, { link: result.link, token: result.token, url: result.url }, 201);
  } catch (err) {
    return next(err);
  }
}

async function revokeLink(req, res, next) {
  try {
    const link = await audit.record(
      req,
      {
        action: 'exit_document.revoke_link',
        resource: 'exit_documents',
        resourceId: req.params.id,
        details: (l) => ({ link_id: l.id }),
      },
      (trx) => exitDocumentService.revokeShareLink(req.user, Number(req.params.id), Number(req.params.linkId), trx)
    );
    if (!link) return failure(res, 'Lien de partage introuvable.', 404);
    return success(res, link);
  } catch (err) {
    return next(err);
  }
}

// ─── Public (sans compte) : lien de partage et vérification ───────────────────

const LINK_GONE = 'Ce lien est invalide, expiré ou a été révoqué.';

async function publicSummary(req, res, next) {
  try {
    const found = await exitDocumentService.openSharedDocument(req.params.token);
    if (!found) return failure(res, LINK_GONE, 404);
    res.set('Cache-Control', 'no-store');
    return success(res, exitDocumentService.publicSummary(found, req.query.lang));
  } catch (err) {
    return next(err);
  }
}

async function publicPdf(req, res, next) {
  try {
    const found = await exitDocumentService.openSharedDocument(req.params.token);
    if (!found) return failure(res, LINK_GONE, 404);
    const buffer = await renderExitDocument(found.document, {
      language: req.query.lang ?? found.link.language,
      issuerName: found.document.snapshot?.issuer?.name,
    });
    return sendPdf(res, found.document, buffer, { download: req.query.download === true });
  } catch (err) {
    return next(err);
  }
}

async function publicVerify(req, res, next) {
  try {
    const result = await exitDocumentService.verifyDocument(req.params.number, req.params.code);
    if (!result) return failure(res, 'Bon introuvable ou code de vérification incorrect.', 404);
    res.set('Cache-Control', 'no-store');
    return success(res, result);
  } catch (err) {
    return next(err);
  }
}

module.exports = { detail, pdf, destinations, listLinks, createLink, revokeLink, publicSummary, publicPdf, publicVerify };
