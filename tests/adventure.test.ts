import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Adventure, captureChance, defaultBalls, type Encounter } from '../backend/src/adventure.js'
import { campaign, pickEncounter } from '../backend/src/adventureMap.js'
import { PokemonCore } from '../backend/src/pokemonCore.js'
import type { Stats } from '../backend/src/pokemonRules.js'

const variation: Stats = { hp: 1.02, attack: 0.9, defense: 1.1, special_attack: 1, special_defense: 0.95, speed: 1.06 }

describe('Kanto campaign', () => {
  it('has an ordered campaign with all 25 routes and a distinct legendary finale', () => {
    expect(new Set(campaign.map(area => area.id)).size).toBe(campaign.length)
    expect(campaign.filter(area => area.id.startsWith('route-'))).toHaveLength(25)
    expect(campaign[0].id).toBe('route-1')
    expect(campaign.at(-1)?.boss.speciesId).toBe(150)
    expect(campaign.every(area => area.pool.reduce((sum, [, weight]) => sum + weight, 0) === 100)).toBe(true)
  })

  it('uses weight boundaries, fixed level bounds and valid evolution stages', () => {
    const route = campaign[0]
    expect(pickEncounter(route, () => 0)).toEqual({ speciesId: 16, rarity: 'common', level: 2 })
    expect(pickEncounter(route, () => 0.40).speciesId).toBe(19)
    expect(pickEncounter(route, () => 0.76).speciesId).toBe(43)
    expect(pickEncounter(route, () => 0.88).speciesId).toBe(69)
    expect(pickEncounter(route, () => 0.999)).toEqual({ speciesId: 69, rarity: 'uncommon', level: 5 })
    expect(pickEncounter(route, () => 0, new Map([[16, 6]]))).toEqual({ speciesId: 19, rarity: 'common', level: 2 })
    expect(pickEncounter(route, () => 0, new Map([[16, 4]])).level).toBe(4)
  })

  it('applies independent encounter and catch chances', () => {
    expect(captureChance(255, 'poke')).toBeCloseTo(0.30)
    expect(captureChance(255, 'great')).toBeCloseTo(0.45)
    expect(captureChance(255, 'ultra')).toBeCloseTo(0.60)
    expect(captureChance(3, 'ultra')).toBeCloseTo(3 / 255 * 0.60)
  })
})

