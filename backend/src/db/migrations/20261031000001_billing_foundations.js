// Fondations de la facturation (lot 1) : paramètres, compteurs DEB/FAC, tiers payés, catalogue des libellés,
// identité légale des clients, comptes 4711 (débours) et 275 (cautions).
//
// - app_settings : paramètres versionnés en ajout seul (trigger). Une modification ajoute une version datée
//   (effective_from) ; un document émis garde la valeur en vigueur à sa date. Les valeurs de départ sont des
//   exemples cohérents, modifiables par l'admin ; l'identité légale porte is_example tant qu'elle n'a pas été saisie.
// - document_counters : dernier numéro par type (DEB, FAC) et par année. Incrémenté dans la transaction qui
//   consomme le numéro : un échec ne laisse aucun trou.
// - third_parties : tiers payés pour le compte des clients (port, douane, armateur…). Liste unique : le nom est
//   comparé sans casse ni accents (name_key), le NIU est unique. Base de l'homogénéité des natures.
// - billing_items : catalogue. La nature appartient au libellé, jamais à la ligne ; le compte suit la nature
//   (CHECK) ; débours et caution listent les types de pièce acceptés. Dès la première utilisation (locked_at,
//   posé au lot 2), nature, compte et pièces ne changent plus et le libellé ne se supprime plus (trigger).
// - RLS activée sans politique : invisible pour l'API REST de Supabase, le backend seul y accède.
// Valeurs figées ici volontairement (src/constants/billing.js est vérifié par test).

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
const THIRD_PARTY_KINDS = ['armateur', 'port', 'terminal', 'douane', 'tresor', 'banque', 'transporteur', 'autre'];
const DOCUMENT_KINDS = ['DEB', 'FAC'];
const SETTING_KEYS = ['vat', 'alert_thresholds', 'legal_identity', 'billing_start_date'];

// 706 vient d'abord du seed du plan comptable ; il est aussi créé ici (sans effet s'il existe) pour qu'une
// base vide migre seule : le catalogue de départ y rattache ses prestations. Le retour arrière ne le retire pas.
const ACCOUNTS = [
  ['706', 'Services vendus (transport, logistique)', 'Prestations logistique', 'PRODUIT', 'CREDIT'],
  ['4711','Débours pour le compte des clients', 'Débours clients', 'BILAN', 'BOTH'],
  ['275', 'Dépôts et cautionnements versés', 'Cautions versées', 'BILAN', 'DEBIT'],
];

// Catalogue de départ (proposition de la conception, à valider par le comptable ; modifiable par l'admin
// tant qu'un libellé n'a pas servi).
const CATALOGUE = [
  { code: 'FRAIS_DOSSIER_SOBRO', label: 'Frais de dossier SOBRO', nature: 'prestation', account_number: '706', allowed_receipt_types: [] },
  { code: 'LIQUIDATION', label: 'Liquidation', nature: 'prestation', account_number: '706', allowed_receipt_types: [] },
  { code: 'TRANSPORT_LIVRAISON', label: 'Transport livraison', nature: 'prestation', account_number: '706', allowed_receipt_types: [] },
  { code: 'FRAIS_ROUTE', label: 'Frais de route', nature: 'prestation', account_number: '706', allowed_receipt_types: [] },
  { code: 'MAINTENANCE', label: 'Maintenance', nature: 'debours', account_number: '4711', allowed_receipt_types: ['recu_armateur', 'facture_tiers'] },
  { code: 'RELEVAGE', label: 'Relevage', nature: 'debours', account_number: '4711', allowed_receipt_types: ['recu_terminal', 'facture_tiers'] },
  { code: 'FRAIS_DOSSIER_ARMATEUR', label: 'Frais de dossier armateur', nature: 'debours', account_number: '4711', allowed_receipt_types: ['recu_armateur', 'facture_tiers'] },
  { code: 'REDEVANCE_PAK', label: 'Redevance PAK', nature: 'debours', account_number: '4711', allowed_receipt_types: ['recu_port'] },
  { code: 'ACCONAGE', label: 'Acconage', nature: 'debours', account_number: '4711', allowed_receipt_types: ['recu_terminal', 'facture_tiers'] },
  { code: 'SCANNER_KRIBI', label: 'Scanner Kribi', nature: 'debours', account_number: '4711', allowed_receipt_types: ['recu_port', 'facture_tiers'] },
  { code: 'HALCOMI', label: 'Halcomi mobile douane', nature: 'debours', account_number: '4711', allowed_receipt_types: ['recu_douane'] },
  { code: 'VACATION_INSPECTEUR', label: 'Vacation inspecteur', nature: 'debours', account_number: '4711', allowed_receipt_types: ['recu_douane'] },
  { code: 'VACATION_DGD9', label: 'Vacation DGD9', nature: 'debours', account_number: '4711', allowed_receipt_types: ['recu_douane'] },
  { code: 'BRIGADE_DOUANE', label: 'Brigade douane', nature: 'debours', account_number: '4711', allowed_receipt_types: ['recu_douane'] },
  { code: 'CONSTATATION', label: 'Constatation', nature: 'debours', account_number: '4711', allowed_receipt_types: ['recu_douane'] },
  { code: 'DROITS_DOUANE', label: 'Droits de douane', nature: 'debours', account_number: '4711', allowed_receipt_types: ['quittance_tresor'] },
  { code: 'FRAIS_BANQUE', label: 'Frais de banque (paiement des droits du client)', nature: 'debours', account_number: '4711', allowed_receipt_types: ['releve_bancaire'] },
  { code: 'TRANSPORT_SOUS_TRAITE', label: 'Transport sous-traité au nom du client', nature: 'debours', account_number: '4711', allowed_receipt_types: ['facture_tiers'] },
  { code: 'CAUTION', label: 'Caution conteneur', nature: 'caution', account_number: '275', allowed_receipt_types: ['recu_armateur'] },
];

