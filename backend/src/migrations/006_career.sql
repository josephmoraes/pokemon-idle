CREATE TABLE career_records (
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  trainer_id TEXT NOT NULL,
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
  forfeits INTEGER NOT NULL DEFAULT 0 CHECK (forfeits >= 0),
  streak INTEGER NOT NULL DEFAULT 0 CHECK (streak >= 0),
  best_ms INTEGER CHECK (best_ms >= 0),
  PRIMARY KEY (player_id, trainer_id)
);
