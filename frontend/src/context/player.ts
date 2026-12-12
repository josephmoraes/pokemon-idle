import { files, filterTracks, tracks, type Filter, type PokefyTrack } from '../data/pokefyTracks'

export type MusicSettings = {
  id: string
  volume: number
  isShuffle: boolean
  isLoop: 'off' | 'track' | 'playlist'
  muted: boolean
  pinned: boolean
}
type Voice = { audio: HTMLAudioElement; gain: GainNode; track: PokefyTrack }
const defaults: MusicSettings = { id: tracks[0].id, volume: .6, isShuffle: false, isLoop: 'playlist', muted: false, pinned: false }

export function order(list: PokefyTrack[], settings: MusicSettings, direction: number, automatic: boolean) {
  const index = list.findIndex(t => t.id === settings.id)
  if (settings.isShuffle && list.length > 1) {
    const pool = list.filter(t => t.id !== settings.id)
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    return pool
  }
  const sequence = direction > 0 ? list : [...list].reverse()
  if (index < 0) return sequence
  const pivot = sequence.findIndex(t => t.id === settings.id) + 1
  return sequence.slice(pivot).concat(automatic && settings.isLoop === 'off' ? [] : sequence.slice(0, pivot))
}

export class Player {
  state = {
    ...defaults, currentTrack: tracks[0], currentTime: 0, duration: 0, isPlaying: false,
    searchQuery: '', activeGenFilter: 'ALL' as Filter, warning: '', durations: {} as Record<string, number>,
  }
  private listeners = new Set<() => void>()
  private context?: AudioContext
  private master?: GainNode
  private duck?: GainNode
  private current?: Voice
  private pending?: HTMLAudioElement
  private retiring = new Map<Voice, number>()
  private positions = new Map<string, number>()
  private started = false
  private scenery = ''
  private automatic = false
  private advancing = false
  private attempted = false
  private save?: (value: MusicSettings) => void

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  snapshot = () => this.state
  patch(change: Partial<typeof this.state>) {
    this.state = { ...this.state, ...change }
    this.listeners.forEach(fn => fn())
  }
  restore(settings: MusicSettings | undefined, save: (v: MusicSettings) => void) {
    this.save = save
    const track = tracks.find(t => t.id === settings?.id)
    if (!this.started && track && settings && Number.isFinite(settings.volume)) {
      const { volume, muted, isLoop, isShuffle, pinned } = settings
      this.patch({ currentTrack: track, id: track.id, volume: Math.max(0, Math.min(1, volume)), muted, isLoop, isShuffle, pinned })
    }
  }
  set(change: Partial<MusicSettings>) {
    this.patch(change)
    const { id, volume, muted, isLoop, isShuffle, pinned } = this.state
    this.save?.({ id, volume, muted, isLoop, isShuffle, pinned })
    if (this.master) this.ramp(this.master, muted ? 0 : volume, .08)
    if (change.pinned && this.pending) this.cancel()
    if (pinned) this.automatic = false
    if (change.pinned === false && this.scenery) this.follow(this.scenery, true)
  }
  private ramp(node: GainNode, value: number, seconds: number) {
    const now = node.context.currentTime
    node.gain.cancelAndHoldAtTime(now)
    node.gain.linearRampToValueAtTime(value, now + seconds)
  }
  heal = () => {
    if (!this.duck) return
    const now = this.duck.context.currentTime
    this.ramp(this.duck, .2, .09)
    this.duck.gain.setValueAtTime(.2, now + .5)
    this.duck.gain.linearRampToValueAtTime(1, now + 1.5)
  }
  private connect(audio: HTMLAudioElement) {
    const ctx = this.context ??= new AudioContext()
    if (!this.master) {
      this.master = ctx.createGain()
      this.master.gain.value = this.state.muted ? 0 : this.state.volume
      this.duck = ctx.createGain()
      this.duck.connect(this.master).connect(ctx.destination)
    }
    const gain = ctx.createGain()
    gain.gain.value = 0
    ctx.createMediaElementSource(audio).connect(gain).connect(this.duck!)
    return gain
  }
  private release(voice: Voice) {
    clearTimeout(this.retiring.get(voice))
    this.retiring.delete(voice)
    voice.audio.pause()
    voice.audio.removeAttribute('src')
    voice.audio.load()
    voice.gain.disconnect()
  }
  private cancel() {
    const pending = this.pending
    this.pending = undefined
    if (pending) {
      pending.pause()
      pending.removeAttribute('src')
      pending.load()
    }
    this.advancing = false
    this.attempted = false
  }
  dispose() {
    this.cancel()
    for (const voice of this.retiring.keys()) this.release(voice)
    if (this.current) this.release(this.current)
    this.current = undefined
    void this.context?.close()
    this.context = this.master = this.duck = undefined
  }

