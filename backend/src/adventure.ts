import type { DatabaseSync } from 'node:sqlite'
import { campaign, pickEncounter, type Area, type Rarity } from './adventureMap.js'
import { CoreError, type CapturePokemon } from './pokemonCore.js'
import type { Stats } from './pokemonRules.js'
import type { BattleSignal } from './battleEngine.js'

export const balls = {
  poke: { name: 'Poké Ball', price: 200, multiplier: 1 },
  great: { name: 'Great Ball', price: 600, multiplier: 1.5 },
  ultra: { name: 'Ultra Ball', price: 1200, multiplier: 2 },
} as const
type Ball = keyof typeof balls
type BallPreference = Ball | 'any'
export const defaultBalls: Record<Rarity, BallPreference> = {
  common: 'poke', uncommon: 'poke', rare: 'great', epic: 'ultra', ultraRare: 'ultra', boss: 'ultra',
}
type CaptureMode = 'all' | 'new' | 'disabled'
type Save = { area_id: string; furthest_area: number; money: number; capture_mode: CaptureMode; capture_balls: string }

export type Encounter = {
  areaId: string
  speciesId: number
  level: number
  rarity: Rarity
  trainer?: string
}

export function captureChance(rate: number, ball: Ball) {
  return Math.min(1, Math.max(0, rate / 255 * 0.3 * balls[ball].multiplier))
}

export class Adventure {
  constructor(private readonly db: DatabaseSync, private readonly playerId = 1, private readonly random = Math.random) {}

  private save(): Save {
    const get = this.db.prepare('SELECT * FROM adventure_saves WHERE player_id = ?')
    const existing = get.get(this.playerId)
    if (existing) return existing as Save
    this.db.prepare(`
      INSERT OR IGNORE INTO adventure_saves (player_id)
      SELECT id FROM players WHERE id = ?
    `).run(this.playerId)
    const row = get.get(this.playerId)
    if (!row) throw new CoreError('Create a trainer first.', 409)
    return row as Save
  }

  get current() {
    return this.area(this.save().area_id)
  }

  private area(areaId: string) {
    const area = campaign.find(area => area.id === areaId)
    if (!area) throw new CoreError('Unknown area.', 404)
    return area
  }

  private initialize(area: Area) {
    this.db.prepare(`
      INSERT OR IGNORE INTO adventure_areas (player_id, area_id, boss_ready) VALUES (?, ?, ?)
    `).run(this.playerId, area.id, Number(Boolean(area.boss.trainer)))
  }

  private progress(area: Area) {
    const get = this.db.prepare('SELECT * FROM adventure_areas WHERE player_id = ? AND area_id = ?')
    const row = get.get(this.playerId, area.id)
    if (row) return row
    this.initialize(area)
    return get.get(this.playerId, area.id)!
  }

  available(target: unknown) {
    const index = campaign.findIndex(area => area.id === target)
    if (index < 0) throw new CoreError('Unknown area.', 404)
    if (index > this.save().furthest_area) throw new CoreError('This area is still locked.', 409)
    return campaign[index]
  }

  travel(target: unknown) {
    const area = this.available(target)
    this.db.prepare('UPDATE adventure_saves SET area_id = ? WHERE player_id = ?').run(area.id, this.playerId)
    this.initialize(area)
  }

  view() {
    const save = this.save()
    const area = this.area(save.area_id)
    const row = this.progress(area)
    const stock = this.db.prepare('SELECT ball, quantity FROM adventure_balls WHERE player_id = ?')
      .all(this.playerId)
    return {
      area: {
        id: area.id, name: area.name, biome: area.biome, levels: area.levels,
        bossLevel: area.boss.level, bossTrainer: area.boss.trainer ?? null,
      },
      areas: campaign.map((entry, index) => ({ id: entry.id, name: entry.name, unlocked: index <= save.furthest_area })),
      progress: { wins: Number(row.wins), losses: Number(row.losses), cycle: Number(row.cycle_wins),
        bossWins: Number(row.boss_wins), bossReady: Boolean(row.boss_ready) },
      money: save.money,
      captureMode: save.capture_mode,
      captureBalls: { ...defaultBalls, ...JSON.parse(save.capture_balls) } as typeof defaultBalls,
      stock: (Object.keys(balls) as Ball[]).map(key => ({
        id: key, name: balls[key].name, price: balls[key].price,
        quantity: Number(stock.find(row => row.ball === key)?.quantity ?? 0),
      })),
    }
  }

