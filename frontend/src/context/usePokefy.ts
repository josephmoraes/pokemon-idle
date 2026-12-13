import { createContext, useContext, useSyncExternalStore } from 'react'
import type { Panel } from '../desktop'
import { kantoMusic, slug } from '../data/pokefyTracks'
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

const leaders = new Set(['brock','misty','surge','lt-surge','erika','sabrina','koga','blaine','giovanni'])

export function musicFor(panel: Panel | undefined, area: string, battle: BattleSnapshot | null,
  mode: string | null, trainer?: string) {
  if (panel === 'pokefy') return ''
  if (panel && panel !== 'career') return '1-pokemon-center'
  const active = battle && !['center', 'complete', 'walking'].includes(battle.phase)
  if (panel === 'career' && (!active || mode !== 'career')) return '1-pokemon-center'
  if (battle?.phase === 'center') return '1-pokemon-center'
  if (battle && active) {
    const opponent = slug(mode === 'career' ? trainer || battle.enemy.trainer || '' : battle.enemy.trainer || '')
    if (mode === 'career' && opponent === 'blue') return '1-champion'
    const species = slug(battle.enemy.name)
    if (species === 'mewtwo') return '1-mewtwo'
    if (['articuno','zapdos','moltres','mew'].includes(species)) return '1-legendary-battle'
    if (leaders.has(opponent)) return '1-gym-leader-battle'
    if (mode === 'career' && ['lorelei','bruno','agatha','lance'].includes(opponent)) return '1-elite-four'
    if (opponent || mode === 'career') return '1-trainer-battle'
    if (battle.enemy.rarity === 'boss') return '1-wild-pokemon-battle'
  }
  return area ? kantoMusic(area) : '1-pokemon-center'
}
