CREATE TABLE players (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 32),
  starter_species_id INTEGER NOT NULL REFERENCES pokemon_species(id)
);

CREATE TABLE player_pokemon (
  id INTEGER PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  species_id INTEGER NOT NULL REFERENCES pokemon_species(id),
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 100),
  experience INTEGER NOT NULL CHECK (experience >= 0),
  variation TEXT NOT NULL,
  is_starter INTEGER NOT NULL DEFAULT 0 CHECK (is_starter IN (0, 1))
);

CREATE UNIQUE INDEX one_starter_per_player ON player_pokemon(player_id) WHERE is_starter = 1;
CREATE INDEX player_pokemon_owner ON player_pokemon(player_id);

CREATE TABLE pokemon_skills (
  pokemon_id INTEGER NOT NULL REFERENCES player_pokemon(id) ON DELETE CASCADE,
  move_id INTEGER NOT NULL REFERENCES moves(id),
  slot INTEGER CHECK (slot IN (1, 2)),
  PRIMARY KEY (pokemon_id, move_id),
  UNIQUE (pokemon_id, slot)
);

CREATE TABLE evolution_progress (
  pokemon_id INTEGER NOT NULL REFERENCES player_pokemon(id) ON DELETE CASCADE,
  rule_id INTEGER NOT NULL REFERENCES evolution_rules(id),
  victories INTEGER NOT NULL CHECK (victories >= 0),
  PRIMARY KEY (pokemon_id, rule_id)
);
