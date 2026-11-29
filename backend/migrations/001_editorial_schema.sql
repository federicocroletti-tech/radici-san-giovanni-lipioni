CREATE TABLE IF NOT EXISTS content_items (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('place', 'itinerary', 'story', 'source', 'event')),
  editorial_status text NOT NULL DEFAULT 'draft'
    CHECK (editorial_status IN ('draft', 'review', 'approved', 'published', 'archived')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL,
  updated_by text NOT NULL,
  archived_at timestamptz
);

CREATE TABLE IF NOT EXISTS content_documents (
  item_id text PRIMARY KEY REFERENCES content_items(id) ON DELETE RESTRICT,
  fields jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(fields) = 'object')
);

CREATE TABLE IF NOT EXISTS content_translations (
  item_id text NOT NULL REFERENCES content_items(id) ON DELETE RESTRICT,
  language text NOT NULL CHECK (language IN ('it', 'en', 'fr')),
  fields jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'object'),
  PRIMARY KEY (item_id, language)
);

CREATE TABLE IF NOT EXISTS content_relations (
  source_id text NOT NULL REFERENCES content_items(id) ON DELETE RESTRICT,
  relation_type text NOT NULL CHECK (relation_type IN (
    'related-place', 'itinerary-stop', 'story-place', 'source-place', 'event-source', 'event-place'
  )),
  target_id text NOT NULL REFERENCES content_items(id) ON DELETE RESTRICT,
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  PRIMARY KEY (source_id, relation_type, target_id),
  UNIQUE (source_id, relation_type, position)
);

CREATE INDEX IF NOT EXISTS content_items_public_idx
  ON content_items (kind, updated_at DESC) WHERE editorial_status = 'published';
CREATE INDEX IF NOT EXISTS content_items_status_idx
  ON content_items (kind, editorial_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS content_relations_target_idx
  ON content_relations (target_id, relation_type);

CREATE TABLE IF NOT EXISTS editorial_users (
  subject text PRIMARY KEY,
  email text NOT NULL,
  display_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('editor', 'reviewer', 'publisher', 'admin')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS editorial_assets (
  id uuid PRIMARY KEY,
  storage_key text NOT NULL UNIQUE,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  byte_size bigint NOT NULL CHECK (byte_size > 0),
  sha256 text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'ready', 'rejected')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS asset_upload_intents (
  asset_id uuid PRIMARY KEY REFERENCES editorial_assets(id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL,
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_subject text NOT NULL,
  action text NOT NULL,
  entity_kind text NOT NULL,
  entity_id text NOT NULL,
  before_state jsonb,
  after_state jsonb,
  comment text,
  request_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_log_entity_idx
  ON audit_log (entity_kind, entity_id, created_at DESC);
