// « Mes téléchargements » : exports PDF / Excel d'un module, propres à chaque compte.
// - filters : les filtres de l'écran au moment de l'export (JSON) ; « Mettre à jour » régénère le
//   fichier avec ces mêmes filtres, jamais avec d'autres ;
// - content : le fichier généré (copie des données à la date generated_at) ; jamais relu par une
//   liste ; expires_at : fin de conservation (remise à zéro à chaque mise à jour) ;
// - name : nom affiché (« Conteneurs - 24/10/2026 11:02 ») ; name_customized : renommé par
//   l'utilisateur, il n'est alors plus recalculé à la mise à jour ;
// - aucune donnée métier ne référence cette table : supprimer un export ne touche à rien d'autre ;
// - RLS activée sans politique : invisible pour l'API REST de Supabase, le backend seul y accède.
// Valeurs figées ici volontairement (src/constants/exports.js est vérifié par test).

const MODULES = ['bookings', 'containers', 'clients', 'vehicles', 'drivers', 'fuel'];
const FORMATS = ['pdf', 'xlsx'];
const LANGUAGES = ['fr', 'en'];
const MAX_BYTES = 20 * 1024 * 1024;
const NAME_MAX = 120;

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');

exports.up = async function up(knex) {
  await knex.schema.raw(`
    CREATE TABLE user_exports (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      user_id integer NOT NULL REFERENCES users(id),
      module varchar(20) NOT NULL,
      format varchar(10) NOT NULL,
      name varchar(${NAME_MAX}) NOT NULL,
      name_customized boolean NOT NULL DEFAULT false,
      filters jsonb NOT NULL DEFAULT '{}'::jsonb,
      language varchar(2) NOT NULL DEFAULT 'fr',
      content bytea NOT NULL,
      size_bytes integer NOT NULL,
      row_count integer NOT NULL,
      generated_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT user_exports_module_check CHECK (module IN (${sqlList(MODULES)})),
      CONSTRAINT user_exports_format_check CHECK (format IN (${sqlList(FORMATS)})),
      CONSTRAINT user_exports_language_check CHECK (language IN (${sqlList(LANGUAGES)})),
      CONSTRAINT user_exports_name_check CHECK (length(btrim(name)) > 0),
      CONSTRAINT user_exports_filters_check CHECK (jsonb_typeof(filters) = 'object'),
      CONSTRAINT user_exports_size_check CHECK (size_bytes > 0 AND size_bytes <= ${MAX_BYTES}),
      CONSTRAINT user_exports_content_size_check CHECK (octet_length(content) = size_bytes),
      CONSTRAINT user_exports_rows_check CHECK (row_count >= 0),
      CONSTRAINT user_exports_expiry_check CHECK (expires_at > generated_at)
    );
    -- Liste « Mes téléchargements » (les plus récents d'abord) et purge des fichiers expirés.
    CREATE INDEX idx_user_exports_user ON user_exports(user_id, generated_at DESC, id DESC);
    CREATE INDEX idx_user_exports_expires ON user_exports(expires_at);

    ALTER TABLE user_exports ENABLE ROW LEVEL SECURITY;
  `);
};

exports.down = async function down(knex) {
  // Fichiers générés à la demande : aucune donnée métier n'en dépend.
  await knex.schema.raw('DROP TABLE IF EXISTS user_exports;');
};
