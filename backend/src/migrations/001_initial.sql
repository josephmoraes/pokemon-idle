CREATE TABLE IF NOT EXISTS pokemon_species (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    generation INTEGER NOT NULL,
    type_1 TEXT NOT NULL,
    type_2 TEXT,
    base_hp INTEGER NOT NULL,
    base_attack INTEGER NOT NULL,
    base_defense INTEGER NOT NULL,
    base_special_attack INTEGER NOT NULL,
    base_special_defense INTEGER NOT NULL,
    base_speed INTEGER NOT NULL,
    base_experience INTEGER NOT NULL,
    capture_rate INTEGER NOT NULL,
    growth_rate TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS moves (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL,
    category TEXT NOT NULL,
    power INTEGER,
    accuracy INTEGER,
    base_cooldown REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS pokemon_learnsets (
    species_id INTEGER NOT NULL,
    move_id INTEGER NOT NULL,
    learn_level INTEGER NOT NULL,

    PRIMARY KEY (species_id, move_id),

    FOREIGN KEY (species_id)
        REFERENCES pokemon_species(id),

    FOREIGN KEY (move_id)
        REFERENCES moves(id)
);

CREATE TABLE IF NOT EXISTS evolution_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_species_id INTEGER NOT NULL,
    to_species_id INTEGER NOT NULL,
    method TEXT NOT NULL,
    required_level INTEGER,
    required_type TEXT,
    required_victories INTEGER,

    FOREIGN KEY (from_species_id)
        REFERENCES pokemon_species(id),

    FOREIGN KEY (to_species_id)
        REFERENCES pokemon_species(id),

    UNIQUE (from_species_id, to_species_id)
);