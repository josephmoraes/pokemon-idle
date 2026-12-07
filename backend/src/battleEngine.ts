import { areaExperience, battleExperience, cooldownMs, experienceShares, rollAttack, type Combatant, type BattleSkill } from './battleRules.js'
import { typeEffectiveness } from './pokemonRules.js'
import { randomUUID } from 'node:crypto'
import type { Stats } from './pokemonRules.js'
import type { Encounter } from './adventure.js'
import { campaign } from './adventureMap.js'

type BattlePokemon = Combatant & { capturedAsBoss?: boolean }
export type PartyPokemon = BattlePokemon & { id: number }
export type Opponent = Combatant & {
  baseExperience: number
  adventure?: Encounter & { rate: number; variation: Stats }
  trainer?: string
}
export type Reward = { id: number; name: string; xp: number; level: number; previousLevel: number }
type Phase = 'fighting' | 'switching' | 'victory' | 'walking' | 'center' | 'complete'
type Fighter = BattlePokemon & { hp: number; readyAt: number[]; nextAttack: number }
type Member = Fighter & { id: number; recoverAt: number | null }
type Enemy = Fighter & Opponent

export type BattleCheckpoint = {
  at: number; id: string; party: Member[]; resting: [number, Member][]; enemy: Enemy
  active: number; phase: Phase; transitionAt: number | null
  wins: number; streak: number; encounter: number; terrain: number
  events: Event[]; eventId: number; rewards: Reward[]
}
export type BattleSignal = { text: string; kind: 'capture' | 'milestone' }
type Side = 'player' | 'enemy'
type Event = { id: number; text: string; kind: 'hit' | 'critical' | 'miss' | 'immune' | 'status' | 'heal' | BattleSignal['kind']
  actor?: Side; target?: Side; damage?: number; notify?: boolean
  move?: Pick<BattleSkill, 'type' | 'category'>; encounter?: number }

function fighter<T extends Combatant>(pokemon: T) {
  return { ...pokemon, hp: pokemon.stats.hp, readyAt: [] as number[], nextAttack: 0 }
}

function prepare(pokemon: Fighter, at: number, immediate = false) {
  pokemon.nextAttack = at
  pokemon.readyAt = pokemon.skills.map(skill => at + (immediate ? 0 : cooldownMs(skill, pokemon.stats.speed)))
}

function nextSkill(pokemon: Fighter) {
  let slot = 0
  for (let i = 1; i < pokemon.readyAt.length; i++) {
    if (pokemon.readyAt[i] < pokemon.readyAt[slot]) slot = i
  }
  return { slot, time: Math.max(pokemon.nextAttack, pokemon.readyAt[slot] ?? Infinity) }
}

function canDamage(attacker: Fighter, defender: Fighter) {
  return attacker.skills.some(skill => skill.accuracy > 0 && typeEffectiveness(skill.type, defender.types) > 0)
}

export class BattleEngine {
  private id: string = randomUUID()
  private party: Member[]
  private readonly resting = new Map<number, Member>()
  private enemy!: Enemy
  private active = 0
  private phase: Phase = 'fighting'
  private transitionAt = Infinity
  private wins = 0
  private streak = 0
  private encounter = 0
  private terrain = 0
  private events: Event[] = []
  private eventId = 0
  private rewards: Reward[] = []

  constructor(
    party: PartyPokemon[],
    private readonly opponent: (encounter: number, averageLevel: number, at: number) => Opponent,
    private readonly award: (shares: ReturnType<typeof experienceShares>, winner: number,
      types: Combatant['types'], opponent: Opponent, at: number) => {
        party: PartyPokemon[]; rewards: Reward[]; heal?: boolean; events?: string[]; finished?: boolean; signals?: BattleSignal[]
      },
    now: number,
    private readonly random = Math.random,
    private readonly onDefeat?: (opponent: Opponent) => void,
    private readonly nextParty?: () => { members: PartyPokemon[]; center: boolean },
    private readonly trainerBattle = false,
    saved?: BattleCheckpoint,
  ) {
    this.party = party.map(pokemon => ({ ...fighter(pokemon), recoverAt: null }))
    if (saved) this.restore(saved, now)
    else this.startEncounter(now)
  }

