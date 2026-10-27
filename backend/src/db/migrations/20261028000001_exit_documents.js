// Bon de sortie d'un conteneur : une sortie (mouvement OUT) émet un document numéroté, figé, imprimable en
// PDF et partageable avec le chauffeur par un lien qui expire.
//
// - exit_documents : un bon par sortie (movement_id unique). Les saisies de la sortie (destination, motif,
//   navire, plomb…) sont des colonnes ; ce qui vient d'ailleurs (conteneur, booking, clients, véhicule,
//   chauffeur, émetteur) est figé dans `snapshot` à l'émission : le bon ne change plus si une fiche change.
//   Un bon est en ajout seul (trigger) : seule son annulation (quand la sortie est annulée) est permise.
// - exit_document_counters : dernier numéro de l'année. Le compteur est incrémenté dans la transaction de la
//   sortie : si elle échoue, le numéro n'est pas consommé (aucun trou dans la numérotation d'une année).
// - exit_document_links : liens de partage. Seule l'empreinte SHA-256 du jeton est gardée (le jeton n'est
//   montré qu'une fois, à sa création) ; un lien expire et se révoque.
// - RLS activée sans politique : invisible pour l'API REST de Supabase, le backend seul y accède.
// Valeurs figées ici volontairement (src/constants/exits.js est vérifié par test).

const DESTINATION_TYPES = ['client', 'parc', 'terminal', 'autre'];
const REASONS = ['livraison', 'export', 'transfert', 'retour_vide', 'autre'];
const LANGUAGES = ['fr', 'en'];

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');

