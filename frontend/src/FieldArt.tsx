import { useEffect, useRef, useState } from 'react'
import { HpBar } from './HpBar'
import { useAttackEffects } from './battleEffects'
import spriteFrames from './sprite-frames.json'
import { pokemon_species } from '../../data/kanto-catalog.json'
import type { Pokemon } from './ManagementPanel'
import type { BattleEvent, BattleSnapshot, Fighter } from './BattlePanel'

const kantoDex = new Map(pokemon_species.map(([id, name]) => [String(name), Number(id)]))

export function FieldSprite({ name, back = false, trim = false, boss = false }: {
  name: string; back?: boolean; trim?: boolean; boss?: boolean
}) {
  const species = kantoDex.get(name)
  if (species === undefined) return null
  const src = import.meta.env.BASE_URL + 'sprites/firered-leafgreen/' + (back ? 'back/' : '') + species + '.png'
  const frame = (back ? spriteFrames.back : spriteFrames.front)[species - 1]
  const [left, top, size] = frame
  const crop = trim ? [top, 64 - left - size, 64 - top - size, left] : null
  const objectViewBox = crop ? 'inset(' + crop.map(edge => (edge / 64 * 100) + '%').join(' ') + ')' : undefined
  return <img className="field-sprite" data-boss={boss || undefined} src={src} width={64} height={64} alt="" draggable={false}
    style={{ objectViewBox }} />
}

export function BossBadge() {
  return <span className="boss-badge">Boss</span>
}

function fighterName(name: string) {
  return name.replaceAll('-', ' ')
}

function SkillMeter({ skill }: { skill: Fighter['skills'][number] }) {
  const progress = Math.min(1, Math.max(0, skill.remainingMs / skill.cooldownMs))
  return (
    <div className="skill-meter move-badge" data-type={skill.type} title={fighterName(skill.name) + ' · ' + skill.type +
      (progress ? ' · ' + (skill.remainingMs / 1000).toFixed(1) + 's' : ' · Ready')}>
      <span>{fighterName(skill.name)}</span>
      <i aria-hidden="true" style={{ blockSize: (progress * 100) + '%' }} />
    </div>
  )
}

function isCapture(event: BattleEvent) {
  return event.kind === 'capture' ||
    (event.kind === 'milestone' && event.text.includes('was captured'))
}

