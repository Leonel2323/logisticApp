// Factures FAC (lot 3) : émission d'un dossier DEB, lignes figées, annulation motivée.
//
// - invoices : une facture par émission. Numéro FAC + 7 chiffres (compteur annuel sans trou, consommé dans la
//   transaction d'émission) ; avant la date de démarrage, une facture est un spécimen numéroté dans sa propre
//   série SPC (la série FAC ne contient que de vraies factures). Totaux calculés par billingMath et vérifiés ici
//   (formule) ; taux de TVA, identité de SOBRO, client, dossier et conteneurs figés dans `snapshot`. Ajout seul
//   (trigger) : seule l'annulation motivée (admin) change une facture, une fois.
//   kind : principale (le dossier ouvert, toutes ses lignes) ou complement_debours (débours et cautions
//   arrivés après la facture principale, sans TVA). Une seule facture principale active par dossier.
// - invoice_lines : copie figée des lignes du dossier au moment de l'émission ; ne changent jamais.
// - billing_file_lines.invoice_id : la facture active de la ligne. Une ligne facturée ne change plus (sauf la
//   date de récupération d'une caution) et n'est jamais facturée deux fois ; l'annulation de sa facture la libère.
// - billing_files : le dossier passe à « facture » avec sa facture principale et ne change plus ; il revient à
//   « ouvert » si elle est annulée. Sur un dossier facturé, seuls un débours ou une caution s'ajoutent.
// - RLS activée sans politique : invisible pour l'API REST de Supabase, le backend seul y accède.
// Valeurs figées ici volontairement (src/constants/billing.js est vérifié par test).

const DOCUMENT_KINDS = ['DEB', 'FAC', 'SPC'];
const DOCUMENT_KINDS_BEFORE = ['DEB', 'FAC'];
const INVOICE_KINDS = ['principale', 'complement_debours'];
const INVOICE_STATUSES = ['emise', 'annulee'];
const NATURES = ['prestation', 'debours', 'caution'];

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');
const counterCheck = (kinds) => `
  ALTER TABLE document_counters DROP CONSTRAINT document_counters_kind_check;
  ALTER TABLE document_counters ADD CONSTRAINT document_counters_kind_check CHECK (kind IN (${sqlList(kinds)}));
`;
const amount = (column) => `${column} bigint NOT NULL CHECK (${column} >= 0)`;

// ─── Règles des lignes et des dossiers, versions du lot 2 (rétablies par down) ───

const LINES_CHECK_LOT2 = `
  CREATE OR REPLACE FUNCTION billing_file_lines_check() RETURNS trigger AS $$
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
`;

const FILES_GUARD_LOT2 = `
  CREATE OR REPLACE FUNCTION billing_files_guard() RETURNS trigger AS $$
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
`;

// ─── Versions du lot 3 ───

