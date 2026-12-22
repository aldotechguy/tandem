-- Sprint 16: Non-editing partner engagement on Campfire Logs (reactions & comments)
CREATE TABLE IF NOT EXISTS transaction_reactions (
    tx_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji TEXT NOT NULL CHECK (emoji IN ('👍', '❤️', '👏', '🤔')),
    created_at TEXT NOT NULL,
    PRIMARY KEY (tx_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS transaction_comments (
    id TEXT PRIMARY KEY,
    tx_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tx_comments_tx_created ON transaction_comments(tx_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_tx_reactions_tx ON transaction_reactions(tx_id);