  follow(id: string, force = false) {
    if (!id) return
    if (!force && id === this.scenery) return
    this.scenery = id
    if (!this.started || this.state.pinned || !this.state.isPlaying) return
    const track = tracks.find(t => t.id === id)
    if (track) this.start([track], true)
  }
  toggle() {
    this.cancel()
    if (!this.current) {
      const selected = filterTracks(this.state.activeGenFilter, this.state.searchQuery)
      if (selected.includes(this.state.currentTrack) && files.has(this.state.currentTrack.audioSrc)) return this.start([this.state.currentTrack])
      if (!selected.length) return this.patch({ warning: 'No matching tracks.' })
      if (!files.size) return this.patch({ warning: 'No local audio installed.' })
      return this.start(selected)
    }
    const voice = this.current
    if (!voice.audio.paused) {
      voice.audio.pause()
      for (const old of this.retiring.keys()) this.release(old)
      this.patch({ isPlaying: false })
    } else {
      void this.context?.resume()
      void voice.audio.play().catch(() => {
        if (this.current === voice) this.patch({ warning: 'Playback unavailable.', isPlaying: false })
      })
    }
  }
  seek(time: number) {
    if (!this.current || !this.state.duration) return
    this.attempted = false
    this.current.audio.currentTime = Math.max(0, Math.min(time, this.state.duration))
    this.patch({ currentTime: this.current.audio.currentTime })
  }
  step(direction: number, automatic = false) {
    const s = this.state
    const queue = order(filterTracks(s.activeGenFilter, s.searchQuery), s, direction, automatic)
    if (queue.length) this.start(queue)
    else if (!automatic) this.patch({ warning: 'No matching tracks.' })
  }
  start(queue: PokefyTrack[], dynamic = false, early = false) {
    if (!queue.length) return
    this.started = true
    this.cancel()
    this.patch({ warning: '' })
    const choices = queue.length > 1 ? queue.filter(t => files.has(t.audioSrc)) : [...queue]
    // Keep the active voice alive until a replacement actually starts.
    const tryNext = () => {
      const track = choices.shift()
      if (!track) {
        this.pending = undefined
        this.patch({ warning: queue.length > 1 ? 'No playable files in this selection.' :
          'Missing or unreadable: ' + queue[0].audioSrc.split('/').pop() })
        return
      }
      if (this.current?.track === track) {
        this.automatic = dynamic
        if (!dynamic && (this.advancing || early) && !this.current.audio.ended) return
        if (!dynamic) this.seek(0)
        if (this.current.audio.paused) this.toggle()
        return
      }
      const audio = new Audio()
      this.pending = audio
      const gain = this.connect(audio)
      const voice = { audio, gain, track }
      const failed = () => {
        if (this.pending === audio) {
          this.pending = undefined
          this.release(voice)
          tryNext()
        } else if (this.current === voice) {
          this.current = undefined
          this.release(voice)
          this.patch({ isPlaying: false, warning: 'Playback interrupted. Check the audio file.' })
        }
      }
      audio.onerror = failed
      audio.onloadedmetadata = () => {
        if (this.pending !== audio || !Number.isFinite(audio.duration)) return
        const position = this.positions.get(track.id) ?? 0
        if (dynamic && position < audio.duration - 2) audio.currentTime = position
      }
      audio.onplaying = () => {
        if (this.current === voice) { this.patch({ isPlaying: true }); return }
        if (this.pending !== audio) return
        this.pending = undefined
        const old = this.current
        this.current = voice
        this.advancing = false
        this.attempted = false
        this.automatic = dynamic
        if (old) {
          this.positions.set(old.track.id, old.audio.currentTime)
          this.ramp(old.gain, 0, 2)
          this.retiring.set(old, window.setTimeout(() => this.release(old), 2100))
        }
        this.ramp(gain, 1, old ? 2 : .15)
        const duration = Number.isFinite(audio.duration) ? audio.duration : 0
        this.patch({ currentTrack: track, isPlaying: true, currentTime: audio.currentTime, duration,
          durations: { ...this.state.durations, [track.id]: duration }, warning: '' })
        this.set({ id: track.id })
      }
      audio.ontimeupdate = () => {
        if (this.current !== voice) return
        this.patch({ currentTime: audio.currentTime })
        if (!this.attempted && !this.advancing && !this.pending && !audio.paused && !this.automatic &&
            this.state.isLoop !== 'track' && audio.duration > 4 && audio.duration - audio.currentTime <= 2) {
          const queue = order(filterTracks(this.state.activeGenFilter, this.state.searchQuery), this.state, 1, true)
          if (queue.length && queue[0] !== track) {
            this.start(queue, false, true)
            this.advancing = true
          }
          this.attempted = true
        }
      }
      audio.onended = () => {
        if (this.current !== voice) return
        this.patch({ isPlaying: false })
        if (this.pending) return
        if (this.automatic || this.state.isLoop === 'track') {
          this.seek(0)
          this.toggle()
        } else if (!this.advancing || (this.state.isLoop === 'playlist' && !this.state.warning)) this.step(1, true)
        this.advancing = false
      }
      audio.src = track.audioSrc
      void this.context?.resume()
      void audio.play().catch(failed)
    }
    tryNext()
  }
}
