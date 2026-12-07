-- All three starter choices can equip two offensive skills at level five.
UPDATE pokemon_learnsets
SET learn_level = MIN(learn_level, 5)
WHERE (species_id = 4 AND move_id = 52) OR (species_id = 7 AND move_id = 145);

-- Existing captures and starters learn newly eligible skills without changing their equipped slots.
INSERT OR IGNORE INTO pokemon_skills (pokemon_id, move_id)
SELECT p.id, l.move_id
FROM player_pokemon p JOIN pokemon_learnsets l ON l.species_id = p.species_id
WHERE p.level >= l.learn_level
  AND ((l.species_id = 4 AND l.move_id = 52) OR (l.species_id = 7 AND l.move_id = 145));
