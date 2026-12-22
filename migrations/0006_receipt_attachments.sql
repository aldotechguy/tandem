-- Sprint 13: Receipt photo attachments on transactions (stored in Cloudflare R2)
ALTER TABLE transactions ADD COLUMN receipt_key TEXT;
ALTER TABLE transactions ADD COLUMN receipt_content_type TEXT;
