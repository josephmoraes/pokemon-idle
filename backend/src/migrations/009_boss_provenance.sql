ALTER TABLE player_pokemon
ADD COLUMN captured_as_boss INTEGER NOT NULL DEFAULT 0 CHECK (captured_as_boss IN (0, 1));
