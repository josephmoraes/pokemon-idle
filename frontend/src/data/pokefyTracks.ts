declare const __POKEFY_FILES__: string[]
export const files = new Set<string>(typeof __POKEFY_FILES__ === 'undefined' ? [] : __POKEFY_FILES__)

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
  coverSrc?: string
}

export const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f']/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// Durations are replaced with actual media metadata as files are loaded.
function album(gen: Gen, game: string, titles: string[]): PokefyTrack[] {
  return titles.map((title, i) => {
    const stem = '/assets/audio/gen' + gen + '/' + slug(title)
    const audioSrc = ['.ogg', '.mp3', '.wav'].map(ext => stem + ext).find(path => files.has(path)) ?? stem + '.ogg'
    return {
      id: gen + '-' + slug(title), gen, game, region: regions[gen - 1], title,
      number: String(i + 1).padStart(2, '0'), duration: '--:--', audioSrc,
    }
  })
}

export const tracks = [
  ...album(1, 'FireRed / LeafGreen', [
    'Title Screen', 'Pallet Town', 'Route 1', 'Wild Pokémon Battle!', 'Pokémon Center',
    'Viridian Forest', 'Gym Leader Battle!', 'Trainer Battle', 'Legendary Battle',
    'Elite Four', 'Champion', 'Career', 'Viridian City', 'Pewter City', 'Mt. Moon',
    'Cerulean City', 'Vermilion City', "Diglett's Cave", 'Rock Tunnel', 'Lavender Town',
    'Pokémon Tower', 'Celadon City', 'Saffron City', 'Fuchsia City', 'Safari Zone',
    'Power Plant', 'Seafoam Islands', 'Cinnabar Island', 'Pokémon Mansion', 'Viridian Gym',
    'Victory Road', 'Indigo Plateau', 'Cerulean Cave',
    ...Array.from({ length: 24 }, (_, i) => 'Route ' + (i + 2)), 'Mewtwo',
  ]),
  ...album(2, 'HeartGold / SoulSilver', ['New Bark Town', 'Violet City', 'Goldenrod City', 'Ecruteak City']),
  ...album(3, 'Ruby / Sapphire / Emerald', ['Littleroot Town', 'Rustboro City', 'Slateport City', 'Fortree City']),
  ...album(4, 'Diamond / Pearl', ['Twinleaf Town', 'Jubilife City', 'Eterna City', 'Cynthia Battle']),
  ...album(5, 'Black / White', ['Nuvema Town', 'Castelia City', 'Driftveil City', "N\'s Castle"]),
  ...album(6, 'X / Y', ['Vaniville Town', 'Lumiose City', 'Anistar City']),
  ...album(7, 'Sun / Moon', ['Iki Town', "Hau'oli City", 'Malie City']),
  ...album(8, 'Sword / Shield', ['Postwick', 'Wedgehurst', 'Motostoke', 'Wyndon']),
]

export function filterTracks(gen: Filter, search: string) {
  const term = slug(search)
  return tracks.filter(t => (gen === 'ALL' || t.gen === gen) &&
    (!term || slug([t.title, t.game, t.region].join(' ')).includes(term)))
}

export function formatTime(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}
