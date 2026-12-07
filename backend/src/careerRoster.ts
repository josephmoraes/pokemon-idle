import type { PokemonType } from './pokemonRules.js'

type Trainer = {
  id: string
  name: string
  levels: readonly [number, number]
  size: number
  ace: number
  pool: readonly number[]
  types: readonly PokemonType[]
  badge?: string
  legendary?: readonly number[]
}

export const gyms: readonly Trainer[] = [
  { id: 'brock', name: 'Brock', badge: 'Boulder', levels: [12, 14], size: 2, ace: 95, types: ['rock'],
    pool: [74, 138, 140] },
  { id: 'misty', name: 'Misty', badge: 'Cascade', levels: [18, 21], size: 2, ace: 121, types: ['water'],
    pool: [8, 54, 60, 72, 79, 86, 90, 98, 116, 118, 120] },
  { id: 'surge', name: 'Lt. Surge', badge: 'Thunder', levels: [21, 24], size: 3, ace: 26, types: ['electric'],
    pool: [25, 81, 100, 125, 135] },
  { id: 'erika', name: 'Erika', badge: 'Rainbow', levels: [27, 30], size: 3, ace: 45, types: ['grass'],
    pool: [2, 44, 47, 70, 71, 102, 103, 114] },
  { id: 'koga', name: 'Koga', badge: 'Soul', levels: [37, 43], size: 4, ace: 110, types: ['poison'],
    pool: [15, 24, 31, 34, 42, 49, 73, 89, 93] },
  { id: 'sabrina', name: 'Sabrina', badge: 'Marsh', levels: [43, 46], size: 4, ace: 65, types: ['psychic'],
    pool: [64, 80, 97, 103, 121, 122, 124] },
  { id: 'blaine', name: 'Blaine', badge: 'Volcano', levels: [47, 50], size: 5, ace: 59, types: ['fire'],
    pool: [6, 38, 78, 126, 136] },
  { id: 'giovanni', name: 'Giovanni', badge: 'Earth', levels: [50, 55], size: 6, ace: 150, types: ['ground'],
    pool: [28, 31, 34, 51, 76, 95, 105, 112] },
]

export const elite: readonly Trainer[] = [
  { id: 'lorelei', name: 'Lorelei', levels: [56, 60], size: 6, ace: 131, types: ['ice'],
    pool: [73, 80, 87, 91, 121, 124], legendary: [144] },
  { id: 'bruno', name: 'Bruno', levels: [60, 64], size: 6, ace: 68, types: ['fighting'],
    pool: [57, 62, 76, 95, 106, 107, 112] },
  { id: 'agatha', name: 'Agatha', levels: [64, 68], size: 6, ace: 94, types: ['ghost', 'poison'],
    pool: [24, 42, 45, 49, 71, 73, 89, 93, 110] },
  { id: 'lance', name: 'Lance', levels: [68, 72], size: 6, ace: 149, types: ['dragon'],
    pool: [6, 18, 22, 117, 130, 142, 148] },
]

export const champion: Trainer = {
  id: 'blue', name: 'Blue', levels: [100, 100], size: 6, ace: 6, types: [],
  pool: [3, 6, 9, 18, 26, 31, 34, 38, 45, 55, 59, 62, 65, 68, 73, 76, 80, 82, 89,
    91, 94, 97, 103, 105, 110, 112, 115, 121, 122, 123, 125, 126, 127, 128, 130, 131,
    134, 135, 136, 137, 139, 141, 142, 143, 149],
  legendary: [144, 145, 146, 150],
}

const championAce = new Map([[1, 6], [4, 9], [7, 3]])

export type CatalogSpecies = { id: number; types: readonly string[]; minimum: number; firstSkill: number }
export type RosterEntry = { speciesId: number; level: number }

export function generateRoster(
  trainer: Trainer, catalog: ReadonlyMap<number, CatalogSpecies>, starter: number, random = Math.random,
): RosterEntry[] {
  const [min, max] = trainer.levels
  const ace = trainer.id === champion.id ? championAce.get(starter) ?? trainer.ace : trainer.ace
  const eligible = (id: number) => {
    const species = catalog.get(id)
    return species !== undefined && Math.max(species.minimum, species.firstSkill) <= max
  }
  const pick = (candidates: readonly number[]) => candidates[Math.floor(random() * candidates.length)]
  const legendary = trainer.legendary?.filter(eligible)
  if (!eligible(ace) || (trainer.legendary && !legendary?.length)) {
    throw new Error('Missing Ace or legendary Pokémon for ' + trainer.name)
  }
  const chosen = legendary?.length ? [pick(legendary)] : []
  const teamTypes = new Set([...chosen, ace].flatMap(id => catalog.get(id)!.types))
  const gym = trainer.badge !== undefined
  const pool = trainer.pool.filter(id => id !== ace && eligible(id) &&
    (!gym || catalog.get(id)!.types.some(type => trainer.types.some(specialty => specialty === type))))
  while (chosen.length < trainer.size - 1) {
    const available = pool.filter(id => !chosen.includes(id))
    if (!available.length) throw new Error('Not enough eligible opponents for ' + trainer.name)
    const diverse = trainer.id === champion.id
      ? available.filter(id => catalog.get(id)!.types.some(type => !teamTypes.has(type)))
      : []
    const id = pick(diverse.length ? diverse : available)
    chosen.push(id)
    for (const type of catalog.get(id)!.types) teamTypes.add(type)
  }
  return [...chosen.map(speciesId => {
    const species = catalog.get(speciesId)!
    const floor = Math.max(min, species.minimum, species.firstSkill)
    return { speciesId, level: floor + Math.floor(random() * (max - floor + 1)) }
  }), { speciesId: ace, level: max }]
}

export function loadCareerCatalog(rows: {
  id: number; type_1: string; type_2: string | null; minimum: number; first_skill: number | null
}[]) {
  return new Map(rows.map(({ id, type_1, type_2, minimum, first_skill }) => [
    id, { id, types: type_2 ? [type_1, type_2] : [type_1], minimum, firstSkill: first_skill ?? Infinity },
  ]))
}