describe('Adventure save', () => {
  let db: DatabaseSync
  let core: PokemonCore
  let adventure: Adventure
  let trainer: NonNullable<ReturnType<PokemonCore['profile']>>
  let random: number

  beforeEach(() => {
    db = new DatabaseSync(':memory:')
    for (const file of ['001_initial.sql', '002_pokemon_core.sql', '003_adventure.sql', '004_management.sql', '005_pokemon_identity.sql', '009_boss_provenance.sql']) {
      db.exec(readFileSync(new URL('../backend/src/migrations/' + file, import.meta.url), 'utf8'))
    }
    const species = db.prepare("INSERT INTO pokemon_species VALUES (?, ?, 1, ?, NULL, 45, 49, 49, 65, 65, 45, 64, 255, 'medium')")
    for (const [id, name, type] of [[1, 'bulbasaur', 'grass'], [16, 'pidgey', 'flying'], [17, 'pidgeotto', 'flying'],
      [19, 'rattata', 'normal'], [21, 'spearow', 'flying']] as const) species.run(id, name, type)
    core = new PokemonCore(db)
    trainer = core.createProfile('review', 1)!
    random = 0
    adventure = new Adventure(db, 1, () => random)
  })

  afterEach(() => db.close())

  function win(encounter: Encounter, rate = 255) {
    const id = trainer.pokemon[0].id
    let result: ReturnType<Adventure['reward']> | undefined
    core.awardBattleVictory([{ id, amount: 10 }], id, ['normal'], capture => {
      result = adventure.reward(encounter, rate, variation, 'Opponent', capture)
    })
    return result!
  }

  it('keeps independent progress, unlocks permanent travel and requires a new cycle per boss attempt', () => {
    expect(adventure.view()).toMatchObject({ area: { id: 'route-1' }, money: 3000, progress: { bossReady: false } })
    expect(() => adventure.travel('viridian')).toThrow('locked')
    expect(() => adventure.encounter(true)).toThrow('five encounters')
    for (let i = 0; i < 5; i++) expect(win(adventure.encounter(false)).heal).toBe(i === 4)
    expect(adventure.view().progress).toMatchObject({ wins: 5, cycle: 0, bossReady: true })
    const boss = adventure.encounter(true)
    expect(boss).toMatchObject({ speciesId: 17, level: 7, rarity: 'boss' })
    adventure.defeat(boss)
    expect(adventure.view().progress).toMatchObject({ losses: 1, bossReady: false })
    expect(() => adventure.encounter(true)).toThrow('five encounters')
    for (let i = 0; i < 5; i++) win(adventure.encounter(false))
    expect(win(adventure.encounter(true)).unlocked?.id).toBe('viridian')
    adventure.travel('viridian')
    expect(new Adventure(db).view()).toMatchObject({ area: { id: 'viridian' }, progress: { wins: 0, bossReady: true } })
    adventure.travel('route-1')
    expect(adventure.view().progress).toMatchObject({ wins: 10, losses: 1, bossWins: 1, bossReady: false })
  })

  it('only acquires Balls through purchases and preserves level and variation on capture', () => {
    expect(adventure.view().stock.every(item => item.quantity === 0)).toBe(true)
    expect(() => adventure.purchase('ultra', 3)).toThrow('Not enough')
    expect(adventure.view().money).toBe(3000)
    adventure.purchase('poke', 2)
    expect(adventure.view().money).toBe(2600)
    const wild = adventure.encounter(false)
    expect(win(wild).events.join(' ')).toContain('sent to the PC')
    const stored = core.profile()!.pokemon[1]
    expect(stored).toMatchObject({ speciesId: wild.speciesId, level: wild.level, variation, originArea: 'route-1', capturedAsBoss: false })
    expect(core.profile()?.parties).toEqual(trainer.parties)
    random = 0.95
    expect(win(wild).events.join(' ')).toContain('escaped')
    expect(adventure.view().stock[0].quantity).toBe(0)
    expect(win(wild).events).toHaveLength(1)
    expect(core.profile()!.pokemon).toHaveLength(2)
  })

  it('stores boss provenance per Pokémon and preserves it through evolution', () => {
    adventure.purchase('ultra', 1)
    const boss = adventure.encounter(false)
    win({ ...boss, rarity: 'boss', speciesId: 16 })
    const saved = new PokemonCore(db)
    const caught = saved.profile()!.pokemon.find(pokemon => pokemon.speciesId === 16)!
    expect(caught.capturedAsBoss).toBe(true)
    expect(saved.addPokemon(16, caught.level).capturedAsBoss).toBe(false)
    db.exec("INSERT INTO evolution_rules (id, from_species_id, to_species_id, method, required_level) VALUES (1, 16, 17, 'level', 1)")
    saved.evolve(caught.id, 17)
    expect(new PokemonCore(db).details(caught.id)).toMatchObject({ speciesId: 17, capturedAsBoss: true })
  })

  it('uses one stocked Ball per Any encounter in Poké, Great, Ultra order', () => {
    adventure.purchaseBasket({ great: 1, ultra: 1 })
    const wild = adventure.encounter(false)
    expect(win(wild).signals).toEqual([])
    adventure.purchase('poke', 1)
    adventure.configure('all', { ...defaultBalls, [wild.rarity]: 'any' })
    expect(new Adventure(db).view().captureBalls[wild.rarity]).toBe('any')
    const quantities = () => adventure.view().stock.map(item => item.quantity)
    random = 0.31
    expect(win(wild).events.join(' ')).toContain('escaped')
    expect(quantities()).toEqual([0, 1, 1])
    win(wild)
    expect(quantities()).toEqual([0, 0, 1])
    win(wild)
    expect(quantities()).toEqual([0, 0, 0])
    expect(win(wild).signals).toEqual([])
    expect(core.profile()!.pokemon).toHaveLength(3)
  })

  it('captures duplicates in All mode, skips owned species in New mode and never attempts trainer captures', () => {
    adventure.purchase('poke', 4)
    adventure.purchase('ultra', 1)
    const wild = adventure.encounter(false)
    win(wild)
    win(wild)
    expect(core.profile()!.pokemon).toHaveLength(3)
    adventure.configure('new', defaultBalls)
    win(wild)
    expect(adventure.view().stock[0].quantity).toBe(2)
    win({ ...wild, rarity: 'boss', speciesId: 17, trainer: 'Rival' })
    expect(adventure.view().stock.find(item => item.id === 'ultra')?.quantity).toBe(1)
    adventure.configure('disabled', defaultBalls)
    win({ ...wild, speciesId: 19 })
    expect(adventure.view().stock[0].quantity).toBe(2)
  })

  it('buys a mixed cart atomically and leaves the balance and stock untouched on invalid orders', () => {
    adventure.purchaseBasket({ poke: 2, great: 1, ultra: 1 })
    const purchased = adventure.view()
    expect(purchased.money).toBe(800)
    expect(purchased.stock.map(ball => ball.quantity)).toEqual([2, 1, 1])
    expect(() => adventure.purchaseBasket({ poke: 1, ultra: 1 })).toThrow('Not enough')
    expect(() => adventure.purchaseBasket({ poke: 1, great: -1 })).toThrow('quantities')
    expect(adventure.view()).toEqual(purchased)
  })
})
