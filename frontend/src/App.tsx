import { PokefyProvider } from './context/PokefyContext'
import { musicFor, usePlayer } from './context/usePokefy'
import { useEffect, useState, type FormEvent } from 'react'
import './App.css'
import './pokemon-theme.css'
import { PokefyView } from './components/Pokefy/PokefyView'
import { BattlePanel, type BattleSnapshot } from './BattlePanel'
import { AdventureMap, AdventurePanel, AreaUnlock, type AdventureState } from './AdventurePanel'
import { ManagementPanel, type PartyMode, type Pokemon, type Profile } from './ManagementPanel'
import { CareerPanel, type CareerState } from './CareerPanel'
import { DesktopSettings, DesktopStage } from './DesktopStage'
import { TrainerSetup, type Starter } from './TrainerSetup'
import { defaultPreferences, desktop, type Panel, type Preferences } from './desktop'
import { useDesktopFeedback } from './desktopFeedback'

type BattleResponse = {
  battle: BattleSnapshot | null; failure: string | null
  mode: 'training' | 'adventure' | 'career' | null
  adventure: AdventureState | null; career: CareerState | null
}

const label = (name: string) => name.replaceAll('-', ' ')

async function api<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const endpoint = desktop?.session ? '/api/' : 'http://127.0.0.1:3001/api/'
  const response = await fetch(endpoint + path, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(desktop?.session && { 'X-Idle-Session': desktop.session }),
    },
    ...(body && { body: JSON.stringify(body) }),
  })
  if (!response.ok) {
    const failure = await response.json().catch(() => null)
    throw new Error(failure?.error ?? 'Could not complete the request.')
  }
  return response.json()
}

async function loadGame() {
  const profile = await api<Profile | null>('profile')
  const starters = profile ? [] : await api<Starter[]>('starters')
  return { profile, starters }
}

function App() {
  return <PokefyProvider><Game /></PokefyProvider>
}

