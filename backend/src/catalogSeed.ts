import type { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'

const tables = {
  pokemon_species: ['id', 'name', 'generation', 'type_1', 'type_2', 'base_hp', 'base_attack', 'base_defense',
    'base_special_attack', 'base_special_defense', 'base_speed', 'base_experience', 'capture_rate', 'growth_rate'],
  moves: ['id', 'name', 'type', 'category', 'power', 'accuracy', 'base_cooldown'],
  pokemon_learnsets: ['species_id', 'move_id', 'learn_level'],
  evolution_rules: ['from_species_id', 'to_species_id', 'method', 'required_level', 'required_type', 'required_victories'],
} as const
type Cell = string | number | null
type CatalogSnapshot = Record<keyof typeof tables, Cell[][]>

export function seedCatalog(db: DatabaseSync, path: string) {
  if (Number(db.prepare('SELECT COUNT(*) AS count FROM pokemon_species').get()?.count) > 0) return
  const catalog = JSON.parse(readFileSync(path, 'utf8')) as CatalogSnapshot
  if (catalog.pokemon_species.length !== 151) throw new Error('Bundled Kanto catalog is incomplete.')
  db.exec('BEGIN IMMEDIATE')
  try {
    for (const [name, columns] of Object.entries(tables)) {
      const insert = db.prepare('INSERT INTO ' + name + ' (' + columns.join(', ') + ') VALUES (' + columns.map(() => '?').join(', ') + ')')
      for (const row of catalog[name as keyof typeof tables]) insert.run(...row)
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
