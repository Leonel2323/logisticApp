// Brouillons de création (« Continuer plus tard ») : la saisie d'un formulaire de création est
// gardée en base, par compte, et retrouvée après une déconnexion ou sur un autre appareil.
// - data : les champs du formulaire tels que saisis (objet JSON, 64 Ko au plus). Rien n'y est
//   validé comme définitif : la création reste jugée par sa propre route ;
// - un brouillon n'appartient qu'à son auteur (la suppression d'un compte efface les siens) ;
// - index de la liste « mes brouillons » d'un formulaire, les plus récents d'abord ;
// - RLS activée sans politique : invisible pour l'API REST de Supabase, le backend seul y accède.
// Valeurs figées ici volontairement (src/constants/drafts.js est vérifié par test).

const RESOURCES = ['bookings', 'containers', 'clients', 'vehicles', 'drivers', 'fuel'];
const DATA_MAX_BYTES = 65536;
const LABEL_MAX = 120;

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');

exports.up = async function up(knex) {
  await knex.schema.raw(`
    CREATE TABLE form_drafts (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      resource varchar(30) NOT NULL,
      label varchar(${LABEL_MAX}) NOT NULL,
      data jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT form_drafts_resource_check CHECK (resource IN (${sqlList(RESOURCES)})),
      CONSTRAINT form_drafts_data_check
        CHECK (jsonb_typeof(data) = 'object' AND octet_length(data::text) <= ${DATA_MAX_BYTES})
    );
    CREATE INDEX idx_form_drafts_user_resource ON form_drafts(user_id, resource, updated_at DESC);
    CREATE TRIGGER trg_form_drafts_updated_at
      BEFORE UPDATE ON form_drafts
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
    ALTER TABLE form_drafts ENABLE ROW LEVEL SECURITY;
  `);
};

exports.down = async function down(knex) {
  // Des saisies non terminées : les perdre ne détruit aucune donnée métier enregistrée.
  await knex.schema.raw('DROP TABLE IF EXISTS form_drafts;');
};
