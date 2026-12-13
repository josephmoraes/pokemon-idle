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
const firstTrack = tracks.find(t => files.has(t.audioSrc)) ?? tracks[0]
const defaults: MusicSettings = { id: firstTrack.id, volume: .6, isShuffle: false, isLoop: 'playlist', muted: false, pinned: false }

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
    ...defaults, currentTrack: firstTrack, currentTime: 0, duration: 0, isPlaying: false,
    searchQuery: '', activeGenFilter: 'ALL' as Filter, warning: '', durations: {} as Record<string, number>,
  }
  private listeners = new Set<() => void>()
  private context?: AudioContext
  private master?: GainNode
  private duck?: GainNode
  private nextEffect?: { path: string; volume: number }
  private effect?: HTMLAudioElement
  private current?: Voice
  private pending?: HTMLAudioElement
  private retiring = new Map<Voice, number>()
  private positions = new Map<string, number>()
  private started = false
  private pausedByUser = false
  private beforeEvent?: PokefyTrack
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
    const track = tracks.find(t => t.id === settings?.id && files.has(t.audioSrc)) ?? firstTrack
    if (!this.started && track && settings && Number.isFinite(settings.volume)) {
      const { volume, muted, isLoop, isShuffle, pinned } = settings
      this.patch({ currentTrack: track, id: track.id, volume: Math.max(0, Math.min(1, volume)), muted, isLoop, isShuffle, pinned })
    }
    if (!this.started && this.state.pinned && files.has(track.audioSrc)) this.start([track])
    else if (!this.started && this.scenery) this.follow(this.scenery, true)
  }
  set(change: Partial<MusicSettings>) {
    this.patch(change)
    const { id, volume, muted, isLoop, isShuffle, pinned } = this.state
    this.save?.({ id, volume, muted, isLoop, isShuffle, pinned })
    if (this.effect) this.effect.muted = muted
    if (this.master) this.ramp(this.master, muted ? 0 : volume, .08)
    if (change.pinned && this.pending) this.cancel()
    if (pinned) { this.automatic = false; this.beforeEvent = undefined }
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
  playEffect(path: string, volume: number) {
    if (this.state.muted || volume <= 0 || !files.has(path)) return false
    if (this.effect) {
      if (!this.effect.src.endsWith(path)) this.nextEffect = { path, volume }
      return true
    }
    const sound = new Audio()
    this.effect = sound
    sound.volume = Math.max(0, Math.min(1, volume))
    const finish = () => {
      if (sound !== this.effect) return
      this.effect = undefined
      const next = this.nextEffect
      this.nextEffect = undefined
      if (next && this.playEffect(next.path, next.volume)) return
      if (this.duck) this.ramp(this.duck, 1, 1)
    }
    sound.onplaying = () => {
      if (this.effect === sound && this.duck) this.ramp(this.duck, .2, .15)
    }
    sound.onended = sound.onerror = finish
    sound.src = path
    void sound.play().catch(finish)
    return true
  }
  private connect(audio: HTMLAudioElement) {
    const ctx = this.context ??= new AudioContext()
    if (!this.master) {
      this.master = ctx.createGain()
      this.master.gain.value = this.state.muted ? 0 : this.state.volume
      this.duck = ctx.createGain()
      if (this.effect) this.duck.gain.value = .2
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
    this.nextEffect = undefined
    this.effect?.pause()
    this.effect = undefined
    this.cancel()
    for (const voice of this.retiring.keys()) this.release(voice)
    if (this.current) this.release(this.current)
    this.current = undefined
    void this.context?.close()
    this.context = this.master = this.duck = undefined
  }

  follow(id: string, force = false) {
    if (!id) { this.scenery = ''; return }
    if (!force && id === this.scenery) return
    this.scenery = id
    if (this.pausedByUser || this.state.pinned || (!this.started && !this.save)) return
    const available = (key: string) => tracks.find(t => t.id === key && files.has(t.audioSrc))
    const track = available(id) ?? (id === '1-elite-four' ? available('1-trainer-battle') : undefined)
    if (track) {
      if (!this.automatic && this.current && this.current.track !== track) this.beforeEvent = this.current.track
      this.start([track], true)
      return
    }
    // Locations without their own music must not loop the last boss theme.
    this.cancel()
    if (!this.automatic || !this.current) return
    if (this.beforeEvent) {
      const previous = this.beforeEvent
      this.beforeEvent = undefined
      this.start([previous], false, false, true)
      return
    }
    const old = this.current
    this.current = undefined
    this.automatic = false
    this.positions.set(old.track.id, old.audio.currentTime)
    this.ramp(old.gain, 0, 2)
    this.retiring.set(old, window.setTimeout(() => this.release(old), 2100))
    this.patch({ isPlaying: false, currentTime: 0 })
  }
  toggle() {
    this.cancel()
    if (!this.current) {
      const selected = filterTracks(this.state.activeGenFilter, this.state.searchQuery)
      if (selected.includes(this.state.currentTrack) && files.has(this.state.currentTrack.audioSrc)) return this.start([this.state.currentTrack])
      if (!selected.length) return this.patch({ warning: 'No matching tracks.' })
      if (!selected.some(t => files.has(t.audioSrc))) return this.patch({ warning: 'No local audio installed.' })
      return this.start(selected)
    }
    const voice = this.current
    if (!voice.audio.paused) {
      this.pausedByUser = true
      voice.audio.pause()
      for (const old of this.retiring.keys()) this.release(old)
      this.patch({ isPlaying: false })
    } else {
      this.pausedByUser = false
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
    const queue = order(filterTracks(s.activeGenFilter, s.searchQuery).filter(t => files.has(t.audioSrc)), s, direction, automatic)
    if (queue.length) this.start(queue)
    else if (!automatic) this.patch({ warning: 'No matching tracks.' })
  }
  start(queue: PokefyTrack[], dynamic = false, early = false, resume = false) {
    if (!queue.length) return
    this.pausedByUser = false
    if (!dynamic) this.beforeEvent = undefined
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
        if ((dynamic || resume) && position < audio.duration - 2) audio.currentTime = position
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
          const queue = order(filterTracks(this.state.activeGenFilter, this.state.searchQuery).filter(t => files.has(t.audioSrc)), this.state, 1, true)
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
