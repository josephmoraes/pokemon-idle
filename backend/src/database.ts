import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const databaseDir = fileURLToPath(
  new URL('../../database/', import.meta.url)
)

mkdirSync(databaseDir, { recursive: true })

const databasePath = join(
  databaseDir,
  'pokemon-idle.db'
)

export const db = new DatabaseSync(databasePath)

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
`)

console.log('SQLite database connected successfully')