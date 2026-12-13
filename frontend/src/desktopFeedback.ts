import { useCallback, useEffect, useRef } from 'react'
import { usePlayer } from './context/usePokefy'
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
  const player = usePlayer()
  const cursor = useRef<{ battle: string; event: number; center: boolean } | null>(null)
  const audio = useRef<AudioContext | null>(null)
  const playSound = useCallback((frequencies: readonly number[]) => {
    if (player.state.muted || !preferences.sound || preferences.volume === 0) return
    const context = audio.current ??= new AudioContext()
    void context.resume().then(() => play(context, preferences.volume, frequencies)).catch(() => {})
  }, [player, preferences.sound, preferences.volume])

  const playHealing = useCallback(() => {
    if (player.state.muted) return
    if (player.playEffect('/assets/audio/gen1/healed.mp3', preferences.volume / 100)) return
    if (preferences.sound && preferences.volume > 0) player.heal()
    playSound([329.63, 440, 554.37, 659.25])
  }, [player, playSound, preferences.sound, preferences.volume])
  useEffect(() => {
    if (!desktop) return
    if (!battle) { cursor.current = null; return }
    const previous = cursor.current
    cursor.current = { battle: battle.id, center: battle.phase === 'center', event: battle.events.at(-1)?.id ?? 0 }
    if (!previous || previous.battle !== battle.id) return
    const fresh = battle.events.filter(event => event.id > previous.event)
    const milestones = fresh.filter(event => event.notify)
    if (preferences.notifications) {
      for (const event of milestones) void desktop.notify('Pokémon Idle', event.text).catch(() => {})
    }
    const recovery = battle.phase === 'center' && !previous.center
    if (recovery || fresh.some(event => event.kind === 'heal' || event.text === 'Five wins in a row. The party recovered!')) playHealing()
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