const LINES_CHECK = `
  CREATE OR REPLACE FUNCTION billing_file_lines_check() RETURNS trigger AS $$
  DECLARE
    file_status varchar;
    item billing_items%ROWTYPE;
  BEGIN
    SELECT status INTO file_status FROM billing_files
     WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.file_id ELSE NEW.file_id END;
    IF file_status IS NULL OR file_status = 'annule' THEN
      RAISE EXCEPTION 'Dossier annulé : ses lignes ne changent plus.' USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF TG_OP = 'DELETE' THEN
      IF OLD.invoice_id IS NOT NULL THEN
        RAISE EXCEPTION 'Ligne facturée : elle ne se retire plus.' USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN OLD;
    END IF;

    IF TG_OP = 'INSERT' AND NEW.invoice_id IS NOT NULL THEN
      RAISE EXCEPTION 'Une ligne naît sans facture.' USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF TG_OP = 'UPDATE' THEN
      IF NEW.file_id IS DISTINCT FROM OLD.file_id OR NEW.item_id IS DISTINCT FROM OLD.item_id THEN
        RAISE EXCEPTION 'Une ligne ne change ni de dossier ni de libellé : supprimez-la et saisissez-en une autre.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;

      IF OLD.invoice_id IS NOT NULL THEN
        IF (to_jsonb(NEW) - 'invoice_id' - 'recovered_at' - 'updated_at')
           IS DISTINCT FROM (to_jsonb(OLD) - 'invoice_id' - 'recovered_at' - 'updated_at') THEN
          RAISE EXCEPTION 'Ligne facturée : elle ne change plus.' USING ERRCODE = 'insufficient_privilege';
        END IF;
        IF NEW.invoice_id IS NULL THEN
          -- Libérée seulement par l'annulation de sa facture, sans rien changer d'autre.
          IF (SELECT status FROM invoices WHERE id = OLD.invoice_id) IS DISTINCT FROM 'annulee'
             OR (to_jsonb(NEW) - 'invoice_id' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'invoice_id' - 'updated_at') THEN
            RAISE EXCEPTION 'Ligne facturée : seule l''annulation de sa facture la libère.' USING ERRCODE = 'insufficient_privilege';
          END IF;
        ELSIF NEW.invoice_id IS DISTINCT FROM OLD.invoice_id THEN
          RAISE EXCEPTION 'Une ligne n''est jamais facturée deux fois.' USING ERRCODE = 'insufficient_privilege';
        ELSIF (to_jsonb(NEW) - 'recovered_at' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'recovered_at' - 'updated_at') THEN
          RAISE EXCEPTION 'Ligne facturée : elle ne change plus.' USING ERRCODE = 'insufficient_privilege';
        END IF;
        RETURN NEW;
      END IF;

      IF NEW.invoice_id IS NOT NULL THEN
        -- Facturation : une ligne justifiée, inchangée, rattachée à une facture émise de son dossier.
        IF (to_jsonb(NEW) - 'invoice_id' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'invoice_id' - 'updated_at') THEN
          RAISE EXCEPTION 'Une ligne se facture telle quelle.' USING ERRCODE = 'insufficient_privilege';
        END IF;
        IF NOT (NEW.nature = 'prestation' OR (NEW.actual_amount IS NOT NULL AND NEW.receipt_ref IS NOT NULL)) THEN
          RAISE EXCEPTION 'Seule une ligne justifiée se facture.' USING ERRCODE = 'check_violation';
        END IF;
        IF NOT EXISTS (
          SELECT 1 FROM invoices inv WHERE inv.id = NEW.invoice_id AND inv.file_id = NEW.file_id AND inv.status = 'emise'
        ) THEN
          RAISE EXCEPTION 'Une ligne se facture sur une facture émise de son dossier.' USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
      END IF;
    END IF;

    IF file_status = 'facture' AND NEW.nature = 'prestation' THEN
      RAISE EXCEPTION 'Dossier facturé : seuls un débours ou une caution s''ajoutent, pour une facture complémentaire.'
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
`;

const FILES_GUARD = `
  CREATE OR REPLACE FUNCTION billing_files_guard() RETURNS trigger AS $$
  DECLARE
    has_main boolean;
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
    IF OLD.status = 'facture'
       AND (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'updated_at') THEN
      RAISE EXCEPTION 'Dossier facturé : il ne change plus.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND (NEW.status = 'facture' OR OLD.status = 'facture') THEN
      SELECT EXISTS (
        SELECT 1 FROM invoices WHERE file_id = NEW.id AND kind = 'principale' AND status = 'emise'
      ) INTO has_main;
      IF (NEW.status = 'facture') <> has_main THEN
        RAISE EXCEPTION 'Un dossier est facturé si, et seulement si, sa facture principale est émise.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
    END IF;
    RETURN NEW;
  END;
  $$ LANGUAGE plpgsql;
`;

