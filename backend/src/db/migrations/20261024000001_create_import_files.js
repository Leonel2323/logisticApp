// Historique des téléversements de la page d'import (Excel de suivi des bookings, PDF de
// confirmation de booking) : chaque fichier analysé est conservé, avec son état et son résumé.
// - content : le fichier tel que reçu (5 Mo au plus, comme l'envoi) ; jamais relu par une liste ;
// - status : analysed (aperçu fait, rien d'importé), imported (import confirmé), failed (illisible) ;
// - preview / result : aperçu de l'analyse et résumé de l'import (JSON) ;
// - aucune donnée métier ne référence ces tables : télécharger, partager ou supprimer un fichier
//   ne touche jamais aux bookings, conteneurs ou clients déjà importés ;
// - import_file_shares : comptes avec qui l'auteur a partagé le fichier (supprimés avec lui) ;
// - un compte n'est jamais supprimé (il se désactive) : l'auteur reste connu ;
// - RLS activée sans politique : invisible pour l'API REST de Supabase, le backend seul y accède.
// Valeurs figées ici volontairement (src/constants/importFiles.js est vérifié par test).

const KINDS = ['excel', 'pdf'];
const STATUSES = ['analysed', 'imported', 'failed'];
const MAX_SIZE_BYTES = 5 * 1024 * 1024;

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');

exports.up = async function up(knex) {
  await knex.schema.raw(`
    CREATE TABLE import_files (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      file_name varchar(255) NOT NULL,
      kind varchar(10) NOT NULL,
      mime_type varchar(100) NOT NULL,
      size_bytes integer NOT NULL,
      sha256 char(64) NOT NULL,
      content bytea NOT NULL,
      status varchar(20) NOT NULL DEFAULT 'analysed',
      preview jsonb,
      result jsonb,
      error varchar(1000),
      uploaded_by integer NOT NULL REFERENCES users(id),
      imported_by integer REFERENCES users(id),
      imported_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT import_files_kind_check CHECK (kind IN (${sqlList(KINDS)})),
      CONSTRAINT import_files_status_check CHECK (status IN (${sqlList(STATUSES)})),
      CONSTRAINT import_files_size_check CHECK (size_bytes > 0 AND size_bytes <= ${MAX_SIZE_BYTES}),
      CONSTRAINT import_files_content_size_check CHECK (octet_length(content) = size_bytes),
      CONSTRAINT import_files_file_name_check CHECK (length(btrim(file_name)) > 0),
      CONSTRAINT import_files_imported_check
        CHECK ((status = 'imported') = (imported_at IS NOT NULL AND imported_by IS NOT NULL)),
      CONSTRAINT import_files_failed_check CHECK ((status = 'failed') = (error IS NOT NULL))
    );
    CREATE INDEX idx_import_files_created ON import_files(created_at DESC, id DESC);
    CREATE INDEX idx_import_files_uploader ON import_files(uploaded_by, created_at DESC);

    CREATE TABLE import_file_shares (
      file_id integer NOT NULL REFERENCES import_files(id) ON DELETE CASCADE,
      user_id integer NOT NULL REFERENCES users(id),
      shared_by integer NOT NULL REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (file_id, user_id)
    );
    CREATE INDEX idx_import_file_shares_user ON import_file_shares(user_id, created_at DESC);

    ALTER TABLE import_files ENABLE ROW LEVEL SECURITY;
    ALTER TABLE import_file_shares ENABLE ROW LEVEL SECURITY;
  `);
};

exports.down = async function down(knex) {
  // Copies des fichiers téléversés : les données importées depuis eux restent en place.
  await knex.schema.raw('DROP TABLE IF EXISTS import_file_shares; DROP TABLE IF EXISTS import_files;');
};
