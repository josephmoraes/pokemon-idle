import { useCallback, useEffect, useRef } from 'react'
import type { BattleSnapshot } from './BattlePanel'
import { desktop, type Preferences } from './desktop'

function play(audio: AudioContext, volume: number, frequencies: readonly number[]) {
  for (const [index, frequency] of frequencies.entries()) {
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    const at = audio.currentTime + index * 0.1
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(volume / 100 * 0.08, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.17)
    oscillator.connect(gain).connect(audio.destination)
    oscillator.start(at)
    oscillator.stop(at + 0.18)
  }
}

export function useDesktopFeedback(battle: BattleSnapshot | null, preferences: Preferences) {
  const cursor = useRef<{ battle: string; event: number } | null>(null)
  const audio = useRef<AudioContext | null>(null)
  const playSound = useCallback((frequencies: readonly number[]) => {
    if (!preferences.sound || preferences.volume === 0) return
    const context = audio.current ??= new AudioContext()
    void context.resume().then(() => play(context, preferences.volume, frequencies)).catch(() => {})
  }, [preferences.sound, preferences.volume])

  const playHealing = useCallback(() => {
    if (preferences.sound && preferences.volume > 0) window.dispatchEvent(new Event('pokefy:heal'))
    playSound([329.63, 440, 554.37, 659.25])
  }, [playSound, preferences.sound, preferences.volume])
  useEffect(() => {
    if (!desktop) return
    if (!battle) { cursor.current = null; return }
    const previous = cursor.current
    cursor.current = { battle: battle.id, event: battle.events.at(-1)?.id ?? 0 }
    if (!previous || previous.battle !== battle.id) return
    const fresh = battle.events.filter(event => event.id > previous.event)
    const milestones = fresh.filter(event => event.notify)
    if (preferences.notifications) {
      for (const event of milestones) void desktop.notify('Pokémon Idle', event.text).catch(() => {})
    }
    if (fresh.some(event => event.kind === 'heal')) playHealing()
    else if (fresh.some(event => event.kind === 'critical' || event.kind === 'capture' || event.notify)) {
      playSound(milestones.length > 0 ? [392, 523] : [184])
    }
  }, [battle, preferences.notifications, playSound, playHealing])
  useEffect(() => () => {
    const context = audio.current
    audio.current = null
    void context?.close().catch(() => {})
  }, [])
  return playHealing
}
