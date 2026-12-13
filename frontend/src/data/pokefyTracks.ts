declare const __POKEFY_FILES__: string[]
declare global { interface Window { pokefyFiles?: string[] } }
const bundled = typeof __POKEFY_FILES__ === 'undefined' ? [] : __POKEFY_FILES__
export const files = new Set<string>(typeof window === 'undefined' ? bundled : window.pokefyFiles ?? bundled)

export const regions = ['KANTO','JOHTO','HOENN','SINNOH','UNOVA','KALOS','ALOLA','GALAR'] as const
export type Gen = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
export type Filter = Gen | 'ALL'
export interface PokefyTrack {
  id: string
  number: string
  title: string
  gen: Gen
  region: typeof regions[number]
  game: string
  duration: string
  audioSrc: string
  aliases?: string[]
  areas?: string[]
  coverSrc?: string
}

export const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f']/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// One recording per theme. Shared areas resolve to the same playback ID.
const routes = (...numbers: number[]) => numbers.map(n => 'Route ' + n)
const kantoThemes: Record<string, { title?: string; areas: string[] }> = {
  'Route 1': { title: 'Road to Viridian City', areas: routes(1, 2) },
  'Route 3': { title: 'Road to Cerulean City', areas: routes(3, 4, 5, 6, 7, 8, 9, 10, 16, 17, 18, 22, 24, 25) },
  'Route 11': { title: 'Road to Fuchsia City', areas: routes(11, 12, 13, 14, 15) },
  Surfing: { areas: routes(19, 20, 21) },
  'The Last Road': { areas: ['Route 23', 'Indigo Plateau'] },
  'Pewter City': { areas: ['Viridian City', 'Pewter City', 'Saffron City'] },
  'Fuchsia City': { areas: ['Cerulean City', 'Fuchsia City'] },
  'Viridian Forest': { areas: ['Viridian Forest', "Diglett's Cave", 'Seafoam Islands'] },
  'Mt. Moon': { areas: ['Mt. Moon', 'Rock Tunnel', 'Victory Road'] },
  'Pokémon Mansion': { areas: ['Pokémon Mansion', 'Power Plant'] },
  'Pokémon Gym': { areas: ['Viridian Gym'] },
  Evolution: { areas: ['Safari Zone'] },
  'Team Rocket Hideout': { areas: ['Cerulean Cave'] },
}
const areaThemes = new Map(Object.entries(kantoThemes).flatMap(([key, theme]) =>
  theme.areas.map(area => [slug(area), '1-' + slug(key)] as const)))

export function kantoMusic(area: string) {
  const key = slug(area)
  return areaThemes.get(key) ?? '1-' + key
}

// Durations are replaced with actual media metadata as files are loaded.
function album(gen: Gen, game: string, titles: string[]): PokefyTrack[] {
  return titles.map((title, i) => {
    const theme = gen === 1 ? kantoThemes[title] : undefined
    const stem = '/assets/audio/gen' + gen + '/' + slug(title)
    const audioSrc = ['.ogg', '.mp3', '.wav'].map(ext => stem + ext).find(path => files.has(path)) ?? stem + '.ogg'
    return {
      id: gen + '-' + slug(title), gen, game, region: regions[gen - 1], title: theme?.title ?? title, areas: theme?.areas,
      number: String(i + 1).padStart(2, '0'), duration: '--:--', audioSrc,
    }
  })
}

type AlbumEntry = Pick<PokefyTrack, 'audioSrc' | 'title' | 'number' | 'game' | 'gen' | 'aliases'> & { seconds: number }
declare const __POKEFY_ALBUMS__: AlbumEntry[]
const albums = typeof __POKEFY_ALBUMS__ === 'undefined' ? [] : __POKEFY_ALBUMS__

export function localAlbum(entries: AlbumEntry[], available: Set<string>): PokefyTrack[] {
  return entries.filter(t => available.has(t.audioSrc)).map(({ seconds, ...t }) => ({
    ...t, id: t.gen + '-' + t.audioSrc.split('/').pop()!.replace(/\.mp3$/, ''),
    region: regions[t.gen - 1], duration: formatTime(seconds),
  }))
}

const imported = localAlbum(albums, files)
const catalog = [
  ...album(1, 'FireRed / LeafGreen', [
    'Title Screen', 'Pallet Town', 'Route 1', 'Wild Pokémon Battle!', 'Pokémon Center',
    'Viridian Forest', 'Gym Leader Battle!', 'Trainer Battle', 'Legendary Battle',
    'Elite Four', 'Champion', 'Career', 'Pewter City', 'Mt. Moon',
    'Vermilion City', 'Lavender Town', 'Pokémon Tower', 'Celadon City', 'Fuchsia City',
    'Cinnabar Island', 'Pokémon Mansion', 'Route 3', 'Route 11', 'Surfing', 'The Last Road',
    'Pokémon Gym', 'Evolution', 'Team Rocket Hideout', 'Mewtwo',
  ]),
  ...album(2, 'HeartGold / SoulSilver', ['New Bark Town', 'Violet City', 'Goldenrod City', 'Ecruteak City']),
  ...album(3, 'Ruby / Sapphire / Emerald', ['Littleroot Town', 'Rustboro City', 'Slateport City', 'Fortree City']),
  ...album(4, 'Diamond / Pearl', ['Twinleaf Town', 'Jubilife City', 'Eterna City', 'Cynthia Battle']),
  ...album(5, 'Black / White', ['Nuvema Town', 'Castelia City', 'Driftveil City', "N\'s Castle"]),
  ...album(6, 'X / Y', ['Vaniville Town', 'Lumiose City', 'Anistar City']),
  ...album(7, 'Sun / Moon', ['Iki Town', "Hau'oli City", 'Malie City']),
  ...album(8, 'Sword / Shield', ['Postwick', 'Wedgehurst', 'Motostoke', 'Wyndon']),
]

export const tracks = [...catalog.filter(t => t.gen === 1 || !imported.some(i => i.gen === t.gen)), ...imported]
  .sort((a, b) => a.gen - b.gen)

const searchKeys = new Map(tracks.map(t => [t, slug([t.title, t.game, t.region, ...(t.areas ?? []), ...(t.aliases ?? [])].join(' '))]))

export function filterTracks(gen: Filter, search: string) {
  const term = slug(search)
  return tracks.filter(t => (gen === 'ALL' || t.gen === gen) &&
    (!term || (t.gen === 1 && /^route-\d+$/.test(term)
      ? t.areas?.some(area => slug(area) === term)
      : searchKeys.get(t)?.includes(term))))
}

export function formatTime(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}
