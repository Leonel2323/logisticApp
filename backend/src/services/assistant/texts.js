// Textes fixes de l'assistant, dans la langue du compte : refus, pannes, demande de précision. Ils ne passent
// jamais par le modèle et ne contiennent aucune donnée.

const TEXTS = {
  fr: {
    refus: {
      hors_sujet: 'Je réponds seulement aux questions sur les données de FORTRANS : opérations, bookings, conteneurs, clients, flotte et facturation.',
      ecriture: 'Je suis un assistant de consultation : je ne crée, ne modifie et ne supprime aucune donnée. Faites-le depuis l’écran concerné.',
      hors_perimetre: 'Ce domaine n’est pas encore couvert par l’assistant (caisse, dépenses, ventes, journal d’audit, imports, exports, prévisions). Consultez l’écran concerné.',
      non_disponible: 'Cette donnée n’est disponible dans aucun écran de FORTRANS pour le moment : je préfère ne rien inventer.',
      droit: 'Votre compte n’a pas accès à cette information.',
    },
    erreur: {
      reponse: 'Je n’ai pas pu formuler une réponse fiable. Reformulez votre question, ou ouvrez l’écran concerné.',
      indisponible: 'L’assistant est momentanément indisponible. Réessayez dans un instant, ou utilisez les questions rapides.',
      non_configure: 'L’assistant n’est pas encore configuré sur ce serveur. Les questions rapides restent disponibles.',
    },
    degrade: {
      quota: 'Le quota gratuit de l’assistant est atteint pour aujourd’hui. Les questions rapides restent disponibles.',
      reserve: 'L’assistant est très sollicité aujourd’hui. Utilisez les questions rapides, elles restent disponibles.',
    },
    precision: (fragment) => `Plusieurs clients correspondent à « ${fragment} ». Lequel voulez-vous dire ?`,
  },
  en: {
    refus: {
      hors_sujet: 'I only answer questions about FORTRANS data: operations, bookings, containers, clients, fleet and billing.',
      ecriture: 'I am a read-only assistant: I never create, change or delete data. Please do it from the relevant screen.',
      hors_perimetre: 'This area is not covered by the assistant yet (cash, expenses, sales, audit log, imports, exports, forecasts). Please open the relevant screen.',
      non_disponible: 'This information is not available in any FORTRANS screen yet, so I will not guess.',
      droit: 'Your account does not have access to this information.',
    },
    erreur: {
      reponse: 'I could not write a reliable answer. Please rephrase your question, or open the relevant screen.',
      indisponible: 'The assistant is temporarily unavailable. Try again in a moment, or use the quick questions.',
      non_configure: 'The assistant is not configured on this server yet. Quick questions are still available.',
    },
    degrade: {
      quota: 'The assistant’s free quota is used up for today. Quick questions are still available.',
      reserve: 'The assistant is in heavy use today. Please use the quick questions, they are still available.',
    },
    precision: (fragment) => `Several clients match “${fragment}”. Which one do you mean?`,
  },
};

const textsOf = (lang) => TEXTS[lang] || TEXTS.fr;

module.exports = { textsOf };
