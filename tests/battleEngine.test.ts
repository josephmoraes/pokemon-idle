import { describe, expect, it, vi } from 'vitest'
import { BattleEngine, type Opponent, type PartyPokemon } from '../backend/src/battleEngine.js'
import { areaExperience, battleExperience, cooldownMs, experienceShares, rollAttack, type BattleSkill } from '../backend/src/battleRules.js'

const skill: BattleSkill = {
  slot: 1,
  name: 'tackle',
  type: 'normal',
  category: 'physical',
  power: 40,
  accuracy: 100,
  baseCooldown: 4,
}

function member(id: number, overrides: Partial<PartyPokemon> = {}): PartyPokemon {
  return {
    id,
    name: 'member-' + id,
    level: 5,
    types: ['normal'],
    stats: {
      hp: 40,
      attack: 20,
      defense: 20,
      special_attack: 8,
      special_defense: 20,
      speed: 0,
    },
    skills: [skill],
    ...overrides,
  }
}

function foe(overrides: Partial<Opponent> = {}): Opponent {
  return {
    ...member(0, { name: 'opponent' }),
    baseExperience: 70,
    ...overrides,
  }
}

function setup(
  party: PartyPokemon[],
  opponent: Opponent,
  random = () => 0.5
) {
  const awards = vi.fn(() => ({ party, rewards: [] }))
  const battle = new BattleEngine(party, () => opponent, awards, 0, random)
  return { battle, awards }
}

describe('battle rules', () => {
  it('uses speed for each cooldown with a one-second floor', () => {
    expect(cooldownMs(skill, 0)).toBe(4000)
    expect(cooldownMs(skill, 100)).toBe(2000)
    expect(cooldownMs(skill, 1000)).toBe(1000)
  })

  it('respects accuracy, immunity, physical and special stats, STAB and criticals', () => {
    const user = member(1)
    const opponent = member(2)

    expect(
      rollAttack(user, opponent, { ...skill, accuracy: 50 }, () => 0.9).result
    ).toBe('miss')

    expect(
      rollAttack(user, { ...opponent, types: ['ghost'] }, skill, () => 0.5)
    ).toEqual({
      result: 'immune',
      damage: 0,
      effectiveness: 0,
    })

    expect(
      rollAttack(user, opponent, skill, () => 0.5).damage
    ).toBeGreaterThan(
      rollAttack(user, opponent, { ...skill, category: 'special' }, () => 0.5).damage
    )

    expect(
      rollAttack(user, opponent, skill, () => 0)
    ).toMatchObject({ result: 'critical' })

    expect(
      rollAttack(
        user,
        { ...opponent, types: ['water', 'flying'] },
        { ...skill, type: 'electric' },
        () => 0.5
      ).effectiveness
    ).toBe(4)
  })

  it('reduces Adventure XP at three and four levels above the area cap and stops at five', () => {
    expect(
      [5, 7, 8, 9, 10, 11].map(level =>
        areaExperience(40, level, 5)
      )
    ).toEqual([40, 40, 10, 4, 0, 0])
  })

  it('computes rewards from opponent base XP and level, sharing 80% with each standby member', () => {
    expect(battleExperience(70, 5)).toBe(25)
    expect(battleExperience(50, 2)).toBe(7)
    expect(battleExperience(120, 7)).toBe(60)
    expect(battleExperience(1, 1)).toBe(1)

    expect(
      experienceShares([1], 1, 100).map(entry => entry.amount)
    ).toEqual([100])

    expect(
      experienceShares([1, 2], 2, 100).map(entry => entry.amount)
    ).toEqual([80, 100])

    expect(
      experienceShares([1, 2, 3], 2, 100).map(entry => entry.amount)
    ).toEqual([80, 100, 80])
  })
})