// Tiers habituels d'un transitaire à Douala et Kribi (exemples ; NIU à compléter par les managers).
const THIRD_PARTIES = [
  { code: 'PAD', name: 'Port Autonome de Douala', kind: 'port' },
  { code: 'PAK', name: 'Port Autonome de Kribi', kind: 'port' },
  { code: 'DGD', name: 'Direction Générale des Douanes', kind: 'douane' },
  { code: 'TRESOR', name: 'Trésor public', kind: 'tresor' },
  { code: 'DIT', name: 'Douala International Terminal', kind: 'terminal' },
  { code: 'KCT', name: 'Kribi Conteneurs Terminal', kind: 'terminal' },
  { code: 'MAERSK', name: 'Maersk Cameroun', kind: 'armateur' },
  { code: 'CMACGM', name: 'CMA CGM Cameroun', kind: 'armateur' },
  { code: 'MSC', name: 'MSC Cameroun', kind: 'armateur' },
];

// Valeurs de départ, en vigueur depuis le 1er janvier 2026. TVA 19,25 % = 17,5 % + 10 % de centimes additionnels
// communaux (à revérifier dans la loi de finances 2027). L'identité légale est un exemple à remplacer.
const SETTINGS = [
  ['vat', { base_rate_bp: 1750, additional_pct: 10 }],
  ['alert_thresholds', { unpaid_days: 30, missing_receipt_days: 7, caution_days: 60 }],
  [
    'legal_identity',
    {
      company_name: 'SOBRO SARL',
      legal_form: 'SARL',
      niu: 'M000000000000A',
      rccm: 'RC/DLA/0000/B/0000',
      address: 'Akwa, Douala',
      city: 'Douala',
      phone: '+237600000000',
      email: 'facturation@sobro.cm',
      bank_name: 'Banque à compléter',
      bank_account: 'CM21 00000 00000 00000000000 00',
      invoice_footer: 'Débours refacturés à l’identique sur justificatifs, hors champ de la TVA.',
      is_example: true,
    },
  ],
  ['billing_start_date', { date: '2027-01-01' }],
];
const SETTINGS_EFFECTIVE_FROM = '2026-01-01';

// Clé de comparaison : minuscules, sans accents ni ponctuation, espaces réduits (comme utils/textKey.js).
const textKey = (text) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');

