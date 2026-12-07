import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BattleSession } from '../backend/src/battleSession.js'
import { PokemonCore } from '../backend/src/pokemonCore.js'
import { seedCatalog } from '../backend/src/catalogSeed.js'
import { rotateBackup } from '../backend/src/backups.js'
import { applyRestore, exportBackup, stageRestore } from '../desktop/src/saveFiles.cjs'

const migrations = fileURLToPath(new URL('../backend/src/migrations/', import.meta.url))
const catalog = fileURLToPath(new URL('../data/kanto-catalog.json', import.meta.url))

function database(file = ':memory:') {
  const db = new DatabaseSync(file)
  for (const sql of readdirSync(migrations).filter(file => file.endsWith('.sql')).sort()) {
    db.exec(readFileSync(join(migrations, sql), 'utf8'))
  }
  seedCatalog(db, catalog)
  return db
}

describe('durable release progress', () => {
  let db: DatabaseSync
  let core: PokemonCore
  let now = 0

  beforeEach(() => {
    db = database()
    core = new PokemonCore(db)
    now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    vi.spyOn(Math, 'random').mockReturnValue(0.1)
    const starter = core.createProfile('Release review', 1)!.pokemon[0]
    core.grantExperience(starter.id, 78_000)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    db.close()
  })

  it('restores the same enemy, party and remaining cooldowns without advancing while closed', () => {
    const first = new BattleSession(db, core)
    const started = first.change(() => first.start('adventure')).battle!
    now += 1000
    first.save(now)
    const before = first.snapshot().battle!
    now += 300_000
    const reopened = new BattleSession(db, core)
    const resumed = reopened.snapshot().battle!
    expect(resumed).toEqual(before)
    expect(resumed.id).toBe(started.id)
    expect(resumed.enemy.level).toBe(2)
    expect(resumed.party[0].skills[0].remainingMs).toBeGreaterThan(0)
  })

  it('gives each level-five starter two offensive skills in a clean offline save', () => {
    for (const [id, name] of [[1, 'vine-whip'], [4, 'ember'], [7, 'bubble']] as const) {
      const save = database()
      try {
        const starter = new PokemonCore(save).createProfile('Starter check', id)!.pokemon[0]
        expect(starter.skills).toHaveLength(2)
        expect(starter.skills.map(skill => skill.name)).toContain(name)
      } finally {
        save.close()
      }
    }
  })

  it('rolls back a victory if its checkpoint cannot be written', () => {
    const battle = new BattleSession(db, core)
    battle.change(() => battle.start('adventure'))
    const before = core.profile()
    db.exec(`
      CREATE TRIGGER reject_checkpoint BEFORE UPDATE ON battle_checkpoints
      WHEN json_extract(NEW.snapshot, '$.battle.wins') > 0
      BEGIN SELECT RAISE(ABORT, 'checkpoint failure'); END;
    `)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    now = 6000
    battle.tick()
    expect(battle.snapshot()).toMatchObject({ battle: { wins: 0 }, adventure: { money: 3000 } })
    expect(core.profile()).toEqual(before)
    expect(battle.snapshot().failure).toContain('most recent valid checkpoint')
  })

  it('preserves confirmed progress across eight simulated hours and periodic restarts', () => {
    let battle = new BattleSession(db, core)
    battle.change(() => battle.start('adventure'))
    const initialId = battle.snapshot().battle!.id
    const hour = 60 * 60 * 1000
    for (now = 6000; now <= 8 * hour; now += 6000) {
      battle.tick()
      if (now % hour === 0) {
        const before = battle.snapshot()
        battle = new BattleSession(db, core)
        const resumed = battle.snapshot()
        expect(resumed.adventure?.money).toBe(before.adventure?.money)
        expect(resumed.battle?.wins).toBe(before.battle?.wins)
      }
    }
    const saved = battle.snapshot()
    expect(saved.battle?.id).toBe(initialId)
    expect(saved.battle?.wins).toBeGreaterThan(500)
    expect(saved.adventure?.money).toBe(3000 + 20 * saved.battle!.wins)
    expect(db.prepare('PRAGMA quick_check').get()?.quick_check).toBe('ok')
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    battle.change(() => battle.stop())
    expect(new BattleSession(db, core).snapshot().battle).toBeNull()
  }, 20_000)
})

it('exports a complete save, validates, restores, and keeps only five rotating backups', async () => {
  const tempRoot = resolve(tmpdir())
  const testDir = mkdtempSync(join(tempRoot, 'pokemon-release-test-'))
  const original = join(testDir, 'original.db')
  const exported = join(testDir, 'exported.db')
  const target = join(testDir, 'restored.db')
  const db = database(original)
  const previous = database(target)
  try {
    for (const save of [db, previous]) {
      save.exec('CREATE TABLE schema_migrations (filename TEXT PRIMARY KEY)')
      for (const file of readdirSync(migrations)) save.prepare('INSERT INTO schema_migrations VALUES (?)').run(file)
    }
    const created = new PokemonCore(db).createProfile('Exported trainer', 7)
    new PokemonCore(previous).createProfile('Previous trainer', 4)
    previous.close()
    await exportBackup(original, exported)
    await stageRestore(exported, target, migrations)
    await applyRestore(target, migrations)
    const restored = new DatabaseSync(target)
    try {
      expect(new PokemonCore(restored).profile()).toEqual(created)
      expect(readdirSync(join(testDir, 'backups')).some(file => file.endsWith('pre-restore.db'))).toBe(true)
    } finally {
      restored.close()
    }
    for (let hour = 0; hour < 7; hour++) {
      await rotateBackup(db, join(testDir, 'rotations'), 'auto', new Date(Date.UTC(2026, 11, 6, hour)))
    }
    expect(readdirSync(join(testDir, 'rotations'))).toHaveLength(5)
  } finally {
    if (previous.isOpen) previous.close()
    db.close()
    if (testDir.startsWith(tempRoot + sep)) rmSync(testDir, { force: true, recursive: true })
  }
})
