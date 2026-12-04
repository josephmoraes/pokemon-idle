import { db } from '../database.js'
import { runMigrations } from '../migrate.js'
import { applySkillOverrides } from './skillOverrides.js'

try {
  runMigrations()

  applySkillOverrides()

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

  console.log('\n===== VALIDATION REPORT =====')

  console.log(
    `Pokemon without skills: ${withoutSkills.length}`
  )

  console.log(
    `Pokemon without initial skills: ${withoutInitialSkills.length}`
  )

  if (withoutSkills.length > 0) {
    console.table(withoutSkills)
  }

  if (withoutInitialSkills.length > 0) {
    console.table(withoutInitialSkills)
  }

  if (
    withoutSkills.length === 0 &&
    withoutInitialSkills.length === 0
  ) {
    console.log('All 151 Pokemon have initial skills!')
  } else {
    process.exitCode = 1
  }

} finally {
  db.close()
}