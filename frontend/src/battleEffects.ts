import { useEffect, useRef } from 'react'
import type { BattleEvent, BattleSnapshot } from './BattlePanel'

type Point = { x: number; y: number }

function centerOf(element: HTMLElement, layer: DOMRect): Point {
  const box = element.getBoundingClientRect()
  return { x: box.left + box.width / 2 - layer.left, y: box.top + box.height / 2 - layer.top }
}

function translate({ x, y }: Point) {
  return 'translate(' + x + 'px, ' + y + 'px)'
}

function particle(layer: HTMLElement, name: string, type: string, at: Point, frames: Keyframe[], options: KeyframeAnimationOptions,
  text?: string) {
  const effect = document.createElement('span')
  effect.className = 'attack-effect ' + name
  effect.dataset.type = type
  effect.style.left = at.x + 'px'
  effect.style.top = at.y + 'px'
  if (text) effect.textContent = text
  layer.append(effect)
  const animation = effect.animate(frames, options)
  const remove = () => effect.remove()
  void animation.finished.then(remove, remove)
}

function animateAttack(layer: HTMLElement, attacker: HTMLElement, defender: HTMLElement, event: BattleEvent, delay: number) {
  const bounds = layer.getBoundingClientRect()
  const origin = centerOf(attacker, bounds)
  const hit = centerOf(defender, bounds)
  const dx = hit.x - origin.x
  const dy = hit.y - origin.y
  const distance = Math.max(1, Math.hypot(dx, dy))
  const step = { x: dx / distance * 11, y: dy / distance * 9 }
  const critical = event.kind === 'critical'
  const ranged = event.move?.category === 'special'
  const type = event.move?.type ?? 'normal'

  attacker.animate([
    { transform: 'translate(0, 0)' }, { transform: translate(step), offset: .38 }, { transform: 'translate(0, 0)' },
  ], { delay, duration: 235, easing: 'ease-out' })

  if (ranged) {
    const endpoint = event.kind === 'miss' ? { x: dx * 1.18, y: dy * 1.18 - 9 } : { x: dx, y: dy }
    particle(layer, 'attack-projectile', type, origin, [
      { transform: 'translate(0, 0) scale(.55)', opacity: 0 },
      { opacity: 1, offset: .12 },
      { transform: translate(endpoint) + ' scale(1)', opacity: 1 },
    ], { delay: delay + 22, duration: 210, easing: 'ease-in' })
  }

  const impactAt = delay + (ranged ? 226 : 76)
  if (event.damage) {
    defender.animate([
      { transform: 'translate(0, 0)' }, { transform: translate({ x: step.x * .36, y: step.y * .36 }), offset: .28 },
      { transform: 'translate(0, 0)' },
    ], { delay: impactAt, duration: 170, easing: 'ease-out' })
    particle(layer, ranged ? 'attack-burst' : 'attack-slash', type, hit, [
      { scale: .55, opacity: .3 },
      { scale: critical ? 1.45 : 1.05, opacity: 1, offset: .3 },
      { scale: critical ? 1.75 : 1.28, opacity: 0 },
    ], { delay: impactAt, duration: 200, easing: 'ease-out' })
  }

  const label = event.damage ? '−' + event.damage :
    event.kind === 'miss' ? 'Miss' : event.kind === 'immune' ? 'No effect' : ''
  if (label) {
    const labelAt = { x: hit.x, y: Math.max(14, hit.y - 5) }
    particle(layer, 'attack-result' + (critical ? ' attack-critical' : ''), type, labelAt, [
      { transform: 'translateY(3px)', opacity: 0 },
      { opacity: 1, offset: .14 },
      { transform: 'translateY(-13px)', opacity: 1, offset: .68 },
      { transform: 'translateY(-17px)', opacity: 0 },
    ], { delay: impactAt, duration: 380, easing: 'ease-out' }, label)
  }
}

export function useAttackEffects(battle: BattleSnapshot | null) {
  const player = useRef<HTMLDivElement>(null)
  const enemy = useRef<HTMLDivElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const cursor = useRef<{ battle: string; event: number } | null>(null)
  useEffect(() => {
    if (!battle) { cursor.current = null; return }
    const previous = cursor.current
    cursor.current = { battle: battle.id, event: battle.events.at(-1)?.id ?? 0 }
    const overlay = layer.current
    if (!overlay || !previous || previous.battle !== battle.id || document.hidden ||
        overlay.closest('[data-reduced-motion="true"]') ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const attacks = battle.events.filter(event =>
      event.actor && event.target && event.id > previous.event &&
      (event.encounter === undefined || event.encounter === battle.encounter)).slice(-2)
    attacks.forEach((event, index) => {
      const attacker = event.actor === 'player' ? player.current : enemy.current
      const defender = event.target === 'player' ? player.current : enemy.current
      if (attacker && defender) animateAttack(overlay, attacker, defender, event, index * 85)
    })
  }, [battle])
  return { player, enemy, layer }
}
