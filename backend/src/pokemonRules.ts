export const statNames = ['hp', 'attack', 'defense', 'special_attack', 'special_defense', 'speed'] as const
export type Stats = Record<typeof statNames[number], number>

export function rollVariation(random = Math.random): Stats {
  return Object.fromEntries(statNames.map(stat => [stat, 0.9 + random() * 0.2])) as Stats
}

export function calculateStats(base: Stats, variation: Stats, level: number): Stats {
  return Object.fromEntries(statNames.map(stat => [
    stat,
    Math.floor(2 * base[stat] * variation[stat] * level / 100) + (stat === 'hp' ? level + 10 : 5)
  ])) as Stats
}

export function experienceAtLevel(level: number, growth: string): number {
  if (!Number.isInteger(level) || level < 1 || level > 100) throw new RangeError('Invalid level')
  if (level === 1) return 0
  const cube = level ** 3
  switch (growth) {
    case 'slow': return Math.floor(5 * cube / 4)
    case 'medium': return cube
    case 'fast': return Math.floor(4 * cube / 5)
    case 'medium-slow': return Math.floor(6 * cube / 5 - 15 * level ** 2 + 100 * level - 140)
    case 'slow-then-very-fast':
      if (level <= 50) return Math.floor(cube * (100 - level) / 50)
      if (level <= 68) return Math.floor(cube * (150 - level) / 100)
      if (level <= 98) return Math.floor(cube * Math.floor((1911 - 10 * level) / 3) / 500)
      return Math.floor(cube * (160 - level) / 100)
    case 'fast-then-very-slow':
      if (level <= 15) return Math.floor(cube * (Math.floor((level + 1) / 3) + 24) / 50)
      if (level <= 36) return Math.floor(cube * (level + 14) / 50)
      return Math.floor(cube * (Math.floor(level / 2) + 32) / 50)
    default: throw new RangeError('Unknown growth rate')
  }
}

export const typeChart = {
  normal: ['', 'rock steel', 'ghost'],
  fire: ['grass ice bug steel', 'fire water rock dragon', ''],
  water: ['fire ground rock', 'water grass dragon', ''],
  electric: ['water flying', 'electric grass dragon', 'ground'],
  grass: ['water ground rock', 'fire grass poison flying bug dragon steel', ''],
  ice: ['grass ground flying dragon', 'fire water ice steel', ''],
  fighting: ['normal ice rock dark steel', 'poison flying psychic bug fairy', 'ghost'],
  poison: ['grass fairy', 'poison ground rock ghost', 'steel'],
  ground: ['fire electric poison rock steel', 'grass bug', 'flying'],
  flying: ['grass fighting bug', 'electric rock steel', ''],
  psychic: ['fighting poison', 'psychic steel', 'dark'],
  bug: ['grass psychic dark', 'fire fighting poison flying ghost steel fairy', ''],
  rock: ['fire ice flying bug', 'fighting ground steel', ''],
  ghost: ['psychic ghost', 'dark', 'normal'],
  dragon: ['dragon', 'steel', 'fairy'],
  dark: ['psychic ghost', 'fighting dark fairy', ''],
  steel: ['ice rock fairy', 'fire water electric steel', ''],
  fairy: ['fighting dragon dark', 'fire poison steel', '']
} as const

export type PokemonType = keyof typeof typeChart

export function typeEffectiveness(attack: PokemonType, defenders: readonly PokemonType[]): number {
  const [weak, resistant, immune] = typeChart[attack].map(group => group.split(' '))
  return defenders.reduce((factor, type) => {
    if (immune!.includes(type)) return 0
    if (weak!.includes(type)) return factor * 2
    if (resistant!.includes(type)) return factor / 2
    return factor
  }, 1)
}

export function sameTypeBonus(attack: PokemonType, attackerTypes: readonly PokemonType[]): number {
  return attackerTypes.includes(attack) ? 1.5 : 1
}
