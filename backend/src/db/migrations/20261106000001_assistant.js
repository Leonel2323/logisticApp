// Assistant de consultation : historique des conversations et consommation quotidienne.
// - assistant_conversations : une par fil, propre à un compte ; token_map = table des jetons (valeurs réelles
//   derrière [CLIENT_1], [M1]…), jamais envoyée au modèle ; supprimée avec la conversation ;
// - assistant_messages : la question (texte saisi, et texte à jetons envoyé au modèle) et la réponse (texte à
//   jetons rendu à la lecture dans la langue du compte, statut, motif d'un refus ou cause d'une panne, sources,
//   heure des données) ;
// - assistant_usage : questions et appels au modèle par compte et par journée de Douala (plafonds du quota
//   gratuit), en base pour survivre aux redémarrages de l'hébergement gratuit ;
// - conservation : 90 jours après le dernier message (purge faite par le serveur) ; effacement par le compte ;
// - RLS activée sans politique : invisibles pour l'API REST de Supabase, le backend seul y accède.
// Valeurs figées ici volontairement (src/constants/assistant.js est vérifié par test).

const STATUSES = ['ok', 'refus', 'precision', 'erreur', 'degrade'];
const REASONS = [
  'hors_sujet',
  'ecriture',
  'hors_perimetre',
  'non_disponible',
  'droit',
  'reponse',
  'indisponible',
  'non_configure',
  'quota',
  'reserve',
];
const TITLE_MAX = 120;
const TEXT_MAX = 4000;

const sqlList = (values) => values.map((value) => `'${value}'`).join(', ');

exports.up = async function up(knex) {
  await knex.raw(`
    CREATE TABLE assistant_conversations (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title varchar(${TITLE_MAX}) NOT NULL,
      token_map jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now(),
      last_message_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT assistant_conversations_title_check CHECK (length(btrim(title)) > 0),
      CONSTRAINT assistant_conversations_token_map_check CHECK (jsonb_typeof(token_map) = 'object')
    );
    -- Liste des conversations d'un compte (les plus récentes d'abord) et purge de conservation.
    CREATE INDEX idx_assistant_conversations_user ON assistant_conversations(user_id, last_message_at DESC, id DESC);
    CREATE INDEX idx_assistant_conversations_last ON assistant_conversations(last_message_at);

    CREATE TABLE assistant_messages (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      conversation_id integer NOT NULL REFERENCES assistant_conversations(id) ON DELETE CASCADE,
      role varchar(10) NOT NULL,
      text varchar(${TEXT_MAX}),
      model_text varchar(${TEXT_MAX}),
      status varchar(10),
      reason varchar(20),
      candidates jsonb NOT NULL DEFAULT '[]'::jsonb,
      sources jsonb NOT NULL DEFAULT '[]'::jsonb,
      tools jsonb NOT NULL DEFAULT '[]'::jsonb,
      data_as_of timestamptz,
      gemini_calls smallint NOT NULL DEFAULT 0,
      latency_ms integer,
      created_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT assistant_messages_role_check CHECK (role IN ('user', 'assistant')),
      CONSTRAINT assistant_messages_status_check CHECK (status IS NULL OR status IN (${sqlList(STATUSES)})),
      CONSTRAINT assistant_messages_reason_check CHECK (reason IS NULL OR reason IN (${sqlList(REASONS)})),
      CONSTRAINT assistant_messages_shape_check CHECK (
        (role = 'user' AND text IS NOT NULL AND status IS NULL) OR (role = 'assistant' AND status IS NOT NULL)
      ),
      CONSTRAINT assistant_messages_json_check CHECK (
        jsonb_typeof(candidates) = 'array' AND jsonb_typeof(sources) = 'array' AND jsonb_typeof(tools) = 'array'
      ),
      CONSTRAINT assistant_messages_calls_check CHECK (gemini_calls >= 0)
    );
    CREATE INDEX idx_assistant_messages_conversation ON assistant_messages(conversation_id, id);

    CREATE TABLE assistant_usage (
      user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      day date NOT NULL,
      questions integer NOT NULL DEFAULT 0,
      gemini_calls integer NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, day),
      CONSTRAINT assistant_usage_counts_check CHECK (questions >= 0 AND gemini_calls >= 0)
    );

    ALTER TABLE assistant_conversations ENABLE ROW LEVEL SECURITY;
    ALTER TABLE assistant_messages ENABLE ROW LEVEL SECURITY;
    ALTER TABLE assistant_usage ENABLE ROW LEVEL SECURITY;
  `);
};

exports.down = async function down(knex) {
  // Historique et compteurs de l'assistant : aucune donnée métier n'en dépend.
  await knex.raw(`
    DROP TABLE IF EXISTS assistant_messages;
    DROP TABLE IF EXISTS assistant_conversations;
    DROP TABLE IF EXISTS assistant_usage;
  `);
};
