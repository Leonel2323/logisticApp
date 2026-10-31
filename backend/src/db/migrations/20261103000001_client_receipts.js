// Encaissements des clients (lot 4) : provisions, règlements et remboursements d'un dossier.
//
// - client_receipts : ajout seul (trigger). Un encaissement ne se modifie ni ne se supprime ; une erreur
//   s'annule avec un motif (admin), une fois, et l'encaissement reste visible. Montant entier de francs CFA
//   strictement positif ; le sens vient de `kind`.
//     provision      acompte reçu avant (ou après) la facture, déduit du net à payer ; dossier ouvert ou facturé
//     reglement      paiement d'une facture émise ; dossier facturé
//     remboursement  argent rendu au client ; le plafond (trop-perçu) est vérifié par le service, sous verrou
// - La situation de paiement n'est pas stockée : elle est calculée (facturé − encaissé net des annulés).
// - Rien n'est écrit dans la caisse (décision du 2026-10-27) : un encaissement est un suivi de créance.
// - RLS activée sans politique : invisible pour l'API REST de Supabase, le backend seul y accède.
// Valeurs figées ici volontairement (src/constants/billing.js est vérifié par test).

const RECEIPT_KINDS = ['provision', 'reglement', 'remboursement'];
const PAYMENT_METHODS = ['especes', 'virement', 'cheque', 'mobile_money'];

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');

exports.up = async function up(knex) {
  await knex.raw(`
    CREATE TABLE client_receipts (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      file_id integer NOT NULL REFERENCES billing_files(id) ON DELETE RESTRICT,
      client_id integer NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
      kind varchar(15) NOT NULL,
      amount bigint NOT NULL CHECK (amount > 0),
      received_on date NOT NULL,
      method varchar(15) NOT NULL,
      reference varchar(60),
      note varchar(300),
      created_at timestamptz NOT NULL DEFAULT now(),
      created_by integer NOT NULL REFERENCES users(id),
      reverse_reason varchar(500),
      reversed_at timestamptz,
      reversed_by integer REFERENCES users(id),
      CONSTRAINT client_receipts_kind_check CHECK (kind IN (${sqlList(RECEIPT_KINDS)})),
      CONSTRAINT client_receipts_method_check CHECK (method IN (${sqlList(PAYMENT_METHODS)})),
      CONSTRAINT client_receipts_reference_check CHECK (method = 'especes' OR reference IS NOT NULL),
      CONSTRAINT client_receipts_reverse_check CHECK (
        (reversed_at IS NOT NULL) = (reversed_by IS NOT NULL) AND (reversed_at IS NOT NULL) = (reverse_reason IS NOT NULL)
      ),
      CONSTRAINT client_receipts_reverse_reason_check CHECK (reverse_reason IS NULL OR length(btrim(reverse_reason)) >= 5)
    );
    CREATE INDEX idx_client_receipts_file ON client_receipts (file_id, received_on DESC, id DESC);
    CREATE INDEX idx_client_receipts_client ON client_receipts (client_id);
    CREATE INDEX idx_client_receipts_created_by ON client_receipts (created_by);
    CREATE INDEX idx_client_receipts_reversed_by ON client_receipts (reversed_by) WHERE reversed_by IS NOT NULL;

    CREATE FUNCTION client_receipts_guard() RETURNS trigger AS $$
    DECLARE
      file billing_files%ROWTYPE;
    BEGIN
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Un encaissement ne se supprime pas : annulez-le avec un motif.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF TG_OP = 'INSERT' THEN
        SELECT * INTO file FROM billing_files WHERE id = NEW.file_id;
        IF NEW.client_id IS DISTINCT FROM file.client_id THEN
          RAISE EXCEPTION 'Un encaissement est celui du client de son dossier.' USING ERRCODE = 'check_violation';
        END IF;
        IF NEW.reversed_at IS NOT NULL THEN
          RAISE EXCEPTION 'Un encaissement naît non annulé.' USING ERRCODE = 'check_violation';
        END IF;
        IF NEW.kind = 'provision' AND file.status NOT IN ('ouvert', 'facture') THEN
          RAISE EXCEPTION 'Une provision se reçoit sur un dossier ouvert ou facturé.' USING ERRCODE = 'check_violation';
        END IF;
        IF NEW.kind = 'reglement' AND file.status <> 'facture' THEN
          RAISE EXCEPTION 'Un règlement paie une facture : le dossier doit être facturé.' USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
      END IF;
      IF OLD.reversed_at IS NOT NULL THEN
        RAISE EXCEPTION 'Encaissement annulé : il ne change plus.' USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF (to_jsonb(NEW) - 'reversed_at' - 'reversed_by' - 'reverse_reason')
         IS DISTINCT FROM (to_jsonb(OLD) - 'reversed_at' - 'reversed_by' - 'reverse_reason') THEN
        RAISE EXCEPTION 'Un encaissement ne change plus : annulez-le avec un motif.' USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
    CREATE TRIGGER trg_client_receipts_guard BEFORE INSERT OR UPDATE OR DELETE ON client_receipts
      FOR EACH ROW EXECUTE FUNCTION client_receipts_guard();

    ALTER TABLE client_receipts ENABLE ROW LEVEL SECURITY;
  `);
};

exports.down = async function down(knex) {
  // Un encaissement supprimé effacerait une créance : on refuse de revenir en arrière dès qu'il y en a un.
  const { rows } = await knex.raw('SELECT count(*) AS count FROM client_receipts');
  const count = Number(rows?.[0]?.count ?? 0);
  if (count > 0) throw new Error(`Rollback impossible : ${count} encaissement(s) seraient perdus.`);
  await knex.raw(`
    DROP TABLE IF EXISTS client_receipts;
    DROP FUNCTION IF EXISTS client_receipts_guard();
  `);
};
