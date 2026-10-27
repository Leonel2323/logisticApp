// Dossiers de facturation DEB (lot 2) : le dossier, ses conteneurs et ses lignes justifiées.
//
// - billing_files : un dossier par opération du client, numéroté DEB + 7 chiffres à l'ouverture (compteur
//   annuel sans trou, document_counters). Rattaché au client et, le plus souvent, au booking. Il ne se
//   supprime jamais (son numéro est attribué) : il s'annule avec un motif, puis ne change plus (trigger).
//   legacy_ref garde l'ancien numéro Excel d'un dossier repris.
// - billing_file_containers : conteneurs du dossier ; ne changent que sur un dossier ouvert (trigger).
// - billing_file_lines : une ligne = un libellé du catalogue = une pièce. La nature est copiée du libellé et
//   vérifiée en base, comme le type de pièce accepté ; la première ligne verrouille le libellé (locked_at).
//   Prestation : quantité × prix unitaire, sans tiers ni pièce. Débours et caution : un tiers, une pièce
//   (type et référence ensemble, seulement avec le montant réel), mode de paiement pour information
//   (rien n'est écrit dans la caisse, décision du 2026-10-27).
// - RLS activée sans politique : invisible pour l'API REST de Supabase, le backend seul y accède.
// Valeurs figées ici volontairement (src/constants/billing.js et drafts.js sont vérifiés par test).

const FILE_STATUSES = ['ouvert', 'facture', 'annule'];
const NATURES = ['prestation', 'debours', 'caution'];
const RECEIPT_TYPES = [
  'quittance_tresor',
  'recu_douane',
  'recu_port',
  'recu_terminal',
  'recu_armateur',
  'facture_tiers',
  'releve_bancaire',
];
const PAID_FROM = ['caisse', 'banque'];
const LINE_QUANTITY_MAX = 9999;
const AMOUNT_MAX = 1000000000000;

// Brouillons « Continuer plus tard » : le formulaire des dossiers s'ajoute aux formulaires existants.
const DRAFT_FORMS_BEFORE = ['bookings', 'containers', 'clients', 'vehicles', 'drivers', 'fuel'];
const DRAFT_FORMS = [...DRAFT_FORMS_BEFORE, 'billing_files'];

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');
const amount = (column) => `CHECK (${column} IS NULL OR ${column} BETWEEN 0 AND ${AMOUNT_MAX})`;
const draftCheck = (forms) => `
  ALTER TABLE form_drafts DROP CONSTRAINT form_drafts_resource_check;
  ALTER TABLE form_drafts ADD CONSTRAINT form_drafts_resource_check CHECK (resource IN (${sqlList(forms)}));
`;

