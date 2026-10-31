// Fichiers PDF reçus du serveur (Blob) : téléchargement et impression, sans jamais quitter la page.

/** Nom de fichier d'un bon : « bon-de-sortie-BS-2026-000012.pdf » (même nom que le serveur). */
export const exitDocumentFileName = (number) => `bon-de-sortie-${number}.pdf`;

/** Nom de fichier d'une facture : « facture-FAC2600001.pdf » (même nom que le serveur). */
export const invoiceFileName = (number) => `facture-${number}.pdf`;

/** Nom de fichier de l'historique d'un conteneur : « historique-MSCU1234567.pdf » (même nom que le serveur). */
export const containerHistoryFileName = (containerNumber) => `historique-${containerNumber}.pdf`;

/** Enregistre le fichier (lien temporaire cliqué puis libéré). */
export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  // Le téléchargement est lancé : l'adresse temporaire peut être libérée un peu plus tard.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const PRINT_CLEANUP_MS = 120_000;

/**
 * Imprime le PDF dans un cadre invisible : la boîte d'impression s'ouvre sur la page courante.
 * Si le navigateur refuse (impression d'un cadre non disponible), le PDF s'ouvre dans un nouvel onglet.
 * @returns {boolean} faux si ni l'impression ni l'ouverture n'ont pu avoir lieu (fenêtre bloquée).
 */
export function printBlob(blob) {
  const url = URL.createObjectURL(blob);
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  frame.src = url;

  const cleanup = () => {
    frame.remove();
    URL.revokeObjectURL(url);
  };

  let printed = false;
  frame.addEventListener('load', () => {
    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
      printed = true;
    } catch {
      printed = false;
    }
    if (!printed) {
      const opened = window.open(url, '_blank', 'noopener');
      if (!opened) cleanup();
    }
  });
  document.body.append(frame);
  setTimeout(cleanup, PRINT_CLEANUP_MS);
  return true;
}
