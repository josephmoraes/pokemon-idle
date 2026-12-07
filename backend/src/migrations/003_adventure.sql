CREATE TABLE adventure_saves (
  player_id INTEGER PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  area_id TEXT NOT NULL DEFAULT 'route-1',
  furthest_area INTEGER NOT NULL DEFAULT 0 CHECK (furthest_area >= 0),
  money INTEGER NOT NULL DEFAULT 3000 CHECK (money >= 0),
  capture_mode TEXT NOT NULL DEFAULT 'all' CHECK (capture_mode IN ('all', 'new', 'disabled')),
  capture_balls TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE adventure_areas (
  player_id INTEGER NOT NULL REFERENCES adventure_saves(player_id) ON DELETE CASCADE,
  area_id TEXT NOT NULL,
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses INTEGER NOT NULL DEFAULT 0 CHECK (losses >= 0),
  cycle_wins INTEGER NOT NULL DEFAULT 0 CHECK (cycle_wins BETWEEN 0 AND 4),
  boss_wins INTEGER NOT NULL DEFAULT 0 CHECK (boss_wins >= 0),
  boss_ready INTEGER NOT NULL DEFAULT 0 CHECK (boss_ready IN (0, 1)),
  boss_attempts INTEGER NOT NULL DEFAULT 0 CHECK (boss_attempts >= 0),
  PRIMARY KEY (player_id, area_id)
);

CREATE TABLE adventure_balls (
  player_id INTEGER NOT NULL REFERENCES adventure_saves(player_id) ON DELETE CASCADE,
  ball TEXT NOT NULL CHECK (ball IN ('poke', 'great', 'ultra')),
  quantity INTEGER NOT NULL CHECK (quantity >= 0),
  PRIMARY KEY (player_id, ball)
);

CREATE TABLE adventure_dex (
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  species_id INTEGER NOT NULL REFERENCES pokemon_species(id),
  PRIMARY KEY (player_id, species_id)
);

INSERT INTO adventure_dex SELECT player_id, species_id FROM player_pokemon
UNION SELECT id, starter_species_id FROM players;
