-- Sprint 17: Deep-link target metadata on notifications (in-app & Web Push)
ALTER TABLE notifications ADD COLUMN entity_type TEXT;
ALTER TABLE notifications ADD COLUMN entity_id TEXT;
ALTER TABLE notifications ADD COLUMN month_key TEXT;
ALTER TABLE notifications ADD COLUMN target_url TEXT;