describe('battle engine', () => {
  it('scales each recipient’s Route 1 XP by the route cap, including on boss wins', () => {
    const party = [
      member(1, { level: 10 }),
      member(2, { level: 8 }),
      member(3, { level: 5 }),
    ]

    const opponent = foe({
      stats: { ...foe().stats, hp: 1 },
      level: 7,
      baseExperience: 120,
      adventure: {
        areaId: 'route-1',
        speciesId: 17,
        level: 7,
        rarity: 'boss',
        rate: 255,
        variation: foe().stats,
      },
    })

    const { battle, awards } = setup(party, opponent)

    battle.advance(4000)

    expect(awards).toHaveBeenCalledWith(
      [
        { id: 1, amount: 0 },
        { id: 2, amount: 12 },
        { id: 3, amount: 48 },
      ],
      1,
      ['normal'],
      expect.objectContaining({
        adventure: opponent.adventure,
      }),
      4000
    )

    expect(
      battle.snapshot(4000).events.some(event =>
        event.text.includes('higher-level area')
      )
    ).toBe(true)
  })

  it('starts with cooldowns and leaves half a second between two ready moves', () => {
    const { battle } = setup(
      [
        member(1, {
          skills: [
            skill,
            { ...skill, slot: 2, name: 'scratch' },
          ],
        }),
      ],
      foe({
        skills: [{ ...skill, baseCooldown: 8 }],
      })
    )

    battle.advance(3999)
    expect(battle.snapshot(3999).events).toHaveLength(1)

    battle.advance(4000)

    expect(
      battle.snapshot(4000).events.at(-1)?.text
    ).toContain('tackle')

    expect(
      battle.snapshot(4000).events.at(-1)
    ).toMatchObject({
      actor: 'player',
      target: 'enemy',
      move: {
        type: 'normal',
        category: 'physical',
      },
      encounter: 1,
    })

    expect(
      battle.snapshot(4000).party[0].skills[1].remainingMs
    ).toBe(500)

    battle.advance(4499)
    expect(battle.snapshot(4499).events).toHaveLength(2)

    battle.advance(4500)

    expect(
      battle.snapshot(4500).events.at(-1)?.text
    ).toContain('scratch')
  })

  it('restarts the selected skill cooldown on a miss', () => {
    const { battle } = setup(
      [
        member(1, {
          skills: [{ ...skill, accuracy: 20 }],
        }),
      ],
      foe({ skills: [] })
    )

    battle.advance(4000)

    expect(
      battle.snapshot(4000).events.at(-1)?.kind
    ).toBe('miss')

    expect(
      battle.snapshot(4000).party[0].skills[0].remainingMs
    ).toBe(4000)
  })

  it('switches after one second, keeps enemy HP, attacks immediately and recovers the fallen member', () => {
    const { battle } = setup(
      [
        member(1, {
          stats: { ...member(1).stats, hp: 1 },
          skills: [{ ...skill, baseCooldown: 1.5 }],
        }),
        member(2, {
          skills: [
            skill,
            { ...skill, slot: 2, name: 'scratch' },
          ],
        }),
      ],
      foe({
        stats: { ...foe().stats, hp: 999 },
        skills: [
          { ...skill, accuracy: 20, baseCooldown: 2 },
        ],
      }),
      vi.fn()
        .mockReturnValue(0.5)
        .mockReturnValueOnce(0.5)
        .mockReturnValueOnce(0.5)
        .mockReturnValueOnce(0.5)
        .mockReturnValueOnce(0.1)
    )

    battle.advance(2000)

    const switching = battle.snapshot(2000)

    expect(switching.phase).toBe('switching')
    expect(switching.enemy.hp).toBeLessThan(999)
    expect(switching.party[0].recoveryMs).toBe(60_000)

    battle.advance(2999)

    expect(
      battle.snapshot(2999).enemy.hp
    ).toBe(switching.enemy.hp)

    battle.advance(3000)

    expect(
      battle.snapshot(3000).enemy.hp
    ).toBeLessThan(switching.enemy.hp)

    expect(
      battle.snapshot(3000).party[1].skills[1].remainingMs
    ).toBe(500)

    battle.advance(62_000)

    expect(
      battle.snapshot(62_000).party[0]
    ).toMatchObject({
      hp: 1,
      recoveryMs: 0,
      active: false,
    })
  })

  it('awards once, walks after one second and starts a new encounter after another two', () => {
    const { battle, awards } = setup(
      [member(1)],
      foe({
        stats: { ...foe().stats, hp: 1 },
      })
    )

    battle.advance(4000)

    expect(battle.snapshot(4000).phase).toBe('victory')

    expect(awards).toHaveBeenNthCalledWith(
      1,
      [{ id: 1, amount: 25 }],
      1,
      ['normal'],
      expect.objectContaining({ name: 'opponent' }),
      4000
    )

    battle.advance(5000)
    expect(battle.snapshot(5000).phase).toBe('walking')

    battle.advance(6999)
    expect(awards).toHaveBeenCalledTimes(1)

    battle.advance(7000)

    expect(
      battle.snapshot(7000)
    ).toMatchObject({
      phase: 'fighting',
      encounter: 2,
    })
  })

  it('settles the old party before reordering and keeps existing HP when the next battle starts', () => {
    const first = member(1)
    const second = member(2)
    const third = member(3)

    const award = vi.fn(() => ({
      party: [first, second],
      rewards: [],
    }))

    const next = vi.fn(() => ({
      members: [second, first, third],
      center: false,
    }))

    const opponent = foe({
      stats: { ...foe().stats, hp: 1 },
      skills: [{ ...skill, baseCooldown: 3 }],
    })

    const battle = new BattleEngine(
      [first, second],
      () => opponent,
      award,
      0,
      () => 0.5,
      undefined,
      next
    )

    battle.advance(4000)

    const hp = battle.snapshot(4000).party[0].hp

    expect(hp).toBeLessThan(first.stats.hp)
    expect(award.mock.calls).toHaveLength(1)

    expect(
      battle.snapshot(4000).party.map(entry => entry.id)
    ).toEqual([1, 2])

    expect(next).not.toHaveBeenCalled()

    battle.advance(7000)

    expect(
      battle.snapshot(7000).party
    ).toMatchObject([
      { id: 2, active: true },
      { id: 1, hp, active: false },
      { id: 3, hp: third.stats.hp, active: false },
    ])
  })

  it('can pause for a free Center visit between encounters without recording a loss', () => {
    const party = [member(1)]
    const defeat = vi.fn()

    const battle = new BattleEngine(
      party,
      () => foe({
        stats: { ...foe().stats, hp: 1 },
      }),
      () => ({ party, rewards: [] }),
      0,
      () => 0.5,
      defeat,
      () => ({ members: party, center: true })
    )

    battle.advance(7000)

    const visit = battle.snapshot(7000)

    expect(visit).toMatchObject({
      phase: 'center',
      wins: 1,
      party: [{ hp: party[0].stats.hp }],
    })

    expect(
      visit.events.at(-1)
    ).toMatchObject({ kind: 'heal' })

    expect(defeat).not.toHaveBeenCalled()
  })

  it('carries damage and fainting through trainer battles without healing every five opponents', () => {
    const first = member(1, {
      stats: { ...member(1).stats, hp: 1 },
      skills: [{ ...skill, baseCooldown: 6 }],
    })

    const second = member(2, {
      stats: { ...member(2).stats, hp: 120 },
      skills: [{ ...skill, baseCooldown: 6 }],
    })

    const party = [first, second]

    const battle = new BattleEngine(
      party,
      encounter => foe({
        trainer: encounter < 4
          ? 'First trainer'
          : 'Second trainer',
        stats: {
          ...foe().stats,
          hp: encounter === 0 ? 2 : 1,
        },
        skills: [{
          ...skill,
          baseCooldown: encounter === 0 ? 1 : 9,
        }],
      }),
      (_shares, _winner, _types, _opponent, at) => ({
        party,
        rewards: [],
        finished: at >= 60_000,
      }),
      0,
      () => 0.5,
      undefined,
      undefined,
      true
    )

    for (let now = 1000; now <= 90_000; now += 1000) {
      battle.advance(now)
    }

    const end = battle.snapshot(90_000)

    expect(end.phase).toBe('complete')
    expect(end.wins).toBeGreaterThan(5)

    expect(end.party[0]).toMatchObject({
      hp: 0,
      recoveryMs: 0,
    })

    expect(end.party[1].hp).toBeLessThan(second.stats.hp)

    expect(
      end.events.some(event =>
        event.text.includes('recovered')
      )
    ).toBe(false)
  })

  it('carries damage through wins, then heals the full party and changes terrain at five wins', () => {
    const { battle, awards } = setup(
      [
        member(1, {
          stats: { ...member(1).stats, hp: 100 },
        }),
      ],
      foe({
        stats: { ...foe().stats, hp: 1 },
        skills: [{ ...skill, baseCooldown: 3 }],
      })
    )

    battle.advance(4000)

    expect(
      battle.snapshot(4000).party[0].hp
    ).toBeLessThan(100)

    battle.advance(32_000)

    expect(
      battle.snapshot(32_000)
    ).toMatchObject({
      streak: 0,
      wins: 5,
      terrain: 1,
      party: [{ hp: 100 }],
    })

    expect(awards).toHaveBeenCalledTimes(5)
  })

  it('sends a defeated party to the Center without rewards and waits for an explicit return', () => {
    const party = [
      member(1, {
        stats: { ...member(1).stats, hp: 1 },
      }),
    ]

    const { battle, awards } = setup(
      party,
      foe({
        skills: [{ ...skill, baseCooldown: 1 }],
      })
    )

    battle.advance(1000)

    expect(
      battle.snapshot(1000)
    ).toMatchObject({
      phase: 'center',
      wins: 0,
      party: [{ hp: 1 }],
    })

    battle.advance(120_000)

    expect(
      battle.snapshot(120_000).phase
    ).toBe('center')

    expect(awards).not.toHaveBeenCalled()

    battle.resume(party, 120_000)

    expect(
      battle.snapshot(120_000)
    ).toMatchObject({
      phase: 'fighting',
      encounter: 2,
    })
  })
})