export function FieldArena({ battle, lead, activeDetails, biome, extended, reduceMotion }: {
  battle: BattleSnapshot | null
  lead?: { name: string; level: number; stats: { hp: number }; capturedAsBoss?: boolean }
  activeDetails?: Pick<Pokemon, 'level' | 'experience' | 'levelExperience' | 'nextLevelExperience'>
  biome: string
  extended: boolean
  reduceMotion: boolean
}) {
  const player = battle?.party.find(member => member.active) ?? battle?.party[0]
  const friend = player ?? (lead && { ...lead, hp: lead.stats.hp, maxHp: lead.stats.hp, skills: [] })
  const enemy = battle?.phase === 'center' ? undefined : battle?.enemy
  const enemyBoss = enemy?.rarity === 'boss'
  const experienceFloor = activeDetails?.levelExperience
  const experienceLimit = activeDetails?.nextLevelExperience
  const experienceMax = experienceFloor !== undefined && experienceLimit != null ? experienceLimit - experienceFloor : 0
  const experience = activeDetails && experienceFloor !== undefined && activeDetails.level === friend?.level
    ? Math.max(0, activeDetails.experience - experienceFloor) : undefined
  const effects = useAttackEffects(battle)
  const capture = useRef<HTMLDivElement>(null)
  const lastEvent = useRef<{ id: string; cursor: number } | null>(null)
  const [captureNotice, setCaptureNotice] = useState<{ battle: string; text: string } | null>(null)
  const captureEvent = battle?.events.findLast(isCapture)
  const toast = battle?.events.findLast(event => event.kind === 'milestone' && !isCapture(event))

  useEffect(() => {
    if (!captureNotice) return
    const timeout = window.setTimeout(() => setCaptureNotice(null), 4500)
    return () => window.clearTimeout(timeout)
  }, [captureNotice])

  useEffect(() => {
    if (!battle) { lastEvent.current = null; return }
    const sequence = battle.events.at(-1)?.id ?? 0
    const previous = lastEvent.current
    lastEvent.current = { id: battle.id, cursor: sequence }
    if (!previous || previous.id !== battle.id) return
    const newEvent = (entry: BattleEvent | undefined) => entry !== undefined && entry.id > previous.cursor
    if (captureEvent && newEvent(captureEvent)) {
      setCaptureNotice({ battle: battle.id, text: captureEvent.text })
    }
    if (reduceMotion || document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (newEvent(captureEvent)) capture.current?.animate([
      { opacity: 0, transform: 'translate(-38px, -24px) rotate(-25deg)' }, { opacity: 1, transform: 'translate(0, 0)' },
      { opacity: 0, transform: 'translate(4px, 0) rotate(18deg)' },
    ], { duration: 650, easing: 'ease-out' })
  }, [battle, captureEvent, reduceMotion])

  return (
    <section className="desktop-arena" data-biome={biome} data-terrain={battle?.terrain ?? 0}
      data-extended={extended} aria-label="Battlefield">
      <div className="scene-backdrop" aria-hidden="true" />
      <div className="field-fighters">
        {friend && <div className="field-side field-player">
          <div className="field-portrait" ref={effects.player} data-fainted={friend.hp === 0}>
            <FieldSprite key={friend.name} name={friend.name} back={Boolean(enemy)} trim boss={friend.capturedAsBoss} />
          </div>
          <div className="field-vitals" data-boss={friend.capturedAsBoss || undefined}>
            {friend.capturedAsBoss && <BossBadge />}
            <strong>{fighterName(friend.name)}</strong> <small>Lv. {friend.level}</small>
            <HpBar name={fighterName(friend.name)} hp={friend.hp} maxHp={friend.maxHp} showValue={extended} />
            {extended && experienceMax > 0 && experience !== undefined && (
              <div className="field-experience">
                <span aria-hidden="true">EXP</span>
                <progress aria-label={fighterName(friend.name) + ' experience toward next level'}
                  value={Math.min(experience, experienceMax)} max={experienceMax} />
              </div>
            )}
            {friend.skills.length > 0 && <div className="field-moves">
              {friend.skills.map(skill => <SkillMeter key={skill.slot} skill={skill} />)}
            </div>}
          </div>
        </div>}
        {enemy && <div className="field-side field-enemy">
          <div className="field-portrait" ref={effects.enemy} data-fainted={enemy.hp === 0}>
            <FieldSprite key={enemy.name} name={enemy.name} trim boss={enemyBoss} />
          </div>
          <div className="field-vitals" data-boss={enemyBoss || undefined}>
            {enemyBoss && <BossBadge />}
            <strong>{fighterName(enemy.name)}</strong> <small>Lv. {enemy.level}</small>
            <HpBar name={fighterName(enemy.name)} hp={enemy.hp} maxHp={enemy.maxHp} />
            {extended && enemy.skills.length > 0 && <div className="field-moves">
              {enemy.skills.map(skill => <SkillMeter key={skill.slot} skill={skill} />)}
            </div>}
          </div>
        </div>}
      </div>
      <div className="attack-layer" ref={effects.layer} aria-hidden="true" />
      <div ref={capture} className="field-capture" aria-hidden="true"><span className="ball-icon" /></div>
      <div className="field-capture-status" role="status">
        {captureNotice && captureNotice.battle === battle?.id && (
          <div className="field-capture-notice">
            <span className="ball-icon" aria-hidden="true" />
            <strong>Pokémon captured!</strong>
            <span>{captureNotice.text}</span>
          </div>
        )}
      </div>
      {toast && (extended || battle?.phase === 'victory' && toast.id === battle.events.at(-1)?.id) &&
        <div className="field-toast" role="status">{toast.text}</div>}
    </section>
  )
}