function Game() {
  const player = usePlayer()
  const [panels, setPanels] = useState<{ name: Panel; id?: number }[]>([])
  const panel = panels.at(-1)?.name
  const detailId = panels.at(-1)?.id
  const expanded = Boolean(panel)
  const closePanel = () => setPanels(stack => stack.slice(0, -1))
  useEffect(() => {
    if (!expanded) return
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) closePanel()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [expanded])
  const [profile, setProfile] = useState<Profile | null>(null)
  const [starters, setStarters] = useState<Starter[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [starter, setStarter] = useState<number | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [session, setSession] = useState<BattleResponse | null>(null)
  const [battleError, setBattleError] = useState<string | null>(null)
  const [preferences, setPreferences] = useState<Preferences>(defaultPreferences)
  const [evolvedId, setEvolvedId] = useState<number | null>(null)
  const hasProfile = profile !== null
  const onboarding = !loading && !loadFailed && !hasProfile
  const battle = session?.battle ?? null
  const playHealing = useDesktopFeedback(battle, preferences.pokefy?.muted ? { ...preferences, sound: false } : preferences)
  useEffect(() => {
    if (!loading) void desktop?.setOnboarding?.(onboarding).catch(() => {})
  }, [loading, onboarding])

  useEffect(() => {
    function reflectVisibility() {
      document.documentElement.dataset.windowHidden = String(document.hidden)
    }
    reflectVisibility()
    document.addEventListener('visibilitychange', reflectVisibility)
    return () => document.removeEventListener('visibilitychange', reflectVisibility)
  }, [])

  useEffect(() => {
    if (!desktop) return
    let active = true
    function apply(value: Preferences | null) {
      if (active && value) setPreferences(value)
    }
    void desktop.getPreferences().then(apply).catch(() => {})
    const unsubscribe = desktop.onPreferences(apply)
    return () => { active = false; unsubscribe() }
  }, [])

  useEffect(() => {
    if (desktop && hasProfile) void desktop.setPanelExpanded(expanded).catch(() => setError('Unable to resize the game.'))
  }, [expanded, hasProfile])

  useEffect(() => {
    let active = true
    void loadGame().then(result => {
      if (!active) return
      setProfile(result.profile)
      setStarters(result.starters)
    }).catch(() => {
      if (!active) return
      setLoadFailed(true)
      setError('Could not load the game. Check that the server is running.')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [loadAttempt])

  useEffect(() => {
    if (!hasProfile || busy) return
    let active = true
    let followup: ReturnType<typeof setTimeout>
    let observedWins: number | undefined
    async function poll() {
      try {
        const result = await api<BattleResponse>('battle')
        if (!active) return
        sessionActive = result.battle !== null && !['center', 'complete'].includes(result.battle.phase)
        setSession(result)
        setBattleError(result.failure)
        if (observedWins !== result.battle?.wins) {
          const updated = await api<Profile | null>('profile')
          if (!active) return
          setProfile(updated)
          observedWins = result.battle?.wins
        }
      } catch {
        if (active) setBattleError('Battle updates unavailable. Reconnecting…')
      } finally {
        if (active) followup = setTimeout(() => void poll(), document.hidden ? 1500 :
          !sessionActive ? 700 : 300)
      }
    }
    let sessionActive = false
    void poll()
    return () => {
      active = false
      clearTimeout(followup)
    }
  }, [hasProfile, busy])

  function retryLoad() {
    setLoading(true)
    setLoadFailed(false)
    setError('')
    setLoadAttempt(attempt => attempt + 1)
  }

  async function save(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
      return true
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not save.')
      return false
    } finally {
      setBusy(false)
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (starter === null) return
    void save(async () => setProfile(await api<Profile>('profile', 'POST', { name, starter })))
  }

  function update(pokemon: Pokemon, path: string, body: object) {
    void save(async () => {
      const updated = await api<Pokemon>('profile/pokemon/' + pokemon.id + '/' + path, path === 'skills' ? 'PUT' : 'POST', body)
      setProfile(await api<Profile>('profile'))
      if (path === 'evolution') setEvolvedId(updated.id)
      if (path === 'evolution' && preferences.notifications) {
        void desktop?.notify('Pokémon Idle', label(pokemon.name) + ' evolved into ' + label(updated.name) + '!').catch(() => {})
      }
    })
  }

  function saveParty(mode: PartyMode, members: number[]) {
    void save(async () => {
      setProfile(await api<Profile>('profile/parties/' + mode, 'PUT', { members }))
    })
  }

  function release(id: number) {
    void save(async () => {
      setProfile(await api<Profile>('profile/pokemon/' + id, 'DELETE', { confirm: true }))
    })
  }
  function battleAction(path: string, body: object = {}, method: 'POST' | 'PUT' = 'POST') {
    return save(async () => {
      const result = await api<BattleResponse>(path, method, body)
      setSession(result)
      setBattleError(result.failure)
      setProfile(await api<Profile>('profile'))
    })
  }

  function setDesktop(changes: Partial<Preferences>) {
    void desktop?.setPreferences(changes).then(value => {
      if (value) setPreferences(value)
    }).catch(() => setError('Could not save desktop preferences.'))
  }

  function openPanel(name: Panel, id?: number) {
    setPanels(stack => {
      if (stack.at(-1)?.name === name) return stack.slice(0, -1)
      return name === 'pokemon' ? [...stack, { name, id }] : [{ name, id }]
    })
  }

  const battleActive = battle !== null && battle.phase !== 'center' && battle.phase !== 'complete'
  const training = session?.mode === 'training'
  const career = session?.mode === 'career'
  const exploring = session?.mode === 'adventure'
  const adventure = session?.adventure ?? null

  const soundtrack = musicFor(panel, adventure?.area.name ?? '', battle, session?.mode ?? null, session?.career?.run?.trainerId)
  useEffect(() => { player.follow(soundtrack, true) }, [player, soundtrack, panel])

  function desktopContent(play: Profile) {
    const occupied = !exploring && battleActive
    switch (panel) {
      case 'pokefy':
        return <PokefyView />
      case 'party':
      case 'storage':
      case 'pokemon':
        return <ManagementPanel profile={play} areas={adventure?.areas ?? []} money={adventure?.money} busy={busy} battle={battle}
          exploring={exploring && battleActive} careerLocked={career && battleActive}
          saveParty={saveParty} update={update} release={release} view={panel}
          selectedId={detailId} evolvedId={evolvedId} openPokemon={id => openPanel('pokemon', id)} />
      case 'career':
        return session?.career ? <CareerPanel career={session.career} battle={career ? battle : null} busy={busy}
          occupied={!career && battleActive} partySize={play.parties.career.length} send={battleAction} /> : null
      case 'training':
        return <BattlePanel battle={training ? battle : null} busy={busy || (!training && battleActive)}
          start={() => battleAction('battle/start')} stop={() => battleAction('battle/stop')} />
      case 'map':
        return adventure && <section className="panel kanto-map-panel">
          <h1>Kanto Map</h1>
          <AdventureMap adventure={adventure} busy={busy} occupied={occupied} send={battleAction} />
          <AreaUnlock adventure={adventure} busy={busy} occupied={occupied} send={battleAction} />
        </section>
      case 'settings':
        return <DesktopSettings preferences={preferences} adventure={adventure} busy={busy} set={setDesktop} send={battleAction} />
    }
  }

  return (
    <main className={onboarding ? 'trainer-setup-main' : desktop ? (!profile ? 'desktop-tool' : 'desktop-main') : ''}
      data-reduced-motion={preferences.reduceMotion}>
      {!onboarding && (!desktop || !profile) && <header>
        <h1>Pokémon Idle</h1>
        {profile && (
          <div className="header-actions">
            <button type="button" onClick={() => openPanel('pokefy')}>{expanded ? 'Close Pokéfy' : 'Pokéfy'}</button>
            <span>Trainer · {profile.name}</span>
            <a className="management-link" href="#management-heading">Pokémon Management</a>
            <a className="management-link" href="#career-heading">Career Mode</a>
          </div>
        )}
      </header>}
      {error && !onboarding && <p role="alert" className="error">{error}</p>}
      {loading ? <p role="status">Loading…</p> : loadFailed ? (
        <button type="button" onClick={retryLoad}>Try again</button>
      ) : profile && desktop ? (
        <>
          {battleError && <p role="alert" className="error">{battleError}</p>}
          <DesktopStage profile={profile} adventure={adventure} battle={battle} mode={session?.mode ?? null}
            career={session?.career ?? null} preferences={preferences} busy={busy} panel={panel} close={closePanel}
            send={battleAction} open={openPanel} set={setDesktop} playHealing={playHealing}>
            {desktopContent(profile)}
          </DesktopStage>
        </>
      ) : profile ? (
        <>
          {panel === 'pokefy' && <PokefyView />}
          {session?.adventure && (
            <AdventurePanel adventure={session.adventure} battle={session.mode === 'adventure' ? battle : null}
              busy={busy} occupied={session.mode !== 'adventure' && battleActive} send={battleAction} />
          )}
          {session?.career && (
            <CareerPanel career={session.career} battle={career ? battle : null} busy={busy}
              occupied={!career && battleActive} partySize={profile.parties.career.length} send={battleAction} />
          )}
          <details className="training-drawer" open={training}>
            <summary>Training Battle</summary>
            <BattlePanel battle={training ? battle : null} busy={busy || (!training && battleActive)}
              start={() => battleAction('battle/start')} stop={() => battleAction('battle/stop')} />
          </details>
          {battleError && <p role="alert" className="error">{battleError}</p>}
          <ManagementPanel profile={profile} areas={session?.adventure?.areas ?? []} money={session?.adventure?.money} busy={busy} battle={battle}
            exploring={session?.mode === 'adventure' && battleActive} careerLocked={career && battleActive}
            saveParty={saveParty} update={update} release={release} evolvedId={evolvedId} />
        </>
      ) : (
        <TrainerSetup name={name} starter={starter} starters={starters} busy={busy} error={error}
          setName={setName} setStarter={setStarter} create={create}
          restore={desktop?.session ? () => void desktop?.restoreBackup() : undefined} />
      )}
    </main>
  )
}

export default App
