// Notifications, étape 2 : l'état « lu » est gardé en base, par compte, pour suivre l'utilisateur
// d'un appareil à l'autre. Les notifications elles-mêmes restent calculées à la lecture (étape 1) :
// cette table ne stocke que « tel compte a lu telle notification, à telle heure ».
// - clé primaire (user_id, notification_id) : une lecture par compte et par notification, et
//   l'index de la clé étrangère (la suppression d'un compte efface ses lectures) ;
// - notification_id au format des identifiants produits par le serveur (vérifié aussi par Joi) ;
// - RLS activée sans politique : invisible pour l'API REST de Supabase, le backend seul y accède.
// Valeurs figées ici volontairement : une migration ne doit pas changer si le code évolue
// (src/constants/notifications.js est vérifié par test).

const ID_FORMAT = '^[a-z_]+:[A-Za-z0-9_:-]{1,180}$';

exports.up = async function up(knex) {
  await knex.schema.raw(`
    CREATE TABLE notification_reads (
      user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      notification_id varchar(200) NOT NULL,
      read_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT notification_reads_pkey PRIMARY KEY (user_id, notification_id),
      CONSTRAINT notification_reads_id_format_check CHECK (notification_id ~ '${ID_FORMAT}')
    );
    ALTER TABLE notification_reads ENABLE ROW LEVEL SECURITY;
  `);
};

exports.down = async function down(knex) {
  // Les lectures ne sont qu'un état d'affichage : les perdre ne détruit aucune donnée métier.
  await knex.schema.raw('DROP TABLE IF EXISTS notification_reads;');
};
