import { db } from './database.js'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

export function runMigrations() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `)

  const migrationsDir = fileURLToPath(
    new URL('../src/migrations/', import.meta.url)
  )

  const files = readdirSync(migrationsDir)
    .filter(file => file.endsWith('.sql'))
    .sort()

  const checkMigration = db.prepare(`
    SELECT id
    FROM schema_migrations
    WHERE filename = ?
  `)

  const registerMigration = db.prepare(`
    INSERT INTO schema_migrations (filename)
    VALUES (?)
  `)

  for (const file of files) {
    if (checkMigration.get(file)) {
      continue
    }

    const sql = readFileSync(
      join(migrationsDir, file),
      'utf-8'
    )

    db.exec('BEGIN TRANSACTION')

    try {
      db.exec(sql)
      registerMigration.run(file)

      db.exec('COMMIT')

      console.log(`Migration applied: ${file}`)
    } catch (error) {
      db.exec('ROLLBACK')

      console.error(`Migration failed: ${file}`)
      throw error
    }
  }

  console.log('Database migrations completed')
}