  checkpoint(at: number): BattleCheckpoint {
    return {
      at, id: this.id, party: this.party, resting: [...this.resting], enemy: this.enemy,
      active: this.active, phase: this.phase, transitionAt: Number.isFinite(this.transitionAt) ? this.transitionAt : null,
      wins: this.wins, streak: this.streak, encounter: this.encounter, terrain: this.terrain,
      events: this.events, eventId: this.eventId, rewards: this.rewards,
    }
  }

  private restore(saved: BattleCheckpoint, now: number) {
    const offset = now - saved.at
    const shift = <T extends Fighter>(fighter: T): T => ({
      ...fighter, nextAttack: fighter.nextAttack + offset, readyAt: fighter.readyAt.map(time => time + offset),
    })
    const member = (pokemon: Member): Member => ({
      ...shift(pokemon), recoverAt: pokemon.recoverAt === null ? null : pokemon.recoverAt + offset,
    })
    this.id = saved.id
    this.party = saved.party.map(member)
    for (const [id, pokemon] of saved.resting) this.resting.set(id, member(pokemon))
    this.enemy = shift(saved.enemy)
    this.active = saved.active
    this.phase = saved.phase
    this.transitionAt = saved.transitionAt === null ? Infinity : saved.transitionAt + offset
    this.wins = saved.wins
    this.streak = saved.streak
    this.encounter = saved.encounter
    this.terrain = saved.terrain
    this.events = saved.events
    this.eventId = saved.eventId
    this.rewards = saved.rewards
  }

  get signature() {
    return this.phase + ':' + this.encounter + ':' + this.wins
  }

  due(now: number) {
    if (this.phase === 'center' || this.phase === 'complete') return false
    if (this.transitionAt <= now || this.party.some(member => member.recoverAt !== null && member.recoverAt <= now)) return true
    if (this.phase !== 'fighting') return false
    return Math.min(nextSkill(this.party[this.active]).time, nextSkill(this.enemy).time) <= now
  }

  private log(text: string, kind: Event['kind'] = 'status', detail?: Omit<Event, 'id' | 'text' | 'kind'>) {
    this.events = [...this.events.slice(-19), { id: ++this.eventId, text, kind, ...detail }]
  }

  private healParty() {
    for (const member of this.party) {
      member.hp = member.stats.hp
      member.recoverAt = null
    }
  }

  private startEncounter(at: number, updateParty = false) {
    if (updateParty && this.nextParty) {
      const next = this.nextParty()
      const active = new Map(this.party.map(member => [member.id, member]))
      const incoming = new Set(next.members.map(member => member.id))
      for (const member of this.party) {
        if (!incoming.has(member.id)) this.resting.set(member.id, member)
      }
      this.party = next.members.map(member => {
        const previous = active.get(member.id) ?? this.resting.get(member.id)
        this.resting.delete(member.id)
        if (!previous || (previous.recoverAt !== null && at >= previous.recoverAt)) {
          return { ...fighter(member), recoverAt: null }
        }
        const hp = previous.hp === 0 ? 0 : Math.min(member.stats.hp, previous.hp + member.stats.hp - previous.stats.hp)
        return { ...previous, ...member, hp }
      })
      if (next.center || !this.party.some(member => member.hp > 0)) {
        this.healAtCenter()
        return
      }
    }
    const averageLevel = this.party.reduce((sum, member) => sum + member.level, 0) / this.party.length
    const previousTrainer = this.enemy?.trainer
    this.enemy = fighter(this.opponent(this.encounter++, averageLevel, at))
    const substitution = this.trainerBattle && previousTrainer !== undefined && this.enemy.trainer === previousTrainer
    if (!this.trainerBattle || !previousTrainer || this.party[this.active].hp === 0) {
      this.active = this.party.findIndex(member => member.hp > 0)
    }
    this.phase = 'fighting'
    this.transitionAt = Infinity
    this.rewards = []
    if (substitution) this.party[this.active].nextAttack = Math.max(at, this.party[this.active].nextAttack)
    else prepare(this.party[this.active], at)
    prepare(this.enemy, at, substitution)
    const trainer = this.enemy.trainer ?? this.enemy.adventure?.trainer
    this.log(trainer ? trainer + ' sent out ' + this.enemy.name + '!' : 'A wild ' + this.enemy.name + ' appeared!')
  }

