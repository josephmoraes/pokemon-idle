import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PokemonCore } from '../backend/src/pokemonCore.js'
import { calculateStats, experienceAtLevel, rollVariation, sameTypeBonus, typeChart, typeEffectiveness } from '../backend/src/pokemonRules.js'

describe('Pokémon Core', () => {
  let db: DatabaseSync
  let core: PokemonCore

  beforeEach(() => {
    db = new DatabaseSync(':memory:')
    for (const file of ['001_initial.sql', '002_pokemon_core.sql', '003_adventure.sql', '004_management.sql', '005_pokemon_identity.sql', '009_boss_provenance.sql']) {
      db.exec(readFileSync(new URL('../backend/src/migrations/' + file, import.meta.url), 'utf8'))
    }
    db.exec(`
      INSERT INTO pokemon_species VALUES
      (1, 'bulbasaur', 1, 'grass', 'poison', 45, 49, 49, 65, 65, 45, 64, 45, 'medium-slow'),
      (2, 'ivysaur', 1, 'grass', 'poison', 60, 62, 63, 80, 80, 60, 142, 45, 'medium-slow'),
      (25, 'pikachu', 1, 'electric', NULL, 35, 55, 40, 50, 50, 90, 112, 190, 'medium'),
      (26, 'raichu', 1, 'electric', NULL, 60, 90, 55, 90, 80, 110, 243, 75, 'medium');
      INSERT INTO moves VALUES
      (33, 'tackle', 'normal', 'physical', 40, 100, 4),
      (22, 'vine-whip', 'grass', 'physical', 45, 100, 4),
      (75, 'razor-leaf', 'grass', 'physical', 55, 95, 6),
      (76, 'solar-beam', 'grass', 'special', 120, 100, 9);
      INSERT INTO pokemon_learnsets VALUES (1, 33, 1), (1, 22, 7), (2, 75, 16), (2, 76, 30);
      INSERT INTO evolution_rules VALUES (1, 1, 2, 'level', 16, NULL, NULL),
      (2, 25, 26, 'challenge', NULL, 'electric', 10);
    `)
    core = new PokemonCore(db)
  })

  afterEach(() => db.close())

  it('creates one local player atomically and persists the starter and its variations', () => {
    expect(core.profile()).toBeNull()
    expect(() => core.createProfile(' misty ', 4)).toThrow('unavailable')
    expect(core.profile()).toBeNull()
    expect(() => core.createProfile('misty', '1')).toThrow('valid starter')
    const profile = core.createProfile(' misty ', 1)!
    expect(profile.name).toBe('misty')
    expect(profile.pokemon[0]).toMatchObject({ name: 'bulbasaur', level: 5 })
    expect(Object.values(profile.pokemon[0].variation).every(value => value >= 0.9 && value <= 1.1)).toBe(true)
    expect(new PokemonCore(db).profile()).toEqual(profile)
    expect(() => core.createProfile('brock', 1)).toThrow('already has')
  })

  it('grants XP across multiple levels, caps XP and preserves the slots on invalid changes', () => {
    const [starter] = core.createProfile('misty', 1)!.pokemon
    expect(() => core.grantExperience(starter.id, -1)).toThrow('XP')
    expect(() => core.equipSkills(starter.id, [33, 22])).toThrow('has not learned')
    expect(core.details(starter.id).skills[0].slot).toBe(1)
    const leveled = core.grantExperience(starter.id, 400)
    expect(leveled.level).toBeGreaterThanOrEqual(7)
    expect(leveled.variation).toEqual(starter.variation)
    expect(core.equipSkills(starter.id, [22, 33]).skills.map(skill => skill.id)).toEqual([22, 33])
    expect(core.grantExperience(starter.id, Number.MAX_SAFE_INTEGER)).toMatchObject({
      level: 100, experience: 1059860, nextLevelExperience: null,
    })
  })

  it('keeps each player’s Pokémon private to that profile', () => {
    const first = core.createProfile('misty', 1)!
    const other = new PokemonCore(db, 2)
    expect(other.profile()).toBeNull()
    const second = other.createProfile('brock', 1)!
    expect(second.pokemon[0].id).not.toBe(first.pokemon[0].id)
    expect(() => other.details(first.pokemon[0].id)).toThrow('not found')
    expect(core.profile()).toEqual(first)
  })

  it('evolves manually without losing experience, variation or known Skills', () => {
    const [starter] = core.createProfile('misty', 1)!.pokemon
    expect(() => core.evolve(starter.id, 2)).toThrow('requirements')
    const leveled = core.grantExperience(starter.id, experienceAtLevel(16, 'medium-slow') - starter.experience)
    expect(leveled.name).toBe('bulbasaur')
    expect(leveled.evolutions[0].ready).toBe(true)
    const evolved = core.evolve(starter.id, 2)
    expect(evolved).toMatchObject({
      id: starter.id, name: 'ivysaur', level: 16, experience: leveled.experience, variation: starter.variation,
    })
    expect(evolved.stats.hp).toBeGreaterThan(leveled.stats.hp)
    expect(evolved.skills.map(skill => skill.id)).toEqual([33, 75, 22])
    expect(core.profile()?.starterSpeciesId).toBe(1)
  })

  it('tracks challenge victories per individual and counts a matching defeated Pokémon once', () => {
    core.createProfile('misty', 1)
    const pikachu = core.addPokemon(25, 5)
    const other = core.addPokemon(25, 5)
    expect(core.recordVictory(pikachu.id, ['water']).evolutions[0].victories).toBe(0)
    for (let i = 0; i < 10; i++) core.recordVictory(pikachu.id, ['electric', 'electric'])
    expect(core.details(pikachu.id).evolutions[0]).toMatchObject({ ready: true, victories: 10 })
    expect(core.details(other.id).evolutions[0]).toMatchObject({ ready: false, victories: 0 })
    expect(core.evolve(pikachu.id, 26).name).toBe('raichu')
  })

  it('saves battle XP and challenge credit together and rolls back incomplete rewards', () => {
    const [starter] = core.createProfile('misty', 1)!.pokemon
    const winner = core.addPokemon(25, 5)
    const shares = [{ id: starter.id, amount: 25 }, { id: winner.id, amount: 50 }]
    expect(() => core.awardBattleVictory([...shares, { id: 999, amount: 25 }], winner.id, ['water', 'electric']))
      .toThrow('not found')
    expect(core.details(starter.id).experience).toBe(starter.experience)
    expect(core.details(winner.id).evolutions[0].victories).toBe(0)
    expect(core.awardBattleVictory(shares, winner.id, ['water', 'electric']).map(result => result.reward.xp))
      .toEqual([25, 50])
    expect(core.details(winner.id).evolutions[0].victories).toBe(1)
  })

  it('saves ordered, independent teams and prevents release until removed from both', () => {
    const initial = core.createProfile('misty', 1)!
    const lead = initial.pokemon[0].id
    const teammate = core.addPokemon(1, 8)
    expect(initial.parties).toEqual({ adventure: [lead], career: [lead] })
    expect(() => core.saveParty('adventure', [lead, lead])).toThrow('different Pokémon')
    expect(() => core.saveParty('adventure', [])).not.toThrow()
    expect(() => core.saveParty('adventure', [], true)).toThrow('Stop exploring')
    expect(() => core.saveParty('adventure', [teammate.id, 999])).toThrow('not found')
    expect(core.partyIds('adventure')).toEqual([])
    core.saveParty('adventure', [teammate.id, lead])
    core.saveParty('career', [lead, teammate.id])
    expect(core.profile()?.parties).toEqual({ adventure: [teammate.id, lead], career: [lead, teammate.id] })
    core.saveParty('adventure', [lead])
    expect(() => core.release(teammate.id)).toThrow('both parties')
    core.saveParty('career', [lead])
    core.release(teammate.id)
    expect(() => core.details(teammate.id)).toThrow('not found')
    expect(core.addPokemon(1, 8).id).toBeGreaterThan(teammate.id)
  })

  it('retains discovery on release and exposes locked and inherited skills separately', () => {
    const [starter] = core.createProfile('misty', 1)!.pokemon
    const released = core.addPokemon(25, 5)
    expect(core.profile()?.dex).toMatchObject({ discovered: 2 })
    core.release(released.id)
    expect(core.profile()?.dex).toMatchObject({ discovered: 2 })
    expect(core.details(starter.id).compatibleSkills.find(skill => skill.id === 22))
      .toMatchObject({ learned: false, learn_level: 7 })
    const leveled = core.grantExperience(starter.id, experienceAtLevel(16, 'medium-slow') - starter.experience)
    expect(leveled.compatibleSkills.find(skill => skill.id === 22)).toMatchObject({ learned: true })
    const evolved = core.evolve(starter.id, 2)
    expect(evolved.compatibleSkills.find(skill => skill.id === 22)).toMatchObject({ learned: true, learn_level: null })
    expect(core.profile()?.dex).toMatchObject({ discovered: 3 })
  })
})

