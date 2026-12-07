import type { DatabaseSync, SQLOutputValue } from 'node:sqlite'
import { BattleEngine, type BattleCheckpoint, type Opponent, type PartyPokemon } from './battleEngine.js'
import type { BattleSkill } from './battleRules.js'
import { CoreError, PokemonCore } from './pokemonCore.js'
import { calculateStats, rollVariation, statNames, typeChart, type PokemonType, type Stats } from './pokemonRules.js'
import { Adventure } from './adventure.js'
import { Career, CareerRun, type CareerCheckpoint } from './career.js'

const trainingSpecies = [16, 19, 10, 13, 21, 29, 25, 44, 60, 58, 63, 92, 35, 74]
type Mode = 'training' | 'adventure' | 'career'
type Pending = { area: string } | 'boss' | 'center' | null
type SessionCheckpoint = {
  version: 1; mode: Mode; pending: Pending; unlocked: { id: string; name: string } | null
  battle: BattleCheckpoint; career: CareerCheckpoint | null
}

function asType(value: SQLOutputValue): value is PokemonType {
  return typeof value === 'string' && Object.hasOwn(typeChart, value)
}

function battleSkills(rows: Record<string, SQLOutputValue>[]): BattleSkill[] {
  return rows.flatMap<BattleSkill>(row => {
    if ((row.slot !== 1 && row.slot !== 2) || !asType(row.type) ||
        (row.category !== 'physical' && row.category !== 'special') ||
        Number(row.power) <= 0 || Number(row.base_cooldown) <= 0) return []
    return [{
      slot: row.slot, name: String(row.name), type: row.type, category: row.category,
      power: Number(row.power), accuracy: Number(row.accuracy ?? 100), baseCooldown: Number(row.base_cooldown),
    }]
  }).sort((a, b) => a.slot - b.slot)
}

function partyPokemon(pokemon: ReturnType<PokemonCore['details']>): PartyPokemon {
  return {
    id: pokemon.id, name: String(pokemon.name), types: pokemon.types.filter(asType), capturedAsBoss: pokemon.capturedAsBoss,
    level: pokemon.level, stats: pokemon.stats, skills: battleSkills(pokemon.skills),
  }
}

export class BattleSession {
  private engine: BattleEngine | null = null
  private failure: string | null = null
  private mode: Mode | null = null
  private pending: Pending = null
  private unlocked: { id: string; name: string } | null = null
  private readonly adventure: Adventure
  private readonly career: Career
  private careerRun: CareerRun | null = null
  private lastSavedAt = 0
  private interrupted = false

  constructor(private readonly db: DatabaseSync, private readonly core: PokemonCore) {
    this.adventure = new Adventure(db)
    this.career = new Career(db)
    this.restore()
  }

  save(at = performance.now()) {
    if (!this.mode || !this.engine) {
      this.db.prepare('DELETE FROM battle_checkpoints WHERE player_id = 1').run()
    } else {
      const saved: SessionCheckpoint = {
        version: 1, mode: this.mode, pending: this.pending, unlocked: this.unlocked,
        battle: this.engine.checkpoint(at), career: this.careerRun?.checkpoint(at) ?? null,
      }
      this.db.prepare(`
        INSERT INTO battle_checkpoints VALUES (1, ?)
        ON CONFLICT (player_id) DO UPDATE SET snapshot = excluded.snapshot
      `).run(JSON.stringify(saved))
    }
    this.lastSavedAt = at
  }

  private restore() {
    this.engine = null
    this.careerRun = null
    this.mode = null
    this.pending = null
    this.unlocked = null
    const row = this.db.prepare('SELECT snapshot FROM battle_checkpoints WHERE player_id = 1').get()
    if (!row) return
    try {
      const saved = JSON.parse(String(row.snapshot)) as SessionCheckpoint
      if (saved.version !== 1 || !['training', 'adventure', 'career'].includes(saved.mode)
          || !saved.battle.party.length || !saved.battle.enemy || (saved.mode === 'career' && !saved.career)) {
        throw new Error('Unsupported battle checkpoint')
      }
      const now = performance.now()
      this.mode = saved.mode
      this.pending = saved.pending
      this.unlocked = saved.unlocked
      if (saved.mode === 'career') {
        this.careerRun = CareerRun.restore(saved.career!, now)
        this.engine = this.careerEngine(this.careerRun, [], now, saved.battle)
      } else {
        this.engine = this.fieldEngine(saved.mode, [], now, saved.battle)
      }
      this.lastSavedAt = now
    } catch (error) {
      this.mode = null
      this.careerRun = null
      this.pending = null
      this.unlocked = null
      this.failure = 'The battle could not be resumed. Saved rewards and party progress are still available.'
      console.error('Unable to restore battle checkpoint:', error)
    }
  }