  private center(message: string, defeat = true) {
    if (defeat) this.onDefeat?.(this.enemy)
    this.phase = 'center'
    this.transitionAt = Infinity
    this.streak = 0
    this.active = 0
    this.healParty()
    this.log(message, defeat ? 'status' : 'heal')
  }

  healAtCenter() {
    this.center('Party healed at the Pokémon Center.', false)
  }

  resume(party: PartyPokemon[], at: number) {
    this.resting.clear()
    this.party = party.map(pokemon => ({ ...fighter(pokemon), recoverAt: null }))
    this.startEncounter(at)
  }

  private win(at: number) {
    const winner = this.party[this.active]
    const xp = battleExperience(this.enemy.baseExperience, this.enemy.level)
    const areaId = this.enemy.adventure?.areaId
    const areaMaxLevel = areaId ? campaign.find(area => area.id === areaId)?.levels[1] : undefined
    const shares = experienceShares(this.party.map(member => member.id), winner.id, xp)
    if (areaMaxLevel !== undefined) {
      shares.forEach((share, index) => {
        share.amount = areaExperience(share.amount, this.party[index].level, areaMaxLevel)
      })
    }
    const result = this.award(shares, winner.id, this.enemy.types, this.enemy, at)
    this.party = this.party.map((member, index) => {
      const updated = result.party[index]
      const growth = this.trainerBattle ? 0 : updated.stats.hp - member.stats.hp
      const hp = member.hp === 0 ? 0 : Math.min(updated.stats.hp, member.hp + growth)
      return { ...member, ...updated, hp }
    })
    this.rewards = result.rewards
    this.wins++
    this.streak++
    this.log(this.enemy.name + ' fainted.', 'status', { target: 'enemy' })
    if (areaMaxLevel !== undefined && shares[this.active].amount === 0 && winner.level > areaMaxLevel) {
      this.log(winner.name + ' earns no XP here. Travel to a higher-level area.')
    }
    for (const reward of this.rewards) {
      if (reward.xp === 0) continue
      this.log(reward.name + ' gained ' + reward.xp + ' XP.' +
        (reward.level > reward.previousLevel ? ' Reached Level ' + reward.level + '!' : ''))
    }
    const signals = new Map(result.signals?.map(signal => [signal.text, signal.kind]))
    for (const event of result.events ?? []) {
      const kind = signals.get(event)
      this.log(event, kind, kind === 'milestone' ? { notify: true } : undefined)
    }
    if (!this.trainerBattle && (result.heal ?? this.streak === 5)) {
      this.healParty()
      this.streak = 0
      this.terrain = 1 - this.terrain
      this.log('Five wins in a row. The party recovered!')
    }
    this.phase = result.finished ? 'complete' : 'victory'
    this.transitionAt = result.finished ? Infinity : at + 1000
  }

  private attack(attacker: Fighter, defender: Fighter, slot: number, at: number) {
    const skill = attacker.skills[slot]
    const result = rollAttack(attacker, defender, skill, this.random)
    attacker.readyAt[slot] = at + cooldownMs(skill, attacker.stats.speed)
    attacker.nextAttack = at + 500
    defender.hp = Math.max(0, defender.hp - result.damage)
    const action = attacker.name + ' used ' + skill.name + '. '
    const actor = attacker === this.enemy ? 'enemy' : 'player'
    const target = actor === 'player' ? 'enemy' : 'player'
    const detail = { actor, target, damage: result.damage, move: { type: skill.type, category: skill.category }, encounter: this.encounter } as const
    if (result.result === 'miss') this.log(action + 'Miss!', 'miss', detail)
    else if (result.result === 'immune') this.log(action + defender.name + ' is immune.', 'immune', detail)
    else this.log(action + (result.result === 'critical' ? 'Critical hit! ' : '') + result.damage + ' damage.' +
      (result.effectiveness > 1 ? ' Super effective!' : result.effectiveness < 1 ? ' Not very effective.' : ''), result.result, detail)
  }

