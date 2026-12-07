import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Career, CareerRun } from '../backend/src/career.js'
import { champion, elite, generateRoster, gyms, type CatalogSpecies } from '../backend/src/careerRoster.js'

describe('Career rosters', () => {
  it('uses distinct eligible species and keeps Giovanni’s Mewtwo last', () => {
    const giovanni = gyms[7]
    const catalog = new Map<number, CatalogSpecies>([
      ...giovanni.pool.map(id => [id, { id, types: ['ground'], minimum: 10, firstSkill: 1 }] as const),
      [150, { id: 150, types: ['psychic'], minimum: 1, firstSkill: 1 }],
    ])
    catalog.set(28, { id: 28, types: ['ground'], minimum: 56, firstSkill: 1 })
    const first = generateRoster(giovanni, catalog, 1, () => 0)
    const other = generateRoster(giovanni, catalog, 1, () => 0.999)
    expect(first).toHaveLength(6)
    expect(new Set(first.map(p => p.speciesId)).size).toBe(6)
    expect(first.some(p => p.speciesId === 28)).toBe(false)
    expect(first.at(-1)).toEqual({ speciesId: 150, level: 55 })
    expect(other.at(-1)).toEqual(first.at(-1))
    expect(first.slice(0, -1).map(p => p.speciesId)).not.toEqual(other.slice(0, -1).map(p => p.speciesId))
  })

  it('gives Lorelei Articuno and assigns Blue an original-starter counter and a legendary at Level 100', () => {
    for (const trainer of [elite[0], champion]) {
      const ids = [...trainer.pool, ...(trainer.legendary ?? []), trainer.ace]
      const catalog = new Map<number, CatalogSpecies>(ids.map(id => [id, { id, types: ['water'], minimum: 1, firstSkill: 1 }]))
      if (trainer.id === 'lorelei') {
        const roster = generateRoster(trainer, catalog, 1, () => 0)
        expect(roster.map(p => p.speciesId)).toContain(144)
        expect(roster.at(-1)?.speciesId).toBe(131)
      } else {
        for (const [starter, ace] of [[1, 6], [4, 9], [7, 3]]) {
          const roster = generateRoster(trainer, catalog, starter, () => 0.5)
          expect(roster.every(p => p.level === 100)).toBe(true)
          expect(roster.at(-1)?.speciesId).toBe(ace)
          expect(roster.filter(p => trainer.legendary?.includes(p.speciesId))).toHaveLength(1)
          expect(new Set(roster.map(p => p.speciesId)).size).toBe(6)
        }
      }
    }
  })
})

describe('Career mode', () => {
  let db: DatabaseSync
  let career: Career
  const defeat = { shares: [{ id: 1, amount: 10 }], winner: 1, types: ['rock'] }

  beforeEach(() => {
    db = new DatabaseSync(':memory:')
    for (const file of ['001_initial.sql', '002_pokemon_core.sql', '006_career.sql']) {
      db.exec(readFileSync(new URL('../backend/src/migrations/' + file, import.meta.url), 'utf8'))
    }
    db.exec(`
      INSERT INTO pokemon_species VALUES (1, 'bulbasaur', 1, 'grass', NULL, 45, 49, 49, 65, 65, 45, 64, 255, 'medium');
      INSERT INTO players VALUES (1, 'review', 1);
    `)
    career = new Career(db)
  })

  afterEach(() => db.close())

  it('only unlocks a Gym after the previous win and keeps badges through forfeits and rematches', () => {
    expect(career.view().trainers.slice(0, 2).map(t => t.unlocked)).toEqual([true, false])
    expect(() => career.start('misty')).toThrow('previous Gym')
    expect(() => career.start('league')).toThrow('eight Gym Badges')
    expect(career.win(gyms[0], 6500)).toBe('Boulder Badge earned!')
    expect(career.win(gyms[0], 6000)).toBeNull()
    expect(career.view().trainers[1].unlocked).toBe(true)
    const run = new CareerRun([{ trainer: gyms[0], roster: [{ speciesId: 95, level: 14 }] }])
    career.end(run, 'forfeit')
    career.end(run, 'defeat')
    expect(career.view(run).trainers[0]).toMatchObject({
      earned: true, stats: { attempts: 3, wins: 2, losses: 0, forfeits: 1, streak: 0, bestMs: 6000 },
    })
    expect(new Career(db).view().trainers[0].earned).toBe(true)
  })

  it('unlocks the League and champion title through consecutive stages and calculates match payouts', () => {
    for (const gym of gyms) career.win(gym, 1000)
    expect(career.view()).toMatchObject({ leagueUnlocked: true, championUnlocked: false, champion: false })
    const rounds = [...elite, champion].map(trainer => ({
      trainer, roster: [{ speciesId: trainer.ace, level: trainer.levels[1] }],
    }))
    const run = new CareerRun(rounds)
    for (const round of rounds) {
      expect(run.next(1000)).toEqual(round.roster[0])
      const result = run.knockout(defeat, 3500)!
      expect(result).toMatchObject({
        elapsedMs: 2500, final: round.trainer.id === 'blue',
        money: round.trainer.id === 'blue' ? 50_000 : round.roster[0].level * 50,
      })
      career.win(result.trainer, result.elapsedMs)
    }
    expect(career.view()).toMatchObject({ leagueUnlocked: true, championUnlocked: true, champion: true })
    expect(run.view()).toMatchObject({ trainer: 'Blue', stage: 5, stages: 5 })
    expect(new CareerRun(rounds).view().trainer).toBe('Lorelei')
  })

  it('batches all opponents from a match and pays only on the last knockout', () => {
    const run = new CareerRun([{ trainer: gyms[0], roster: [{ speciesId: 74, level: 12 }, { speciesId: 95, level: 14 }] }])
    expect(run.next(2000).speciesId).toBe(74)
    expect(run.knockout(defeat, 2500)).toBeNull()
    expect(run.next(3500).speciesId).toBe(95)
    const won = run.knockout(defeat, 4500)
    expect(won).toMatchObject({ defeats: [defeat, defeat], money: 780, elapsedMs: 2500, final: true })
  })
})
