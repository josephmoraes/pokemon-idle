import { useState } from 'react'
import { BattlePanel, type BattleSnapshot } from './BattlePanel'

type Trainer = {
  id: string; name: string; levels: [number, number]; size: number
  badge: string | null; earned: boolean; unlocked: boolean
  stats: { attempts: number; wins: number; losses: number; forfeits: number; streak: number; bestMs: number | null }
}

export type CareerState = {
  leagueUnlocked: boolean
  championUnlocked: boolean
  champion: boolean
  trainers: Trainer[]
  run: {
    trainer: string; trainerId: string; defeated: number; total: number
    stage: number; stages: number
    outcome: 'ongoing' | 'victory' | 'defeat' | 'forfeit'
  } | null
}

function TrainerRecord({ stats }: { stats: Trainer['stats'] }) {
  if (!stats.attempts) return null
  return (
    <details className="career-record">
      <summary>Record</summary>
      <dl>
        <div><dt>Challenges</dt><dd>{stats.attempts}</dd></div>
        <div><dt>Wins</dt><dd>{stats.wins}</dd></div>
        <div><dt>Losses</dt><dd>{stats.losses}</dd></div>
        <div><dt>Forfeits</dt><dd>{stats.forfeits}</dd></div>
        <div><dt>Win rate</dt><dd>{Math.round(100 * stats.wins / stats.attempts)}%</dd></div>
        <div><dt>Win streak</dt><dd>{stats.streak}</dd></div>
        <div><dt>Best time</dt><dd>{stats.bestMs === null ? '—' : (stats.bestMs / 1000).toFixed(1) + ' s'}</dd></div>
      </dl>
    </details>
  )
}

function TrainerSummary({ trainer }: { trainer: Trainer }) {
  const level = trainer.levels[0] === trainer.levels[1] ? trainer.levels[0] : trainer.levels.join('–')
  return (
    <div className="career-trainer-summary">
      <h3>{trainer.name}</h3>
      <small>Lv. {level} · {trainer.size} Pokémon</small>
    </div>
  )
}

function LeagueTrail({ trainers, round, selected, select }: {
  trainers: Trainer[]
  round?: number
  selected?: string
  select?: (id: string) => void
}) {
  return (
    <ol className="career-trail" aria-label="Indigo League route">
      {trainers.map((trainer, index) => {
        const current = round === index + 1
        const cleared = round !== undefined && round > index + 1
        return (
          <li key={trainer.id} aria-current={current ? 'step' : undefined} data-cleared={cleared}>
            {select ? (
              <button type="button" aria-pressed={selected === trainer.id} onClick={() => select(trainer.id)}>
                {trainer.name}
              </button>
            ) : <span>{trainer.name}</span>}
          </li>
        )
      })}
    </ol>
  )
}

