import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const databaseDir = fileURLToPath(
  new URL('../../database/', import.meta.url)
)

export const databasePath = process.env.POKEMON_IDLE_DATABASE ?? join(
  databaseDir,
  'pokemon-idle.db'
)

mkdirSync(dirname(databasePath), { recursive: true })
export const db = new DatabaseSync(databasePath)

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  PRAGMA synchronous = FULL;
`)

console.log('SQLite database connected successfully')
