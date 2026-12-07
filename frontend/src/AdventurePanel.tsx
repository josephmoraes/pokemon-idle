import { BattlePanel, type BattleSnapshot } from './BattlePanel'
import { MartPurchase } from './MartScene'
import { KantoMap } from './KantoMap'

const rarityLabels = {
  common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', ultraRare: 'Ultra Rare', boss: 'Boss',
}
type Rarity = keyof typeof rarityLabels
type Ball = 'poke' | 'great' | 'ultra'
type CaptureMode = 'all' | 'new' | 'disabled'

export type AdventureState = {
  area: { id: string; name: string; biome: string; levels: [number, number]; bossLevel: number; bossTrainer: string | null }
  areas: { id: string; name: string; unlocked: boolean }[]
  progress: { wins: number; losses: number; cycle: number; bossWins: number; bossReady: boolean }
  money: number
  captureMode: CaptureMode
  captureBalls: Record<Rarity, Ball | 'any'>
  stock: { id: Ball; name: string; price: number; quantity: number }[]
  pending: 'boss' | 'center' | { area: string } | null
  unlocked: { id: string; name: string } | null
}

export type Send = (path: string, body?: object, method?: 'POST' | 'PUT') => Promise<boolean>

type AdventureProps = { adventure: AdventureState; busy: boolean; send: Send }
type FieldProps = AdventureProps & { battle: BattleSnapshot | null; occupied: boolean }

export function AdventureMap({ adventure, busy, occupied, send }: AdventureProps & { occupied: boolean }) {
  return <KantoMap adventure={adventure} busy={busy} occupied={occupied} send={send} />
}

export function AdventureBoss({ adventure, battle, busy, occupied, send }: FieldProps) {
  return (
    <button type="button" className="boss-button" onClick={() => send('adventure/boss')}
      disabled={busy || occupied || !adventure.progress.bossReady || !!adventure.pending ||
        battle?.enemy.rarity === 'boss' && battle.phase !== 'center'}>
      {adventure.pending === 'boss' ? 'Boss Room queued' : 'Enter Boss Room'}
    </button>
  )
}

export function AreaUnlock({ adventure, busy, occupied, send }: AdventureProps & { occupied: boolean }) {
  const unlocked = adventure.unlocked
  if (!unlocked) return null
  return (
    <div className="unlock-notice" role="status">
      <strong>{unlocked.name} unlocked!</strong>
      <div className="battle-actions">
        <button type="button" disabled={busy || !!adventure.pending || occupied}
          onClick={() => send('adventure/travel', { area: unlocked.id })}>Continue Adventure</button>
        <button type="button" disabled={busy} onClick={() => send('adventure/stay')}>Stay &amp; Farm</button>
      </div>
    </div>
  )
}

export function Inventory({ adventure }: { adventure: AdventureState }) {
  return (
    <ul className="ball-stock" aria-label="Ball stock">
      {adventure.stock.map(item => <li key={item.id}>
        <span className="ball-icon" data-ball={item.id} aria-hidden="true" /> {item.name} · {item.quantity} in stock
      </li>)}
    </ul>
  )
}

export function CaptureSettings({ adventure, busy, send }: AdventureProps) {
  return (
    <>
      <label>Capture mode
        <select value={adventure.captureMode} disabled={busy}
          onChange={event => send('adventure/capture', {
            mode: event.target.value, choices: adventure.captureBalls,
          }, 'PUT')}>
          <option value="all">All Pokémon</option>
          <option value="new">New Species Only</option>
          <option value="disabled">Disabled</option>
        </select>
      </label>
      <div className="capture-grid">
        {(Object.keys(rarityLabels) as Rarity[]).map(rarity => (
          <label key={rarity}>{rarityLabels[rarity]}
            <select disabled={busy || adventure.captureMode === 'disabled'} value={adventure.captureBalls[rarity]}
              onChange={event => send('adventure/capture', {
                mode: adventure.captureMode, choices: { ...adventure.captureBalls, [rarity]: event.target.value },
              }, 'PUT')}>
              <option value="any">Any</option>
              {adventure.stock.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        ))}
      </div>
      <small>Any uses the first available Ball in this order: Poké Ball, Great Ball, Ultra Ball.</small>
    </>
  )
}

export function AdventurePanel(props: FieldProps) {
  const { adventure, battle, busy, occupied, send } = props
  const { area, money, pending } = adventure
  return (
    <section className="panel adventure-panel" aria-labelledby="adventure-heading">
      <div className="pokemon-heading">
        <h2 id="adventure-heading">{area.name}</h2>
        <strong title="Pokédollars">₽{money.toLocaleString('en')}</strong>
      </div>
      <AdventureMap {...props} />
      <div className="battle-actions">
        <AdventureBoss {...props} />
        {battle && battle.phase !== 'center' && (
          <button type="button" disabled={busy || !!pending} onClick={() => send('adventure/center')}>
            {pending === 'center' ? 'Pokémon Center queued' : 'Visit Pokémon Center'}
          </button>
        )}
      </div>
      <AreaUnlock {...props} />
      {!occupied && <BattlePanel battle={battle} busy={busy} adventureBiome={area.biome}
        start={() => send('adventure/start')} stop={() => send('battle/stop')} />}
      <div className="adventure-tools">
        <details><summary>Inventory</summary><Inventory adventure={adventure} /></details>
        <details><summary>Poké Mart</summary><MartPurchase {...props} /></details>
        <details><summary>Auto Capture</summary><CaptureSettings {...props} /></details>
      </div>
    </section>
  )
}