  change<T>(action: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = action()
      this.save()
      this.db.exec('COMMIT')
      this.interrupted = false
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  get locked() {
    const phase = this.engine?.snapshot(performance.now()).phase
    return phase !== undefined && phase !== 'center' && phase !== 'complete'
  }

  get exploring() {
    return this.locked && this.mode === 'adventure'
  }

  get challenging() {
    return this.locked && this.mode === 'career'
  }

  participating(id: number) {
    return Boolean(this.locked && this.engine?.snapshot(performance.now()).party.some(member => member.id === id))
  }

  private party(mode: 'training' | 'adventure' | 'career') {
    const ids = mode === 'training'
      ? this.db.prepare('SELECT id FROM player_pokemon WHERE player_id = 1 ORDER BY is_starter DESC, id LIMIT 3')
        .all().map(row => Number(row.id))
      : this.core.partyIds(mode)
    return ids.map(id => partyPokemon(this.core.details(id)))
  }

  private opponent(encounter: number, averageLevel: number): Opponent {
    const action = this.pending
    const exploring = this.mode === 'adventure'
    if (exploring && action && typeof action === 'object') this.adventure.travel(action.area)
    this.pending = null
    const wild = exploring ? this.adventure.encounter(action === 'boss') : undefined
    const speciesId = wild?.speciesId ?? trainingSpecies[encounter % trainingSpecies.length]
    const level = wild?.level ?? Math.max(1, Math.min(100, Math.round(averageLevel) - 3 + encounter % 3))
    const { opponent, variation, rate } = this.catalogOpponent(speciesId, level)
    return { ...opponent, adventure: wild && { ...wild, variation, rate } }
  }

  private catalogOpponent(speciesId: number, level: number, randomized = false) {
    const species = this.db.prepare('SELECT * FROM pokemon_species WHERE id = ?').get(speciesId)
    if (!species) throw new CoreError('Opponent unavailable in the catalog.', 409)
    const base = Object.fromEntries(statNames.map(stat => [stat, Number(species['base_' + stat])])) as Stats
    const order = randomized ? 'RANDOM()' : 'l.learn_level DESC, m.id'
    const moves = this.db.prepare(`
      SELECT m.* FROM pokemon_learnsets l JOIN moves m ON m.id = l.move_id
      WHERE l.species_id = ? AND l.learn_level <= ? AND m.power > 0 AND m.category IN ('physical', 'special')
        AND COALESCE(m.accuracy, 100) > 0
      ORDER BY ${order} LIMIT 2
    `).all(speciesId, level).map((move, index) => ({ ...move, slot: index + 1 }))
    const skills = battleSkills(moves)
    if (skills.length === 0) throw new CoreError('Opponent has no usable skills.', 409)
    const variation = rollVariation()
    const opponent: Opponent = {
      name: String(species.name), level, types: [species.type_1, species.type_2].filter(asType),
      stats: calculateStats(base, variation, level), skills, baseExperience: Number(species.base_experience),
    }
    return { opponent, variation, rate: Number(species.capture_rate) }
  }

  startCareer(target: unknown) {
    if (this.locked) throw new CoreError('Finish or stop the current battle session first.', 409)
    const party = this.party('career')
    if (!party.length) throw new CoreError('Add a Pokémon to your Career Party first.', 409)
    if (party.some(member => member.skills.length === 0)) throw new CoreError('Equip at least one skill on each party member.', 409)
    const run = this.career.start(target)
    const engine = this.careerEngine(run, party, performance.now())
    this.mode = 'career'
    this.pending = null
    this.failure = null
    this.engine = engine
    this.careerRun = run
    return this.snapshot()
  }

  private careerEngine(run: CareerRun, party: PartyPokemon[], now: number, saved?: BattleCheckpoint) {
    return new BattleEngine(party, (_encounter, _level, at) => {
      const entry = run.next(at)
      const { opponent } = this.catalogOpponent(entry.speciesId, entry.level, true)
      return { ...opponent, trainer: run.current.trainer.name }
    }, (shares, winner, types, _enemy, at) => {
      const victory = run.knockout({ shares, winner, types }, at)
      if (!victory) return { party: shares.map(({ id }) => partyPokemon(this.core.details(id))), rewards: [] }
      const events = [victory.trainer.name + ' was defeated!', '+' + victory.money.toLocaleString('en') + ' Pokédollars.']
      const signals: { kind: 'milestone'; text: string }[] = []
      const reward = this.core.awardBattleVictories(victory.defeats, () => {
        const milestone = this.career.win(victory.trainer, victory.elapsedMs)
        this.adventure.credit(victory.money)
        if (milestone) {
          events.push(milestone)
          signals.push({ kind: 'milestone', text: milestone })
        }
      })
      if (victory.final) run.outcome = 'victory'
      return {
        party: reward.map(entry => partyPokemon(entry.pokemon)), rewards: reward.map(entry => entry.reward),
        events, signals, finished: victory.final,
      }
    }, now, Math.random, () => this.career.end(run, 'defeat'), undefined, true, saved)
  }

  forfeitCareer() {
    if (!this.challenging || !this.careerRun) throw new CoreError('There is no active Career challenge.', 409)
    this.career.end(this.careerRun, 'forfeit')
    this.engine = null
    return this.snapshot()
  }

  start(mode: 'training' | 'adventure' = 'training') {
    if (this.locked) {
      if (this.mode !== mode) throw new CoreError('Stop the current battle session first.', 409)
      return this.snapshot()
    }
    const party = this.party(mode)
    if (!party.length) throw new CoreError('Add a Pokémon to your party before battling.', 409)
    if (party.some(member => member.skills.length === 0)) {
      throw new CoreError('Equip at least one skill before battling.', 409)
    }
    const now = performance.now()
    this.careerRun = null
    if (this.engine && this.mode === mode) {
      this.engine.resume(party, now)
    } else {
      this.mode = mode
      this.engine = this.fieldEngine(mode, party, now)
    }
    this.failure = null
    return this.snapshot()
  }

  private fieldEngine(mode: 'training' | 'adventure', party: PartyPokemon[], now: number, saved?: BattleCheckpoint) {
    return new BattleEngine(party, (encounter, level) => this.opponent(encounter, level),
        (shares, winner, types, enemy) => {
          const wild = enemy.adventure
          let effects: ReturnType<Adventure['reward']> | undefined
          const result = this.core.awardBattleVictory(shares, winner, types, capture => {
            if (wild) effects = this.adventure.reward(wild, wild.rate, wild.variation, enemy.name, capture)
          })
          if (effects?.unlocked) this.unlocked = effects.unlocked
          return {
            party: result.map(entry => partyPokemon(entry.pokemon)), rewards: result.map(entry => entry.reward),
            events: effects?.events, heal: effects?.heal, signals: effects?.signals,
          }
        }, now, Math.random, enemy => {
          this.pending = null
          if (enemy.adventure) this.adventure.defeat(enemy.adventure)
        }, mode === 'adventure' ? () => {
          const center = this.pending === 'center'
          if (center) this.pending = null
          return { members: this.party('adventure'), center }
        } : undefined, false, saved)
  }

  enterBoss() {
    if (this.locked && this.mode !== 'adventure') throw new CoreError('Finish or stop the current battle session first.', 409)
    if (this.pending || (this.locked && this.engine?.snapshot(performance.now()).enemy.rarity === 'boss')) {
      throw new CoreError('The next encounter is already scheduled.', 409)
    }
    if (!this.adventure.bossReady()) throw new CoreError('Win five encounters to open the Boss Room.', 409)
    this.pending = 'boss'
    if (this.locked) return this.snapshot()
    try {
      return this.start('adventure')
    } catch (error) {
      this.pending = null
      throw error
    }
  }

  travel(target: unknown) {
    if (this.locked && this.mode !== 'adventure') throw new CoreError('Finish or stop the current battle session first.', 409)
    const area = this.adventure.available(target)
    if (this.pending) throw new CoreError('The next encounter is already scheduled.', 409)
    if (area.id === this.adventure.current.id) return this.snapshot()
    if (this.locked) this.pending = { area: area.id }
    else this.adventure.travel(area.id)
    this.unlocked = null
    return this.snapshot()
  }

  stay() {
    this.unlocked = null
    return this.snapshot()
  }

  visitCenter() {
    if (!this.locked) {
      if (!this.core.partyIds('adventure').length) throw new CoreError('Add a Pokémon to your party before healing.', 409)
      if (this.mode === 'adventure') this.engine?.healAtCenter()
      return this.snapshot()
    }
    if (!this.exploring) throw new CoreError('Finish or stop the current battle session first.', 409)
    if (this.pending) throw new CoreError('The next encounter is already scheduled.', 409)
    this.pending = 'center'
    return this.snapshot()
  }

  buy(ball: unknown, quantity: unknown) {
    this.adventure.purchase(ball, quantity)
    return this.snapshot()
  }

  buyBasket(items: unknown) {
    this.adventure.purchaseBasket(items)
    return this.snapshot()
  }

  configureCapture(mode: unknown, choices: unknown) {
    this.adventure.configure(mode, choices)
    return this.snapshot()
  }

  tick() {
    if (!this.engine || this.interrupted) return
    const engine = this.engine
    const now = performance.now()
    const due = engine.due(now)
    const periodic = now - this.lastSavedAt >= 30_000 && this.locked
    if (!due && !periodic) return
    try {
      this.db.exec('BEGIN IMMEDIATE')
      const before = engine.signature
      if (due) engine.advance(now)
      if (periodic || engine.signature !== before) this.save(now)
      this.db.exec('COMMIT')
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      console.error('Battle processing failed', error)
      this.restore()
      this.interrupted = true
      this.failure = 'An error interrupted the battle. The most recent valid checkpoint was restored.'
    }
  }

  stop() {
    this.engine = null
    this.mode = null
    this.pending = null
    this.unlocked = null
    this.careerRun = null
    this.failure = null
    return this.snapshot()
  }

  snapshot() {
    const hasProfile = this.db.prepare('SELECT 1 FROM players WHERE id = 1').get() !== undefined
    return {
      battle: this.engine?.snapshot(performance.now()) ?? null,
      failure: this.failure,
      mode: this.mode,
      adventure: hasProfile ? { ...this.adventure.view(), pending: this.pending, unlocked: this.unlocked } : null,
      career: hasProfile ? this.career.view(this.careerRun) : null,
    }
  }
}
