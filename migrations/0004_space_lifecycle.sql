-- Sprint 10: Space lifecycle (active vs closed) for safe closedown & deletion
ALTER TABLE spaces ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed'));
ALTER TABLE spaces ADD COLUMN closed_at TEXT;
ALTER TABLE spaces ADD COLUMN closed_by_uid TEXT;