  advance(now: number) {
    // Process scheduled events in order even if a renderer is hidden or frames are delayed.
    for (let events = 0; events < 100 && this.phase !== 'center' && this.phase !== 'complete'; events++) {
      const player = this.party[this.active]
      const ready = nextSkill(player)
      const enemy = nextSkill(this.enemy)
      const recovering = this.party.reduce<Member | undefined>((earliest, member) =>
        member.recoverAt !== null && (!earliest || member.recoverAt < earliest.recoverAt!) ? member : earliest, undefined)
      const recovery = recovering?.recoverAt ?? Infinity
      if (this.phase === 'fighting' && !canDamage(this.enemy, player) && !canDamage(player, this.enemy)) {
        this.center('Neither side can deal damage. Returned to the Pokémon Center.')
        return
      }
      const attackAt = this.phase === 'fighting' ? Math.min(ready.time, enemy.time) : Infinity
      const at = Math.min(attackAt, recovery, this.transitionAt)
      if (!Number.isFinite(at) || at > now) return
      if (recovering && recovery === at) {
        recovering.hp = recovering.stats.hp
        recovering.recoverAt = null
        this.log(recovering.name + ' recovered.')
        continue
      }
      if (this.transitionAt === at) {
        if (this.phase === 'victory') {
          if (this.trainerBattle) this.startEncounter(at)
          else {
            this.phase = 'walking'
            this.transitionAt = at + 2000
          }
        } else if (this.phase === 'walking') {
          this.startEncounter(at, true)
        } else if (this.phase === 'switching') {
          this.active = this.party.findIndex(member => member.hp > 0)
          this.phase = 'fighting'
          this.transitionAt = Infinity
          prepare(this.party[this.active], at, true)
          this.log(this.party[this.active].name + ' joined the battle.')
        }
        continue
      }
      const playerFirst = ready.time < enemy.time ||
        (ready.time === enemy.time && player.stats.speed >= this.enemy.stats.speed)
      if (playerFirst) {
        this.attack(player, this.enemy, ready.slot, at)
        if (this.enemy.hp === 0) this.win(at)
      } else {
        this.attack(this.enemy, player, enemy.slot, at)
        if (player.hp !== 0) continue
        this.log(player.name + ' fainted.', 'status', { target: 'player' })
        if (!this.party.some(member => member.hp > 0)) {
          this.center('Party defeated. Returned to the Pokémon Center.')
          return
        }
        player.recoverAt = this.trainerBattle ? null : at + 60_000
        this.phase = 'switching'
        this.transitionAt = at + 1000
        // The enemy does not attack during replacement. Its HP and individual cooldowns carry over.
        this.enemy.nextAttack = Math.max(this.enemy.nextAttack, this.transitionAt + 500)
      }
    }
  }

  snapshot(now: number) {
    const view = (pokemon: Fighter) => ({
      name: pokemon.name,
      level: pokemon.level,
      hp: pokemon.hp,
      maxHp: pokemon.stats.hp,
      types: pokemon.types,
      skills: pokemon.skills.map((skill, index) => ({
        slot: skill.slot,
        name: skill.name,
        type: skill.type,
        cooldownMs: cooldownMs(skill, pokemon.stats.speed),
        remainingMs: Math.max(0, Math.max(pokemon.readyAt[index] ?? now, pokemon.nextAttack) - now),
      })),
    })
    return {
      id: this.id,
      phase: this.phase,
      party: this.party.map((member, index) => ({
        ...view(member), id: member.id, capturedAsBoss: Boolean(member.capturedAsBoss), active: index === this.active && this.phase !== 'switching',
        recoveryMs: Math.max(0, (member.recoverAt ?? now) - now),
      })),
      enemy: {
        ...view(this.enemy),
        rarity: this.enemy.adventure?.rarity,
        trainer: this.enemy.trainer ?? this.enemy.adventure?.trainer,
      },
      wins: this.wins,
      streak: this.streak,
      encounter: this.encounter,
      terrain: this.terrain,
      events: this.events,
      rewards: this.rewards,
    }
  }
}
