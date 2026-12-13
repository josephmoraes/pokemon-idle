import { campaign } from '../backend/src/adventureMap'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkedPreferences, panelBounds } from '../desktop/src/preferences.cjs'
import { Player, order } from '../frontend/src/context/player'
import { musicFor } from '../frontend/src/context/usePokefy'
import { localAlbum, filterTracks, tracks, files } from '../frontend/src/data/pokefyTracks'
import type { BattleSnapshot } from '../frontend/src/BattlePanel'

describe('Pokéfy catalog and navigation', () => {
  it('resolves all campaign areas to searchable Kanto themes', () => {
    const ids = campaign.map(area => {
      const id = musicFor(undefined, area.name, null, 'adventure')
      expect(filterTracks(1, area.name).map(t => t.id)).toContain(id)
      return id
    })
    expect(new Set(ids).size).toBe(18)
    expect(filterTracks(1, 'Route 1')).toHaveLength(1)
    expect(filterTracks(1, 'Route 20')[0].title).toBe('Surfing')
    expect(filterTracks(1, 'Route 25')[0].id).toBe('1-route-3')
  })
  it('keeps album IDs distinct for same-title tracks and skips missing files', () => {
    const song = { gen: 5 as const, title: 'Title', game: 'Black / White', number: '103', seconds: 121.4 }
    const entries = ['bw-123', 'bw2-456', 'bw2-789'].map(key => ({
      ...song, audioSrc: '/assets/audio/gen5/' + key + '.mp3',
    }))
    const list = localAlbum(entries, new Set(entries.slice(0, 2).map(e => e.audioSrc)))
    expect(list.map(t => t.id)).toEqual(['5-bw-123', '5-bw2-456'])
    expect(list[0].duration).toBe('2:01')
    expect(list[1].region).toBe('UNOVA')
  })
  it('covers eight generations with unique local assets', () => {
    expect(new Set(tracks.map(t => t.gen)).size).toBe(8)
    expect(new Set(tracks.map(t => t.audioSrc)).size).toBe(tracks.length)
    expect(tracks.every(t => t.audioSrc.startsWith('/assets/audio/gen' + t.gen + '/'))).toBe(true)
    expect(filterTracks(1, 'pokemon center')).toHaveLength(1)
    expect(filterTracks('ALL', 'galar')).toEqual(filterTracks(8, ''))
    expect(filterTracks(4, 'pearl')).toContainEqual(expect.objectContaining({ title: 'Cynthia Battle' }))
    expect(filterTracks(3, 'kanto')).toEqual([])
  })
  it('preserves playlist order, wraps and shuffles without immediate repeats', () => {
    const s = new Player().state
    const list = tracks.slice(0,3)
    expect(order(list, s, -1, false)[0]).toBe(list[2])
    expect(order(list, { ...s, isShuffle: true }, 1, true)).not.toContain(list[0])
    expect(order(list, { ...s, id: list[2].id, isLoop: 'off' }, 1, true)).toEqual([])
  })
  it('uses the visible page and the current opponent without changing battle data', () => {
    const battle = { phase: 'fighting', enemy: { name: 'zapdos', rarity: 'boss' } } as BattleSnapshot
    const theme = (area: string) => musicFor(undefined, area, battle, 'adventure')
    expect(theme('Route 1')).toBe('1-legendary-battle')
    expect(musicFor('career', '', battle, 'career', 'blue')).toBe('1-champion')
    battle.enemy.name = 'dragonite'
    expect(musicFor('career', '', battle, 'career', 'lance')).toBe('1-elite-four')
    expect(musicFor('storage', '', battle, 'adventure')).toBe('1-pokemon-center')
    expect(musicFor('pokefy', '', battle, 'adventure')).toBe('')
    battle.enemy.name = 'raticate'
    expect(theme('Route 1')).toBe('1-wild-pokemon-battle')
    battle.enemy.trainer = 'Rival'
    expect(theme('Route 1')).toBe('1-trainer-battle')
    battle.enemy.trainer = 'Lt. Surge'
    expect(theme('Route 1')).toBe('1-gym-leader-battle')
    expect(musicFor('career', '', battle, 'career', 'brock')).toBe('1-gym-leader-battle')
    battle.enemy.name = 'mewtwo'
    expect(musicFor('career', '', battle, 'career', 'giovanni')).toBe('1-mewtwo')
    delete battle.enemy.trainer
    battle.enemy.name = 'raticate'
    battle.enemy.rarity = 'common'
    expect(theme('Route 1')).toBe('1-route-1')
  })
  it('opens upward, keeps the bottom edge and clamps on small displays', () => {
    const old = { x: 100, y: 800, width: 650, height: 220 }
    const display = { x: 0, y: 0, width: 1920, height: 1040 }
    const panel = panelBounds(old, display, 'compact')
    expect(panel.y + panel.height).toBe(1020)
    expect(panel.y).toBeLessThan(old.y)
    expect(panelBounds(old, { x: -800, y: 0, width: 800, height: 600 }, 'extended'))
      .toEqual({ x: -800, y: 0, width: 800, height: 600 })
  })
  it('preserves player preferences independently of the changing local port', () => {
    const pokefy = { id: '1-route-1', volume: .3, isLoop: 'track', isShuffle: true, muted: false, pinned: true }
    expect(checkedPreferences({ pokefy }).pokefy).toEqual(pokefy)
    expect(checkedPreferences({ pokefy: { ...pokefy, id: '../bad' } }).pokefy).toBeUndefined()
  })
})