exports.up = async function up(knex) {
  await knex.raw(`
    CREATE TABLE exit_documents (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      movement_id integer NOT NULL UNIQUE REFERENCES container_movements(id),
      container_id integer NOT NULL REFERENCES containers(id),
      document_number varchar(20) NOT NULL UNIQUE,
      verification_code char(12) NOT NULL,
      destination_type varchar(20) NOT NULL,
      destination_name varchar(150) NOT NULL,
      destination_address varchar(255),
      reason varchar(20) NOT NULL,
      reason_note varchar(255),
      vessel_name varchar(100),
      voyage_number varchar(50),
      seal_number varchar(50),
      notes varchar(500),
      processed boolean NOT NULL,
      snapshot jsonb NOT NULL,
      language varchar(2) NOT NULL DEFAULT 'fr',
      issued_by integer NOT NULL REFERENCES users(id),
      issued_at timestamptz NOT NULL DEFAULT now(),
      cancelled_at timestamptz,
      cancelled_by integer REFERENCES users(id),
      cancel_reason text,
      CONSTRAINT exit_documents_number_check CHECK (document_number ~ '^BS-[0-9]{4}-[0-9]{6}$'),
      CONSTRAINT exit_documents_code_check CHECK (verification_code ~ '^[A-Z0-9]{12}$'),
      CONSTRAINT exit_documents_destination_type_check CHECK (destination_type IN (${sqlList(DESTINATION_TYPES)})),
      CONSTRAINT exit_documents_reason_check CHECK (reason IN (${sqlList(REASONS)})),
      CONSTRAINT exit_documents_language_check CHECK (language IN (${sqlList(LANGUAGES)})),
      CONSTRAINT exit_documents_destination_name_check CHECK (length(btrim(destination_name)) > 0),
      CONSTRAINT exit_documents_export_vessel_check CHECK (reason <> 'export' OR length(btrim(coalesce(vessel_name, ''))) > 0),
      CONSTRAINT exit_documents_vessel_only_export_check CHECK (reason = 'export' OR (vessel_name IS NULL AND voyage_number IS NULL)),
      CONSTRAINT exit_documents_other_note_check CHECK (reason <> 'autre' OR length(btrim(coalesce(reason_note, ''))) > 0),
      CONSTRAINT exit_documents_cancel_check CHECK (
        (cancelled_at IS NULL AND cancelled_by IS NULL AND cancel_reason IS NULL)
        OR (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND length(btrim(coalesce(cancel_reason, ''))) > 0)
      )
    );
    CREATE INDEX idx_exit_documents_container ON exit_documents (container_id, issued_at DESC, id DESC);
    CREATE INDEX idx_exit_documents_issued_by ON exit_documents (issued_by);
    CREATE INDEX idx_exit_documents_cancelled_by ON exit_documents (cancelled_by) WHERE cancelled_by IS NOT NULL;
    CREATE INDEX idx_exit_documents_destination ON exit_documents (lower(destination_name));

    CREATE TABLE exit_document_counters (
      year smallint PRIMARY KEY,
      last_number integer NOT NULL CHECK (last_number >= 0)
    );

    CREATE TABLE exit_document_links (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      document_id integer NOT NULL REFERENCES exit_documents(id),
      token_hash char(64) NOT NULL UNIQUE,
      language varchar(2) NOT NULL DEFAULT 'fr',
      expires_at timestamptz NOT NULL,
      created_by integer NOT NULL REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now(),
      revoked_at timestamptz,
      revoked_by integer REFERENCES users(id),
      last_accessed_at timestamptz,
      access_count integer NOT NULL DEFAULT 0,
      CONSTRAINT exit_document_links_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$'),
      CONSTRAINT exit_document_links_language_check CHECK (language IN (${sqlList(LANGUAGES)})),
      CONSTRAINT exit_document_links_expiry_check CHECK (expires_at > created_at),
      CONSTRAINT exit_document_links_revoked_check CHECK ((revoked_at IS NULL) = (revoked_by IS NULL)),
      CONSTRAINT exit_document_links_count_check CHECK (access_count >= 0)
    );
    CREATE INDEX idx_exit_document_links_document ON exit_document_links (document_id, created_at DESC);
    CREATE INDEX idx_exit_document_links_created_by ON exit_document_links (created_by);
    CREATE INDEX idx_exit_document_links_revoked_by ON exit_document_links (revoked_by) WHERE revoked_by IS NOT NULL;

    -- Un bon est en ajout seul : on ne l'annule qu'une fois, avec qui, quand et pourquoi ; rien d'autre ne change.
    CREATE FUNCTION exit_documents_immutable() RETURNS trigger AS $$
    BEGIN
      IF current_setting('sobro.allow_history_reset', true) = 'on' THEN
        RETURN COALESCE(NEW, OLD);
      END IF;
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Un bon de sortie est en ajout seul : suppression interdite.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF (to_jsonb(NEW) - 'cancelled_at' - 'cancelled_by' - 'cancel_reason')
         IS DISTINCT FROM (to_jsonb(OLD) - 'cancelled_at' - 'cancelled_by' - 'cancel_reason') THEN
        RAISE EXCEPTION 'Un bon de sortie est en ajout seul : modification interdite.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF OLD.cancelled_at IS NOT NULL
         AND (NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at
              OR NEW.cancelled_by IS DISTINCT FROM OLD.cancelled_by
              OR NEW.cancel_reason IS DISTINCT FROM OLD.cancel_reason) THEN
        RAISE EXCEPTION 'Un bon de sortie annulé ne peut plus être modifié.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;

    CREATE TRIGGER trg_exit_documents_immutable
      BEFORE UPDATE OR DELETE ON exit_documents
      FOR EACH ROW EXECUTE FUNCTION exit_documents_immutable();

    ALTER TABLE exit_documents ENABLE ROW LEVEL SECURITY;
    ALTER TABLE exit_document_counters ENABLE ROW LEVEL SECURITY;
    ALTER TABLE exit_document_links ENABLE ROW LEVEL SECURITY;
  `);
};

exports.down = async function down(knex) {
  // Des bons émis seraient perdus : ils sont gardés (document légal), on refuse de revenir en arrière.
  const { rows } = await knex.raw('SELECT count(*)::int AS count FROM exit_documents');
  if (Number(rows?.[0]?.count ?? 0) > 0) {
    throw new Error(`Rollback impossible : ${rows[0].count} bon(s) de sortie émis seraient perdus.`);
  }
  await knex.raw(`
    DROP TABLE IF EXISTS exit_document_links;
    DROP TABLE IF EXISTS exit_document_counters;
    DROP TRIGGER IF EXISTS trg_exit_documents_immutable ON exit_documents;
    DROP TABLE IF EXISTS exit_documents;
    DROP FUNCTION IF EXISTS exit_documents_immutable();
  `);
};
