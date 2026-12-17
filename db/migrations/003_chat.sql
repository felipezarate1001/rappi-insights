-- Historial del asistente Rappi AI. Cada visitante se identifica por una cookie firmada
-- (visitor_id); todas las consultas filtran por ese id, así nadie ve conversaciones ajenas.

CREATE TABLE IF NOT EXISTS chat_conversations (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_id  UUID        NOT NULL,
  title       TEXT        NOT NULL DEFAULT 'Nueva conversación' CHECK (char_length(title) <= 120),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chat_conversations_visitor_idx
  ON chat_conversations (visitor_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
  id               TEXT        PRIMARY KEY,
  conversation_id  UUID        NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  role             TEXT        NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  parts            JSONB       NOT NULL,
  position         INTEGER     NOT NULL CHECK (position >= 0),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, position)
);

CREATE INDEX IF NOT EXISTS chat_messages_rate_idx ON chat_messages (created_at) WHERE role = 'user';