exports.up = async function up(knex) {
  await knex.raw(`
    CREATE TABLE billing_files (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      number varchar(10) NOT NULL UNIQUE,
      client_id integer NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
      booking_id integer REFERENCES bookings(id) ON DELETE RESTRICT,
      status varchar(10) NOT NULL DEFAULT 'ouvert',
      opened_on date NOT NULL,
      legacy_ref varchar(30),
      customs_regime varchar(60),
      bl_number varchar(60),
      vessel varchar(100),
      shipping_agent varchar(100),
      goods_description varchar(300),
      clearance_place varchar(100),
      taxable_value bigint ${amount('taxable_value')},
      repertoire_number varchar(40),
      ct_number varchar(40),
      cancel_reason varchar(500),
      cancelled_at timestamptz,
      cancelled_by integer REFERENCES users(id),
      created_by integer REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT billing_files_number_check CHECK (number ~ '^DEB[0-9]{7}$'),
      CONSTRAINT billing_files_status_check CHECK (status IN (${sqlList(FILE_STATUSES)})),
      CONSTRAINT billing_files_legacy_ref_check CHECK (legacy_ref IS NULL OR length(btrim(legacy_ref)) > 0),
      CONSTRAINT billing_files_cancel_check CHECK (
        (status = 'annule') = (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND cancel_reason IS NOT NULL)
      ),
      CONSTRAINT billing_files_cancel_reason_check CHECK (cancel_reason IS NULL OR length(btrim(cancel_reason)) >= 5)
    );
    CREATE UNIQUE INDEX idx_billing_files_legacy_ref ON billing_files (upper(legacy_ref)) WHERE legacy_ref IS NOT NULL;
    CREATE INDEX idx_billing_files_client ON billing_files (client_id);
    CREATE INDEX idx_billing_files_booking ON billing_files (booking_id) WHERE booking_id IS NOT NULL;
    CREATE INDEX idx_billing_files_status ON billing_files (status, opened_on DESC);
    CREATE INDEX idx_billing_files_created_by ON billing_files (created_by) WHERE created_by IS NOT NULL;
    CREATE INDEX idx_billing_files_cancelled_by ON billing_files (cancelled_by) WHERE cancelled_by IS NOT NULL;
    CREATE TRIGGER trg_billing_files_updated_at BEFORE UPDATE ON billing_files
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    -- Le numéro DEB est attribué : un dossier ne se supprime pas, il s'annule ; annulé, il ne change plus.
    CREATE FUNCTION billing_files_guard() RETURNS trigger AS $$
    BEGIN
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Un dossier ne se supprime pas : son numéro DEB est attribué. Annulez-le avec un motif.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF OLD.status = 'annule' THEN
        RAISE EXCEPTION 'Dossier annulé : il ne change plus.' USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF NEW.number IS DISTINCT FROM OLD.number OR NEW.opened_on IS DISTINCT FROM OLD.opened_on
         OR NEW.created_by IS DISTINCT FROM OLD.created_by THEN
        RAISE EXCEPTION 'Le numéro, la date d''ouverture et l''auteur d''un dossier ne changent pas.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
    CREATE TRIGGER trg_billing_files_guard BEFORE UPDATE OR DELETE ON billing_files
      FOR EACH ROW EXECUTE FUNCTION billing_files_guard();

    CREATE TABLE billing_file_containers (
      file_id integer NOT NULL REFERENCES billing_files(id) ON DELETE RESTRICT,
      container_id integer NOT NULL REFERENCES containers(id) ON DELETE RESTRICT,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (file_id, container_id)
    );
    CREATE INDEX idx_billing_file_containers_container ON billing_file_containers (container_id);

    CREATE FUNCTION billing_file_containers_open() RETURNS trigger AS $$
    DECLARE
      file_status varchar;
    BEGIN
      SELECT status INTO file_status FROM billing_files
       WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.file_id ELSE NEW.file_id END;
      IF file_status IS NULL OR file_status <> 'ouvert' THEN
        RAISE EXCEPTION 'Dossier non ouvert : ses conteneurs ne changent plus.' USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END;
    $$ LANGUAGE plpgsql;
    CREATE TRIGGER trg_billing_file_containers_open BEFORE INSERT OR DELETE ON billing_file_containers
      FOR EACH ROW EXECUTE FUNCTION billing_file_containers_open();

    CREATE TABLE billing_file_lines (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      file_id integer NOT NULL REFERENCES billing_files(id) ON DELETE RESTRICT,
      item_id integer NOT NULL REFERENCES billing_items(id) ON DELETE RESTRICT,
      label varchar(120) NOT NULL,
      nature varchar(12) NOT NULL,
      quantity integer NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND ${LINE_QUANTITY_MAX}),
      unit_price bigint ${amount('unit_price')},
      estimated_amount bigint ${amount('estimated_amount')},
      actual_amount bigint ${amount('actual_amount')},
      third_party_id integer REFERENCES third_parties(id) ON DELETE RESTRICT,
      receipt_type varchar(20),
      receipt_ref varchar(60),
      receipt_date date,
      paid_from varchar(10),
      recovered_at date,
      created_by integer REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT billing_file_lines_nature_check CHECK (nature IN (${sqlList(NATURES)})),
      CONSTRAINT billing_file_lines_receipt_type_check CHECK (receipt_type IN (${sqlList(RECEIPT_TYPES)})),
      CONSTRAINT billing_file_lines_paid_from_check CHECK (paid_from IN (${sqlList(PAID_FROM)})),
      CONSTRAINT billing_file_lines_receipt_ref_check CHECK (receipt_ref IS NULL OR length(btrim(receipt_ref)) > 0),
      CONSTRAINT billing_file_lines_service_check CHECK (
        nature <> 'prestation' OR (
          third_party_id IS NULL AND receipt_type IS NULL AND receipt_ref IS NULL AND receipt_date IS NULL
          AND paid_from IS NULL AND recovered_at IS NULL
          AND unit_price IS NOT NULL AND actual_amount = quantity * unit_price
        )
      ),
      CONSTRAINT billing_file_lines_outlay_check CHECK (
        nature = 'prestation' OR ( third_party_id IS NOT NULL AND quantity = 1 AND unit_price IS NULL )
      ),
      CONSTRAINT billing_file_lines_receipt_check CHECK (
        (receipt_type IS NULL) = (receipt_ref IS NULL)
        AND (receipt_type IS NULL OR actual_amount IS NOT NULL)
        AND (receipt_date IS NULL OR receipt_ref IS NOT NULL)
      ),
      CONSTRAINT billing_file_lines_recovered_check CHECK (
        recovered_at IS NULL OR (nature = 'caution' AND actual_amount IS NOT NULL)
      )
    );
    CREATE INDEX idx_billing_file_lines_file ON billing_file_lines (file_id, id);
    CREATE INDEX idx_billing_file_lines_item ON billing_file_lines (item_id);
    CREATE INDEX idx_billing_file_lines_third_party ON billing_file_lines (third_party_id) WHERE third_party_id IS NOT NULL;
    CREATE INDEX idx_billing_file_lines_created_by ON billing_file_lines (created_by) WHERE created_by IS NOT NULL;
    CREATE TRIGGER trg_billing_file_lines_updated_at BEFORE UPDATE ON billing_file_lines
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    -- La nature appartient au libellé (homogénéité) ; le type de pièce doit être accepté par ce libellé ;
    -- la première ligne verrouille le libellé ; seules les lignes d'un dossier ouvert changent.
    CREATE FUNCTION billing_file_lines_check() RETURNS trigger AS $$
    DECLARE
      file_status varchar;
      item billing_items%ROWTYPE;
    BEGIN
      SELECT status INTO file_status FROM billing_files
       WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.file_id ELSE NEW.file_id END;
      IF file_status IS NULL OR file_status <> 'ouvert' THEN
        RAISE EXCEPTION 'Dossier non ouvert : ses lignes ne changent plus.' USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF TG_OP = 'DELETE' THEN
        RETURN OLD;
      END IF;
      IF TG_OP = 'UPDATE' AND (NEW.file_id IS DISTINCT FROM OLD.file_id OR NEW.item_id IS DISTINCT FROM OLD.item_id) THEN
        RAISE EXCEPTION 'Une ligne ne change ni de dossier ni de libellé : supprimez-la et saisissez-en une autre.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      SELECT * INTO item FROM billing_items WHERE id = NEW.item_id;
      IF NEW.nature IS DISTINCT FROM item.nature THEN
        RAISE EXCEPTION 'La nature d''une ligne est celle de son libellé du catalogue.' USING ERRCODE = 'check_violation';
      END IF;
      IF NEW.receipt_type IS NOT NULL AND NOT (NEW.receipt_type = ANY (item.allowed_receipt_types)) THEN
        RAISE EXCEPTION 'Ce type de pièce n''est pas accepté pour ce libellé.' USING ERRCODE = 'check_violation';
      END IF;
      UPDATE billing_items SET locked_at = now() WHERE id = NEW.item_id AND locked_at IS NULL;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
    CREATE TRIGGER trg_billing_file_lines_check BEFORE INSERT OR UPDATE OR DELETE ON billing_file_lines
      FOR EACH ROW EXECUTE FUNCTION billing_file_lines_check();

    ALTER TABLE billing_files ENABLE ROW LEVEL SECURITY;
    ALTER TABLE billing_file_containers ENABLE ROW LEVEL SECURITY;
    ALTER TABLE billing_file_lines ENABLE ROW LEVEL SECURITY;
    ${draftCheck(DRAFT_FORMS)}
  `);
};

exports.down = async function down(knex) {
  // Un numéro DEB attribué serait perdu : on refuse de revenir en arrière dès qu'un dossier existe.
  const { rows } = await knex.raw('SELECT count(*) AS count FROM billing_files');
  const count = Number(rows?.[0]?.count ?? 0);
  if (count > 0) throw new Error(`Rollback impossible : ${count} dossier(s) DEB seraient perdus.`);
  await knex.raw(`
    DROP TABLE IF EXISTS billing_file_lines;
    DROP FUNCTION IF EXISTS billing_file_lines_check();
    DROP TABLE IF EXISTS billing_file_containers;
    DROP FUNCTION IF EXISTS billing_file_containers_open();
    DROP TABLE IF EXISTS billing_files;
    DROP FUNCTION IF EXISTS billing_files_guard();
    -- Saisies non terminées d'un formulaire qui disparaît : aucune donnée métier enregistrée.
    DELETE FROM form_drafts WHERE resource = 'billing_files';
    ${draftCheck(DRAFT_FORMS_BEFORE)}
  `);
};

exports.DRAFT_FORMS = DRAFT_FORMS;
