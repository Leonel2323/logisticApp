const exitDocuments = require('../models/exitDocumentModel');
const env = require('../config/env');
const { generateToken, hashToken, isWellFormedToken, sameCode } = require('../utils/shareToken');
const { SHARE_DEFAULT_HOURS } = require('../constants/exits');
const { DEFAULT_LANGUAGE, LANGUAGES } = require('../constants/languages');
const { buildSections } = require('./exitDocumentPdfService');

// Partage et vérification des bons de sortie. Le jeton d'un lien est généré ici, renvoyé UNE fois à son
// créateur, et seule son empreinte est gardée. Une page publique ne montre que ce que le bon imprimé montre.

const HOUR_MS = 3600 * 1000;

const conflict = (message) => Object.assign(new Error(message), { status: 409 });

const shareUrl = (token) => `${env.appPublicUrl}/bon/${token}`;

/** Un lien actif a une date de fin dans le futur et n'est pas révoqué : l'état affiché se déduit des dates. */
function linkState(link, now = new Date()) {
  if (link.revoked_at) return 'revoked';
  return new Date(link.expires_at) <= now ? 'expired' : 'active';
}

/**
 * Crée un lien de partage pour un bon. Un bon annulé ne se partage plus.
 * @returns { link, token, url } ou null si le bon n'existe pas. Le jeton n'est jamais relu ensuite.
 */
async function createShareLink(actor, documentId, { expires_in_hours: hours = SHARE_DEFAULT_HOURS, language } = {}, trx, { now = new Date() } = {}) {
  const document = await exitDocuments.findById(documentId, trx);
  if (!document) return null;
  if (document.cancelled_at) throw conflict('Ce bon est annulé : il ne peut plus être partagé.');

  const token = generateToken();
  const link = await exitDocuments.insertLink(trx, {
    documentId: document.id,
    tokenHash: hashToken(token),
    language: LANGUAGES.includes(language) ? language : document.language,
    expiresAt: new Date(now.getTime() + hours * HOUR_MS),
    userId: actor.id,
  });
  return { link: { ...link, state: 'active' }, token, url: shareUrl(token), document_number: document.document_number };
}

/** Liens d'un bon avec leur état (actif, expiré, révoqué). Jamais de jeton ni d'empreinte. */
async function listShareLinks(documentId, { now = new Date() } = {}) {
  const document = await exitDocuments.findById(documentId);
  if (!document) return null;
  const links = await exitDocuments.listLinks(documentId);
  return links.map((link) => ({ ...link, state: linkState(link, now) }));
}

/** Révoque un lien. null si le bon ou le lien n'existe pas (un lien d'un autre bon est introuvable). */
async function revokeShareLink(actor, documentId, linkId, trx) {
  const link = await exitDocuments.revokeLink(trx, { documentId, linkId, userId: actor.id });
  if (!link) return null;
  return { ...link, state: 'revoked', document_id: documentId };
}

/**
 * Bon ouvert par un lien de partage. Un jeton mal formé, inconnu, expiré ou révoqué donne le même résultat
 * (null) : rien ne dit pourquoi. L'accès est tracé sans jamais bloquer la réponse.
 */
async function openSharedDocument(token) {
  if (!isWellFormedToken(token)) return null;
  const found = await exitDocuments.findActiveLinkByHash(hashToken(token));
  if (!found) return null;
  try {
    await exitDocuments.recordLinkAccess(found.link.id);
  } catch (err) {
    console.error('[bon de sortie] accès au lien non tracé :', err.message);
  }
  return found;
}

/** Ce que la page publique affiche : les mêmes lignes que le PDF, le statut et l'expiration du lien. */
function publicSummary({ document, link }, language) {
  const lang = LANGUAGES.includes(language) ? language : link?.language ?? document.language ?? DEFAULT_LANGUAGE;
  const sections = buildSections(document, lang);
  return {
    document_number: document.document_number,
    status: document.cancelled_at ? 'cancelled' : 'valid',
    issued_at: document.issued_at,
    cancelled_at: document.cancelled_at ?? null,
    cancel_reason: document.cancel_reason ?? null,
    language: lang,
    expires_at: link?.expires_at ?? null,
    sections,
  };
}

/**
 * Vérification publique (QR du PDF) : numéro + code. Un numéro inconnu et un mauvais code donnent la même
 * réponse (null). Ne révèle que l'essentiel pour juger de l'authenticité d'un papier.
 */
async function verifyDocument(number, code) {
  const document = await exitDocuments.findByNumber(number);
  if (!document || !sameCode(document.verification_code, code)) return null;
  const snapshot = document.snapshot ?? {};
  return {
    document_number: document.document_number,
    status: document.cancelled_at ? 'cancelled' : 'valid',
    issued_at: document.issued_at,
    cancelled_at: document.cancelled_at ?? null,
    container_number: snapshot.container?.number ?? null,
    destination_name: document.destination_name,
  };
}

module.exports = { createShareLink, listShareLinks, revokeShareLink, openSharedDocument, publicSummary, verifyDocument, linkState, shareUrl };
