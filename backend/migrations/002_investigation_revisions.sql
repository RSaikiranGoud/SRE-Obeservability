-- Additive/idempotent, dedicated existing Sentinel database only.
-- Applied by Store.open on an approved deployment; no live migration run here.
CREATE TABLE IF NOT EXISTS sentinel_investigations (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL,
    revision INTEGER NOT NULL,
    created_at DOUBLE PRECISION NOT NULL,
    status TEXT NOT NULL,
    supersedes TEXT,
    payload TEXT NOT NULL,
    UNIQUE (incident_id, revision)
);
CREATE INDEX IF NOT EXISTS sentinel_investigations_incident
    ON sentinel_investigations (incident_id, revision);
