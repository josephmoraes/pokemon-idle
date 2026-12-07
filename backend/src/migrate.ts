import type { DatabaseSync } from 'node:sqlite'
import { db as defaultDatabase } from './database.js'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const migrationsDir = fileURLToPath(new URL('../src/migrations/', import.meta.url))

export function availableMigrations() {
  return readdirSync(migrationsDir).filter(file => file.endsWith('.sql')).sort()
}

export function runMigrations(db: DatabaseSync = defaultDatabase) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  const checkMigration = db.prepare(`
    SELECT id
    FROM schema_migrations
    WHERE filename = ?
  `)

  const registerMigration = db.prepare(`
    INSERT INTO schema_migrations (filename)
    VALUES (?)
  `)

  for (const file of availableMigrations()) {
    const sql = readFileSync(
      join(migrationsDir, file),
      'utf-8'
    )

    db.exec('BEGIN IMMEDIATE')

    try {
      const pending = !checkMigration.get(file)
      if (pending) {
        db.exec(sql)
        registerMigration.run(file)
      }

      db.exec('COMMIT')

      if (pending) console.log(`Migration applied: ${file}`)
    } catch (error) {
      db.exec('ROLLBACK')

      console.error(`Migration failed: ${file}`)
      throw error
    }
  }

  console.log('Database migrations completed')
}