exports.up = async function up(knex) {
  await knex.raw(`
    ${counterCheck(DOCUMENT_KINDS)}

    CREATE TABLE invoices (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      number varchar(10) NOT NULL UNIQUE,
      verification_code char(12) NOT NULL,
      file_id integer NOT NULL REFERENCES billing_files(id) ON DELETE RESTRICT,
      client_id integer NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
      kind varchar(20) NOT NULL,
      status varchar(10) NOT NULL DEFAULT 'emise',
      is_specimen boolean NOT NULL,
      issued_on date NOT NULL,
      issued_at timestamptz NOT NULL DEFAULT now(),
      issued_by integer NOT NULL REFERENCES users(id),
      vat_base_rate_bp integer NOT NULL CHECK (vat_base_rate_bp BETWEEN 0 AND 10000),
      vat_additional_pct integer NOT NULL CHECK (vat_additional_pct BETWEEN 0 AND 100),
      ${amount('prestations_ht')},
      ${amount('vat_amount')},
      ${amount('prestations_ttc')},
      ${amount('debours')},
      ${amount('cautions')},
      ${amount('gross_total')},
      ${amount('provisions')} DEFAULT 0,
      net_to_pay bigint NOT NULL,
      snapshot jsonb NOT NULL,
      cancel_reason varchar(500),
      cancelled_at timestamptz,
      cancelled_by integer REFERENCES users(id),
      CONSTRAINT invoices_number_check CHECK (number ~ '^(FAC|SPC)[0-9]{7}$'),
      CONSTRAINT invoices_specimen_check CHECK (is_specimen = (left(number, 3) = 'SPC')),
      CONSTRAINT invoices_code_check CHECK (verification_code ~ '^[A-Z0-9]{12}$'),
      CONSTRAINT invoices_kind_check CHECK (kind IN (${sqlList(INVOICE_KINDS)})),
      CONSTRAINT invoices_status_check CHECK (status IN (${sqlList(INVOICE_STATUSES)})),
      CONSTRAINT invoices_totals_check CHECK (
        prestations_ttc = prestations_ht + vat_amount
        AND gross_total = prestations_ttc + debours + cautions
        AND net_to_pay = gross_total - provisions
      ),
      CONSTRAINT invoices_complement_check CHECK (kind = 'principale' OR (prestations_ht = 0 AND vat_amount = 0)),
      CONSTRAINT invoices_snapshot_check CHECK (jsonb_typeof(snapshot) = 'object'),
      CONSTRAINT invoices_cancel_check CHECK (
        (status = 'annulee') = (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL AND cancel_reason IS NOT NULL)
      ),
      CONSTRAINT invoices_cancel_reason_check CHECK (cancel_reason IS NULL OR length(btrim(cancel_reason)) >= 5)
    );
    CREATE UNIQUE INDEX idx_invoices_main ON invoices (file_id) WHERE kind = 'principale' AND status = 'emise';
    CREATE INDEX idx_invoices_file ON invoices (file_id, issued_at DESC);
    CREATE INDEX idx_invoices_client ON invoices (client_id, issued_on DESC);
    CREATE INDEX idx_invoices_issued ON invoices (issued_on DESC, id DESC);
    CREATE INDEX idx_invoices_issued_by ON invoices (issued_by);
    CREATE INDEX idx_invoices_cancelled_by ON invoices (cancelled_by) WHERE cancelled_by IS NOT NULL;

    -- Ajout seul : une facture naît sur un dossier dans le bon état et pour son client ; elle ne s'annule
    -- qu'une fois (statut, date, auteur, motif) ; rien d'autre ne change, jamais de suppression.
    CREATE FUNCTION invoices_guard() RETURNS trigger AS $$
    DECLARE
      file billing_files%ROWTYPE;
    BEGIN
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Une facture ne se supprime pas : son numéro est attribué. Annulez-la avec un motif.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF TG_OP = 'INSERT' THEN
        SELECT * INTO file FROM billing_files WHERE id = NEW.file_id;
        IF NEW.status <> 'emise' THEN
          RAISE EXCEPTION 'Une facture naît émise.' USING ERRCODE = 'check_violation';
        END IF;
        IF NEW.kind = 'principale' AND file.status <> 'ouvert' THEN
          RAISE EXCEPTION 'La facture principale s''émet sur un dossier ouvert.' USING ERRCODE = 'check_violation';
        END IF;
        IF NEW.kind = 'complement_debours' AND file.status <> 'facture' THEN
          RAISE EXCEPTION 'Une facture complémentaire suit la facture principale du dossier.' USING ERRCODE = 'check_violation';
        END IF;
        IF NEW.client_id IS DISTINCT FROM file.client_id THEN
          RAISE EXCEPTION 'Une facture est adressée au client de son dossier.' USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
      END IF;
      IF OLD.status = 'annulee' THEN
        RAISE EXCEPTION 'Facture annulée : elle ne change plus.' USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF (to_jsonb(NEW) - 'status' - 'cancelled_at' - 'cancelled_by' - 'cancel_reason')
         IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'cancelled_at' - 'cancelled_by' - 'cancel_reason') THEN
        RAISE EXCEPTION 'Une facture émise ne change plus : annulez-la avec un motif.' USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
    CREATE TRIGGER trg_invoices_guard BEFORE INSERT OR UPDATE OR DELETE ON invoices
      FOR EACH ROW EXECUTE FUNCTION invoices_guard();

    CREATE TABLE invoice_lines (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      invoice_id integer NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
      file_line_id integer NOT NULL REFERENCES billing_file_lines(id) ON DELETE RESTRICT,
      position smallint NOT NULL CHECK (position > 0),
      label varchar(120) NOT NULL,
      nature varchar(12) NOT NULL,
      account_number varchar(10) NOT NULL,
      quantity integer NOT NULL CHECK (quantity > 0),
      unit_price bigint CHECK (unit_price IS NULL OR unit_price >= 0),
      ${amount('amount')},
      third_party_name varchar(150),
      receipt_type varchar(20),
      receipt_ref varchar(60),
      receipt_date date,
      CONSTRAINT invoice_lines_nature_check CHECK (nature IN (${sqlList(NATURES)})),
      CONSTRAINT invoice_lines_justified_check CHECK (nature = 'prestation' OR (third_party_name IS NOT NULL AND receipt_ref IS NOT NULL)),
      CONSTRAINT invoice_lines_line_unique UNIQUE (invoice_id, file_line_id),
      CONSTRAINT invoice_lines_position_unique UNIQUE (invoice_id, position)
    );
    CREATE INDEX idx_invoice_lines_file_line ON invoice_lines (file_line_id);

    CREATE FUNCTION invoice_lines_frozen() RETURNS trigger AS $$
    BEGIN
      RAISE EXCEPTION 'Les lignes d''une facture sont figées.' USING ERRCODE = 'insufficient_privilege';
    END;
    $$ LANGUAGE plpgsql;
    CREATE TRIGGER trg_invoice_lines_frozen BEFORE UPDATE OR DELETE ON invoice_lines
      FOR EACH ROW EXECUTE FUNCTION invoice_lines_frozen();

    ALTER TABLE billing_file_lines ADD COLUMN invoice_id integer REFERENCES invoices(id) ON DELETE RESTRICT;
    CREATE INDEX idx_billing_file_lines_invoice ON billing_file_lines (invoice_id) WHERE invoice_id IS NOT NULL;

    ${LINES_CHECK}
    ${FILES_GUARD}

    ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
    ALTER TABLE invoice_lines ENABLE ROW LEVEL SECURITY;
  `);
};

exports.down = async function down(knex) {
  // Un numéro FAC ou SPC attribué serait perdu : on refuse de revenir en arrière dès qu'une facture existe.
  const { rows } = await knex.raw(`
    SELECT (SELECT count(*) FROM invoices) + (SELECT count(*) FROM document_counters WHERE kind IN ('FAC', 'SPC')) AS count
  `);
  const count = Number(rows?.[0]?.count ?? 0);
  if (count > 0) throw new Error(`Rollback impossible : ${count} facture(s) seraient perdues.`);
  await knex.raw(`
    ${LINES_CHECK_LOT2}
    ${FILES_GUARD_LOT2}
    DROP INDEX IF EXISTS idx_billing_file_lines_invoice;
    ALTER TABLE billing_file_lines DROP COLUMN IF EXISTS invoice_id;
    DROP TABLE IF EXISTS invoice_lines;
    DROP FUNCTION IF EXISTS invoice_lines_frozen();
    DROP TABLE IF EXISTS invoices;
    DROP FUNCTION IF EXISTS invoices_guard();
    ${counterCheck(DOCUMENT_KINDS_BEFORE)}
  `);
};
