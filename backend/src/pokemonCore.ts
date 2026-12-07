import type { DatabaseSync } from 'node:sqlite'
import { calculateStats, experienceAtLevel, rollVariation, statNames, type Stats } from './pokemonRules.js'
import { cooldownMs } from './battleRules.js'

export const starterIds = [1, 4, 7] as const
const STARTER_LEVEL = 5

type Pokemon = {
  id: number
  species_id: number
  level: number
  experience: number
  variation: string
  growth_rate: string
  obtained_at: string | null
  origin_area: string | null
  captured_as_boss: number
}

export const partyLimits = { adventure: 3, career: 6 } as const
export type PartyMode = keyof typeof partyLimits
export type BattleDefeat = {
  shares: { id: number; amount: number }[]
  winner: number
  types: readonly string[]
}
export type CapturePokemon = (species: number, level: number, variation: Stats, origin: string, capturedAsBoss: boolean) => number

type Evolution = {
  id: number
  to_species_id: number
  name: string
  method: string
  required_level: number | null
  required_type: string | null
  required_victories: number | null
  victories: number
}

export class CoreError extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}

export class PokemonCore {
  constructor(private readonly db: DatabaseSync, private readonly playerId = 1) {}

  private transaction<T>(operation: () => T): T {
    const nested = this.db.isTransaction
    if (nested) this.db.exec('SAVEPOINT pokemon_core')
    else this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = operation()
      this.db.exec(nested ? 'RELEASE pokemon_core' : 'COMMIT')
      return result
    } catch (error) {
      this.db.exec(nested ? 'ROLLBACK TO pokemon_core; RELEASE pokemon_core' : 'ROLLBACK')
      throw error
    }
  }

  starters() {
    return this.db.prepare(`
      SELECT id, name, type_1, type_2 FROM pokemon_species WHERE id IN (?, ?, ?) ORDER BY id
    `).all(...starterIds)
  }

  private pokemon(id: number): Pokemon {
    const pokemon = this.db.prepare(`
      SELECT p.*, s.growth_rate FROM player_pokemon p
      JOIN pokemon_species s ON s.id = p.species_id
      WHERE p.id = ? AND p.player_id = ?
    `).get(id, this.playerId) as Pokemon | undefined
    if (!pokemon) throw new CoreError('Pokémon not found.', 404)
    return pokemon
  }

  private unlock(id: number, species: number, level: number) {
    this.db.prepare(`
      INSERT INTO pokemon_skills (pokemon_id, move_id)
      SELECT ?, move_id FROM pokemon_learnsets WHERE species_id = ? AND learn_level <= ?
      ON CONFLICT (pokemon_id, move_id) DO NOTHING
    `).run(id, species, level)
  }

  profile() {
    const player = this.db.prepare('SELECT id, name, starter_species_id FROM players WHERE id = ?').get(this.playerId)
    if (!player) return null
    const pokemon = this.db.prepare('SELECT id FROM player_pokemon WHERE player_id = ? ORDER BY is_starter DESC, id')
      .all(this.playerId).map(row => this.details(Number(row.id)))
    const discovered = this.db.prepare('SELECT COUNT(*) AS total FROM adventure_dex WHERE player_id = ?').get(this.playerId)
    const catalog = this.db.prepare('SELECT COUNT(*) AS total FROM pokemon_species').get()
    return {
      id: Number(player.id), name: String(player.name), starterSpeciesId: Number(player.starter_species_id), pokemon,
      parties: { adventure: this.partyIds('adventure'), career: this.partyIds('career') },
      dex: { discovered: Number(discovered?.total), total: Number(catalog?.total) },
    }
  }

  createProfile(name: unknown, starter: unknown) {
    if (typeof name !== 'string' || !name.trim() || [...name.trim()].length > 32) {
      throw new CoreError('Enter a name between 1 and 32 characters.')
    }
    if (!starterIds.some(id => id === starter)) throw new CoreError('Choose a valid starter.')
    return this.transaction(() => {
      if (this.db.prepare('SELECT 1 FROM players WHERE id = ?').get(this.playerId)) {
        throw new CoreError('This save already has a player.', 409)
      }
      const speciesId = Number(starter)
      if (!this.db.prepare('SELECT 1 FROM pokemon_species WHERE id = ?').get(speciesId)) {
        throw new CoreError('Species unavailable in the catalog.', 409)
      }
      this.db.prepare('INSERT INTO players(id, name, starter_species_id) VALUES (?, ?, ?)')
        .run(this.playerId, name.trim(), speciesId)
      const starterId = this.createPokemon(speciesId, STARTER_LEVEL, true, undefined, 'pallet-town')
      this.db.prepare("INSERT INTO parties VALUES (?, 'adventure'), (?, 'career')").run(this.playerId, this.playerId)
      this.db.prepare("INSERT INTO party_members VALUES (?, 'adventure', 1, ?), (?, 'career', 1, ?)")
        .run(this.playerId, starterId, this.playerId, starterId)
      return this.profile()
    })
  }

  private createPokemon(speciesId: number, level: number, isStarter: boolean, variation = rollVariation(), origin: string | null = null, capturedAsBoss = false) {
    const species = this.db.prepare('SELECT growth_rate FROM pokemon_species WHERE id = ?').get(speciesId)
    if (!species) throw new CoreError('Species unavailable in the catalog.', 409)
    const id = Number(this.db.prepare('UPDATE pokemon_identity SET last_id = last_id + 1 WHERE id = 1 RETURNING last_id').get()!.last_id)
    this.db.prepare(`
      INSERT INTO player_pokemon (id, player_id, species_id, level, experience, variation, is_starter, origin_area, captured_as_boss, obtained_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    `).run(id, this.playerId, speciesId, level, experienceAtLevel(level, String(species.growth_rate)),
      JSON.stringify(variation), Number(isStarter), origin, Number(capturedAsBoss))
    this.db.prepare('INSERT OR IGNORE INTO adventure_dex (player_id, species_id) VALUES (?, ?)').run(this.playerId, speciesId)
    this.unlock(id, speciesId, level)
    const moves = this.db.prepare(`
      SELECT move_id FROM pokemon_learnsets WHERE species_id = ? AND learn_level <= ?
      ORDER BY learn_level, move_id LIMIT 2
    `).all(speciesId, level)
    const equip = this.db.prepare('UPDATE pokemon_skills SET slot = ? WHERE pokemon_id = ? AND move_id = ?')
    moves.forEach((move, index) => equip.run(index + 1, id, move.move_id!))
    return id
  }

  addPokemon(speciesId: number, level: number) {
    return this.transaction(() => this.details(this.createPokemon(speciesId, level, false)))
  }

  partyIds(mode: PartyMode) {
    return this.db.prepare('SELECT pokemon_id FROM party_members WHERE player_id = ? AND mode = ? ORDER BY position')
      .all(this.playerId, mode).map(row => Number(row.pokemon_id))
  }

  saveParty(mode: PartyMode, members: unknown, requireMember = false) {
    if (!Array.isArray(members) || members.length > partyLimits[mode] || (requireMember && members.length === 0) ||
        members.some(id => !Number.isSafeInteger(id) || id < 1) || new Set(members).size !== members.length) {
      throw new CoreError(requireMember && Array.isArray(members) && members.length === 0
        ? 'Stop exploring before emptying the Adventure Party.'
        : 'Choose different Pokémon within the party’s slot limit.')
    }
    return this.transaction(() => {
      const usable = this.db.prepare(`
        SELECT 1 FROM pokemon_skills s JOIN moves m ON m.id = s.move_id
        WHERE s.pokemon_id = ? AND s.slot IS NOT NULL AND m.power > 0 AND m.category IN ('physical', 'special')
      `)
      for (const id of members) {
        this.pokemon(id)
        if (!usable.get(id)) throw new CoreError('Equip a usable skill before adding a Pokémon to a party.')
      }
      this.db.prepare('DELETE FROM party_members WHERE player_id = ? AND mode = ?').run(this.playerId, mode)
      const insert = this.db.prepare('INSERT INTO party_members VALUES (?, ?, ?, ?)')
      members.forEach((id, index) => insert.run(this.playerId, mode, index + 1, id))
      return this.partyIds(mode)
    })
  }

  release(id: number) {
    return this.transaction(() => {
      this.pokemon(id)
      if (this.inParty(id)) throw new CoreError('Remove this Pokémon from both parties before release.', 409)
      const count = this.db.prepare('SELECT COUNT(*) AS total FROM player_pokemon WHERE player_id = ?').get(this.playerId)
      if (Number(count?.total) === 1) throw new CoreError('Keep at least one Pokémon in your collection.', 409)
      this.db.prepare('DELETE FROM player_pokemon WHERE player_id = ? AND id = ?').run(this.playerId, id)
    })
  }

  private inParty(id: number) {
    return this.db.prepare('SELECT 1 FROM party_members WHERE player_id = ? AND pokemon_id = ?')
      .get(this.playerId, id) !== undefined
  }

  private evolutions(pokemon: Pokemon) {
    const rules = this.db.prepare(`
      SELECT r.id, r.to_species_id, s.name, r.method, r.required_level, r.required_type,
             r.required_victories, COALESCE(p.victories, 0) AS victories
      FROM evolution_rules r JOIN pokemon_species s ON s.id = r.to_species_id
      LEFT JOIN evolution_progress p ON p.rule_id = r.id AND p.pokemon_id = ?
      WHERE r.from_species_id = ? ORDER BY r.id
    `).all(pokemon.id, pokemon.species_id) as unknown as Evolution[]
    return rules.map(rule => ({
      ...rule,
      ready: rule.method === 'level'
        ? rule.required_level !== null && pokemon.level >= rule.required_level
        : rule.method === 'challenge' && rule.required_victories !== null && rule.victories >= rule.required_victories
    }))
  }

  details(id: number) {
    const pokemon = this.pokemon(id)
    const species = this.db.prepare('SELECT * FROM pokemon_species WHERE id = ?').get(pokemon.species_id)!
    const variation = JSON.parse(pokemon.variation) as Stats
    const base = Object.fromEntries(statNames.map(stat => [stat, Number(species['base_' + stat])])) as Stats
    const stats = calculateStats(base, variation, pokemon.level)
    const compatible = this.db.prepare(`
      SELECT m.*, learned.slot, list.learn_level, learned.move_id IS NOT NULL AS learned
      FROM moves m
      LEFT JOIN pokemon_skills learned ON learned.move_id = m.id AND learned.pokemon_id = ?
      LEFT JOIN pokemon_learnsets list ON list.move_id = m.id AND list.species_id = ?
      WHERE learned.move_id IS NOT NULL OR list.move_id IS NOT NULL
      ORDER BY learned.slot IS NULL, learned.slot, m.name
    `).all(id, pokemon.species_id)
    return {
      id, speciesId: pokemon.species_id, name: species.name, types: [species.type_1, species.type_2].filter(Boolean),
      level: pokemon.level, experience: pokemon.experience,
      levelExperience: experienceAtLevel(pokemon.level, pokemon.growth_rate),
      nextLevelExperience: pokemon.level === 100 ? null : experienceAtLevel(pokemon.level + 1, pokemon.growth_rate),
      stats, variation,
      skills: compatible.filter(skill => skill.learned === 1),
      compatibleSkills: compatible.map(skill => ({
        ...skill, learned: Boolean(skill.learned),
        cooldownMs: cooldownMs({ baseCooldown: Number(skill.base_cooldown) }, stats.speed),
      })),
      obtainedAt: pokemon.obtained_at, originArea: pokemon.origin_area, capturedAsBoss: Boolean(pokemon.captured_as_boss),
      evolutions: this.evolutions(pokemon)
    }
  }

  grantExperience(id: number, amount: number) {
    if (!Number.isSafeInteger(amount) || amount < 0) throw new CoreError('Invalid XP.')
    return this.transaction(() => {
      this.applyExperience(this.pokemon(id), amount)
      return this.details(id)
    })
  }

  private applyExperience(pokemon: Pokemon, amount: number) {
    const cap = experienceAtLevel(100, pokemon.growth_rate)
    const experience = Math.min(cap, pokemon.experience + Math.min(cap, amount))
    let level = pokemon.level
    while (level < 100 && experience >= experienceAtLevel(level + 1, pokemon.growth_rate)) level++
    this.db.prepare('UPDATE player_pokemon SET level = ?, experience = ? WHERE id = ?').run(level, experience, pokemon.id)
    this.unlock(pokemon.id, pokemon.species_id, level)
  }

  equipSkills(id: number, slots: unknown) {
    if (!Array.isArray(slots) || slots.length !== 2 ||
        slots.some(move => move !== null && (!Number.isSafeInteger(move) || move < 1)) ||
        (slots[0] !== null && slots[0] === slots[1])) throw new CoreError('Choose up to two different skills.')
    return this.transaction(() => {
      this.pokemon(id)
      if (slots.every(move => move === null) && this.inParty(id)) {
        throw new CoreError('Keep at least one equipped skill on a party member.')
      }
      this.db.prepare('UPDATE pokemon_skills SET slot = NULL WHERE pokemon_id = ?').run(id)
      const equip = this.db.prepare('UPDATE pokemon_skills SET slot = ? WHERE pokemon_id = ? AND move_id = ?')
      slots.forEach((move, index) => {
        if (move !== null && equip.run(index + 1, id, move).changes !== 1) {
          throw new CoreError('This Pokémon has not learned that skill.')
        }
      })
      return this.details(id)
    })
  }

  recordVictory(id: number, defeatedTypes: readonly string[]) {
    return this.transaction(() => {
      this.applyVictory(this.pokemon(id), defeatedTypes)
      return this.details(id)
    })
  }

  private applyVictory(pokemon: Pokemon, defeatedTypes: readonly string[]) {
    const increment = this.db.prepare(`
      INSERT INTO evolution_progress (pokemon_id, rule_id, victories) VALUES (?, ?, 1)
      ON CONFLICT (pokemon_id, rule_id) DO UPDATE SET victories = victories + 1
    `)
    for (const rule of this.evolutions(pokemon)) {
      if (rule.method === 'challenge' && !rule.ready && rule.required_type && defeatedTypes.includes(rule.required_type)) {
        increment.run(pokemon.id, rule.id)
      }
    }
  }

  awardBattleVictory(
    shares: { id: number; amount: number }[], winner: number, defeatedTypes: readonly string[],
    settle?: (capture: CapturePokemon) => void,
  ) {
    return this.awardBattleVictories([{ shares, winner, types: defeatedTypes }], settle)
  }

  awardBattleVictories(defeats: BattleDefeat[], settle?: (capture: CapturePokemon) => void) {
    return this.transaction(() => {
      const totals = new Map<number, number>()
      for (const { shares, winner, types } of defeats) {
        this.applyVictory(this.pokemon(winner), types)
        for (const { id, amount } of shares) totals.set(id, (totals.get(id) ?? 0) + amount)
      }
      const result = [...totals].map(([id, amount]) => {
        const before = this.pokemon(id)
        this.applyExperience(before, amount)
        const pokemon = this.details(id)
        return { pokemon, reward: {
          id, name: String(pokemon.name), xp: pokemon.experience - before.experience,
          level: pokemon.level, previousLevel: before.level,
        } }
      })
      settle?.((species, level, variation, origin, capturedAsBoss) =>
        this.createPokemon(species, level, false, variation, origin, capturedAsBoss))
      return result
    })
  }

  evolve(id: number, target: unknown) {
    return this.transaction(() => {
      const pokemon = this.pokemon(id)
      const rule = this.evolutions(pokemon).find(option => option.to_species_id === target)
      if (!rule?.ready) throw new CoreError('Evolution requirements have not been met.', 409)
      this.db.prepare('UPDATE player_pokemon SET species_id = ? WHERE id = ?').run(rule.to_species_id, id)
      this.db.prepare('INSERT OR IGNORE INTO adventure_dex (player_id, species_id) VALUES (?, ?)')
        .run(this.playerId, rule.to_species_id)
      this.unlock(id, rule.to_species_id, pokemon.level)
      return this.details(id)
    })
  }
}
