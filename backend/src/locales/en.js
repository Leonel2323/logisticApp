// Messages du serveur en anglais. Le code écrit ses messages en français (source de vérité, tel qu'il
// l'a toujours fait) ; pour un compte en anglais, la réponse est traduite ici, d'après le message
// français : correspondance exacte, puis modèles (avec des valeurs variables : numéro, plaque,
// nombre). Un message absent de ce catalogue reste en français : jamais de réponse vide ni d'erreur.
// Chaque module traduit ses messages avec son écran ; un test vérifie que chaque entrée exacte existe
// encore dans le code (aucune entrée morte après une reformulation).

const EXACT = {
  // ─── Authentification et droits ───
  'En-tête Authorization manquant ou invalide.': 'Authorization header missing or invalid.',
  'Token invalide ou expiré.': 'Invalid or expired token.',
  'Compte désactivé ou introuvable.': 'Account deactivated or not found.',
  'Base de données injoignable.': 'Database unreachable.',
  'Session expirée : le mot de passe a été changé. Reconnectez-vous.': 'Session expired: the password was changed. Sign in again.',
  'Trop de tentatives de connexion : patientez quelques minutes, puis réessayez.': 'Too many sign-in attempts: wait a few minutes, then try again.',
  'Vous devez changer votre mot de passe avant de continuer.': 'You must change your password before continuing.',
  'Accès refusé : permissions insuffisantes.': 'Access denied: insufficient permissions.',
  'Email ou mot de passe incorrect.': 'Incorrect email or password.',
  'Ce compte est désactivé. Contactez un administrateur.': 'This account is deactivated. Contact an administrator.',
  'Utilisateur introuvable.': 'User not found.',
  'Mot de passe modifié.': 'Password changed.',
  'Déconnexion réussie.': 'Signed out.',

  // ─── Erreurs générales ───
  'Erreur interne du serveur.': 'Internal server error.',
  'Opération impossible : une donnée liée est introuvable ou encore utilisée.': 'Operation not possible: a related record is missing or still in use.',
  'Cette valeur existe déjà.': 'This value already exists.',
  'Valeur non autorisée par les règles de la base de données.': 'Value not allowed by the database rules.',
  'Une valeur obligatoire est manquante.': 'A required value is missing.',
  'Format de donnée invalide.': 'Invalid data format.',
  'Une valeur dépasse la longueur autorisée.': 'A value exceeds the allowed length.',
  'Une valeur numérique dépasse les limites autorisées.': 'A numeric value exceeds the allowed limits.',

  // ─── Comptes et profil ───
  "Impossible : c'est le dernier administrateur actif.": 'Not possible: this is the last active administrator.',
  "La délégation de l'import Excel est réservée aux supervisors.": 'Excel import delegation is reserved for supervisors.',
  'Cet email est déjà utilisé.': 'This email is already in use.',
  'Le mot de passe actuel est incorrect.': 'The current password is incorrect.',
  'Vous ne pouvez pas désactiver votre propre compte.': 'You cannot deactivate your own account.',
  'Vous ne pouvez pas modifier votre propre rôle.': 'You cannot change your own role.',
  'Aucune modification à enregistrer.': 'No changes to save.',
  'La langue doit être fr (français) ou en (anglais).': 'The language must be fr (French) or en (English).',
  "L'adresse e-mail doit être une chaîne de caractères.": 'The email address must be a string.',
  "L'adresse e-mail est requise.": 'The email address is required.',
  "L'adresse e-mail n'est pas valide.": 'The email address is not valid.',
  "L'adresse e-mail ne doit pas dépasser 254 caractères.": 'The email address must not exceed 254 characters.',
  "Le mot de passe actuel est requis pour changer d'adresse e-mail.": 'The current password is required to change the email address.',
  'Le mot de passe doit être une chaîne de caractères.': 'The password must be a string.',
  'Le mot de passe est requis.': 'The password is required.',
  'Le mot de passe actuel est requis.': 'The current password is required.',
  'Le mot de passe actuel doit être une chaîne de caractères.': 'The current password must be a string.',
  "Le nouveau mot de passe doit être différent de l'actuel.": 'The new password must be different from the current one.',
  'Le nom complet doit être une chaîne de caractères.': 'The full name must be a string.',
  'Le nom complet est requis.': 'The full name is required.',
  'Le rôle est requis.': 'The role is required.',
  'Le rôle doit être admin, supervisor, operator ou viewer.': 'The role must be admin, supervisor, operator or viewer.',

  // ─── Pagination, identifiants, dates ───
  "L'identifiant est requis.": 'The identifier is required.',
  "L'identifiant doit être un nombre.": 'The identifier must be a number.',
  "L'identifiant doit être un entier.": 'The identifier must be an integer.',
  "L'identifiant doit être un entier positif.": 'The identifier must be a positive integer.',
  "L'identifiant est trop grand.": 'The identifier is too large.',
  'La page doit être un entier supérieur ou égal à 1.': 'The page must be an integer greater than or equal to 1.',
  'Le nombre de lignes par page doit être compris entre 1 et 100.': 'The number of rows per page must be between 1 and 100.',
  'La date de début ne peut pas être postérieure à la date de fin.': 'The start date cannot be after the end date.',
  'Le paramètre « refresh » doit valoir 1 ou 0.': 'The “refresh” parameter must be 1 or 0.',

  // ─── Tableau de bord ───

  // ─── Cycle de vie des conteneurs ───
  'Conteneur introuvable.': 'Container not found.',
  'Mouvement introuvable.': 'Movement not found.',
  'Ce conteneur est déjà marqué comme traité.': 'This container is already marked as processed.',
  "Ce conteneur n'est pas marqué comme traité.": 'This container is not marked as processed.',
  'Ce conteneur est déjà sorti : enregistrez son retour avant une nouvelle sortie.': 'This container has already left: record its return before a new exit.',
  'Ce conteneur est déjà sur le parc.': 'This container is already on the yard.',
  'Ce conteneur est traité : annulez son traitement avant de le remettre sur le parc.': 'This container is processed: cancel its processing before putting it back on the yard.',
  "Seul un conteneur sorti peut être marqué comme traité : enregistrez d'abord sa sortie.": 'Only a container that has left can be marked as processed: record its exit first.',
  'Impossible : le booking de ce conteneur a été supprimé.': "Not possible: this container's booking has been deleted.",
  'Impossible de supprimer un conteneur ayant des mouvements associés.': 'Cannot delete a container that has movements.',
  'Impossible de supprimer un conteneur lié à une vente.': 'Cannot delete a container linked to a sale.',
  'Le véhicule est requis pour une sortie.': 'A vehicle is required for an exit.',
  "Le chauffeur est requis : ce véhicule n'a pas de chauffeur affecté, choisissez-en un.": 'A driver is required: this vehicle has no assigned driver, choose one.',
  "Ce conteneur vient d'être modifié par une autre personne : actualisez la page.": 'This container has just been changed by someone else: refresh the page.',
  "L'arrivée est enregistrée avec le conteneur : elle ne peut plus être modifiée.": 'The arrival is recorded with the container: it can no longer be changed.',
  "Le motif de l'annulation est requis.": 'The reason for the cancellation is required.',
  "Ce conteneur n'est pas sorti : il n'y a aucune sortie à annuler.": 'This container has not left: there is no exit to cancel.',

  // ─── Bons de sortie et liens de partage ───
  'Bon de sortie introuvable.': 'Exit slip not found.',
  'Lien de partage introuvable.': 'Share link not found.',
  'Ce bon est annulé : il ne peut plus être partagé.': 'This slip is cancelled: it can no longer be shared.',
  'Ce lien est invalide, expiré ou a été révoqué.': 'This link is invalid, expired or has been revoked.',
  'Bon introuvable ou code de vérification incorrect.': 'Slip not found or incorrect verification code.',
  'Trop de requêtes : patientez un instant, puis réessayez.': 'Too many requests: wait a moment, then try again.',
  'Lien invalide.': 'Invalid link.',
  'Numéro de bon invalide.': 'Invalid slip number.',
  'Code de vérification invalide.': 'Invalid verification code.',
  'Le type de destination est requis.': 'The destination type is required.',
  'Le motif de sortie est requis.': 'The reason for the exit is required.',
  'Précisez le motif de la sortie.': 'Specify the reason for the exit.',
  'Le navire est requis pour un export.': 'The vessel is required for an export.',
  'Le navire ne concerne que les exports.': 'The vessel only applies to exports.',
  'Le numéro de voyage ne concerne que les exports.': 'The voyage number only applies to exports.',
  'Indiquez si le conteneur est traité.': 'Say whether the container is processed.',
  'La langue doit être fr ou en.': 'The language must be fr or en.',
  'Le paramètre download doit être 0 ou 1.': 'The download parameter must be 0 or 1.',
  'La durée de validité doit être un nombre d’heures.': 'The validity period must be a number of hours.',
  'La durée de validité doit être un nombre entier d’heures.': 'The validity period must be a whole number of hours.',
  'Les observations sont requises.': 'The remarks are required.',
  'Les observations doivent être une chaîne de caractères.': 'The remarks must be a string.',
  'Le numéro de plomb est obligatoire pour un conteneur plein.': 'The seal number is required for a full container.',
  'Choisissez le chauffeur à affecter au véhicule.': 'Choose the driver to assign to the vehicle.',
  "L'affectation du chauffeur doit être oui ou non.": 'The driver assignment must be yes or no.',
  "Vous n'avez pas le droit d'affecter un chauffeur à un véhicule.": 'You are not allowed to assign a driver to a vehicle.',
  // Mes téléchargements (exports de modules).
  'Accès refusé : vous ne pouvez pas exporter ce module.': 'Access denied: you cannot export this module.',
  'Le fichier dépasserait 20 Mo : affinez les filtres.': 'The file would exceed 20 MB: narrow the filters.',
  'Vous n’avez plus accès à ce module : ce téléchargement n’est plus disponible.': 'You no longer have access to this module: this download is no longer available.',
  'Les filtres de ce téléchargement ne sont plus valables : créez un nouvel export depuis le module.':
    'The filters of this download are no longer valid: create a new export from the module.',
  'Téléchargement introuvable ou expiré.': 'Download not found or expired.',
  'Module inconnu : export impossible.': 'Unknown module: export impossible.',
  'Le module à exporter est obligatoire.': 'The module to export is required.',
  'Le format doit être PDF ou Excel.': 'The format must be PDF or Excel.',
  'Tri inconnu.': 'Unknown sort order.',
  'Le filtre « expire bientôt » doit être vrai ou faux.': 'The « expires soon » filter must be true or false.',
  'Le format est obligatoire.': 'The format is required.',
  'Les filtres doivent être un objet.': 'The filters must be an object.',
  'Le nom ne peut pas être vide.': 'The name cannot be empty.',
  'Le nom est obligatoire.': 'The name is required.',

  // ─── Facturation : identité légale ───
  'Le NIU doit contenir 14 caractères (lettres et chiffres).': 'The tax number (NIU) must contain 14 characters (letters and digits).',
  'Le NIU est requis.': 'The tax number (NIU) is required.',
  'Le RCCM est requis.': 'The trade register number (RCCM) is required.',
  'Le RCCM ne doit pas dépasser 40 caractères.': 'The trade register number (RCCM) must not exceed 40 characters.',
  'Le numéro de CNI ne doit pas dépasser 20 caractères.': 'The ID card number must not exceed 20 characters.',

  // ─── Facturation : tiers ───
  'Tiers introuvable.': 'Third party not found.',
  'Le code du tiers doit contenir 2 à 20 lettres, chiffres ou tirets.': 'The third-party code must contain 2 to 20 letters, digits or hyphens.',
  'Le code du tiers ne peut pas être vide.': 'The third-party code cannot be empty.',
  'Le nom du tiers est requis.': 'The third-party name is required.',
  'Le nom du tiers doit contenir au moins 2 caractères.': 'The third-party name must contain at least 2 characters.',
  'Le nom du tiers ne doit pas dépasser 150 caractères.': 'The third-party name must not exceed 150 characters.',
  'Le nom du tiers doit contenir des lettres ou des chiffres.': 'The third-party name must contain letters or digits.',
  'La catégorie du tiers est requise.': 'The third-party category is required.',
  'Le statut actif doit être vrai ou faux.': 'The active status must be true or false.',

  // ─── Facturation : catalogue ───
  'Libellé introuvable.': 'Catalogue item not found.',
  'Le code du libellé est requis.': 'The item code is required.',
  'Le code du libellé doit contenir 2 à 30 lettres, chiffres ou « _ ».': 'The item code must contain 2 to 30 letters, digits or « _ ».',
  'Le libellé est requis.': 'The label is required.',
  'Le libellé doit contenir au moins 2 caractères.': 'The label must contain at least 2 characters.',
  'Le libellé ne doit pas dépasser 120 caractères.': 'The label must not exceed 120 characters.',
  'Le libellé doit contenir des lettres ou des chiffres.': 'The label must contain letters or digits.',
  'La nature doit être prestation, débours ou caution.': 'The nature must be service, disbursement or deposit.',
  'La nature est requise.': 'The nature is required.',
  'Le compte est requis.': 'The account is required.',
  'Le compte doit être un numéro du plan comptable.': 'The account must be a number from the chart of accounts.',
  'Ce type de pièce est inconnu.': 'This type of supporting document is unknown.',
  'Les types de pièce doivent être une liste.': 'The supporting document types must be a list.',
  'Chaque type de pièce ne doit apparaître qu’une seule fois.': 'Each supporting document type must appear only once.',
  'Le prix par défaut doit être un nombre entier de francs, positif ou nul.': 'The default price must be a whole number of francs, zero or more.',
  "Ce compte n'existe pas dans le plan comptable.": 'This account does not exist in the chart of accounts.',
  'Une prestation se rattache à un compte 70 (chiffre d’affaires).': 'A service is posted to a 70 account (revenue).',
  'Un débours se rattache à un compte 47 (débours pour le compte des clients).': 'A disbursement is posted to a 47 account (disbursements on behalf of clients).',
  'Une caution se rattache au compte 275 (dépôts et cautionnements versés).': 'A deposit is posted to account 275 (deposits and guarantees paid).',
  'Une prestation n’a pas de pièce de tiers : c’est FORTRANS qui la facture.': 'A service has no third-party document: FORTRANS is the one invoicing it.',
  'Un débours ou une caution doit accepter au moins un type de pièce justificative.': 'A disbursement or a deposit must accept at least one type of supporting document.',
  'Libellé déjà utilisé : son code, sa nature, son compte et ses pièces ne changent plus.': 'Item already used: its code, nature, account and document types can no longer change.',
  'Libellé déjà utilisé : il ne peut plus être supprimé, désactivez-le.': 'Item already used: it can no longer be deleted, deactivate it instead.',

  // ─── Facturation : paramètres et calculs ───
  'Paramètre inconnu.': 'Unknown setting.',
  'La valeur du paramètre est invalide.': 'The setting value is invalid.',
  'La valeur du paramètre est requise.': 'The setting value is required.',
  'Le taux de TVA doit être compris entre 0 % et 100 %.': 'The VAT rate must be between 0 % and 100 %.',
  'Les centimes additionnels doivent être compris entre 0 % et 100 %.': 'The additional cents must be between 0 % and 100 %.',
  'Chaque seuil d’alerte doit être un nombre entier de jours entre 1 et 365.': 'Each alert threshold must be a whole number of days between 1 and 365.',
  'La date de démarrage ne peut pas être antérieure à aujourd’hui.': 'The start date cannot be before today.',
  'Montant invalide : un nombre entier de francs CFA est attendu.': 'Invalid amount: a whole number of CFA francs is expected.',
  'Quantité invalide : un nombre entier positif est attendu.': 'Invalid quantity: a positive whole number is expected.',
  'Nature de ligne inconnue.': 'Unknown line nature.',

  // ─── Facturation : dossiers DEB ───
  'Aucune modification fournie.': 'No change provided.',
  'Dossier introuvable.': 'File not found.',
  'Ligne introuvable.': 'Line not found.',
  'Libellé du catalogue introuvable.': 'Catalogue item not found.',
  'Dossier annulé : il ne change plus.': 'Cancelled file: it can no longer change.',
  'Dossier facturé : il ne change plus.': 'Invoiced file: it can no longer change.',
  'Dossier annulé : ses lignes ne changent plus.': 'Cancelled file: its lines can no longer change.',
  'Choisissez le booking des conteneurs du dossier.': 'Choose the booking of the containers of the file.',
  'Conteneur introuvable : il a peut-être été supprimé.': 'Container not found: it may have been deleted.',
  'Impossible de supprimer un conteneur rattaché à un dossier de facturation.': 'Cannot delete a container listed in a billing file.',
  'Le client du dossier est requis.': 'The client of the file is required.',
  'Les conteneurs doivent être une liste.': 'The containers must be a list.',
  'Un conteneur ne peut figurer qu’une fois dans le dossier.': 'A container can only appear once in the file.',
  'Un dossier compte au plus 200 conteneurs.': 'A file has at most 200 containers.',
  'Le motif d’annulation doit être un texte.': 'The cancellation reason must be a text.',
  'Le motif d’annulation est requis.': 'The cancellation reason is required.',
  'Le motif d’annulation doit contenir au moins 5 caractères.': 'The cancellation reason must contain at least 5 characters.',
  'Le motif d’annulation ne doit pas dépasser 500 caractères.': 'The cancellation reason must not exceed 500 characters.',
  'Le libellé du catalogue est requis.': 'The catalogue item is required.',
  "L'identifiant du dossier est requis.": 'The file identifier is required.',
  "L'identifiant de la ligne est requis.": 'The line identifier is required.',
  'Type de pièce inconnu.': 'Unknown document type.',
  'Le libellé d’une ligne ne change pas : supprimez-la et saisissez-en une autre.': 'The item of a line does not change: delete it and enter another one.',
  'Une prestation n’a ni tiers, ni pièce, ni mode de paiement : c’est FORTRANS qui la facture.':
    'A service has no third party, no document and no payment mode: FORTRANS is the one invoicing it.',
  'Le montant d’une prestation est calculé : quantité × prix unitaire.': 'The amount of a service is computed: quantity × unit price.',
  'Le prix unitaire de la prestation est requis.': 'The unit price of the service is required.',
  'Le montant de la ligne dépasse 1 000 milliards de FCFA.': 'The amount of the line exceeds 1,000 billion FCFA.',
  'Un débours ou une caution correspond à une seule pièce : ni quantité ni prix unitaire.':
    'A disbursement or a deposit matches a single document: no quantity and no unit price.',
  'Un débours ou une caution exige le tiers payé.': 'A disbursement or a deposit requires the third party that was paid.',
  'Le type et la référence de la pièce vont ensemble.': 'The type and the reference of the document go together.',
  'Saisissez le montant réel de la pièce.': 'Enter the actual amount of the document.',
  'La date de la pièce va avec sa référence.': 'The date of the document goes with its reference.',
  'Seule une caution payée se récupère.': 'Only a paid deposit can be recovered.',

  // ─── Facturation : factures ───
  'Dossier facturé : annulez d’abord sa facture.': 'Invoiced file: cancel its invoice first.',
  'Dossier facturé : seuls un débours ou une caution s’ajoutent, pour une facture complémentaire.':
    'Invoiced file: only a disbursement or a deposit can be added, for a supplementary invoice.',
  'Ligne facturée : elle ne change plus (seule la date de récupération d’une caution s’enregistre encore).':
    'Invoiced line: it can no longer change (only the recovery date of a deposit can still be recorded).',
  'Ligne facturée : elle ne se retire plus.': 'Invoiced line: it can no longer be removed.',
  'Dossier annulé : il ne se facture pas.': 'Cancelled file: it cannot be invoiced.',
  'Facture introuvable.': 'Invoice not found.',
  'Facture déjà annulée.': 'Invoice already cancelled.',
  // Encaissements
  'Encaissement introuvable.': 'Receipt not found.',
  'Encaissement déjà annulé.': 'Receipt already reversed.',
  'Aucun trop-perçu à rembourser sur ce dossier.': 'No overpayment to refund on this file.',
  'Annulez d’abord les remboursements de ce dossier : ils dépasseraient ce qui reste encaissé.':
    'Reverse the refunds of this file first: they would exceed what remains received.',
  'Une provision se reçoit sur un dossier ouvert ou facturé : ce dossier est annulé.':
    'An advance is received on an open or invoiced file: this file is cancelled.',
  'Un règlement paie une facture : le dossier doit être facturé.': 'A payment settles an invoice: the file must be invoiced.',
  'Le type d’encaissement doit être : provision, règlement ou remboursement.': 'The receipt type must be: advance, payment or refund.',
  'Le type d’encaissement est requis.': 'The receipt type is required.',
  'Le montant doit être un nombre entier de francs CFA.': 'The amount must be a whole number of CFA francs.',
  'Le montant doit être supérieur à zéro.': 'The amount must be greater than zero.',
  'Le montant est trop élevé.': 'The amount is too high.',
  'Le montant est requis.': 'The amount is required.',
  'Le mode de paiement doit être : espèces, virement, chèque ou mobile money.': 'The payment method must be: cash, transfer, cheque or mobile money.',
  'Le mode de paiement est requis.': 'The payment method is required.',
  'La référence est requise pour un paiement hors espèces.': 'A reference is required for a payment other than cash.',
  'Aucune ligne à facturer.': 'No line to invoice.',
  'Aucun débours ni caution à facturer en complément : ajoutez-les au dossier d’abord.':
    'No disbursement or deposit to invoice as a supplement: add them to the file first.',
  'L’identité légale de FORTRANS (NIU, RCCM, banque) est encore un exemple : confirmez l’émission pour continuer.':
    'The legal identity of FORTRANS (tax number, trade register, bank) is still an example: confirm the issue to continue.',
  'Le dossier a changé pendant l’émission : réessayez.': 'The file changed during the issue: try again.',
  'Facture introuvable ou code de vérification incorrect.': 'Invoice not found or wrong verification code.',
  'Numéro de facture invalide.': 'Invalid invoice number.',
  'Le filtre spécimen doit être true ou false.': 'The specimen filter must be true or false.',
  'La confirmation doit être vrai ou faux.': 'The confirmation must be true or false.',

  // ─── Assistant de consultation ───
  'La question est obligatoire.': 'The question is required.',
  'La question doit être un texte.': 'The question must be text.',
  'La question ne doit pas dépasser 500 caractères.': 'The question must not exceed 500 characters.',
  'Conversation invalide.': 'Invalid conversation.',
  'Conversation introuvable.': 'Conversation not found.',
  'Question rapide inconnue.': 'Unknown quick question.',
  'La question rapide est obligatoire.': 'The quick question is required.',
  'Question rapide introuvable.': 'Quick question not found.',
  'Vous avez atteint le nombre de questions du jour. Les questions rapides restent disponibles.':
    'You have reached today’s number of questions. Quick questions are still available.',
};

