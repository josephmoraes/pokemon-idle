import { db } from '../database.js'
import { runMigrations } from '../migrate.js'
import { seedCatalog } from '../catalogSeed.js'
import { fileURLToPath } from 'node:url'

try {
  runMigrations()

  seedCatalog(
    db,
    fileURLToPath(
      new URL('../../../data/kanto-catalog.json', import.meta.url)
    )
  )

  const tables = [
    'pokemon_species',
    'moves',
    'pokemon_learnsets',
    'evolution_rules'
  ]

  console.log('\n===== DATABASE REPORT =====')

  const species = db.prepare(`
    SELECT id FROM pokemon_species
    ORDER BY id
  `).all()

  const speciesIds = new Set(
    species.map(row => Number(row.id))
  )

  const missingSpecies = Array.from(
    { length: 151 },
    (_, index) => index + 1
  ).filter(id => !speciesIds.has(id))

  const withoutSkills = db.prepare(`
    SELECT id, name
    FROM pokemon_species
    WHERE NOT EXISTS (
      SELECT 1
      FROM pokemon_learnsets
      WHERE species_id = pokemon_species.id
      AND learn_level <= 1
    )
  `).all()

  const invalidMoves = db.prepare(`
    SELECT id, name
    FROM moves
    WHERE power IS NULL
       OR power <= 0
       OR accuracy IS NULL
       OR accuracy <= 0
       OR accuracy > 100
       OR base_cooldown <= 0
       OR category NOT IN ('physical', 'special')
  `).all()

  const foreignKeyErrors = db.prepare(`
    PRAGMA foreign_key_check
  `).all()

  const integrity = db.prepare(`
    PRAGMA integrity_check
  `).all()

  const evolutionCount = db.prepare(`
    SELECT COUNT(*) AS total
    FROM evolution_rules
  `).get()

  const checks = [
    {
      check: 'Kanto species',
      passed:
        species.length === 151 &&
        missingSpecies.length === 0
    },
    {
      check: 'Initial skills',
      passed: withoutSkills.length === 0
    },
    {
      check: 'Move attributes',
      passed: invalidMoves.length === 0
    },
    {
      check: 'Evolution count',
      passed: Number(evolutionCount?.total) === 72
    },
    {
      check: 'Foreign keys',
      passed: foreignKeyErrors.length === 0
    },
    {
      check: 'Database integrity',
      passed:
        integrity.length === 1 &&
        integrity[0].integrity_check === 'ok'
    }
  ]

  console.log('\n===== VALIDATION REPORT =====')

  console.table(
    checks.map(item => ({
      check: item.check,
      status: item.passed ? 'PASS' : 'FAIL'
    }))
  )

  if (missingSpecies.length > 0) {
    console.log('Missing species:', missingSpecies)
  }

  if (withoutSkills.length > 0) {
    console.table(withoutSkills)
  }

  if (invalidMoves.length > 0) {
    console.table(invalidMoves)
  }

  if (foreignKeyErrors.length > 0) {
    console.table(foreignKeyErrors)
  }

  if (checks.every(item => item.passed)) {
    console.log('\nAll validation checks passed!')
  } else {
    console.error('\nDatabase validation failed')
    process.exitCode = 1
  }

} finally {
  db.close()
}