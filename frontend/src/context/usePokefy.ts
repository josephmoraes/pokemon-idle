import { createContext, useContext, useSyncExternalStore } from 'react'
import type { Panel } from '../desktop'
import { slug } from '../data/pokefyTracks'
import type { Player } from './player'
import type { BattleSnapshot } from '../BattlePanel'

export const Context = createContext<Player | null>(null)

export function usePlayer() {
  const player = useContext(Context)
  if (!player) throw new Error('Missing PokefyProvider')
  return player
}

export function usePokefy() {
  const player = usePlayer()
  return { player, ...useSyncExternalStore(player.subscribe, player.snapshot, player.snapshot) }
}

export function musicFor(panel: Panel | undefined, area: string, battle: BattleSnapshot | null,
  mode: string | null, trainer?: string) {
  if (panel === 'pokefy') return ''
  if (panel && panel !== 'career' && panel !== 'training') return '1-pokemon-center'
  const active = battle && ['fighting', 'switching'].includes(battle.phase)
  if (panel === 'career' && (!active || mode !== 'career')) return '1-career'
  if (active && mode === 'career') {
    if (trainer === 'blue') return '1-champion'
    if (['lorelei','bruno','agatha','lance'].includes(trainer ?? '')) return '1-elite-four'
    return '1-trainer-battle'
  }
  if (battle && active) {
    if (/^(articuno|zapdos|moltres|mewtwo|mew)$/i.test(battle.enemy.name)) return '1-legendary-battle'
    if (battle.enemy.rarity === 'boss' || battle.enemy.trainer) return '1-trainer-battle'
  }
  return area ? '1-' + slug(area) : ''
}
