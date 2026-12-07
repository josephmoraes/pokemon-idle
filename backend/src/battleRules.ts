import { sameTypeBonus, typeEffectiveness, type PokemonType, type Stats } from './pokemonRules.js'

export type BattleSkill = {
  slot: number
  name: string
  type: PokemonType
  category: 'physical' | 'special'
  power: number
  accuracy: number
  baseCooldown: number
}

export type Combatant = {
  name: string
  level: number
  types: PokemonType[]
  stats: Stats
  skills: BattleSkill[]
}

export function cooldownMs(skill: Pick<BattleSkill, 'baseCooldown'>, speed: number): number {
  return Math.max(1000, Math.round(skill.baseCooldown * 1000 / (1 + speed / 100)))
}

export function rollAttack(attacker: Combatant, defender: Combatant, skill: BattleSkill, random: () => number): {
  result: 'hit' | 'critical' | 'miss' | 'immune'; damage: number; effectiveness: number
} {
  if (random() * 100 >= skill.accuracy) return { result: 'miss', damage: 0, effectiveness: 1 }
  const effectiveness = typeEffectiveness(skill.type, defender.types)
  if (effectiveness === 0) return { result: 'immune', damage: 0, effectiveness }
  const physical = skill.category === 'physical'
  const attack = attacker.stats[physical ? 'attack' : 'special_attack']
  const defense = defender.stats[physical ? 'defense' : 'special_defense']
  const base = Math.floor(Math.floor((2 * attacker.level / 5) + 2) * skill.power * attack / defense / 50) + 2
  const critical = random() < 0.0625
  const variation = 0.85 + random() * 0.15
  const damage = Math.max(1, Math.floor(base * effectiveness * sameTypeBonus(skill.type, attacker.types) *
    (critical ? 1.5 : 1) * variation))
  return { result: critical ? 'critical' : 'hit', damage, effectiveness }
}

export function battleExperience(baseExperience: number, opponentLevel: number): number {
  // Idle battles grant one fifth of the original base reward.
  return Math.max(1, Math.floor(baseExperience * opponentLevel / 35))
}

export function areaExperience(xp: number, pokemonLevel: number, areaMaxLevel: number): number {
  const excessLevels = pokemonLevel - areaMaxLevel
  if (excessLevels >= 5) return 0
  if (excessLevels === 4) return Math.floor(xp / 10)
  if (excessLevels === 3) return Math.floor(xp / 4)
  return xp
}

export function experienceShares(ids: readonly number[], winner: number, xp: number) {
  const others = ids.length - 1
  const shared = others > 0 ? Math.floor(xp / 2 / others) : 0
  return ids.map(id => ({ id, amount: id === winner ? xp : shared }))
}
