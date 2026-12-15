-- Sprint 6: Editable Partner Profiles & Gender-Tailored Themes
ALTER TABLE users ADD COLUMN gender_theme TEXT NOT NULL DEFAULT 'neutral'
  CHECK (gender_theme IN ('masculine', 'feminine', 'neutral'));