describe('Pokémon rules', () => {
  it('rolls independently and floors the six calculated stats', () => {
    const samples = [0, 0.5, 0.99, 0.25, 0.75, 0.1]
    const variation = rollVariation(() => samples.shift()!)
    expect(variation.hp).toBe(0.9)
    expect(variation.attack).toBe(1)
    expect(variation.defense).toBeCloseTo(1.098)
    expect(calculateStats({ hp: 45, attack: 49, defense: 49, special_attack: 65, special_defense: 65, speed: 45 }, variation, 5))
      .toEqual({ hp: 19, attack: 9, defense: 10, special_attack: 11, special_defense: 11, speed: 9 })
  })

  it('starts progression at zero and matches all six level 100 thresholds', () => {
    const growth = ['fast', 'medium', 'medium-slow', 'slow', 'slow-then-very-fast', 'fast-then-very-slow']
    expect(growth.map(rate => experienceAtLevel(1, rate))).toEqual([0, 0, 0, 0, 0, 0])
    expect(growth.map(rate => experienceAtLevel(100, rate))).toEqual([800000, 1000000, 1059860, 1250000, 600000, 1640000])
    for (const rate of growth) {
      for (let level = 2; level <= 100; level++) {
        expect(experienceAtLevel(level, rate)).toBeGreaterThan(experienceAtLevel(level - 1, rate))
      }
    }
  })

  it('supports all 18 types, dual types, immunities and STAB', () => {
    expect(Object.keys(typeChart)).toHaveLength(18)
    expect(typeEffectiveness('ice', ['dragon', 'flying'])).toBe(4)
    expect(typeEffectiveness('fire', ['water', 'rock'])).toBe(0.25)
    expect(typeEffectiveness('electric', ['water', 'ground'])).toBe(0)
    expect(typeEffectiveness('fire', ['water', 'grass'])).toBe(1)
    expect(typeEffectiveness('fairy', ['dark'])).toBe(2)
    expect(sameTypeBonus('fire', ['fire', 'flying'])).toBe(1.5)
    expect(sameTypeBonus('fire', ['water'])).toBe(1)
  })
})
