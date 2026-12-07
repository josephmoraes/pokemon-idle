import type { DatabaseSync } from 'node:sqlite'
import { CoreError, type BattleDefeat } from './pokemonCore.js'
import { champion, elite, generateRoster, gyms, loadCareerCatalog, type RosterEntry } from './careerRoster.js'

const trainers = [...gyms, ...elite, champion]
type Trainer = typeof trainers[number]
type Outcome = 'ongoing' | 'victory' | 'defeat' | 'forfeit'
type RecordRow = { trainer_id: string; wins: number; losses: number; forfeits: number; streak: number; best_ms: number | null }
type Round = { trainer: Trainer; roster: RosterEntry[] }
export type CareerCheckpoint = {
  rounds: Round[]; stage: number; defeats: BattleDefeat[]; elapsed: number | null; outcome: Outcome
}

export class CareerRun {
  private stage = 0
  private defeats: BattleDefeat[] = []
  private startedAt: number | null = null
  outcome: Outcome = 'ongoing'

  constructor(private readonly rounds: Round[]) {}

  checkpoint(now: number): CareerCheckpoint {
    return {
      rounds: this.rounds, stage: this.stage, defeats: this.defeats,
      elapsed: this.startedAt === null ? null : Math.max(0, now - this.startedAt), outcome: this.outcome,
    }
  }

  static restore(saved: CareerCheckpoint, now: number) {
    const run = new CareerRun(saved.rounds)
    run.stage = saved.stage
    run.defeats = saved.defeats
    run.startedAt = saved.elapsed === null ? null : now - saved.elapsed
    run.outcome = saved.outcome
    return run
  }

  get current() { return this.rounds[this.stage] }

  next(at: number) {
    if (this.defeats.length === this.current.roster.length) {
      this.stage++
      this.defeats = []
      this.startedAt = null
    }
    this.startedAt ??= at
    return this.current.roster[this.defeats.length]
  }

  knockout(defeat: BattleDefeat, at: number) {
    this.defeats.push(defeat)
    if (this.defeats.length < this.current.roster.length) return null
    return {
      trainer: this.current.trainer,
      defeats: this.defeats,
      elapsedMs: Math.max(0, Math.round(at - (this.startedAt ?? at))),
      final: this.stage === this.rounds.length - 1,
      money: this.current.trainer.id === champion.id ? 50_000 :
        this.current.roster.reduce((levelSum, entry) => levelSum + entry.level, 0) * (this.current.trainer.badge ? 30 : 50),
    }
  }

  view() {
    return {
      trainer: this.current.trainer.name,
      trainerId: this.current.trainer.id,
      defeated: this.defeats.length,
      total: this.current.roster.length,
      stage: this.stage + 1,
      stages: this.rounds.length,
      outcome: this.outcome,
    }
  }
}

export class Career {
  constructor(private readonly db: DatabaseSync, private readonly playerId = 1) {}

  private records() {
    const rows = this.db.prepare('SELECT * FROM career_records WHERE player_id = ?').all(this.playerId) as unknown as RecordRow[]
    return new Map(rows.map(row => [row.trainer_id, row]))
  }

  view(run: CareerRun | null = null) {
    const records = this.records()
    const won = (id: string) => (records.get(id)?.wins ?? 0) > 0
    const leagueUnlocked = gyms.every(trainer => won(trainer.id))
    return {
      leagueUnlocked,
      championUnlocked: elite.every(trainer => won(trainer.id)),
      champion: won(champion.id),
      trainers: trainers.map((trainer, index) => {
        const row = records.get(trainer.id)
        const wins = row?.wins ?? 0
        const losses = row?.losses ?? 0
        const forfeits = row?.forfeits ?? 0
        return {
          id: trainer.id, name: trainer.name, levels: trainer.levels, size: trainer.size,
          badge: trainer.badge ?? null, earned: wins > 0,
          unlocked: trainer.badge ? index === 0 || won(gyms[index - 1].id) :
            trainer.id === champion.id ? elite.every(entry => won(entry.id)) : leagueUnlocked,
          stats: { attempts: wins + losses + forfeits, wins, losses, forfeits, streak: row?.streak ?? 0, bestMs: row?.best_ms ?? null },
        }
      }),
      run: run?.view() ?? null,
    }
  }

  start(target: unknown) {
    const player = this.db.prepare('SELECT starter_species_id FROM players WHERE id = ?').get(this.playerId)
    if (!player) throw new CoreError('Create a trainer first.', 409)
    const view = this.view()
    let selected: readonly Trainer[]
    if (target === 'league') {
      if (!view.leagueUnlocked) throw new CoreError('Collect all eight Gym Badges to enter the League.', 409)
      selected = [...elite, champion]
    } else {
      const gym = gyms.find(entry => entry.id === target)
      if (!gym) throw new CoreError('Unknown Career challenge.', 404)
      if (!view.trainers.find(entry => entry.id === target)?.unlocked) throw new CoreError('Win the previous Gym first.', 409)
      selected = [gym]
    }
    const catalog = loadCareerCatalog(this.db.prepare(`
      SELECT s.id, s.type_1, s.type_2,
        COALESCE((SELECT MIN(e.required_level) FROM evolution_rules e
          WHERE e.to_species_id = s.id AND e.method = 'level'), 1) AS minimum,
        (SELECT MIN(l.learn_level) FROM pokemon_learnsets l JOIN moves m ON m.id = l.move_id
          WHERE l.species_id = s.id AND m.power > 0 AND m.category IN ('physical', 'special')
            AND COALESCE(m.accuracy, 100) > 0) AS first_skill
      FROM pokemon_species s
    `).all() as Parameters<typeof loadCareerCatalog>[0])
    return new CareerRun(selected.map(trainer => ({
      trainer, roster: generateRoster(trainer, catalog, Number(player.starter_species_id)),
    })))
  }

  // Called inside the XP transaction for a completed trainer match.
  win(trainer: Trainer, elapsedMs: number) {
    const previous = this.db.prepare('SELECT wins FROM career_records WHERE player_id = ? AND trainer_id = ?')
      .get(this.playerId, trainer.id)
    this.db.prepare(`
      INSERT INTO career_records (player_id, trainer_id, wins, streak, best_ms)
      VALUES (?, ?, 1, 1, ?)
      ON CONFLICT (player_id, trainer_id) DO UPDATE SET
        wins = wins + 1, streak = streak + 1, best_ms = MIN(COALESCE(best_ms, excluded.best_ms), excluded.best_ms)
    `).run(this.playerId, trainer.id, elapsedMs)
    if (!previous?.wins) {
      if (trainer.badge) return trainer.badge + ' Badge earned!'
      if (trainer.id === champion.id) return 'Kanto Champion title earned!'
      if (trainer.id === elite.at(-1)?.id) return 'Elite Four defeated. Blue awaits!'
    }
    return null
  }

  end(run: CareerRun, outcome: 'defeat' | 'forfeit') {
    if (run.outcome !== 'ongoing') return
    this.db.prepare(`
      INSERT INTO career_records (player_id, trainer_id, losses, forfeits)
      VALUES (?, ?, ?, ?)
      ON CONFLICT (player_id, trainer_id) DO UPDATE SET
        losses = losses + excluded.losses, forfeits = forfeits + excluded.forfeits, streak = 0
    `).run(this.playerId, run.current.trainer.id, Number(outcome === 'defeat'), Number(outcome === 'forfeit'))
    run.outcome = outcome
  }
}
