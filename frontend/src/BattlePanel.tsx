import type { Ref } from 'react'
import { HpBar } from './HpBar'
import { useAttackEffects } from './battleEffects'
import { BossBadge, FieldSprite } from './FieldArt'

export type Fighter = {
  name: string
  level: number
  hp: number
  maxHp: number
  types: string[]
  skills: { slot: number; name: string; type: string; remainingMs: number; cooldownMs: number }[]
}

export type BattleEvent = {
  id: number; text: string; kind: string; actor?: 'player' | 'enemy'; target?: 'player' | 'enemy'
  damage?: number; notify?: boolean; encounter?: number
  move?: { type: string; category: 'physical' | 'special' }
}

export type BattleSnapshot = {
  id: string
  phase: 'fighting' | 'switching' | 'victory' | 'walking' | 'center' | 'complete'
  party: (Fighter & { id: number; active: boolean; recoveryMs: number; capturedAsBoss?: boolean })[]
  enemy: Fighter & { rarity?: string; trainer?: string }
  wins: number
  streak: number
  terrain: number
  encounter?: number
  events: BattleEvent[]
  rewards: { id: number; name: string; xp: number; level: number; previousLevel: number }[]
}

const phases: Record<BattleSnapshot['phase'], string> = {
  fighting: 'Battle in progress',
  switching: 'Switching Pokémon…',
  victory: 'Victory!',
  walking: 'Walking to the next encounter…',
  center: 'Pokémon Center · Party healed',
  complete: 'Challenge won!',
}

function FighterCard({ fighter, team, cooldowns, compact, boss, portrait, spriteRef }: {
  fighter: Fighter; team: string; cooldowns: boolean; compact: boolean; boss?: boolean; portrait: 'front' | 'back'; spriteRef: Ref<HTMLDivElement>
}) {
  const name = fighter.name.replaceAll('-', ' ')
  return (
    <div className="fighter-card" data-boss={boss || undefined}>
      <div ref={spriteRef} className="battle-fighter-sprite"><FieldSprite name={fighter.name} back={portrait === 'back'} trim boss={boss} /></div>
      <small>{team} {boss && <BossBadge />}</small>
      <h3>{name} <span>Lv. {fighter.level}</span></h3>
      <p className="types">{fighter.types.join(' · ')}</p>
      <div className="hp-line" title={fighter.hp + '/' + fighter.maxHp + ' HP'}>
        <HpBar name={name} hp={fighter.hp} maxHp={fighter.maxHp} />
        {!compact && <span>{fighter.hp}/{fighter.maxHp} HP</span>}
      </div>
      {cooldowns && (
        <ul className="battle-skills">
          {fighter.skills.map(skill => (
            <li key={skill.slot}>
              <span className="move-badge" data-type={skill.type}>{skill.name.replaceAll('-', ' ')}</span>
              <span>{skill.remainingMs > 0 ? (skill.remainingMs / 1000).toFixed(1) + ' s' : 'Ready'}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function BattlePanel({ battle, busy, start, stop, adventureBiome, career }: {
  battle: BattleSnapshot | null
  busy: boolean
  start?: () => void
  stop?: () => void
  adventureBiome?: string
  career?: { trainer: string; defeated: number; total: number; stage: number; stages: number }
}) {
  const effects = useAttackEffects(battle)
  const player = battle?.party.find(member => member.active) ?? battle?.party[0]
  const adventure = adventureBiome !== undefined
  const heading = career ? 'career-battle-heading' : adventure ? 'adventure-battle-heading' : 'training-battle-heading'
  return (
    <section className={adventure || career ? 'battle-panel field-battle' : 'panel battle-panel'} aria-labelledby={heading}>
      <div className="pokemon-heading">
        <h2 id={heading}>{career ? 'Trainer Battle · ' + career.trainer : adventure ? 'Adventure' : 'Training Battle'}</h2>
        <div className="battle-actions">
          {start && (!battle || battle.phase === 'center') && (
            <button type="button" className="explore-button" onClick={start} disabled={busy}>
              {adventure ? battle ? 'Resume exploration' : 'Start exploring' : battle ? 'Resume training' : 'Start training'}
            </button>
          )}
          {battle && stop && <button type="button" onClick={stop} disabled={busy}>{adventure ? 'Stop exploring' : 'Stop training'}</button>}
        </div>
      </div>
      {!battle ? (!adventure && <p>Battle wild Pokémon to earn XP and progress toward evolutions.</p>) : (
        <>
          <div className="battle-summary">
            <strong role="status">{career && battle.phase === 'victory'
              ? (career.defeated === career.total ? 'Trainer defeated!' : 'Opponent fainted')
              : phases[battle.phase]}</strong>
            {career ? (
              <span>{career.defeated}/{career.total} defeated{career.stages > 1 ? ' · Trainer ' + career.stage + '/' + career.stages : ''}</span>
            ) : !adventure && <span>{battle.wins} wins · Next party heal {battle.streak}/5</span>}
          </div>
          <div className="arena" data-terrain={battle.terrain} data-biome={career ? 'career' : adventureBiome} data-phase={battle.phase}>
            {player && <FighterCard fighter={player} portrait="back" spriteRef={effects.player} boss={player.capturedAsBoss} team="Your Pokémon" cooldowns={battle.phase === 'fighting'} compact={adventure || !!career} />}
            {battle.phase !== 'center' && (
              <FighterCard fighter={battle.enemy} portrait="front" spriteRef={effects.enemy} boss={battle.enemy.rarity === 'boss'} team={battle.enemy.trainer
                ? battle.enemy.trainer
                : 'Wild Pokémon'}
                cooldowns={battle.phase === 'fighting'} compact={adventure || !!career} />
            )}
            <div className="attack-layer" ref={effects.layer} aria-hidden="true" />
          </div>
          {battle.party.length > 1 && (
            <ul className="battle-party" aria-label="Training party">
              {battle.party.map(member => (
                <li key={member.id}>
                  {member.name.replaceAll('-', ' ')} · {member.hp}/{member.maxHp} HP
                  {member.active ? ' · Active' : member.recoveryMs > 0 ? ' · Recovery ' + Math.ceil(member.recoveryMs / 1000) + ' s' : ''}
                </li>
              ))}
            </ul>
          )}
          {battle.events.length > 0 && (
            <ol className="battle-log" aria-label="Recent battle events">
              {battle.events.slice(-4).reverse().map(event => (
                <li key={event.id} data-kind={event.kind}>{event.text.replaceAll('-', ' ')}</li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  )
}
