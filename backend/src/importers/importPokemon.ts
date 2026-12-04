import { db } from '../database.js'
import { runMigrations } from '../migrate.js'

const API = 'https://pokeapi.co/api/v2'
const TOTAL_POKEMON = 151

interface PokemonData {
  id: number
  name: string
  base_experience: number
  types: {
    slot: number
    type: { name: string }
  }[]
  stats: {
    base_stat: number
    stat: { name: string }
  }[]
}

interface SpeciesData {
  capture_rate: number
  growth_rate: {
    name: string
  }
}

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

runMigrations()

const insertPokemon = db.prepare(`
  INSERT INTO pokemon_species (
    id,
    name,
    generation,
    type_1,
    type_2,
    base_hp,
    base_attack,
    base_defense,
    base_special_attack,
    base_special_defense,
    base_speed,
    base_experience,
    capture_rate,
    growth_rate
  )
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    name = excluded.name,
    generation = excluded.generation,
    type_1 = excluded.type_1,
    type_2 = excluded.type_2,
    base_hp = excluded.base_hp,
    base_attack = excluded.base_attack,
    base_defense = excluded.base_defense,
    base_special_attack = excluded.base_special_attack,
    base_special_defense = excluded.base_special_defense,
    base_speed = excluded.base_speed,
    base_experience = excluded.base_experience,
    capture_rate = excluded.capture_rate,
    growth_rate = excluded.growth_rate
`)

async function importPokemon() {
  console.log('Starting Kanto Pokémon import...')

  let imported = 0
  const failed: number[] = []

  for (let id = 1; id <= TOTAL_POKEMON; id++) {
    try {
      const [pokemon, species] = await Promise.all([
        fetchData<PokemonData>(
          `${API}/pokemon/${id}`
        ),
        fetchData<SpeciesData>(
          `${API}/pokemon-species/${id}`
        )
      ])

      const getStat = (name: string): number => {
        const stat = pokemon.stats.find(
          item => item.stat.name === name
        )

        if (!stat) {
          throw new Error(`Missing stat: ${name}`)
        }

        return stat.base_stat
      }

      const types = [...pokemon.types].sort(
        (a, b) => a.slot - b.slot
      )

      insertPokemon.run(
        pokemon.id,
        pokemon.name,
        1,
        types[0].type.name,
        types[1]?.type.name ?? null,
        getStat('hp'),
        getStat('attack'),
        getStat('defense'),
        getStat('special-attack'),
        getStat('special-defense'),
        getStat('speed'),
        pokemon.base_experience,
        species.capture_rate,
        species.growth_rate.name
      )

      imported++

      console.log(
        `[${id}/${TOTAL_POKEMON}] ${pokemon.name} imported`
      )

    } catch (error) {
      failed.push(id)
      console.error(`Failed to import #${id}`, error)
    }

    await new Promise(resolve =>
      setTimeout(resolve, 150)
    )
  }

  console.log('\nImport completed')
  console.log(`Imported: ${imported}/${TOTAL_POKEMON}`)
  console.log(`Failed: ${failed.length}`)

  if (failed.length > 0) {
    console.log('Failed IDs:', failed.join(', '))
    process.exitCode = 1
  }
}

try {
  await importPokemon()
} finally {
  db.close()
}