export function CareerPanel({ career, battle, busy, occupied, partySize, send }: {
  career: CareerState
  battle: BattleSnapshot | null
  busy: boolean
  occupied: boolean
  partySize: number
  send: (path: string, body?: object) => Promise<boolean>
}) {
  const [confirm, setConfirm] = useState(false)
  const [selection, setSelection] = useState<string | null>(null)
  const [leagueSelection, setLeagueSelection] = useState<string>()
  const gyms = career.trainers.filter(trainer => trainer.badge)
  const league = career.trainers.filter(trainer => !trainer.badge)
  const badgeCount = gyms.filter(trainer => trainer.earned).length
  const nextGym = gyms.find(trainer => trainer.unlocked && !trainer.earned) ?? gyms[0]
  const choice = selection ?? (career.leagueUnlocked ? 'league' : nextGym?.id)
  const chosenGym = gyms.find(trainer => trainer.id === choice) ?? nextGym
  const chosenLeagueTrainer = league.find(trainer => trainer.id === leagueSelection) ?? league[0]
  const showLeague = choice === 'league'
  const run = career.run
  const active = run?.outcome === 'ongoing'
  const blocked = busy || active || occupied || partySize === 0
  const result = run?.outcome === 'victory' ? (run.stages > 1 ? 'League won!' : run.trainer + ' defeated!') :
    run?.outcome === 'defeat' ? 'Defeated by ' + run.trainer + '.' :
      run?.outcome === 'forfeit' ? 'You forfeited the challenge against ' + run.trainer + '.' : ''

  async function start(challenge: string) {
    if (await send('career/start', { challenge })) {
      setConfirm(false)
      setSelection(null)
    }
  }

  return (
    <section className="panel career-panel" aria-labelledby="career-heading">
      <div className="pokemon-heading">
        <h2 id="career-heading">Career Mode</h2>
        <span className="career-badge-count">{career.champion ? 'Kanto Champion · ' : ''}Gym Badges {badgeCount}/{gyms.length}</span>
      </div>
      {occupied && <p>Finish or stop your current battle session to enter Career Mode.</p>}
      {!partySize && <p>Add a Pokémon to your Career Party in Pokémon Management.</p>}
      {result && <p className="career-result" role="status">{result}</p>}
      {active ? (
        <div className="career-match">
          {run.stages > 1 && <LeagueTrail trainers={league} round={run.stage} />}
          {battle ? <BattlePanel battle={battle} busy={busy} career={run} /> : <p role="status">Loading battle…</p>}
          {confirm ? (
            <div className="unlock-notice" role="group" aria-label="Confirm Forfeit">
              <p>{run.stages > 1 ? 'Forfeit the League? The next attempt starts with Lorelei.' : 'Forfeit this challenge?'}</p>
              <div className="battle-actions">
                <button type="button" disabled={busy} onClick={() => setConfirm(false)}>Keep battling</button>
                <button type="button" className="release-button" disabled={busy} onClick={async () => {
                  if (await send('career/forfeit', { confirm: true })) setConfirm(false)
                }}>Confirm Forfeit</button>
              </div>
            </div>
          ) : <button type="button" className="quiet-button career-forfeit" disabled={busy}
            onClick={() => setConfirm(true)}>Forfeit</button>}
        </div>
      ) : (
        <>
          <div className="career-views" role="group" aria-label="Career challenges">
            <button type="button" className="quiet-button" aria-pressed={!showLeague}
              onClick={() => setSelection(nextGym?.id ?? null)}>Kanto Gyms</button>
            <button type="button" className="quiet-button" aria-pressed={showLeague}
              onClick={() => setSelection('league')}>Indigo League</button>
          </div>
          {showLeague ? (
            <section className="career-section career-league" aria-labelledby="career-league">
              <div className="career-card-header">
                <div>
                  <h3 id="career-league">Indigo League</h3>
                  <small>{career.leagueUnlocked ? 'One run through the Elite Four and Blue' : 'Requires 8 Gym Badges'}</small>
                </div>
                <button type="button" disabled={blocked || !career.leagueUnlocked} onClick={() => void start('league')}>
                  {career.champion ? 'Rematch League' : 'Challenge League'}
                </button>
              </div>
              <LeagueTrail trainers={league} selected={chosenLeagueTrainer?.id} select={setLeagueSelection} />
              {chosenLeagueTrainer && (
                <div className="career-league-record" key={chosenLeagueTrainer.id}>
                  <TrainerSummary trainer={chosenLeagueTrainer} />
                  <small>{chosenLeagueTrainer.unlocked ? 'No healing between trainers.' :
                    chosenLeagueTrainer.id === 'blue' ? 'Defeat the Elite Four to face Blue.' : 'Collect 8 Gym Badges to enter.'}</small>
                  <TrainerRecord stats={chosenLeagueTrainer.stats} />
                </div>
              )}
            </section>
          ) : (
            <>
              <ul className="badge-rack" aria-label="Gym Badges">
                {gyms.map(trainer => {
                  const state = trainer.earned ? 'earned' : trainer.unlocked ? 'ready' : 'locked'
                  return (
                    <li key={trainer.id} data-state={state}>
                      <button type="button" className="quiet-button" aria-pressed={trainer.id === chosenGym?.id}
                        aria-label={trainer.badge + ' Badge · ' + state} title={trainer.name}
                        onClick={() => setSelection(trainer.id)}>
                        <span className="badge-icon" aria-hidden="true" />
                        <span>{trainer.badge}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              {chosenGym && (
                <section className="career-section career-gym" key={chosenGym.id} aria-label={chosenGym.name}>
                  <div className="career-card-header">
                    <TrainerSummary trainer={chosenGym} />
                    <button type="button" aria-label={(chosenGym.earned ? 'Rematch ' : 'Challenge ') + chosenGym.name}
                      disabled={blocked || !chosenGym.unlocked}
                      onClick={() => void start(chosenGym.id)}>
                      {chosenGym.unlocked ? chosenGym.earned ? 'Rematch' : 'Challenge' : 'Locked'}
                    </button>
                  </div>
                  <TrainerRecord stats={chosenGym.stats} />
                </section>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
