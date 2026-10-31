import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NAMESPACES, resources } from '../index';
import { DEFAULT_LANGUAGE, LANGUAGE_CODES } from '../languages';

// Les deux langues doivent dire la même chose : mêmes clés, mêmes variables, aucun texte vide ni resté
// en français par oubli. Ce test garde chaque module bilingue au fil des ajouts.

const flatten = (object, prefix = '') =>
  Object.entries(object).flatMap(([key, value]) =>
    value !== null && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value]]
  );

const variables = (text) => [...String(text).matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)].map((match) => match[1]).sort();
// « modules_one » et « modules_other » sont deux formes du même texte.
const baseKey = (key) => key.replace(/_(zero|one|two|few|many|other)$/, '');

describe('translation resources', () => {
  it('declare the same languages as the server', () => {
    const server = readFileSync(resolve(__dirname, '../../../../backend/src/constants/languages.js'), 'utf8');
    const list = server.match(/LANGUAGES = Object\.freeze\(\[([^\]]+)\]/)[1].match(/'([^']+)'/g).map((value) => value.slice(1, -1));
    expect(list).toEqual([...LANGUAGE_CODES]);
    expect(server).toContain(`DEFAULT_LANGUAGE = '${DEFAULT_LANGUAGE}'`);
  });

  it('have every namespace in every language', () => {
    LANGUAGE_CODES.forEach((language) => expect(Object.keys(resources[language]).sort()).toEqual([...NAMESPACES].sort()));
  });

  it.each(NAMESPACES)('%s: the same keys in French and in English', (namespace) => {
    const keys = (language) => flatten(resources[language][namespace]).map(([key]) => key).sort();
    const fr = keys('fr');
    const en = keys('en');
    expect({ missingInEnglish: fr.filter((key) => !en.includes(key)), missingInFrench: en.filter((key) => !fr.includes(key)) }).toEqual({
      missingInEnglish: [],
      missingInFrench: [],
    });
  });

  it.each(NAMESPACES)('%s: no empty text, and the same variables in both languages', (namespace) => {
    const fr = Object.fromEntries(flatten(resources.fr[namespace]));
    const en = Object.fromEntries(flatten(resources.en[namespace]));
    Object.keys(fr).forEach((key) => {
      expect({ key, empty: String(fr[key]).trim() === '' || String(en[key]).trim() === '' }).toEqual({ key, empty: false });
      expect({ key, variables: variables(en[key]) }).toEqual({ key, variables: variables(fr[key]) });
    });
  });

  it.each(NAMESPACES)('%s: the English is really translated (not left in French)', (namespace) => {
    const fr = Object.fromEntries(flatten(resources.fr[namespace]));
    const en = Object.fromEntries(flatten(resources.en[namespace]));
    // Quelques mots sont identiques dans les deux langues (« Bookings », « Clients », « FORTRANS Logistics »).
    const sameAllowed = new Set([
      'appName', 'access.resources.bookings', 'access.resources.clients', 'language.fr', 'language.en',
      'links.bookings', 'links.clients', 'notifications', 'notificationsUnread', 'login.email',
      'language.title', 'password.levels.4', 'modules_one', 'modules_other',
      // Exits : mots identiques en français et en anglais (Type, Booking, Destination, Transport).
      'dialog.container.type', 'dialog.container.booking', 'dialog.container.none', 'dialog.sections.transport',
      'dialog.sections.destination', 'public.brand', 'public.sections.destination', 'public.sections.transport', 'verify.destination',
      // Motifs d'arrêt d'un chauffeur identiques dans les deux langues.
      'dialog.driver.reasons.suspension', 'dialog.driver.reasons.accident',
      // History : mots identiques en français et en anglais (Transport, Destination).
      'report.sections.transport', 'report.fields.destination',
      // Dashboard : mots identiques (Bookings, Clients, Client, Booking, catégories de client).
      'search.groups.bookings', 'search.groups.clients', 'clients.columns.name', 'alerts.meta.booking',
      'clients.types.imp_exp', 'clients.types.hinterland',
      // Mes téléchargements : Excel, Bookings, Clients, Actions.
      'formats.xlsx', 'modules.bookings', 'modules.clients', 'list.actions', 'views.xlsx', 'views.pdf', 'views.readingHint',
      // Fenêtres de retour : « Information » et « OK » s'écrivent pareil.
      'feedback.info.title', 'feedback.info.confirm', 'menu.notifications.title', 'groups.administration',
      // Facturation : Catalogue, Port, Terminal, Nature, Code, Actions, tiret d'une valeur absente.
      'links.billingItems', 'kinds.port', 'kinds.terminal', 'filters.nature', 'common.noValue', 'items.columns.nature',
      'items.columns.actions', 'items.dialog.code', 'items.dialog.nature', 'thirdParties.columns.code',
      'thirdParties.columns.actions', 'thirdParties.dialog.code',
      // Dossiers DEB : Client, Booking, Actions.
      'files.filters.client', 'files.columns.client', 'files.columns.booking', 'fileDetail.fields.client', 'fileDetail.fields.booking',
      'fileDetail.columns.actions', 'fileForm.client', 'fileForm.booking',
      // Factures : Client.
      'invoices.columns.client', 'invoiceDetail.client', 'verifyInvoice.client',
      // Fiches liées : « Booking » et « Booking {{number}} ».
      'invoiceDetail.settlement.booking', 'related.booking',
      // Encaissements : « Mobile money », « Type » et « Note » s'écrivent pareil.
      'paymentMethods.mobile_money', 'receipts.dialog.kind', 'receipts.dialog.note',
      // Assistant : « Assistant », « Sources », « Bookings », « Clients ».
      'assistant', 'sources.title', 'sources.bookings', 'sources.clients',
    ]);
    const identical = Object.keys(fr).filter((key) => fr[key] === en[key] && !sameAllowed.has(key));
    expect(identical).toEqual([]);
  });

  it('keep the plural forms together (one / other) in both languages', () => {
    NAMESPACES.forEach((namespace) => {
      LANGUAGE_CODES.forEach((language) => {
        const keys = flatten(resources[language][namespace]).map(([key]) => key);
        keys.filter((key) => key.endsWith('_one')).forEach((key) => expect(keys).toContain(`${baseKey(key)}_other`));
      });
    });
  });
});
