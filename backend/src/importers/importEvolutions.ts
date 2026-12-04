import { db } from '../database.js'
import { runMigrations } from '../migrate.js'

type LevelEvolution = [
  from: number,
  to: number,
  level: number
]

type ChallengeEvolution = [
  from: number,
  to: number,
  type: string,
  victories: number
]

const levelEvolutions: LevelEvolution[] = [
  [1, 2, 16],
  [2, 3, 32],
  [4, 5, 16],
  [5, 6, 36],
  [7, 8, 16],
  [8, 9, 36],
  [10, 11, 7],
  [11, 12, 10],
  [13, 14, 7],
  [14, 15, 10],
  [16, 17, 18],
  [17, 18, 36],
  [19, 20, 20],
  [21, 22, 20],
  [23, 24, 22],
  [27, 28, 22],
  [29, 30, 16],
  [32, 33, 16],
  [41, 42, 22],
  [43, 44, 21],
  [46, 47, 24],
  [48, 49, 31],
  [50, 51, 26],
  [52, 53, 28],
  [54, 55, 33],
  [56, 57, 28],
  [60, 61, 25],
  [63, 64, 16],
  [66, 67, 28],
  [69, 70, 21],
  [72, 73, 30],
  [74, 75, 25],
  [77, 78, 40],
  [79, 80, 37],
  [81, 82, 30],
  [84, 85, 31],
  [86, 87, 34],
  [88, 89, 38],
  [92, 93, 25],
  [96, 97, 26],
  [98, 99, 28],
  [100, 101, 30],
  [104, 105, 28],
  [109, 110, 35],
  [111, 112, 42],
  [116, 117, 32],
  [118, 119, 33],
  [129, 130, 20],
  [138, 139, 40],
  [140, 141, 40],
  [147, 148, 30],
  [148, 149, 55]
]

const challengeEvolutions: ChallengeEvolution[] = [
  // Electric
  [25, 26, 'electric', 10],

  // Poison
  [30, 31, 'poison', 10],
  [33, 34, 'poison', 10],

  // Fairy
  [35, 36, 'fairy', 10],
  [39, 40, 'fairy', 10],

  // Fire
  [37, 38, 'fire', 10],
  [58, 59, 'fire', 10],

  // Grass
  [44, 45, 'grass', 10],
  [70, 71, 'grass', 10],
  [102, 103, 'grass', 10],

  // Water
  [61, 62, 'water', 10],
  [90, 91, 'water', 10],
  [120, 121, 'water', 10],

  // Eevee
  [133, 134, 'water', 10],
  [133, 135, 'electric', 10],
  [133, 136, 'fire', 10],

  // Former trade evolutions
  [64, 65, 'psychic', 50],
  [67, 68, 'fighting', 50],
  [75, 76, 'rock', 50],
  [93, 94, 'ghost', 50]
]

try {
  runMigrations()

  const insertEvolution = db.prepare(`
    INSERT INTO evolution_rules (
      from_species_id,
      to_species_id,
      method,
      required_level,
      required_type,
      required_victories
    )
    VALUES (?, ?, ?, ?, ?, ?)

    ON CONFLICT(
      from_species_id,
      to_species_id
    ) DO UPDATE SET
      method = excluded.method,
      required_level = excluded.required_level,
      required_type = excluded.required_type,
      required_victories = excluded.required_victories
  `)

  db.exec('BEGIN TRANSACTION')

  try {
    for (const [from, to, level] of levelEvolutions) {
      insertEvolution.run(
        from,
        to,
        'level',
        level,
        null,
        null
      )
    }

    for (
      const [from, to, type, victories]
      of challengeEvolutions
    ) {
      insertEvolution.run(
        from,
        to,
        'challenge',
        null,
        type,
        victories
      )
    }

    db.exec('COMMIT')

  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }

  const report = db.prepare(`
    SELECT method, COUNT(*) AS total
    FROM evolution_rules
    GROUP BY method
  `).all()

  console.log('\n===== EVOLUTION REPORT =====')

  console.table(report)

  console.log('Evolution rules imported successfully')

} finally {
  db.close()
}