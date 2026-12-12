import { MiniPlayer } from './components/Pokefy/PokefyView'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { AdventureBoss, AreaUnlock, CaptureSettings, type AdventureState, type Send } from './AdventurePanel'
import type { BattleSnapshot } from './BattlePanel'
import type { CareerState } from './CareerPanel'
import { FieldArena, FieldSprite } from './FieldArt'
import { desktop, type Panel, type Preferences } from './desktop'
import type { Profile } from './ManagementPanel'
import { HpBar } from './HpBar'
import { PokemonCenter } from './PokemonCenter'
import { MartScene } from './MartScene'

const navigation: readonly [Panel, string, string, string][] = [
  ['map', 'Map', 'M0 3h5V1h6v2h5v12h-5v-2H5v2H0z', 'M1 4h3v3h2v4H4v2H1zM6 2h4v4H8v3H6zM11 7h4v6h-3v-2h-1z'],
  ['party', 'Party', 'M4 1h8v2h2v2h1v6h-1v2h-2v2H4v-2H2v-2H1V5h1V3h2z', 'M4 2h8v2h2v3h-4V6H6v1H2V4h2zM7 7h2v2H7z'],
  ['storage', 'PC', 'M2 1h12v10H9v2h5v2H2v-2h5v-2H2z', 'M4 3h8v5H4zm1 1v3h6V4zM4 13h8v1H4z'],
  ['mart', 'Mart', 'M4 4h2V2h4v2h2v2h2l1 9H1l1-9h2z', 'M6 3h4v2H6zM8 7h3v6H5v-2h3z'],
  ['center', 'Center', 'M5 2h6v2h2v2h2v8H1V6h2V4h2z', 'M5 3h6v2h2v2H3V5h2zM7 5h2v2H7zM7 10h2v4H7z'],
  ['career', 'Career', 'M3 1h10v4h-2v2H9v2h3v2h1v3h-2v1H5v-1H3v-3h1V9h3V7H5V5H3z', 'M4 2h2v3H4zm6 0h2v3h-2zM6 10h4v1h1v2h-1v1H6v-1H5v-2h1z'],
  ['training', 'Training', 'M1 5h2V3h2v4h6V3h2v2h2v6h-2v2h-2V9H5v4H3v-2H1z', 'M3 4h1v8H3zM6 7h4v1H6zM12 4h1v8h-1z'],
  ['pokefy', 'Pokéfy', 'M5 3L15 1V11H14V13H10V12H9V9H10V8H13V5L7 6V13H6V15H2V14H1V11H2V10H5Z', 'M2 11H5V12H2ZM10 9H13V10H10Z'],
  ['settings', 'Settings', 'M6 1h4v2h3v3h2v4h-2v3h-3v2H6v-2H3v-3H1V6h2V3h3zm0 5v4h4V6z', 'M6 2h4v2H6zM2 6h2v4H2zM12 6h2v4h-2zM6 12h4v2H6z'],
]