const installed = [...files]
const media: AudioStub[] = []
const ramps: number[][] = []
class AudioStub {
  paused = true
  currentTime = 0
  duration = 35
  src = ''
  onloadedmetadata?: () => void
  onplaying?: () => void
  onended?: () => void
  ontimeupdate?: () => void
  constructor() { media.push(this) }
  async play() { this.onloadedmetadata?.(); this.paused = false; this.onplaying?.() }
  pause() { this.paused = true }
  removeAttribute() {}
  load() {}
  end() { this.paused = true; this.onended?.() }
}
class Mixer {
  currentTime = 0
  createGain() {
    return { context: this, connect: (v: unknown) => v, disconnect() {},
      gain: { cancelAndHoldAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime(...args: number[]) { ramps.push(args) } } }
  }
  createMediaElementSource() { return this.createGain() }
  resume() {}
  close() {}
}
describe('Pokéfy transport with simulated media', () => {
  let player: Player
  beforeEach(() => {
    tracks.forEach(t => files.add(t.audioSrc))
    media.length = ramps.length = 0
    vi.stubGlobal('Audio', AudioStub)
    vi.stubGlobal('AudioContext', Mixer)
    vi.stubGlobal('window', globalThis)
    vi.useFakeTimers()
    player = new Player()
  })
  afterEach(() => {
    files.clear()
    installed.forEach(path => files.add(path))
    player.dispose()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })
  it('keeps position across shared routes and resumes after a boss', () => {
    player.restore(undefined, () => {})
    const enter = (name: string) => player.follow(musicFor(undefined, name, null, 'adventure'), true)
    enter('Route 1')
    player.seek(12)
    enter('Route 2')
    expect(media).toHaveLength(1)
    expect(media[0].currentTime).toBe(12)
    player.follow('1-wild-pokemon-battle')
    enter('Route 2')
    expect(media[2].currentTime).toBe(12)
  })
  it('queues different effects without interrupting playback', () => {
    files.add('/heal')
    files.add('/evolve')
    player.playEffect('/heal', .5)
    player.playEffect('/evolve', .5)
    expect(media).toHaveLength(1)
    media[0].end()
    expect(media[1].src).toBe('/evolve')
  })
  it('restores a pinned track and ignores scenery until unpinned', () => {
    player.restore({ ...player.state, pinned: true, id: tracks[2].id }, () => {})
    player.follow('1-pokemon-center')
    expect(player.state.currentTrack).toBe(tracks[2])
    player.set({ pinned: false })
    expect(player.state.id).toBe('1-pokemon-center')
  })
  it('ducks the music for the full effect, ignores duplicates and respects mute', () => {
    player.start([tracks[1]])
    player.set({ pinned: true })
    const src = '/assets/audio/gen1/healed.mp3'
    files.add(src)
    expect(player.playEffect(src, .45)).toBe(true)
    expect(player.playEffect(src, .45)).toBe(true)
    expect(media.length).toBe(2)
    expect(ramps.at(-1)).toEqual([.2, .15])
    vi.advanceTimersByTime(5000)
    expect(ramps.at(-1)).toEqual([.2, .15])
    media[1].end()
    expect(ramps.at(-1)).toEqual([1, 1])
    expect(player.state.currentTrack).toBe(tracks[1])
    player.set({ muted: true })
    expect(player.playEffect(src, .45)).toBe(false)
  })
  it('keeps playback when the requested area has no local audio', () => {
    player.start([tracks[1]])
    files.delete(tracks[2].audioSrc)
    player.follow(tracks[2].id)
    expect(media.length).toBe(1)
    expect(player.state.isPlaying).toBe(true)
  })
  it('starts events without needing Play and respects a manual pause', () => {
    player.restore(undefined, () => {})
    player.follow('1-wild-pokemon-battle')
    expect(player.state.currentTrack.id).toBe('1-wild-pokemon-battle')
    player.toggle()
    player.follow('1-mewtwo')
    expect(player.state.isPlaying).toBe(false)
    expect(media.length).toBe(1)
  })
  it('fades an automatic boss theme out on a missing route', () => {
    player.restore(undefined, () => {})
    files.delete(tracks[2].audioSrc)
    player.follow('1-trainer-battle')
    player.follow('1-route-1')
    expect(player.state.isPlaying).toBe(false)
    expect(ramps.at(-1)).toEqual([0, 2])
    vi.advanceTimersByTime(2100)
    expect(media[0].paused).toBe(true)
  })
  it('returns to a manual playlist after an event on a missing route', () => {
    player.start([tracks[1]])
    files.delete(tracks[2].audioSrc)
    player.follow('1-pokemon-center')
    player.follow('1-route-1')
    expect(player.state.currentTrack).toBe(tracks[1])
  })
  it('uses the filtered queue, then repeats a single track', () => {
    player.patch({ activeGenFilter: 8 })
    player.start(filterTracks(8, ''))
    media[0].end()
    expect(player.state.currentTrack.title).toBe('Wedgehurst')
    player.set({ isLoop: 'track' })
    media[1].end()
    expect(player.state.currentTrack.title).toBe('Wedgehurst')
    expect(player.state.isPlaying).toBe(true)
  })
  it('keeps the previous voice until the incoming track plays and the two-second fade finishes', () => {
    player.start([tracks[1]])
    player.seek(12)
    player.set({ pinned: true })
    player.follow('1-route-1')
    expect(media.length).toBe(1)
    player.set({ pinned: false })
    expect(media[0].paused).toBe(false)
    expect(ramps).toContainEqual([0,2])
    expect(ramps).toContainEqual([1,2])
    vi.advanceTimersByTime(2100)
    expect(media[0].paused).toBe(true)
    player.heal()
    expect(ramps).toContainEqual([.2,.09])
    player.set({ muted: true })
    expect(ramps).toContainEqual([0,.08])
    expect(player.state.isPlaying).toBe(true)
  })
  it('does not skip an extra song on the outgoing ended event', () => {
    player.start([tracks[0]])
    media[0].currentTime = 34
    media[0].ontimeupdate?.()
    media[0].end()
    expect(player.state.currentTrack).toBe(tracks[1])
    expect(media.length).toBe(2)
  })
  it('keeps the current song on a missing file', async () => {
    player.start([tracks[2]])
    vi.spyOn(AudioStub.prototype,'play').mockRejectedValueOnce(new Error('missing'))
    player.start([tracks[4]])
    await Promise.resolve()
    expect(player.state.warning).toContain('Missing')
    expect(player.state.currentTrack).toBe(tracks[2])
    expect(media[0].paused).toBe(false)
    vi.restoreAllMocks()
  })
  it('can stop at the end of a filtered queue', () => {
    player.set({ isLoop: 'off' })
    player.patch({ activeGenFilter: 2 })
    player.start([filterTracks(2, '').at(-1)!])
    media[0].end()
    expect(player.state.isPlaying).toBe(false)
  })
})

it('renders all Pokéfy tabs and controls with no installed sound files', async () => {
  const { createElement } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { Context } = await import('../frontend/src/context/usePokefy')
  const { PokefyView } = await import('../frontend/src/components/Pokefy/PokefyView')
  const player = new Player()
  const render = () => renderToStaticMarkup(createElement(Context.Provider, { value: player }, createElement(PokefyView)))
  const html = render()
  expect(html).toContain('NOW PLAYING')
  expect(html).toContain('GEN 8')
  expect(html).toContain('Search tracks...')
  expect(html).toContain('SOUNDTRACKS (ALL GENERATIONS)')
  player.patch({ activeGenFilter: 2, searchQuery: 'goldenrod city' })
  expect(render()).toContain('Goldenrod City')
  expect(render()).not.toContain('Cynthia Battle')
})
