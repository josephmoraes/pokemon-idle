ALTER TABLE player_pokemon ADD COLUMN obtained_at TEXT;
ALTER TABLE player_pokemon ADD COLUMN origin_area TEXT;

CREATE TABLE parties (
  player_id INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('adventure', 'career')),
  PRIMARY KEY (player_id, mode)
);

CREATE UNIQUE INDEX pokemon_owner_identity ON player_pokemon(player_id, id);

CREATE TABLE party_members (
  player_id INTEGER NOT NULL,
  mode TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position BETWEEN 1 AND 6),
  pokemon_id INTEGER NOT NULL,
  PRIMARY KEY (player_id, mode, position),
  UNIQUE (player_id, mode, pokemon_id),
  CHECK (mode <> 'adventure' OR position <= 3),
  FOREIGN KEY (player_id, mode) REFERENCES parties(player_id, mode) ON DELETE CASCADE,
  FOREIGN KEY (player_id, pokemon_id) REFERENCES player_pokemon(player_id, id)
);

INSERT INTO parties (player_id, mode)
SELECT id, 'adventure' FROM players
UNION ALL SELECT id, 'career' FROM players;

INSERT INTO party_members (player_id, mode, position, pokemon_id)
SELECT p.player_id, team.mode, 1, p.id
FROM player_pokemon p JOIN parties team ON team.player_id = p.player_id
WHERE p.is_starter = 1;

UPDATE player_pokemon SET origin_area = 'pallet-town' WHERE is_starter = 1;