// Modèles : [expression sur le message français, fonction qui rend le message anglais].
// Libellés des champs d'une sortie, pour les messages construits (validations/exitValidation.js).
const EXIT_FIELDS = {
  'Le nom de la destination': 'destination name',
  "L'adresse de la destination": 'destination address',
  'La précision du motif': 'reason details',
  'Le nom du navire': 'vessel name',
  'Le numéro de voyage': 'voyage number',
  'Le numéro de plomb': 'seal number',
  'Le véhicule': 'vehicle',
  'Le chauffeur': 'driver',
  'Le bon de sortie': 'exit slip',
  'Le lien': 'link',
};
// « a, b ou c » → « a, b or c ».
const orList = (list) => list.replace(/ ou ([^ ]+)$/, ' or $1');

// Motifs d'un chauffeur hors service et types de véhicule, pour les refus d'une sortie (utils/driverEligibility.js).
const DRIVER_REASONS = {
  Congé: 'Leave',
  Suspension: 'Suspension',
  'Mise à pied': 'Lay-off',
  'Indisponibilité temporaire': 'Temporarily unavailable',
  Accident: 'Accident',
  'Autre motif': 'Other reason',
};
const VEHICLE_PHRASES = { 'un tracteur + semi-remorque': 'a tractor + semi-trailer', 'un camion porteur': 'a rigid truck' };