  configure(mode: unknown, choices: unknown) {
    if (mode !== 'all' && mode !== 'new' && mode !== 'disabled') throw new CoreError('Invalid capture mode.')
    if (!choices || typeof choices !== 'object') throw new CoreError('Select a Ball for each encounter rarity.')
    const submitted = choices as Record<string, unknown>
    const selected = Object.fromEntries(Object.keys(defaultBalls).map(rarity => {
      const ball = submitted[rarity]
      if (typeof ball !== 'string' || (ball !== 'any' && !Object.hasOwn(balls, ball))) {
        throw new CoreError('Invalid Ball selection.')
      }
      return [rarity, ball]
    }))
    this.save()
    this.db.prepare('UPDATE adventure_saves SET capture_mode = ?, capture_balls = ? WHERE player_id = ?')
      .run(mode, JSON.stringify(selected), this.playerId)
  }

  purchase(ball: unknown, quantity: unknown) {
    if (typeof ball !== 'string' || !Object.hasOwn(balls, ball) ||
        typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) {
      throw new CoreError('Choose a Ball and an amount from 1 to 99.')
    }
    this.purchaseBasket({ [ball]: quantity })
  }

  purchaseBasket(basket: unknown) {
    if (!basket || typeof basket !== 'object' || Array.isArray(basket)) throw new CoreError('Choose Balls to purchase.')
    const items = Object.entries(basket).map(([ball, quantity]) => {
      if (!Object.hasOwn(balls, ball) || typeof quantity !== 'number' ||
          !Number.isSafeInteger(quantity) || quantity < 0 || quantity > 99) {
        throw new CoreError('Choose quantities from 0 to 99 for each Ball.')
      }
      return { ball, quantity, price: balls[ball as Ball].price }
    }).filter(item => item.quantity > 0)
    if (!items.length) throw new CoreError('Choose at least one Ball.')
    const price = items.reduce((total, item) => total + item.price * item.quantity, 0)
    this.save()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const paid = this.db.prepare('UPDATE adventure_saves SET money = money - ? WHERE player_id = ? AND money >= ?')
        .run(price, this.playerId, price)
      if (!paid.changes) throw new CoreError('Not enough Pokédollars.', 409)
      const add = this.db.prepare(`
        INSERT INTO adventure_balls (player_id, ball, quantity) VALUES (?, ?, ?)
        ON CONFLICT (player_id, ball) DO UPDATE SET quantity = quantity + excluded.quantity
      `)
      for (const { ball, quantity } of items) add.run(this.playerId, ball, quantity)
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  bossReady() {
    return Boolean(this.progress(this.current).boss_ready)
  }

  encounter(boss: boolean): Encounter {
    const area = this.current
    this.initialize(area)
    if (boss) {
      const consumed = this.db.prepare(`
        UPDATE adventure_areas SET boss_ready = 0, boss_attempts = boss_attempts + 1, cycle_wins = 0
        WHERE player_id = ? AND area_id = ? AND boss_ready = 1
      `).run(this.playerId, area.id)
      if (!consumed.changes) throw new CoreError('Win five encounters to open the Boss Room.', 409)
      return { areaId: area.id, ...area.boss, rarity: 'boss' }
    }
    const minimumLevel = this.db.prepare(`
      SELECT MIN(required_level) AS level FROM evolution_rules WHERE to_species_id = ? AND method = 'level'
    `)
    const minimum = new Map(area.pool.map(([id]) => [id, Number(minimumLevel.get(id)?.level ?? 1)]))
    return { areaId: area.id, ...pickEncounter(area, this.random, minimum) }
  }

  defeat(encounter: Encounter) {
    this.db.prepare('UPDATE adventure_areas SET losses = losses + 1 WHERE player_id = ? AND area_id = ?')
      .run(this.playerId, encounter.areaId)
  }

  credit(amount: number) {
    this.save()
    this.db.prepare('UPDATE adventure_saves SET money = money + ? WHERE player_id = ?').run(amount, this.playerId)
  }

  // Called inside the XP transaction so a win, payment, Ball use, and capture commit together.
  reward(encounter: Encounter, rate: number, variation: Stats, enemyName: string,
    capture: CapturePokemon) {
    const save = this.save()
    const area = this.area(encounter.areaId)
    const boss = encounter.rarity === 'boss'
    const money = encounter.level * (encounter.trainer ? 30 : boss ? 50 : 10)
    const events = ['+' + money.toLocaleString('en') + ' Pokédollars.']
    const signals: BattleSignal[] = []
    this.credit(money)
    let unlocked: { id: string; name: string } | null = null
    let heal = false
    if (boss) {
      this.db.prepare('UPDATE adventure_areas SET boss_wins = boss_wins + 1 WHERE player_id = ? AND area_id = ?')
        .run(this.playerId, area.id)
      const index = campaign.indexOf(area)
      const next = campaign[index + 1]
      if (next && index === save.furthest_area) {
        this.db.prepare('UPDATE adventure_saves SET furthest_area = ? WHERE player_id = ?').run(index + 1, this.playerId)
        unlocked = { id: next.id, name: next.name }
        events.push(next.name + ' unlocked!')
        signals.push({ kind: 'milestone', text: events.at(-1)! })
      } else if (!next && index === save.furthest_area) {
        events.push('Kanto Adventure complete!')
        signals.push({ kind: 'milestone', text: events.at(-1)! })
      }
    } else {
      const progress = this.db.prepare(`
        UPDATE adventure_areas SET wins = wins + 1, cycle_wins = (cycle_wins + 1) % 5,
          boss_ready = CASE WHEN cycle_wins = 4 THEN 1 ELSE boss_ready END
        WHERE player_id = ? AND area_id = ? RETURNING cycle_wins
      `).get(this.playerId, area.id)
      heal = progress?.cycle_wins === 0
    }
    const caught = this.attemptCapture(save, encounter, rate, variation, capture)
    if (caught === 'new' || caught === 'captured') {
      events.push(enemyName + ' was captured and sent to the PC!')
      signals.push({ kind: caught === 'new' ? 'milestone' : 'capture', text: events.at(-1)! })
    } else if (caught === 'escaped') {
      events.push(enemyName + ' escaped.')
    }
    return { events, heal, unlocked, signals }
  }

  private attemptCapture(save: Save, encounter: Encounter, rate: number, variation: Stats,
    capture: CapturePokemon) {
    if (encounter.trainer || save.capture_mode === 'disabled') return 'skipped'
    const owned = this.db.prepare(`
        SELECT 1 FROM adventure_dex WHERE player_id = ? AND species_id = ?
        UNION SELECT 1 FROM players WHERE id = ? AND starter_species_id = ?
        UNION SELECT 1 FROM player_pokemon WHERE player_id = ? AND species_id = ?
    `).get(this.playerId, encounter.speciesId, this.playerId, encounter.speciesId, this.playerId, encounter.speciesId)
    if (owned && save.capture_mode === 'new') return 'skipped'
    const selected = { ...defaultBalls, ...JSON.parse(save.capture_balls) } as typeof defaultBalls
    const preference = selected[encounter.rarity]
    const spent = this.db.prepare(`
      UPDATE adventure_balls SET quantity = quantity - 1
      WHERE player_id = ? AND quantity > 0 AND ball = CASE WHEN ? = 'any' THEN (
        SELECT ball FROM adventure_balls WHERE player_id = ? AND quantity > 0
        ORDER BY CASE ball WHEN 'poke' THEN 1 WHEN 'great' THEN 2 ELSE 3 END
        LIMIT 1
      ) ELSE ? END
      RETURNING ball
    `).get(this.playerId, preference, this.playerId, preference) as { ball: Ball } | undefined
    if (!spent) return 'skipped'
    if (this.random() >= captureChance(rate, spent.ball)) return 'escaped'
    capture(encounter.speciesId, encounter.level, variation, encounter.areaId, encounter.rarity === 'boss')
    return owned ? 'captured' : 'new'
  }
}
