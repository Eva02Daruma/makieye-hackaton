PRAGMA foreign_keys = ON;

-- 1) Usuarios
CREATE TABLE IF NOT EXISTS users (
  id           TEXT PRIMARY KEY,             -- uuid string
  email        TEXT UNIQUE,
  username     TEXT UNIQUE,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2) Perfil facial actual
CREATE TABLE IF NOT EXISTS user_face_profile (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  shape      TEXT CHECK (shape IN ('oval','round','square','heart','diamond','rectangular','triangle')),
  skinTone   TEXT CHECK (skinTone IN ('fair','light','medium','tan','deep')),
  undertone  TEXT CHECK (undertone IN ('cool','neutral','warm')),
  eyeShape   TEXT CHECK (eyeShape IN ('almond','round','monolid','hooded','downturned','upturned','deep-set','wide-set')),
  notes      TEXT,
  updatedAt  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);




-- 5) Sesiones y pasos
CREATE TABLE IF NOT EXISTS session (
  id           TEXT PRIMARY KEY,
  user_id      TEXT REFERENCES users(id) ON DELETE CASCADE,
  started_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at     DATETIME
);

CREATE TABLE IF NOT EXISTS session_step (
  id           TEXT PRIMARY KEY,
  session_id   TEXT REFERENCES session(id) ON DELETE CASCADE,
  step         TEXT NOT NULL,               -- 'face_analysis','eyes','blush', etc.
  detail       TEXT,                         -- JSON serializado
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 6) Resultados de análisis facial
CREATE TABLE IF NOT EXISTS face_analysis (
  id         TEXT PRIMARY KEY,
  user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  session_id TEXT REFERENCES session(id) ON DELETE CASCADE,
  shape      TEXT CHECK (shape IN ('oval','round','square','heart','diamond','rectangular','triangle')),
  metrics    TEXT,                     -- JSON serializado
  width      INTEGER,
  height     INTEGER,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 7) Chat y acciones (opcional)
CREATE TABLE IF NOT EXISTS chat_message (
  id           TEXT PRIMARY KEY,
  session_id   TEXT REFERENCES session(id) ON DELETE CASCADE,
  role         TEXT CHECK (role IN ('user','assistant','system')) NOT NULL,
  content      TEXT NOT NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS agent_action (
  id           TEXT PRIMARY KEY,
  session_id   TEXT REFERENCES session(id) ON DELETE CASCADE,
  action_type  TEXT NOT NULL,
  payload      TEXT,                         -- JSON serializado
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Índices
CREATE INDEX IF NOT EXISTS idx_user_profile_shape ON user_face_profile (shape);
CREATE INDEX IF NOT EXISTS idx_session_user ON session (user_id, started_at);
CREATE INDEX IF NOT EXISTS idx_step_session ON session_step (session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_face_analysis_session ON face_analysis (session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_chat_session ON chat_message (session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_action_session ON agent_action (session_id, created_at);


-- -- 4) Productos y bolso (opcional MVP)
-- CREATE TABLE IF NOT EXISTS product (
--   id           TEXT PRIMARY KEY,
--   brand        TEXT,
--   name         TEXT NOT NULL,
--   category     TEXT,
--   shade        TEXT DEFAULT '',              -- normalizamos vacío para UNIQUE
--   metadata     TEXT,                         -- JSON serializado
--   UNIQUE (brand, name, shade)
-- );

-- CREATE TABLE IF NOT EXISTS user_bag (
--   user_id      TEXT REFERENCES users(id) ON DELETE CASCADE,
--   product_id   TEXT REFERENCES product(id) ON DELETE CASCADE,
--   note         TEXT,
--   favorite     INTEGER DEFAULT 0,           -- 0/1
--   last_used_at DATETIME,
--   PRIMARY KEY (user_id, product_id)
-- );