// Mentions de l'identité légale de FORTRANS (paramètres de facturation).
const LEGAL_LABELS = {
  'La raison sociale': 'The company name',
  "L'adresse": 'The address',
  'La ville': 'The city',
  'La forme juridique': 'The legal form',
  'Le téléphone': 'The phone number',
  'La banque': 'The bank',
  'Le numéro de compte bancaire': 'The bank account number',
  'La mention de pied de facture': 'The invoice footer note',
};

// Facturation : libellés des champs d'un dossier et d'une ligne (validations/billingFileValidation.js).
const FILE_LABELS = {
  'Le client du dossier': 'The client of the file',
  'Le booking': 'The booking',
  'Le conteneur': 'The container',
  'Le client': 'The client',
  'Le tiers': 'The third party',
  'Le libellé du catalogue': 'The catalogue item',
  "L'identifiant du dossier": 'The file identifier',
  "L'identifiant de la ligne": 'The line identifier',
  'Le dossier': 'The file',
  'La valeur imposable': 'The taxable value',
  'Le prix unitaire': 'The unit price',
  'Le montant prévu': 'The estimated amount',
  'Le montant réel': 'The actual amount',
  'L’ancien numéro du dossier': 'The former file number',
  'Le régime douanier': 'The customs regime',
  'Le numéro de BL': 'The bill of lading number',
  'Le navire': 'The vessel',
  'Le consignataire': 'The shipping agent',
  'La marchandise': 'The goods',
  'Le lieu de dédouanement': 'The clearance place',
  'Le numéro de répertoire': 'The register number',
  'Le numéro de CT': 'The CT number',
  'La référence de la pièce': 'The document reference',
  'La date de la pièce': 'The document date',
  'La date de récupération': 'The recovery date',
};
const FILE_LABEL = `(${Object.keys(FILE_LABELS).join('|')})`;
const fileLabel = (tail, make) => [new RegExp(`^${FILE_LABEL} ${tail}$`), make];
// Types de pièce (services/billingLineRules.js), dans une liste « a, b ou c ».
const RECEIPT_TYPES_EN = {
  'quittance du Trésor': 'Treasury receipt',
  'reçu de la douane': 'customs receipt',
  'reçu du port': 'port receipt',
  'reçu du terminal': 'terminal receipt',
  'reçu de l’armateur': 'shipping line receipt',
  'facture du tiers': 'third-party invoice',
  'relevé bancaire': 'bank statement',
};
function receiptListEn(list) {
  const labels = list.split(/, | ou /).map((label) => RECEIPT_TYPES_EN[label] ?? label);
  return labels.length > 1 ? `${labels.slice(0, -1).join(', ')} or ${labels[labels.length - 1]}` : labels[0];
}