exports.up = async function up(knex) {
  await knex.raw(`
    CREATE TABLE app_settings (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      key varchar(40) NOT NULL,
      value jsonb NOT NULL,
      effective_from date NOT NULL,
      created_by integer REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT app_settings_key_check CHECK (key IN (${sqlList(SETTING_KEYS)})),
      CONSTRAINT app_settings_value_check CHECK (jsonb_typeof(value) = 'object')
    );
    CREATE INDEX idx_app_settings_current ON app_settings (key, effective_from DESC, id DESC);
    CREATE INDEX idx_app_settings_created_by ON app_settings (created_by) WHERE created_by IS NOT NULL;

    -- Un paramètre ne se corrige pas : on ajoute une version. L'historique explique chaque document émis.
    CREATE FUNCTION app_settings_append_only() RETURNS trigger AS $$
    BEGIN
      RAISE EXCEPTION 'Les paramètres sont en ajout seul : enregistrez une nouvelle version.'
        USING ERRCODE = 'insufficient_privilege';
    END;
    $$ LANGUAGE plpgsql;
    CREATE TRIGGER trg_app_settings_append_only BEFORE UPDATE OR DELETE ON app_settings
      FOR EACH ROW EXECUTE FUNCTION app_settings_append_only();

    CREATE TABLE document_counters (
      kind varchar(3) NOT NULL,
      year smallint NOT NULL CHECK (year BETWEEN 2000 AND 2099),
      last_value integer NOT NULL CHECK (last_value >= 0 AND last_value <= 99999),
      PRIMARY KEY (kind, year),
      CONSTRAINT document_counters_kind_check CHECK (kind IN (${sqlList(DOCUMENT_KINDS)}))
    );

    CREATE TABLE third_parties (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      code varchar(20) NOT NULL UNIQUE,
      name varchar(150) NOT NULL,
      name_key varchar(150) NOT NULL UNIQUE,
      kind varchar(20) NOT NULL,
      niu varchar(14),
      active boolean NOT NULL DEFAULT true,
      created_by integer REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT third_parties_code_check CHECK (code ~ '^[A-Z0-9-]{2,20}$'),
      CONSTRAINT third_parties_name_check CHECK (length(btrim(name)) >= 2),
      CONSTRAINT third_parties_name_key_check CHECK (length(name_key) > 0),
      CONSTRAINT third_parties_kind_check CHECK (kind IN (${sqlList(THIRD_PARTY_KINDS)})),
      CONSTRAINT third_parties_niu_check CHECK (niu IS NULL OR niu ~ '^[A-Z0-9]{14}$')
    );
    CREATE UNIQUE INDEX idx_third_parties_niu ON third_parties (niu) WHERE niu IS NOT NULL;
    CREATE INDEX idx_third_parties_kind ON third_parties (kind, active);
    CREATE INDEX idx_third_parties_created_by ON third_parties (created_by) WHERE created_by IS NOT NULL;
    CREATE TRIGGER trg_third_parties_updated_at BEFORE UPDATE ON third_parties
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    CREATE TABLE billing_items (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      code varchar(30) NOT NULL UNIQUE,
      label varchar(120) NOT NULL,
      label_key varchar(120) NOT NULL UNIQUE,
      nature varchar(12) NOT NULL,
      account_number varchar(10) NOT NULL REFERENCES chart_of_accounts(account_number) ON UPDATE CASCADE,
      allowed_receipt_types text[] NOT NULL DEFAULT '{}',
      default_price bigint CHECK (default_price IS NULL OR default_price >= 0),
      active boolean NOT NULL DEFAULT true,
      locked_at timestamptz,
      created_by integer REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT billing_items_code_check CHECK (code ~ '^[A-Z0-9_]{2,30}$'),
      CONSTRAINT billing_items_label_check CHECK (length(btrim(label)) >= 2),
      CONSTRAINT billing_items_label_key_check CHECK (length(label_key) > 0),
      CONSTRAINT billing_items_nature_check CHECK (nature IN (${sqlList(NATURES)})),
      CONSTRAINT billing_items_account_check CHECK (
        (nature = 'prestation' AND account_number ~ '^70')
        OR (nature = 'debours' AND account_number ~ '^47')
        OR (nature = 'caution' AND account_number ~ '^275')
      ),
      CONSTRAINT billing_items_receipts_check CHECK (
        allowed_receipt_types <@ ARRAY[${sqlList(RECEIPT_TYPES)}]::text[]
        AND (
          (nature = 'prestation' AND cardinality(allowed_receipt_types) = 0)
          OR (nature <> 'prestation' AND cardinality(allowed_receipt_types) > 0)
        )
      )
    );
    CREATE INDEX idx_billing_items_nature ON billing_items (nature, active);
    CREATE INDEX idx_billing_items_account ON billing_items (account_number);
    CREATE INDEX idx_billing_items_created_by ON billing_items (created_by) WHERE created_by IS NOT NULL;
    CREATE TRIGGER trg_billing_items_updated_at BEFORE UPDATE ON billing_items
      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

    -- Un libellé utilisé garde sa nature, son compte et ses pièces : les lignes déjà saisies restent cohérentes.
    CREATE FUNCTION billing_items_lock() RETURNS trigger AS $$
    BEGIN
      IF TG_OP = 'DELETE' THEN
        IF OLD.locked_at IS NOT NULL THEN
          RAISE EXCEPTION 'Libellé déjà utilisé : il ne peut plus être supprimé, désactivez-le.'
            USING ERRCODE = 'insufficient_privilege';
        END IF;
        RETURN OLD;
      END IF;
      IF OLD.locked_at IS NOT NULL AND (
        NEW.locked_at IS DISTINCT FROM OLD.locked_at
        OR NEW.code IS DISTINCT FROM OLD.code
        OR NEW.nature IS DISTINCT FROM OLD.nature
        OR NEW.account_number IS DISTINCT FROM OLD.account_number
        OR NEW.allowed_receipt_types IS DISTINCT FROM OLD.allowed_receipt_types
      ) THEN
        RAISE EXCEPTION 'Libellé déjà utilisé : son code, sa nature, son compte et ses pièces ne changent plus.'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql;
    CREATE TRIGGER trg_billing_items_lock BEFORE UPDATE OR DELETE ON billing_items
      FOR EACH ROW EXECUTE FUNCTION billing_items_lock();

    ALTER TABLE clients ADD COLUMN niu varchar(14), ADD COLUMN rccm varchar(40), ADD COLUMN cni_number varchar(20);
    ALTER TABLE clients ADD CONSTRAINT clients_niu_check CHECK (niu IS NULL OR niu ~ '^[A-Z0-9]{14}$');
    CREATE UNIQUE INDEX idx_clients_niu ON clients (niu) WHERE niu IS NOT NULL;

    ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
    ALTER TABLE document_counters ENABLE ROW LEVEL SECURITY;
    ALTER TABLE third_parties ENABLE ROW LEVEL SECURITY;
    ALTER TABLE billing_items ENABLE ROW LEVEL SECURITY;
  `);

  await knex.raw(
    `INSERT INTO chart_of_accounts (account_number, name, short_name, nature, sens) VALUES
     ${ACCOUNTS.map((a) => `(${sqlList(a)})`).join(', ')}
     ON CONFLICT (account_number) DO NOTHING`
  );

  for (const [key, value] of SETTINGS) {
    await knex.raw('INSERT INTO app_settings (key, value, effective_from) VALUES (?, CAST(? AS jsonb), ?)', [
      key,
      JSON.stringify(value),
      SETTINGS_EFFECTIVE_FROM,
    ]);
  }

  for (const tp of THIRD_PARTIES) {
    await knex.raw('INSERT INTO third_parties (code, name, name_key, kind) VALUES (?, ?, ?, ?)', [
      tp.code,
      tp.name,
      textKey(tp.name),
      tp.kind,
    ]);
  }

  for (const item of CATALOGUE) {
    await knex.raw(
      `INSERT INTO billing_items (code, label, label_key, nature, account_number, allowed_receipt_types)
       VALUES (?, ?, ?, ?, ?, CAST(? AS text[]))`,
      [item.code, item.label, textKey(item.label), item.nature, item.account_number, `{${item.allowed_receipt_types.join(',')}}`]
    );
  }
};

