export type Biome = 'grassland' | 'forest' | 'cave' | 'coast' | 'city' | 'ruins'
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'ultraRare' | 'boss'
export type Area = {
  id: string
  name: string
  biome: Biome
  levels: readonly [number, number]
  pool: readonly (readonly [species: number, weight: number])[]
  boss: { speciesId: number; level: number; trainer?: string }
}

function area(id: string, name: string, biome: Biome, min: number, max: number,
  pool: Area['pool'], boss: readonly [number, number, string?]): Area {
  const [speciesId, level, trainer] = boss
  return { id, name, biome, levels: [min, max], pool, boss: { speciesId, level, trainer } }
}

function route(n: number, biome: Biome, min: number, max: number, pool: Area['pool'], boss: readonly [number, number]): Area {
  return area('route-' + n, 'Route ' + n, biome, min, max, pool, boss)
}

export const campaign: readonly Area[] = [
  route(1, 'grassland', 2, 5, [[16, 40], [19, 36], [43, 12], [69, 12]], [17, 7]),
  area('viridian', 'Viridian City', 'city', 3, 6, [[19, 60], [16, 40]], [21, 8, 'Rival']),
  route(2, 'grassland', 4, 7, [
    [16, 22], [19, 20], [10, 14], [13, 14], [29, 8], [32, 8], [43, 7], [69, 7],
  ], [20, 9]),
  area('viridian-forest', 'Viridian Forest', 'forest', 6, 10, [[10, 25], [13, 25], [11, 15], [14, 15], [16, 15], [25, 4], [12, 1]], [15, 12]),
  area('pewter', 'Pewter City', 'city', 8, 12, [[74, 65], [27, 23], [41, 12]], [95, 14, 'Brock']),
  route(3, 'grassland', 10, 14, [[19, 29], [21, 27], [27, 15], [56, 13], [23, 13], [4, 3]], [22, 16]),
  area('mt-moon', 'Mt. Moon', 'cave', 12, 16, [[41, 52], [74, 30], [46, 14], [35, 4]], [42, 18]),
  route(4, 'grassland', 14, 18, [
    [19, 22], [21, 22], [27, 11], [56, 10], [23, 11], [54, 11], [72, 6], [129, 4],
    [4, 3],
  ], [24, 20]),
  area('cerulean', 'Cerulean City', 'city', 15, 19, [[60, 55], [54, 30], [118, 15]], [121, 21, 'Misty']),
  route(24, 'grassland', 16, 20, [
    [16, 11], [17, 5], [10, 10], [11, 4], [13, 10], [14, 4], [63, 8], [43, 9],
    [58, 6], [69, 9], [52, 6], [54, 5], [72, 4], [118, 3], [129, 4], [7, 2],
  ], [44, 22]),
  route(25, 'grassland', 17, 21, [
    [16, 10], [17, 5], [10, 9], [11, 4], [13, 9], [14, 4], [63, 7], [48, 8],
    [43, 8], [58, 6], [69, 8], [52, 6], [54, 5], [60, 4], [118, 3], [129, 3],
    [7, 1],
  ], [70, 23]),
  route(5, 'grassland', 18, 22, [
    [16, 16], [17, 7], [19, 15], [39, 9], [63, 8], [43, 10], [58, 8], [69, 10],
    [52, 8], [37, 8], [113, 1],
  ], [53, 24]),
  route(6, 'grassland', 18, 22, [
    [16, 14], [17, 6], [19, 13], [39, 8], [63, 7], [54, 7], [43, 8], [58, 6],
    [69, 8], [52, 6], [37, 6], [72, 4], [118, 3], [129, 3], [113, 1],
  ], [55, 24]),
  area('vermilion', 'Vermilion City', 'city', 20, 24, [[81, 49], [100, 35], [25, 16]], [26, 26, 'Lt. Surge']),
  route(11, 'grassland', 20, 24, [
    [16, 15], [17, 7], [19, 15], [20, 8], [96, 13], [27, 12], [23, 12], [72, 5],
    [116, 5], [129, 4], [122, 3], [113, 1],
  ], [97, 26]),
  area('digletts-cave', "Diglett's Cave", 'cave', 20, 27, [[50, 90], [51, 10]], [51, 28]),
  route(9, 'grassland', 22, 26, [
    [19, 16], [20, 8], [21, 16], [22, 8], [29, 10], [32, 10], [30, 5], [33, 5],
    [27, 10], [23, 10], [113, 2],
  ], [28, 28]),
  route(10, 'grassland', 23, 27, [
    [19, 10], [20, 6], [21, 10], [22, 6], [29, 7], [32, 7], [30, 4], [33, 4],
    [66, 10], [100, 10], [98, 7], [72, 5], [118, 4], [116, 4], [129, 4], [147, 1],
    [113, 1],
  ], [101, 29]),
  area('rock-tunnel', 'Rock Tunnel', 'cave', 24, 28, [[41, 42], [74, 35], [66, 17], [95, 6]], [67, 30]),
  area('lavender', 'Lavender Town', 'city', 25, 29, [[92, 52], [104, 31], [96, 17]], [105, 31]),
  area('pokemon-tower', 'Pokémon Tower', 'ruins', 26, 30, [[92, 58], [93, 29], [104, 13]], [94, 33]),
  route(8, 'grassland', 27, 31, [
    [16, 13], [17, 6], [19, 13], [20, 7], [39, 7], [63, 7], [64, 4], [43, 9],
    [58, 8], [69, 9], [52, 8], [37, 8], [113, 1],
  ], [59, 33]),
  area('celadon', 'Celadon City', 'city', 28, 32, [[43, 42], [69, 34], [46, 24]], [45, 34, 'Erika']),
  route(7, 'grassland', 29, 33, [
    [16, 14], [17, 8], [19, 15], [20, 8], [63, 7], [43, 10], [58, 8], [69, 10],
    [52, 8], [37, 8], [137, 2], [113, 2],
  ], [38, 35]),
  area('saffron', 'Saffron City', 'city', 30, 34, [[63, 42], [96, 33], [122, 25]], [65, 37, 'Sabrina']),
  route(12, 'coast', 30, 34, [
    [16, 17], [17, 8], [48, 16], [43, 12], [44, 5], [69, 12], [70, 5], [72, 8],
    [73, 4], [116, 6], [117, 2], [129, 4], [113, 1],
  ], [143, 37]),
  route(13, 'grassland', 31, 35, [
    [16, 15], [17, 7], [48, 15], [132, 7], [43, 11], [44, 5], [69, 11], [70, 5],
    [72, 7], [73, 4], [116, 6], [117, 2], [129, 4], [113, 1],
  ], [49, 38]),
  route(14, 'grassland', 32, 36, [
    [16, 16], [17, 8], [48, 16], [49, 7], [128, 5], [43, 13], [44, 6], [123, 4],
    [69, 13], [70, 6], [127, 4], [113, 2],
  ], [18, 39]),
  route(15, 'grassland', 33, 37, [
    [16, 16], [17, 8], [48, 16], [49, 7], [128, 5], [43, 13], [44, 6], [123, 4],
    [69, 13], [70, 6], [127, 4], [113, 2],
  ], [71, 40]),
  area('fuchsia', 'Fuchsia City', 'city', 34, 38, [[109, 38], [88, 35], [48, 27]], [110, 41, 'Koga']),
  area('safari-zone', 'Safari Zone', 'forest', 35, 39, [[111, 27], [102, 22], [46, 19], [128, 12], [113, 8], [123, 7], [115, 5]], [115, 42]),
  route(18, 'grassland', 36, 40, [
    [19, 14], [20, 8], [21, 15], [22, 8], [84, 24], [85, 9], [72, 10], [73, 5],
    [129, 6], [113, 1],
  ], [85, 43]),
  route(17, 'grassland', 37, 41, [
    [19, 12], [20, 7], [21, 12], [22, 7], [84, 16], [85, 7], [77, 16], [78, 5],
    [54, 10], [133, 7], [113, 1],
  ], [85, 44]),
  route(16, 'grassland', 38, 42, [[19, 20], [20, 11], [21, 20], [22, 11], [84, 26], [85, 10], [113, 2]], [143, 45]),
  area('power-plant', 'Power Plant', 'ruins', 39, 43, [[81, 38], [100, 28], [82, 18], [125, 12], [25, 4]], [145, 50]),
  route(19, 'coast', 40, 44, [[72, 25], [73, 11], [116, 18], [117, 8], [120, 17], [121, 6], [129, 15]], [73, 46]),
  route(20, 'coast', 41, 45, [[72, 24], [73, 11], [116, 17], [117, 8], [120, 17], [129, 18], [130, 5]], [119, 47]),
  area('seafoam', 'Seafoam Islands', 'cave', 42, 46, [[86, 40], [90, 30], [87, 19], [124, 11]], [144, 50]),
  area('cinnabar', 'Cinnabar Island', 'city', 43, 47, [[77, 40], [109, 30], [126, 21], [58, 9]], [78, 50, 'Blaine']),
  area('pokemon-mansion', 'Pokémon Mansion', 'ruins', 44, 48, [[109, 35], [88, 30], [58, 20], [132, 15]], [89, 51]),
  route(21, 'coast', 45, 49, [
    [19, 18], [20, 9], [114, 22], [72, 13], [73, 5], [116, 9], [117, 4], [120, 8],
    [129, 10], [131, 2],
  ], [117, 52]),
  area('viridian-gym', 'Viridian Gym', 'city', 46, 50, [[111, 40], [75, 32], [105, 28]], [112, 53, 'Giovanni']),
  route(22, 'grassland', 47, 51, [
    [19, 20], [21, 20], [29, 12], [32, 12], [60, 12], [61, 7], [118, 8], [129, 9],
  ], [34, 54]),
  route(23, 'grassland', 48, 52, [
    [21, 14], [22, 8], [30, 9], [33, 9], [57, 9], [28, 9], [24, 9], [60, 10],
    [61, 5], [118, 8], [119, 4], [129, 5], [103, 1],
  ], [31, 55]),
  area('victory-road', 'Victory Road', 'cave', 49, 54, [[42, 31], [75, 28], [67, 25], [95, 16]], [146, 56]),
  area('indigo-plateau', 'Indigo Plateau', 'city', 52, 56, [[67, 37], [112, 35], [148, 28]], [149, 58, 'League Trainer']),
  area('cerulean-cave', 'Cerulean Cave', 'cave', 55, 62, [[42, 25], [82, 24], [64, 20], [113, 14], [132, 12], [131, 5]], [150, 70]),
]

export function pickEncounter(location: Area, random: () => number, minimums = new Map<number, number>()) {
  const [minimum, maximum] = location.levels
  const pool = location.pool.filter(([id]) => (minimums.get(id) ?? 1) <= maximum)
  const total = pool.reduce((sum, [, weight]) => sum + weight, 0)
  let roll = random() * total
  const entry = pool.find(([, weight]) => (roll -= weight) < 0) ?? pool.at(-1)
  if (!entry) throw new Error('No encounters available in ' + location.name)
  const [speciesId, weight] = entry
  const portion = weight / total
  const rarity: Rarity = portion >= 0.25 ? 'common' : portion >= 0.12 ? 'uncommon' :
    portion >= 0.05 ? 'rare' : portion >= 0.02 ? 'epic' : 'ultraRare'
  const floor = Math.max(minimum, minimums.get(speciesId) ?? 1)
  const level = floor + Math.floor(random() * (maximum - floor + 1))
  return { speciesId, rarity, level }
}
