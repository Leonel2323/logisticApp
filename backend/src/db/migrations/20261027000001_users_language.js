// Langue de chaque compte (français ou anglais) : elle décide des textes de l'interface et des
// messages du serveur que l'utilisateur voit. Les comptes existants restent en français.
// Valeurs alignées sur constants/languages.js (un test le vérifie).

exports.up = async function up(knex) {
  await knex.raw("ALTER TABLE users ADD COLUMN language varchar(2) NOT NULL DEFAULT 'fr'");
  await knex.raw("ALTER TABLE users ADD CONSTRAINT users_language_check CHECK (language IN ('fr', 'en'))");
};

exports.down = async function down(knex) {
  await knex.raw('ALTER TABLE users DROP CONSTRAINT IF EXISTS users_language_check');
  await knex.raw('ALTER TABLE users DROP COLUMN IF EXISTS language');
};
