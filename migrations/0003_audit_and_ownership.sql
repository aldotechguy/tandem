-- Sprint 9: System Audit Trail, Backdating & Creator-Only Edit/Delete Ownership
CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    actor_uid TEXT NOT NULL REFERENCES users(id),
    actor_name TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
    summary TEXT NOT NULL,
    before_json TEXT,
    after_json TEXT,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_space_created ON audit_logs(space_id, created_at DESC);

ALTER TABLE budgets ADD COLUMN created_by_uid TEXT;
ALTER TABLE bills ADD COLUMN created_by_uid TEXT;
ALTER TABLE goals ADD COLUMN created_by_uid TEXT;
ALTER TABLE debts ADD COLUMN created_by_uid TEXT;
ALTER TABLE ventures ADD COLUMN created_by_uid TEXT;
