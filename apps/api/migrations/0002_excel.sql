CREATE TABLE backup_runs (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('children','users')),
    actor_uid integer NOT NULL,
    completed_at timestamptz NOT NULL DEFAULT now(),
    row_count integer NOT NULL,
    checksum text NOT NULL
);
CREATE TABLE file_operations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind text NOT NULL CHECK (kind IN ('import','children','users')),
    actor_uid integer NOT NULL,
    actor_version uuid NOT NULL,
    target_revision bigint NOT NULL,
    checksum text NOT NULL,
    expires_at timestamptz NOT NULL,
    rows jsonb,
    duplicate_ack boolean NOT NULL,
    consumed boolean NOT NULL DEFAULT false
);
CREATE INDEX file_operations_expiry ON file_operations (expires_at);