export function DesktopStage({ profile, adventure, battle, mode, career, preferences, busy, send, open, set, playHealing, panel, close, children }: {
  panel?: Panel
  close: () => void
  children: ReactNode
  profile: Profile
  adventure: AdventureState | null
  battle: BattleSnapshot | null
  mode: 'training' | 'adventure' | 'career' | null
  career: CareerState | null
  preferences: Preferences
  busy: boolean
  send: Send
  open: (name: Panel) => void
  set: (changes: Partial<Preferences>) => void
  playHealing: () => void
}) {
  const drawer = !!panel && panel !== 'center' && panel !== 'mart'
  const centerOpen = panel === 'center'
  const martOpen = panel === 'mart'
  const routeOpen = !centerOpen && !martOpen
  const [centerMessage, setCenterMessage] = useState('')
  const extended = preferences.mode === 'extended'
  const participating = battle && battle.phase !== 'center' && battle.phase !== 'complete'
  const occupied = Boolean(participating && mode !== 'adventure')
  const activeRun = mode === 'career' ? career?.run : null
  const assigned = mode === 'career' ? profile.parties.career : profile.parties.adventure
  const lead = profile.pokemon.find(pokemon => pokemon.id === assigned[0])
  const roster = battle?.party ?? assigned.flatMap(id => profile.pokemon.find(pokemon => pokemon.id === id) ?? [])
  const active = battle?.party.find(member => member.active) ?? roster[0]
  const activeDetails = active && profile.pokemon.find(pokemon => pokemon.id === active.id)
  const location = activeRun?.trainer ?? (mode === 'training' ? 'Training Battle' : adventure?.area.name) ?? 'Pokémon Idle'
  const biome = activeRun ? 'career' : adventure?.area.biome ?? 'grassland'
  const log = battle?.events.at(-1)
  const status = battle?.phase === 'center' ? 'Pokémon Center' : battle?.phase === 'complete' ? 'Challenge won' :
    battle?.phase === 'walking' ? 'Next encounter' : battle?.phase === 'switching' ? 'Switching' :
      battle?.phase === 'victory' ? 'Victory' : battle ? 'Battling' : 'Ready'
  const centerStatus = occupied ? 'Finish the current battle session first.' :
    adventure?.pending === 'center' ? 'Healing queued until the battle ends.' :
      log?.kind === 'heal' ? 'Your party is fully healed!' : centerMessage

  async function heal() {
    if (!await send('adventure/center')) return
    if (!participating) {
      setCenterMessage('Your party is fully healed!')
      if (!battle || mode !== 'adventure') playHealing()
    }
  }

  function selectPanel(name: Panel) {
    if (name === 'center') setCenterMessage('')
    open(name)
  }

  return (
    <div className="stage-shell" data-expanded={extended} data-drawer={drawer} data-scene={centerOpen || martOpen}>
      <div className="stage-header">
        <strong className="stage-location">{centerOpen ? 'Pokémon Center' : martOpen ? 'Poké Mart' : location}</strong>
        {adventure && <span className="stage-stats">
          {!activeRun && <span className="stage-cycle" role="img" aria-label={adventure.progress.cycle + ' of 5 wins in this cycle'}>
            {Array.from({ length: 5 }, (_, index) => <i key={index} data-filled={index < adventure.progress.cycle} />)}
          </span>}
          {activeRun ? activeRun.defeated + '/' + activeRun.total + ' defeated' :
            adventure.progress.cycle + '/5 · W ' + adventure.progress.wins + ' / L ' + adventure.progress.losses}
          <b>₽{adventure.money.toLocaleString('en')}</b>
        </span>}
        <MiniPlayer open={() => open('pokefy')} active={panel === 'pokefy'} />
        <button type="button" className="quiet-button" onClick={() => set({ mode: extended ? 'compact' : 'extended' })}>
          {extended ? 'Compact' : 'Extended'}
        </button>
      </div>
      {drawer ? <section className="game-drawer" key={panel} aria-label="Game panel">
        <div className="drawer-bar">
          <strong>{panel === 'pokefy' ? 'Pokéfy' : panel === 'pokemon' ? 'Pokémon details' : navigation.find(n => n[0] === panel)?.[1]}</strong>
          <button type="button" onClick={close} className="quiet-button" title="Escape">
            {panel === 'pokemon' ? '‹ Back' : 'Collapse ⌄'}
          </button>
        </div>
        <div className="desktop-tool drawer-content">{children}</div>
      </section> : <>
      {centerOpen ? (
        <PokemonCenter disabled={busy || occupied || !!adventure?.pending || profile.parties.adventure.length === 0}
          healing={adventure?.pending === 'center'} heal={() => void heal()} />
      ) : martOpen ? <MartScene adventure={adventure} busy={busy} send={send} /> : <FieldArena battle={battle} lead={lead} activeDetails={activeDetails} biome={biome} extended={extended} reduceMotion={preferences.reduceMotion} />}
      <div className="stage-controls">
        <div className="stage-status-group">
          <span role="status" className="stage-state">{centerOpen ? centerStatus || 'Pokémon Center' : martOpen ? 'Poké Mart' : status}</span>
          {routeOpen && adventure?.unlocked && !occupied && !extended && (
            <button className="stage-unlock quiet-button" type="button" onClick={() => open('map')}
              title={adventure.unlocked.name + ' unlocked'}>{adventure.unlocked.name} unlocked</button>
          )}
        </div>
        <div className="stage-actions">
          {!routeOpen ? (
            <button type="button" onClick={close}>Back to route</button>
          ) : <>
            {adventure && !occupied && (
              <AdventureBoss adventure={adventure} battle={mode === 'adventure' ? battle : null}
                busy={busy} occupied={occupied} send={send} />
            )}
            {participating && mode === 'career' ? <button type="button" onClick={() => open('career')}>Challenge</button> :
              participating ? (
                <button type="button" disabled={busy} onClick={() => send('battle/stop')}>
                  {mode === 'training' ? 'Stop training' : 'Stop exploring'}
                </button>
              ) : (
                <button type="button" className="explore-button" disabled={busy || profile.parties.adventure.length === 0}
                  onClick={() => send('adventure/start')}>
                  {mode === 'adventure' && battle?.phase === 'center' ? 'Resume exploration' : 'Start exploring'}
                </button>
              )}
          </>}
        </div>
      </div>
      {routeOpen && adventure?.unlocked && !occupied && extended && (
        <AreaUnlock adventure={adventure} busy={busy} occupied={occupied} send={send} />
      )}
      <div className="stage-details">
        <div className="stage-roster">
          {extended ? <span className="stage-party-label">Party</span> : active && (
            <ul className="stage-party" aria-label="Active Pokémon">
              <li title={active.name.replaceAll('-', ' ') + ' · Lv. ' + active.level + (active.capturedAsBoss ? ' · Boss' : '')}>
                <FieldSprite name={active.name} boss={active.capturedAsBoss} />
                <small>Lv. {active.level}</small>
                <HpBar name={active.name.replaceAll('-', ' ')} hp={'hp' in active ? active.hp : active.stats.hp}
                  maxHp={'maxHp' in active ? active.maxHp : active.stats.hp} />
              </li>
            </ul>
          )}
          <ul className="party-balls" aria-label="Party slots">
            {Array.from({ length: 6 }, (_, index) => {
              const member = roster[index]
              const state = !member ? 'empty' : 'hp' in member && member.hp <= 0 ? 'fainted' : 'ready'
              const description = member ? member.name.replaceAll('-', ' ') + (state === 'fainted' ? ' · Fainted' : ' · Ready') : 'Empty slot'
              return <li key={index} className="ball-icon" data-state={state} aria-label={description} title={description} />
            })}
          </ul>
        </div>
        <p className="stage-last-event" title={log?.text}>{log?.text ?? status}</p>
      </div>
      </>}
      <nav className="stage-menu" aria-label="Game panels">
        {navigation.map(([name, label, icon, accent]) => <button type="button" className="quiet-button" key={name} data-panel={name}
          aria-current={panel === name ? 'true' : undefined}
          onClick={() => selectPanel(name)}>
          <svg viewBox="0 0 16 16" width="16" height="16" shapeRendering="crispEdges" aria-hidden="true">
            <path d={icon} fill="currentColor" fillRule="evenodd" />
            <path className="stage-icon-accent" d={accent} fillRule="evenodd" />
          </svg>
          {label}
        </button>)}
      </nav>
    </div>
  )
}

