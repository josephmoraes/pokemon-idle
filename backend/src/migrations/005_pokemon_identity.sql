CREATE TABLE pokemon_identity (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_id INTEGER NOT NULL CHECK (last_id >= 0)
);

INSERT INTO pokemon_identity SELECT 1, COALESCE(MAX(id), 0) FROM player_pokemon;
