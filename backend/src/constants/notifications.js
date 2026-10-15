// Identifiant d'une notification, tel que le produit notificationService : « type:clé »
// (ex. « booking_retard:groupe:3f9a1c2e », « compte:75:mot_de_passe »). Doit rester aligné
// sur la contrainte notification_reads_id_format_check (migration 20261020000002).
const NOTIFICATION_ID_PATTERN = /^[a-z_]+:[A-Za-z0-9_:-]{1,180}$/;
const NOTIFICATION_ID_MAX_LENGTH = 200;

// Au plus 100 identifiants par requête de lecture.
const NOTIFICATION_IDS_MAX = 100;

// Lecture d'une notification disparue gardée 90 jours : si elle revient entre-temps, elle reste lue.
const NOTIFICATION_READ_RETENTION_DAYS = 90;

module.exports = { NOTIFICATION_ID_PATTERN, NOTIFICATION_ID_MAX_LENGTH, NOTIFICATION_IDS_MAX, NOTIFICATION_READ_RETENTION_DAYS };
