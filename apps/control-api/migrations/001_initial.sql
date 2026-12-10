CREATE TABLE profiles (
  id text PRIMARY KEY CHECK (id = 'single'),
  region text NOT NULL CHECK (region = 'South India'),
  desired_state text NOT NULL CHECK (desired_state IN ('connected', 'disconnected')),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE operations (
  id text PRIMARY KEY,
  profile_id text NOT NULL REFERENCES profiles(id),
  revision bigint NOT NULL CHECK (revision >= 0),
  action text NOT NULL CHECK (action IN ('connect', 'disconnect')),
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('pending', 'completed', 'error')),
  error_code text,
  accepted_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE operation_keys (
  idempotency_key text PRIMARY KEY,
  operation_id text NOT NULL REFERENCES operations(id),
  action text NOT NULL CHECK (action IN ('connect', 'disconnect'))
);
CREATE TABLE observations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  profile_id text NOT NULL REFERENCES profiles(id),
  revision bigint NOT NULL CHECK (revision >= 0),
  state text NOT NULL CHECK (state IN ('disconnected', 'connecting', 'connected', 'disconnecting', 'degraded', 'error')),
  health text NOT NULL CHECK (health IN ('healthy', 'degraded', 'unavailable')),
  probe_ok boolean NOT NULL,
  configured_region text NOT NULL CHECK (configured_region = 'South India'),
  region text,
  database_version text,
  database_updated_at timestamptz,
  observed_at timestamptz NOT NULL
);
CREATE TABLE audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  operation_id text REFERENCES operations(id),
  actor_class text NOT NULL,
  event_type text NOT NULL,
  outcome text NOT NULL
);
INSERT INTO profiles (id, region, desired_state) VALUES ('single', 'South India', 'disconnected');