const PATTERNS = [
  [/^Route introuvable : (.+)$/, (m) => `Route not found: ${m[1]}`],
  [/^Le nom complet doit contenir au moins (\d+) caractères\.$/, (m) => `The full name must contain at least ${m[1]} characters.`],
  [/^Le nom complet ne doit pas dépasser (\d+) caractères\.$/, (m) => `The full name must not exceed ${m[1]} characters.`],
  [/^(Le mot de passe temporaire|Le nouveau mot de passe) doit contenir au moins (\d+) caractères\.$/, (m) => `${m[1] === 'Le nouveau mot de passe' ? 'The new password' : 'The temporary password'} must contain at least ${m[2]} characters.`],
  [/^(Le mot de passe temporaire|Le nouveau mot de passe) ne doit pas dépasser (\d+) octets\.$/, (m) => `${m[1] === 'Le nouveau mot de passe' ? 'The new password' : 'The temporary password'} must not exceed ${m[2]} bytes.`],
  [/^La période ne peut pas dépasser (\d+) jours\.$/, (m) => `The period cannot exceed ${m[1]} days.`],
  // Mes téléchargements : plafonds (nombres écrits à la française : « 5 001 »).
  [
    /^Trop d'enregistrements à exporter \(([\d ]+)\) : affinez les filtres pour en exporter ([\d ]+) au plus\.$/,
    (m) => `Too many records to export (${m[1].replace(/ /g, ',')}): narrow the filters to export ${m[2].replace(/ /g, ',')} at most.`,
  ],
  [
    /^Vous conservez déjà (\d+) téléchargements : supprimez-en un pour en créer un nouveau\.$/,
    (m) => `You already keep ${m[1]} downloads: delete one to create a new one.`,
  ],
  [/^Le nom ne doit pas dépasser (\d+) caractères\.$/, (m) => `The name must not exceed ${m[1]} characters.`],
  // Messages construits avec un libellé (passwordSchema, daySchema, tableau de bord).
  [/^(Le mot de passe temporaire|Le nouveau mot de passe) est requis\.$/, (m) => `The ${m[1] === 'Le nouveau mot de passe' ? 'new' : 'temporary'} password is required.`],
  [/^(Le mot de passe temporaire|Le nouveau mot de passe) doit être une chaîne de caractères\.$/, (m) => `The ${m[1] === 'Le nouveau mot de passe' ? 'new' : 'temporary'} password must be a string.`],
  [/^La date de (début|fin) doit être une date au format AAAA-MM-JJ\.$/, (m) => `The ${m[1] === 'début' ? 'start' : 'end'} date must be a date in YYYY-MM-DD format.`],
  [/^La date de (début|fin) est requise\.$/, (m) => `The ${m[1] === 'début' ? 'start' : 'end'} date is required.`],
  [/^Le véhicule (\S+) est déjà en mission : terminez-la avant de lui confier un autre conteneur\.$/, (m) => `Vehicle ${m[1]} is already on a mission: end it before assigning another container.`],
  [/^Le véhicule (\S+) est en maintenance : il ne peut pas partir en mission\.$/, (m) => `Vehicle ${m[1]} is under maintenance: it cannot go on a mission.`],
  [/^Le véhicule (\S+) vient de partir en mission : actualisez la page, puis choisissez-en un autre\.$/, (m) => `Vehicle ${m[1]} has just left on a mission: refresh the page, then choose another.`],
  [/^(\S+) est une remorque seule \(ancien type\) : choisissez le tracteur qui la tire, ou un camion porteur\.$/, (m) => `${m[1]} is a lone trailer (former type): choose the tractor that pulls it, or a rigid truck.`],
  [/^Le camion porteur (\S+) transporte des conteneurs de 20 pieds au plus : ce conteneur est un (\S+)\. Choisissez un tracteur \+ semi-remorque\.$/, (m) => `Rigid truck ${m[1]} only carries containers of 20 feet or less: this container is a ${m[2]}. Choose a tractor + semi-trailer.`],
  [
    /^Le chauffeur (.+) est hors service \((.+)\) : choisissez un chauffeur en service\.$/,
    (m) => `Driver ${m[1]} is out of service (${DRIVER_REASONS[m[2]] ?? m[2]}): choose a driver in service.`,
  ],
  [
    /^Le permis de (.+) a expiré le (\d{2}\/\d{2}\/\d{4}) : ce chauffeur est hors service jusqu'au renouvellement du permis\.$/,
    (m) => `The licence of ${m[1]} expired on ${m[2]}: this driver is out of service until the licence is renewed.`,
  ],
  [
    /^Le permis de (.+) \(catégorie ([A-E])\) ne permet pas de conduire (un tracteur \+ semi-remorque|un camion porteur) : catégorie (.+) exigée\.$/,
    (m) => `The licence of ${m[1]} (category ${m[2]}) does not allow driving ${VEHICLE_PHRASES[m[3]]}: category ${orList(m[4])} required.`,
  ],
  [
    /^La catégorie du permis de (.+) n'est pas renseignée : complétez sa fiche avant de lui confier (un tracteur \+ semi-remorque|un camion porteur)\.$/,
    (m) => `The licence category of ${m[1]} is not filled in: complete the record before entrusting them with ${VEHICLE_PHRASES[m[2]]}.`,
  ],
  [/^Le véhicule #(\d+) n'existe pas\.$/, (m) => `Vehicle #${m[1]} does not exist.`],
  [/^Le chauffeur #(\d+) n'existe pas\.$/, (m) => `Driver #${m[1]} does not exist.`],
  [/^Le booking #(\d+) n'existe pas\.$/, (m) => `Booking #${m[1]} does not exist.`],
  [/^Le client #(\d+) n'existe pas\.$/, (m) => `Client #${m[1]} does not exist.`],
  [/^Le numéro de conteneur "(.+)" est déjà utilisé\.$/, (m) => `Container number "${m[1]}" is already in use.`],
  // Bons de sortie : messages construits avec une constante ou un libellé.
  [/^Ce bon a déjà (\d+) liens actifs : révoquez-en un avant d'en créer un autre\.$/, (m) => `This slip already has ${m[1]} active links: revoke one before creating another.`],
  [
    /^(Le nom de la destination|L'adresse de la destination|La précision du motif|Le nom du navire|Le numéro de voyage|Le numéro de plomb) ne doit pas dépasser (\d+) caractères\.$/,
    (m) => `The ${EXIT_FIELDS[m[1]]} must not exceed ${m[2]} characters.`,
  ],
  [/^Les observations doivent contenir au moins (\d+) caractères\.$/, (m) => `The remarks must contain at least ${m[1]} characters.`],
  [/^Les observations ne doivent pas dépasser (\d+) caractères\.$/, (m) => `The remarks must not exceed ${m[1]} characters.`],
  [
    /^Le véhicule (\S+) a déjà un chauffeur affecté : l'affectation durable ne concerne qu'un véhicule sans chauffeur\.$/,
    (m) => `Vehicle ${m[1]} already has an assigned driver: a lasting assignment only applies to a vehicle without a driver.`,
  ],
  [
    /^(Le nom de la destination|L'adresse de la destination|La précision du motif|Le nom du navire|Le numéro de voyage|Le numéro de plomb|Le véhicule|Le chauffeur|Le bon de sortie|Le lien) doit être une chaîne de caractères\.$/,
    (m) => `The ${EXIT_FIELDS[m[1]]} must be a string.`,
  ],
  [/^(Le véhicule|Le chauffeur|Le bon de sortie|Le lien) doit être un nombre\.$/, (m) => `The ${EXIT_FIELDS[m[1]]} must be a number.`],
  [/^(Le véhicule|Le chauffeur|Le bon de sortie|Le lien) doit être un nombre entier\.$/, (m) => `The ${EXIT_FIELDS[m[1]]} must be a whole number.`],
  [/^(Le véhicule|Le chauffeur|Le bon de sortie|Le lien) doit être un nombre positif\.$/, (m) => `The ${EXIT_FIELDS[m[1]]} must be a positive number.`],
  [/^(Le véhicule|Le chauffeur|Le bon de sortie|Le lien) est trop grand\.$/, (m) => `The ${EXIT_FIELDS[m[1]]} is too large.`],
  [/^Le motif de l'annulation doit contenir au moins (\d+) caractères\.$/, (m) => `The reason for the cancellation must contain at least ${m[1]} characters.`],
  [/^Le motif de l'annulation ne doit pas dépasser (\d+) caractères\.$/, (m) => `The reason for the cancellation must not exceed ${m[1]} characters.`],
  [/^Le motif de l'annulation doit être une chaîne de caractères\.$/, () => 'The reason for the cancellation must be a string.'],
  [/^Le nom de la destination est requis\.$/, () => 'The destination name is required.'],
  [/^Le type de destination doit être (.+)\.$/, (m) => `The destination type must be ${orList(m[1])}.`],
  [/^Le motif doit être (.+)\.$/, (m) => `The reason must be ${orList(m[1])}.`],
  [/^La durée de validité doit être d'au moins (\d+) heures?\.$/, (m) => `The validity period must be at least ${m[1]} hour${m[1] === '1' ? '' : 's'}.`],
  [/^La durée de validité ne doit pas dépasser (\d+) heures\.$/, (m) => `The validity period must not exceed ${m[1]} hours.`],
  [/^La recherche ne doit pas dépasser (\d+) caractères\.$/, (m) => `The search must not exceed ${m[1]} characters.`],
  // Rapport d'un mouvement : identifiants du conteneur et du mouvement (containerValidation.movementParams).
  [
    /^L'identifiant du (conteneur|mouvement) (doit être un nombre|doit être un entier|doit être un entier positif|est trop grand|est requis)\.$/,
    (m) => {
      const rules = {
        'doit être un nombre': 'must be a number',
        'doit être un entier': 'must be an integer',
        'doit être un entier positif': 'must be a positive integer',
        'est trop grand': 'is too large',
        'est requis': 'is required',
      };
      return `The ${m[1] === 'conteneur' ? 'container' : 'movement'} identifier ${rules[m[2]]}.`;
    },
  ],

  // ─── Facturation ───
  [/^La catégorie du tiers doit être : (.+)\.$/, (m) => `The third-party category must be one of: ${m[1]}.`],
  fileLabel(String.raw`doit être un identifiant valide\.`, (m) => `${FILE_LABELS[m[1]]} must be a valid identifier.`),
  fileLabel(String.raw`doit être un montant entier positif en FCFA\.`, (m) => `${FILE_LABELS[m[1]]} must be a positive whole amount in FCFA.`),
  fileLabel(String.raw`ne doit pas dépasser 1 000 milliards de FCFA\.`, (m) => `${FILE_LABELS[m[1]]} must not exceed 1,000 billion FCFA.`),
  fileLabel(String.raw`doit être un texte\.`, (m) => `${FILE_LABELS[m[1]]} must be a text.`),
  fileLabel(String.raw`ne doit pas dépasser (\d+) caractères\.`, (m) => `${FILE_LABELS[m[1]]} must not exceed ${m[2]} characters.`),
  fileLabel(String.raw`est requise?\.`, (m) => `${FILE_LABELS[m[1]]} is required.`),
  fileLabel(String.raw`doit être une date au format AAAA-MM-JJ\.`, (m) => `${FILE_LABELS[m[1]]} must be a date in YYYY-MM-DD format.`),
  fileLabel(String.raw`ne peut pas être dans le futur\.`, (m) => `${FILE_LABELS[m[1]]} cannot be in the future.`),
  [/^Le statut doit être : (.+)\.$/, (m) => `The status must be one of: ${m[1]}.`],
  [/^La sorte de facture doit être : (.+)\.$/, (m) => `The invoice kind must be one of: ${m[1]}.`],
  [/^La date de l’encaissement (est requise|doit être une date au format AAAA-MM-JJ|ne peut pas être dans le futur)\.$/, (m) => ({
    'est requise': 'The receipt date is required.',
    'doit être une date au format AAAA-MM-JJ': 'The receipt date must be a date in YYYY-MM-DD format.',
    'ne peut pas être dans le futur': 'The receipt date cannot be in the future.',
  })[m[1]]],
  [/^La (référence|note) ne doit pas dépasser (\d+) caractères\.$/, (m) => `The ${m[1] === 'note' ? 'note' : 'reference'} must not exceed ${m[2]} characters.`],
  [/^Remboursement trop élevé : le client n’a que (.+) à recevoir\.$/, (m) => `Refund too high: the client is only owed ${m[1]}.`],
  [/^Annulez d’abord la facture complémentaire (\S+) de ce dossier\.$/, (m) => `Cancel the supplementary invoice ${m[1]} of this file first.`],
  [
    /^(\d+) lignes? sans pièce justificative : (.+)\. Justifiez-les ou retirez-les du dossier\.$/,
    (m) => `${m[1]} line${m[1] === '1' ? '' : 's'} without supporting document: ${m[2]}. Justify or remove them from the file.`,
  ],
  [
    /^Identité légale du client incomplète : (NIU et RCCM|numéro de CNI) requis pour un client « (.+) » \(fiche du client (.+)\)\.$/,
    (m) =>
      `Incomplete legal identity of the client: ${m[1] === 'NIU et RCCM' ? 'tax number (NIU) and trade register (RCCM)' : 'ID card number'} required for a « ${m[2]} » client (record of client ${m[3]}).`,
  ],
  [/^Le mode de paiement doit être : (.+)\.$/, (m) => `The payment mode must be one of: ${m[1]}.`],
  [/^La quantité doit être un nombre entier entre 1 et (\d+)\.$/, (m) => `The quantity must be a whole number between 1 and ${m[1]}.`],
  [/^Le booking #(\d+) n’existe pas ou a été supprimé\.$/, (m) => `Booking #${m[1]} does not exist or has been deleted.`],
  [/^Le conteneur (\S+) n’appartient pas au booking (.+)\.$/, (m) => `Container ${m[1]} does not belong to booking ${m[2]}.`],
  [/^Le conteneur (\S+) figure déjà dans le dossier (\S+)\.$/, (m) => `Container ${m[1]} is already in file ${m[2]}.`],
  [/^Le dossier doit être au nom du client du booking (.+)\.$/, (m) => `The file must be in the name of the client of booking ${m[1]}.`],
  [
    /^Impossible de changer le client de cette réservation : (\d+) dossier\(s\) de facturation non annulé\(s\) sont au nom d’un autre client\.$/,
    (m) => `Cannot change the client of this booking: ${m[1]} billing file(s) not cancelled are in the name of another client.`,
  ],
  [/^Le tiers « (.+) » est désactivé : choisissez-en un autre\.$/, (m) => `The third party « ${m[1]} » is deactivated: choose another one.`],
  [/^Le libellé « (.+) » est désactivé : choisissez-en un autre\.$/, (m) => `The item « ${m[1]} » is deactivated: choose another one.`],
  [/^Pièce non acceptée pour « (.+) » : (.+) attendue\.$/, (m) => `Document not accepted for « ${m[1]} »: ${receiptListEn(m[2])} expected.`],
  [
    /^Impossible de supprimer cette réservation : (\d+) dossier\(s\) de facturation non annulé\(s\)\.$/,
    (m) => `Cannot delete this booking: ${m[1]} billing file(s) not cancelled.`,
  ],
  [/^Le tiers « (.+) » existe déjà\.$/, (m) => `The third party « ${m[1]} » already exists.`],
  [/^Le code de tiers « (.+) » est déjà utilisé\.$/, (m) => `Third-party code « ${m[1]} » is already in use.`],
  [/^Le NIU (\S+) est déjà attribué au (tiers|client) « (.+) »\.$/, (m) => `Tax number ${m[1]} is already assigned to ${m[2] === 'tiers' ? 'third party' : 'client'} « ${m[3]} ».`],
  [/^Le code de libellé « (.+) » est déjà utilisé\.$/, (m) => `Item code « ${m[1]} » is already in use.`],
  [/^Le libellé « (.+) » existe déjà\.$/, (m) => `The item « ${m[1]} » already exists.`],
  [/^La date d'effet ne peut pas être antérieure à aujourd'hui \((.+)\)\.$/, (m) => `The effective date cannot be before today (${m[1]}).`],
  [/^La facturation a démarré le (.+) : sa date de démarrage ne change plus\.$/, (m) => `Billing started on ${m[1]}: its start date can no longer change.`],
  [/^La date (d'effet|de démarrage) doit être une date au format AAAA-MM-JJ\.$/, (m) => `The ${m[1] === "d'effet" ? 'effective' : 'start'} date must be a date in YYYY-MM-DD format.`],
  [/^La date (d'effet|de démarrage) est requise\.$/, (m) => `The ${m[1] === "d'effet" ? 'effective' : 'start'} date is required.`],
  [/^(La raison sociale|L'adresse|La ville) est requise\.$/, (m) => `${LEGAL_LABELS[m[1]]} is required.`],
  [/^(La raison sociale|L'adresse|La ville) doit contenir au moins (\d+) caractères\.$/, (m) => `${LEGAL_LABELS[m[1]]} must contain at least ${m[2]} characters.`],
  [
    /^(La raison sociale|L'adresse|La ville|La forme juridique|Le téléphone|La banque|Le numéro de compte bancaire|La mention de pied de facture) ne doit pas dépasser (\d+) caractères\.$/,
    (m) => `${LEGAL_LABELS[m[1]]} must not exceed ${m[2]} characters.`,
  ],
];

// Messages Joi par défaut (validations/joiMessages.js) : « {{#label}} » est ici le nom technique du champ
// (booking_id, quantity…), jamais un nom en français. Ils ne couvrent que ces messages-là : une phrase
// écrite à la main dans un schéma passe par EXACT ou par un modèle plus haut.
const LABEL = String.raw`([A-Za-z0-9_.[\]]+)`;
const joi = (tail, make) => [new RegExp(`^${LABEL} ${tail}$`), make];
const DOT = String.raw`\.`;
const NUMBER = String.raw`(\d+)`;
PATTERNS.push(
  joi(`est requis${DOT}`, (m) => `${m[1]} is required.`),
  joi(`doit être l'une des valeurs suivantes : (.+)${DOT}`, (m) => `${m[1]} must be one of the following values: ${m[2]}.`),
  joi(`contient une valeur interdite${DOT}`, (m) => `${m[1]} contains a forbidden value.`),
  joi(`doit être une chaîne de caractères${DOT}`, (m) => `${m[1]} must be a string.`),
  joi(`ne doit pas être vide${DOT}`, (m) => `${m[1]} must not be empty.`),
  joi(`doit contenir au moins ${NUMBER} caractères${DOT}`, (m) => `${m[1]} must contain at least ${m[2]} characters.`),
  joi(`ne doit pas dépasser ${NUMBER} caractères${DOT}`, (m) => `${m[1]} must not exceed ${m[2]} characters.`),
  joi(`doit être une adresse email valide${DOT}`, (m) => `${m[1]} must be a valid email address.`),
  joi(`doit être alphanumérique${DOT}`, (m) => `${m[1]} must be alphanumeric.`),
  joi(`n'a pas le format attendu${DOT}`, (m) => `${m[1]} does not have the expected format.`),
  joi(`doit être un nombre${DOT}`, (m) => `${m[1]} must be a number.`),
  joi(`doit être un entier${DOT}`, (m) => `${m[1]} must be an integer.`),
  joi(`doit être positif${DOT}`, (m) => `${m[1]} must be positive.`),
  joi(`doit être supérieur ou égal à (.+)${DOT}`, (m) => `${m[1]} must be greater than or equal to ${m[2]}.`),
  joi(`doit être inférieur ou égal à (.+)${DOT}`, (m) => `${m[1]} must be less than or equal to ${m[2]}.`),
  joi(`doit être vrai ou faux${DOT}`, (m) => `${m[1]} must be true or false.`),
  joi(`doit être une date valide${DOT}`, (m) => `${m[1]} must be a valid date.`),
  joi(`doit être une date au format ISO 8601${DOT}`, (m) => `${m[1]} must be a date in ISO 8601 format.`),
  joi(`est antérieure à la date minimale autorisée${DOT}`, (m) => `${m[1]} is before the minimum allowed date.`),
  joi(`est postérieure à la date maximale autorisée${DOT}`, (m) => `${m[1]} is after the maximum allowed date.`),
  joi(`doit être une liste${DOT}`, (m) => `${m[1]} must be a list.`),
  joi(`doit être un objet${DOT}`, (m) => `${m[1]} must be an object.`),
  joi(`n'est pas autorisé${DOT}`, (m) => `${m[1]} is not allowed.`)
);

module.exports = { EXACT, PATTERNS };
