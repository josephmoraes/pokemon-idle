import { db } from '../database.js'
import { runMigrations } from '../migrate.js'
import { applySkillOverrides } from './skillOverrides.js'

const API = 'https://pokeapi.co/api/v2'
const VERSION = 'lets-go-pikachu-lets-go-eevee'
const TOTAL_POKEMON = 151

interface PokemonData {
  id: number
  name: string
  moves: {
    move: {
      name: string
      url: string
    }
    version_group_details: {
      level_learned_at: number
      move_learn_method: {
        name: string
      }
      version_group: {
        name: string
      }
    }[]
  }[]
}

interface MoveData {
  id: number
  name: string
  power: number | null
  accuracy: number | null
  type: {
    name: string
  }
  damage_class: {
    name: string
  }
}

const excludedMoves = new Set([
  'self-destruct',
  'explosion',
  'dream-eater',
  'counter',
  'mirror-coat',
  'bide',
  'metronome',
  'struggle',
  'present',
  'endeavor',
  'flail',
  'reversal',
  'dragon-rage',
  'sonic-boom',
  'seismic-toss',
  'night-shade',
  'super-fang',
  'guillotine',
  'horn-drill',
  'fissure',
  'sheer-cold',
  'psywave',
  'future-sight'
])

const moveCache = new Map<string, MoveData>()

async function fetchData<T>(url: string): Promise<T> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(15000)
      })

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      return await response.json() as T

    } catch (error) {
      if (attempt === 3) throw error

      await new Promise(resolve =>
        setTimeout(resolve, 2000)
      )
    }
  }

  throw new Error('Request failed')
}

function getCooldown(power: number): number {
  if (power <= 50) return 4
  if (power <= 90) return 6

  return 9
}

function isValidMove(move: MoveData): boolean {
  if (excludedMoves.has(move.name)) {
    return false
  }

  if (
    move.damage_class.name !== 'physical' &&
    move.damage_class.name !== 'special'
  ) {
    return false
  }

  if (move.power === null || move.power <= 0) {
    return false
  }

  return true
}

async function getMove(url: string): Promise<MoveData> {
  const cached = moveCache.get(url)

  if (cached) {
    return cached
  }

  const move = await fetchData<MoveData>(url)

  moveCache.set(url, move)

  await new Promise(resolve =>
    setTimeout(resolve, 100)
  )

  return move
}

runMigrations()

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

  ON CONFLICT(id) DO UPDATE SET
    name = excluded.name,
    type = excluded.type,
    category = excluded.category,
    power = excluded.power,
    accuracy = excluded.accuracy,
    base_cooldown = excluded.base_cooldown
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

async function importMoves() {
  console.log('Starting Moves & Learnsets import...')
  console.log(`Version: ${VERSION}\n`)

  const failed: number[] = []

  for (let id = 1; id <= TOTAL_POKEMON; id++) {
    try {
      const pokemon = await fetchData<PokemonData>(
        `${API}/pokemon/${id}`
      )

      const learnset: {
        move: MoveData
        level: number
      }[] = []

      for (const entry of pokemon.moves) {
        const details = entry.version_group_details.filter(
          detail =>
            detail.version_group.name === VERSION &&
            detail.move_learn_method.name === 'level-up'
        )

        if (details.length === 0) {
          continue
        }

        if (excludedMoves.has(entry.move.name)) {
          continue
        }

        const move = await getMove(entry.move.url)

        if (!isValidMove(move)) {
          continue
        }

        const level = Math.max(
          1,
          Math.min(
            ...details.map(detail =>
              detail.level_learned_at
            )
          )
        )

        learnset.push({ move, level })
      }

      db.exec('BEGIN TRANSACTION')

      try {
        for (const { move, level } of learnset) {
          insertMove.run(
            move.id,
            move.name,
            move.type.name,
            move.damage_class.name,
            move.power,
            move.accuracy ?? 100,
            getCooldown(move.power!)
          )

          insertLearnset.run(
            pokemon.id,
            move.id,
            level
          )
        }

        db.exec('COMMIT')

      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }

      console.log(
        `[${id}/${TOTAL_POKEMON}] ` +
        `${pokemon.name}: ${learnset.length} skills`
      )

    } catch (error) {
      failed.push(id)
      console.error(`Failed to import #${id}`, error)
    }

    await new Promise(resolve =>
      setTimeout(resolve, 100)
    )
  }

  applySkillOverrides()

  const moves = db.prepare(`

    SELECT COUNT(*) AS total FROM moves
  `).get()

  const learnsets = db.prepare(`
    SELECT COUNT(*) AS total FROM pokemon_learnsets
  `).get()

  const withoutSkills = db.prepare(`
    SELECT id, name
    FROM pokemon_species
    WHERE NOT EXISTS (
      SELECT 1
      FROM pokemon_learnsets
      WHERE species_id = pokemon_species.id
    )
  `).all()

  const withoutInitialSkills = db.prepare(`
    SELECT id, name
    FROM pokemon_species
    WHERE NOT EXISTS (
      SELECT 1
      FROM pokemon_learnsets
      WHERE species_id = pokemon_species.id
      AND learn_level <= 1
    )
  `).all()

  console.log('\n===== IMPORT REPORT =====')
  console.log(`Pokémon processed: ${TOTAL_POKEMON - failed.length}`)
  console.log(`Unique moves: ${moves?.total}`)
  console.log(`Learnset entries: ${learnsets?.total}`)
  console.log(`Failed: ${failed.length}`)

  console.log('\nPokémon without skills:')
  console.table(withoutSkills)

  console.log('\nPokémon without skills at level 1:')
  console.table(withoutInitialSkills)

  if (failed.length > 0) {
    console.log('Failed IDs:', failed.join(', '))
    process.exitCode = 1
  }
}

try {
  await importMoves()
} finally {
  db.close()
}