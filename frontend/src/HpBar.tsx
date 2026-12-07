export function HpBar({ name, hp, maxHp, showValue = false }: { name: string; hp: number; maxHp: number; showValue?: boolean }) {
  const percent = maxHp > 0 ? Math.min(100, Math.max(0, hp / maxHp * 100)) : 0
  const tone = percent > 50 ? 'healthy' : percent >= 20 ? 'warning' : 'danger'
  return (
    <div className="pokemon-hp" data-tone={tone} title={hp + '/' + maxHp + ' HP'}>
      <span className="pokemon-hp-label" aria-hidden="true">HP</span>
      <div className="pokemon-hp-track" role="progressbar" aria-label={name + ' HP'}
        aria-valuemin={0} aria-valuemax={maxHp} aria-valuenow={hp}>
        <span className="pokemon-hp-fill" style={{ width: percent + '%' }} />
        {showValue && <span className="pokemon-hp-value" aria-hidden="true">{hp}/{maxHp}</span>}
      </div>
    </div>
  )
}
