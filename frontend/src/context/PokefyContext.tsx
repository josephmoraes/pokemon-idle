import { files, tracks } from '../data/pokefyTracks'
import { useEffect, useState, type ReactNode } from 'react'
import { desktop } from '../desktop'
import { Context } from './usePokefy'
import { Player } from './player'

const storageKey = 'pokefy.v1'

export function PokefyProvider({ children }: { children: ReactNode }) {
  const [player] = useState(() => new Player())
  useEffect(() => {
    let live = true
    if (desktop) {
      const bridge = desktop
      void bridge.getPreferences().then(p => {
        if (live) player.restore(p?.pokefy, pokefy => {
          void bridge.setPreferences({ pokefy }).catch(() => player.patch({ warning: 'Settings could not be saved.' }))
        })
      }).catch(() => player.patch({ warning: 'Settings unavailable.' }))
    } else {
      let saved
      try { saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null') } catch { /* optional */ }
      player.restore(saved, value => {
        try { localStorage.setItem(storageKey, JSON.stringify(value)) } catch { /* private mode */ }
      })
    }
    const metadata = tracks.filter(t => files.has(t.audioSrc)).map(track => {
      const probe = new Audio()
      probe.preload = 'metadata'
      probe.onloadedmetadata = () => {
        if (live && Number.isFinite(probe.duration)) {
          player.patch({ durations: { ...player.state.durations, [track.id]: probe.duration } })
        }
      }
      probe.src = track.audioSrc
      return probe
    })
    window.addEventListener('pokefy:heal', player.heal)
    return () => {
      live = false
      for (const probe of metadata) {
        probe.onloadedmetadata = null
        probe.removeAttribute('src')
        probe.load()
      }
      window.removeEventListener('pokefy:heal', player.heal)
      player.dispose()
    }
  }, [player])
  return <Context.Provider value={player}>{children}</Context.Provider>
}