exports.down = async function down(knex) {
  // Un numéro consommé ou une saisie d'un utilisateur seraient perdus : on refuse de revenir en arrière.
  const { rows } = await knex.raw(`
    SELECT (SELECT count(*) FROM document_counters)
         + (SELECT count(*) FROM app_settings WHERE created_by IS NOT NULL)
         + (SELECT count(*) FROM third_parties WHERE created_by IS NOT NULL)
         + (SELECT count(*) FROM billing_items WHERE created_by IS NOT NULL OR locked_at IS NOT NULL)
         + (SELECT count(*) FROM clients WHERE niu IS NOT NULL OR rccm IS NOT NULL OR cni_number IS NOT NULL)
         AS count
  `);
  const count = Number(rows?.[0]?.count ?? 0);
  if (count > 0) {
    throw new Error(`Rollback impossible : ${count} donnée(s) de facturation saisie(s) seraient perdues.`);
  }
  await knex.raw(`
    DROP TABLE IF EXISTS billing_items;
    DROP FUNCTION IF EXISTS billing_items_lock();
    DROP TABLE IF EXISTS third_parties;
    DROP TABLE IF EXISTS document_counters;
    DROP TABLE IF EXISTS app_settings;
    DROP FUNCTION IF EXISTS app_settings_append_only();
    DROP INDEX IF EXISTS idx_clients_niu;
    ALTER TABLE clients DROP CONSTRAINT IF EXISTS clients_niu_check;
    ALTER TABLE clients DROP COLUMN IF EXISTS niu, DROP COLUMN IF EXISTS rccm, DROP COLUMN IF EXISTS cni_number;
    DELETE FROM chart_of_accounts WHERE account_number IN ('4711', '275')
      AND NOT EXISTS (SELECT 1 FROM expenses WHERE expenses.account_number = chart_of_accounts.account_number);
  `);
};

exports.CATALOGUE = CATALOGUE;
exports.THIRD_PARTIES = THIRD_PARTIES;
