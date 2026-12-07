CREATE TABLE battle_checkpoints (
  player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  snapshot TEXT NOT NULL CHECK (json_valid(snapshot))
);
