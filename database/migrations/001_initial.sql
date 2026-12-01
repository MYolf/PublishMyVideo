CREATE TABLE app_user (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE,
  display_name text NOT NULL,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE auth_identity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google', 'tiktok')),
  provider_user_id text NOT NULL,
  email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_user_id)
);
CREATE INDEX auth_identity_user_idx ON auth_identity(user_id);

CREATE TABLE app_session (
  token_hash bytea PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX app_session_expiry_idx ON app_session(expires_at);

CREATE TABLE tiktok_account (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  open_id text NOT NULL,
  username text,
  display_name text,
  avatar_url text,
  scopes text[] NOT NULL DEFAULT '{}',
  access_token_ciphertext text NOT NULL,
  refresh_token_ciphertext text NOT NULL,
  access_token_expires_at timestamptz NOT NULL,
  refresh_token_expires_at timestamptz,
  connected_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  UNIQUE (user_id, open_id)
);
CREATE INDEX tiktok_account_user_idx ON tiktok_account(user_id) WHERE revoked_at IS NULL;

CREATE TABLE media_upload (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  object_key text NOT NULL UNIQUE,
  original_file_name text NOT NULL,
  mime_type text NOT NULL,
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
  duration_seconds double precision NOT NULL CHECK (duration_seconds > 0),
  status text NOT NULL CHECK (status IN ('uploading', 'ready', 'attached', 'deleted')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_upload_expiry_idx ON media_upload(expires_at) WHERE status IN ('uploading', 'ready');

CREATE TABLE scheduled_post (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
  tiktok_account_id uuid NOT NULL REFERENCES tiktok_account(id) ON DELETE RESTRICT,
  media_upload_id uuid NOT NULL REFERENCES media_upload(id) ON DELETE RESTRICT,
  status text NOT NULL CHECK (status IN ('scheduled', 'publishing', 'processing', 'published', 'failed', 'cancelled')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 100),
  caption text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 2200),
  scheduled_at timestamptz NOT NULL,
  timezone text NOT NULL,
  file_key text,
  original_file_name text NOT NULL,
  mime_type text NOT NULL,
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
  duration_seconds double precision NOT NULL CHECK (duration_seconds > 0),
  privacy_level text NOT NULL,
  disable_comment boolean NOT NULL DEFAULT false,
  disable_duet boolean NOT NULL DEFAULT false,
  disable_stitch boolean NOT NULL DEFAULT false,
  commercial_content boolean NOT NULL DEFAULT false,
  brand_content_toggle boolean NOT NULL DEFAULT false,
  brand_organic_toggle boolean NOT NULL DEFAULT false,
  is_aigc boolean NOT NULL DEFAULT false,
  consented_at timestamptz NOT NULL,
  consent_version text NOT NULL DEFAULT 'v1',
  publish_id text UNIQUE,
  published_at timestamptz,
  last_error text,
  retry_allowed boolean NOT NULL DEFAULT false,
  failure_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'published' AND published_at IS NOT NULL) OR status <> 'published')
);
CREATE INDEX scheduled_post_user_schedule_idx ON scheduled_post(user_id, scheduled_at);
CREATE INDEX scheduled_post_due_idx ON scheduled_post(scheduled_at) WHERE status = 'scheduled';
CREATE INDEX scheduled_post_retention_idx ON scheduled_post(failure_expires_at) WHERE status = 'failed';

CREATE TABLE publication_history (
  id bigserial PRIMARY KEY,
  post_id uuid NOT NULL REFERENCES scheduled_post(id) ON DELETE CASCADE,
  event text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX publication_history_post_idx ON publication_history(post_id, created_at);

CREATE TABLE rate_limit_bucket (
  bucket_key text PRIMARY KEY,
  window_started_at timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0)
);

CREATE TABLE tiktok_creator_window (
  open_id text PRIMARY KEY,
  reserved_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tiktok_creator_window_recent_idx ON tiktok_creator_window(reserved_at);

