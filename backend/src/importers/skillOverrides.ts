import { db } from '../database.js'

const customMoves = [
  {
    id: 93,
    name: 'confusion',
    type: 'psychic',
    category: 'special',
    power: 50,
    accuracy: 100,
    cooldown: 4
  },
  {
    id: 125,
    name: 'bone-club',
    type: 'ground',
    category: 'physical',
    power: 65,
    accuracy: 85,
    cooldown: 6
  },
  {
    id: 33,
    name: 'tackle',
    type: 'normal',
    category: 'physical',
    power: 40,
    accuracy: 100,
    cooldown: 4
  },
  {
    id: 1,
    name: 'pound',
    type: 'normal',
    category: 'physical',
    power: 40,
    accuracy: 100,
    cooldown: 4
  },
  {
    id: 40,
    name: 'poison-sting',
    type: 'poison',
    category: 'physical',
    power: 15,
    accuracy: 100,
    cooldown: 4
  },
  {
    id: 2,
    name: 'karate-chop',
    type: 'fighting',
    category: 'physical',
    power: 50,
    accuracy: 100,
    cooldown: 4
  }
]

const customLearnsets = [
  { speciesId: 4, moveId: 52, level: 5 },
  { speciesId: 7, moveId: 145, level: 5 },
  { speciesId: 63, moveId: 93, level: 1 },
  { speciesId: 104, moveId: 125, level: 1 },
  { speciesId: 132, moveId: 33, level: 1 },
  { speciesId: 39, moveId: 1, level: 1 },
  { speciesId: 14, moveId: 40, level: 1 },
  { speciesId: 67, moveId: 2, level: 1 },
  { speciesId: 66, moveId: 2, level: 1 },
  { speciesId: 129, moveId: 33, level: 1 },
  { speciesId: 11, moveId: 33, level: 1 }
]

export function applySkillOverrides() {
  console.log('\nApplying custom skill overrides...')

  const insertMove = db.prepare(`
    INSERT INTO moves (
      id,
      name,
      type,
      category,
      power,
      accuracy,
      base_cooldown
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)

    ON CONFLICT(id) DO NOTHING
  `)

  const insertLearnset = db.prepare(`
    INSERT INTO pokemon_learnsets (
      species_id,
      move_id,
      learn_level
    )
    VALUES (?, ?, ?)

    ON CONFLICT(species_id, move_id) DO UPDATE SET
      learn_level = excluded.learn_level
  `)

  db.exec('BEGIN TRANSACTION')

  try {
    for (const move of customMoves) {
      insertMove.run(
        move.id,
        move.name,
        move.type,
        move.category,
        move.power,
        move.accuracy,
        move.cooldown
      )
    }

    for (const entry of customLearnsets) {
      insertLearnset.run(
        entry.speciesId,
        entry.moveId,
        entry.level
      )

      console.log(
        `Skill override applied: ` +
        `Pokemon #${entry.speciesId}`
      )
    }

    db.exec('COMMIT')

    console.log('Skill overrides completed')

  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