export function DesktopSettings({ preferences, adventure, busy, set, send }: {
  preferences: Preferences; adventure: AdventureState | null; busy: boolean
  set: (changes: Partial<Preferences>) => void; send: Send
}) {
  const [backupStatus, setBackupStatus] = useState('')
  const [fileBusy, setFileBusy] = useState(false)

  const [version, setVersion] = useState('')
  const [updateBusy, setUpdateBusy] = useState(false)
  const [updateStatus, setUpdateStatus] = useState('')

  useEffect(() => {
    if (!desktop) return

    async function loadVersion() {
      try {
        const currentVersion = await desktop!.getVersion()
        setVersion(currentVersion)
      } catch {
        setVersion('Unknown')
      }
    }

    void loadVersion()
  }, [])

  async function checkUpdates() {
    if (!desktop || updateBusy) return

    setUpdateBusy(true)
    setUpdateStatus('Checking for updates...')

    try {
      const accepted = await desktop.checkForUpdates()

      setUpdateStatus(
        accepted
          ? 'Preparing update...'
          : 'Update check finished.'
      )
    } catch {
      setUpdateStatus('Unable to check for updates.')
    } finally {
      setUpdateBusy(false)
    }
  }

  async function backup(action: 'export' | 'restore') {
    if (!desktop) return
    setFileBusy(true)
    setBackupStatus('')
    try {
      const finished = await (action === 'export' ? desktop.exportBackup() : desktop.restoreBackup())
      if (finished && action === 'export') setBackupStatus('Save exported.')
    } catch {
      setBackupStatus('Could not complete the backup operation.')
    } finally {
      setFileBusy(false)
    }
  }
  return (
    <section className="panel desktop-settings" aria-labelledby="settings-heading">
      <h1 id="settings-heading">Settings</h1>
      <fieldset>
        <legend>Display</legend>
        <label>Window mode
          <select value={preferences.mode} onChange={event => set({ mode: event.target.value === 'compact' ? 'compact' : 'extended' })}>
            <option value="compact">Compact</option><option value="extended">Extended</option>
          </select>
        </label>
        <label><input type="checkbox" checked={preferences.alwaysOnTop}
          onChange={event => set({ alwaysOnTop: event.target.checked })} /> Always on top</label>
        <label><input type="checkbox" checked={preferences.reduceMotion}
          onChange={event => set({ reduceMotion: event.target.checked })} /> Reduce battle animations</label>
      </fieldset>
      <fieldset>
        <legend>Audio</legend>
        <label><input type="checkbox" checked={preferences.sound}
          onChange={event => set({ sound: event.target.checked })} /> Battle sounds</label>
        <label>Volume · {preferences.volume}%
          <input type="range" min={0} max={100} step={5} value={preferences.volume} disabled={!preferences.sound}
            onChange={event => set({ volume: Number(event.target.value) })} />
        </label>
      </fieldset>
      {adventure && <fieldset><legend>Auto Capture</legend><CaptureSettings adventure={adventure} busy={busy} send={send} /></fieldset>}
      <fieldset>
        <legend>Notifications</legend>
        <label><input type="checkbox" checked={preferences.notifications}
          onChange={event => set({ notifications: event.target.checked })} /> Show desktop notifications for milestones</label>
      </fieldset>
      <fieldset>
        <legend>Save backups</legend>
        <div className="battle-actions">
          <button type="button" disabled={fileBusy} onClick={() => void backup('export')}>Export save</button>
          {desktop?.session && <button type="button" disabled={fileBusy} onClick={() => void backup('restore')}>Restore save</button>}
        </div>
        {backupStatus && <p role="status">{backupStatus}</p>}
      </fieldset>
      <fieldset>
        <legend>Game &amp; Updates</legend>

        <p>Current version: {version ? `v${version}` : 'Loading...'}</p>

        <div className="battle-actions">
          <button
            type="button"
            disabled={updateBusy || fileBusy || !desktop?.session}
            onClick={() => void checkUpdates()}
          >
            {updateBusy
              ? 'Checking...'
              : 'Check for Updates'}
          </button>
        </div>

        {!desktop?.session && (
          <p>Updates are available in the installed game.</p>
        )}

        {updateStatus && (
          <p role="status">{updateStatus}</p>
        )}
      </fieldset>
    </section>
  )
}
