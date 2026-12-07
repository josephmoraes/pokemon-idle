import { useRef, useState, type DragEvent } from 'react'
import type { BattleSnapshot } from './BattlePanel'
import { BossBadge, FieldSprite } from './FieldArt'
import { HpBar } from './HpBar'

const partySizes = { adventure: 3, career: 6 } as const
export type PartyMode = keyof typeof partySizes
type Skill = {
  id: number; name: string; type: string; category: string; power: number
  accuracy: number | null; cooldownMs: number; slot: number | null
  learn_level: number | null; learned: boolean
}
type Evolution = {
  id: number; name: string; to_species_id: number; ready: boolean
  required_level: number | null; required_type: string | null; victories: number; required_victories: number | null
}
const statLabels = {
  hp: 'HP', attack: 'Attack', defense: 'Defense', special_attack: 'Sp. Attack',
  special_defense: 'Sp. Defense', speed: 'Speed',
} as const
type Stat = keyof typeof statLabels
export type Pokemon = {
  id: number; speciesId: number; name: string; types: string[]; level: number; experience: number; levelExperience?: number; nextLevelExperience: number | null
  stats: Record<Stat, number>; variation: Record<Stat, number>; skills: Skill[]; compatibleSkills: Skill[]
  evolutions: Evolution[]; capturedAsBoss?: boolean; originArea: string | null; obtainedAt: string | null
}
export type Profile = {
  name: string; pokemon: Pokemon[]; parties: Record<PartyMode, number[]>
  dex: { discovered: number; total: number }
}
type Props = {
  profile: Profile
  areas: { id: string; name: string }[]
  money?: number
  busy: boolean
  battle: BattleSnapshot | null
  exploring: boolean
  careerLocked: boolean
  saveParty: (mode: PartyMode, members: number[]) => void
  update: (pokemon: Pokemon, path: string, body: object) => void
  release: (id: number) => void
  view?: 'party' | 'storage' | 'pokemon'
  selectedId?: number
  evolvedId?: number | null
  openPokemon?: (id: number) => void
}
const displayName = (name: string) => name.replaceAll('-', ' ')
const stats = Object.keys(statLabels) as Stat[]
const canBattle = (pokemon: Pokemon) => pokemon.skills.some(skill =>
  skill.slot !== null && skill.power > 0 && (skill.category === 'physical' || skill.category === 'special'))

function PokemonHealth({ pokemon, hp }: { pokemon: Pokemon; hp: number }) {
  return (
    <div className="pokemon-health">
      <HpBar name={displayName(pokemon.name)} hp={hp} maxHp={pokemon.stats.hp} />
      <span>{hp}/{pokemon.stats.hp}</span>
    </div>
  )
}

function EquippedMoves({ pokemon }: { pokemon: Pokemon }) {
  const moves = pokemon.skills.filter(skill => skill.slot !== null).sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0))
  return moves.length ? (
    <ul className="equipped-moves" aria-label="Equipped moves">
      {moves.map(move => <li key={move.id} className="move-badge" data-type={move.type}>{displayName(move.name)}</li>)}
    </ul>
  ) : <small>No moves equipped</small>
}

function PokemonStats({ pokemon, hp, detailed }: { pokemon: Pokemon; hp: number; detailed: boolean }) {
  return (
    <dl className="sheet-stats">
      {stats.map(stat => {
        const variation = Math.round((pokemon.variation[stat] - 1) * 1000) / 10
        return (
          <div key={stat}>
            <dt data-stat={stat}>{statLabels[stat]}</dt>
            <dd>{stat === 'hp' ? hp + '/' + pokemon.stats.hp : pokemon.stats[stat]}
              {detailed && <small> {variation > 0 ? '+' : ''}{variation}%</small>}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

const sheetTabs = ['Info', 'Stats', 'Moves'] as const

function PokemonDetails({ pokemon, trainer, location, hp, locked, busy, update, evolved }: {
  pokemon: Pokemon; trainer: string; location: string; hp: number; locked: boolean; busy: boolean; update: Props['update']; evolved: boolean
}) {
  const [tab, setTab] = useState<(typeof sheetTabs)[number]>('Info')
  const slots = [1, 2].map(slot => pokemon.skills.find(skill => skill.slot === slot)?.id ?? null)
  const earnedXp = Math.max(0, pokemon.experience - (pokemon.levelExperience ?? 0))
  const levelXp = pokemon.nextLevelExperience === null ? null : pokemon.nextLevelExperience - (pokemon.levelExperience ?? 0)
  return (
    <section className="pokemon-details pokemon-sheet" aria-labelledby="pokemon-detail">
      <div className="sheet-identity">
        <div className="sheet-portrait">
          <div className="detail-portrait" key={pokemon.speciesId} data-evolved={evolved}>
            <FieldSprite name={pokemon.name} boss={pokemon.capturedAsBoss} trim />
          </div>
          <div className="sheet-dex">
            <span><span className="ball-icon" aria-hidden="true" /> #{String(pokemon.speciesId).padStart(3, '0')}</span>
            <div className="sheet-types">{pokemon.types.map(type =>
              <span className="move-badge" data-type={type} key={type}>{type}</span>)}</div>
          </div>
        </div>
        <h3 id="pokemon-detail">{displayName(pokemon.name)} {pokemon.capturedAsBoss && <BossBadge />}</h3>
        <p className="sheet-level">Lv. {pokemon.level}</p>
        <div className="sheet-vitals">
          <PokemonHealth pokemon={pokemon} hp={hp} />
          <div className="sheet-xp">
            {levelXp === null ? <span>Max level</span> : pokemon.levelExperience === undefined ? (
              <span>Total EXP {pokemon.experience.toLocaleString('en')}</span>
            ) : <>
              <span>EXP {earnedXp.toLocaleString('en')}/{levelXp.toLocaleString('en')}</span>
              <span>Lv. {pokemon.level + 1}</span>
              <progress max={levelXp} value={earnedXp} aria-label="Experience toward the next level" />
            </>}
          </div>
        </div>
      </div>
      <div className="sheet-data">
        <div className="sheet-tabs" role="group" aria-label="Pokémon summary sections">
          {sheetTabs.map(name => <button type="button" className="quiet-button" key={name}
            aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
        </div>
        <div className="sheet-content" aria-label={tab}>
          {tab === 'Info' && <>
            <dl className="provenance">
              <div><dt>Original Trainer</dt><dd>{trainer}</dd></div>
              <div><dt>Obtained at</dt><dd>{location}</dd></div>
              <div><dt>Obtained on</dt><dd>{pokemon.obtainedAt ? new Date(pokemon.obtainedAt).toLocaleDateString('en') : 'Unrecorded'}</dd></div>
            </dl>
            <h4>Stats</h4>
            <PokemonStats pokemon={pokemon} hp={hp} detailed={false} />
            <h4>Moves</h4>
            <EquippedMoves pokemon={pokemon} />
            {pokemon.evolutions.length > 0 && (
              <fieldset disabled={busy || locked}>
                <legend>Evolutions</legend>
                {pokemon.evolutions.map(evolution => (
                  <div className="evolution" key={evolution.id}>
                    <span>{displayName(evolution.name)} · {evolution.required_level !== null
                      ? 'Requires Lv. ' + evolution.required_level
                      : 'Defeat ' + evolution.required_victories + ' ' + evolution.required_type + ' Pokémon'}</span>
                    {evolution.required_victories !== null && (
                      <span>{evolution.victories}/{evolution.required_victories}</span>
                    )}
                    <button type="button" disabled={!evolution.ready} onClick={() =>
                      update(pokemon, 'evolution', { target: evolution.to_species_id })}>Evolve</button>
                  </div>
                ))}
              </fieldset>
            )}
          </>}
          {tab === 'Stats' && <PokemonStats pokemon={pokemon} hp={hp} detailed />}
          {tab === 'Moves' && <>
            <EquippedMoves pokemon={pokemon} />
            {locked && <p className="types">This Pokémon is in the current battle party.</p>}
            <fieldset disabled={busy || locked}>
              <legend>Equipped skills</legend>
              <div className="skill-slots">
                {slots.map((moveId, index) => (
                  <label key={index}>Slot {index + 1}
                    <select value={moveId ?? ''} onChange={event => {
                      const selected = event.target.value ? Number(event.target.value) : null
                      update(pokemon, 'skills', { slots: slots.map((move, slot) => slot === index ? selected : move) })
                    }}>
                      <option value="">Empty</option>
                      {pokemon.skills.map(skill => (
                        <option key={skill.id} value={skill.id} disabled={slots[1 - index] === skill.id}>
                          {displayName(skill.name)} · {skill.type} · {skill.power} power
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </fieldset>
            <details className="management-section">
              <summary>Compatible Skills</summary>
              <ul className="learnset">
                {pokemon.compatibleSkills.map(skill => (
                  <li key={skill.id}>
                    <span>{displayName(skill.name)} · {skill.type} · {skill.category}</span>
                    <small>{skill.power} power · {skill.accuracy ?? 100}% accuracy · {(skill.cooldownMs / 1000).toFixed(1)}s cooldown</small>
                    <span>{skill.slot !== null ? 'Equipped · Slot ' + skill.slot : skill.learned ? 'Learned' : 'Unlocks at Lv. ' + skill.learn_level}</span>
                  </li>
                ))}
              </ul>
            </details>
          </>}
        </div>
      </div>
    </section>
  )
}

const boxSize = 30

function PokemonPC({ profile, money, currentHp, busy, exploring, careerLocked, saveParty, openDetails }: {
  profile: Profile
  money?: number
  currentHp: (pokemon: Pokemon) => number
  busy: boolean
  exploring: boolean
  careerLocked: boolean
  saveParty: Props['saveParty']
  openDetails: (pokemon: Pokemon) => void
}) {
  const [team, setTeam] = useState<PartyMode>('adventure')
  const [replacement, setReplacement] = useState<number>()
  const [showParty, setShowParty] = useState(false)
  const [box, setBox] = useState(0)
  const [selected, setSelected] = useState<number>()
  const [search, setSearch] = useState('')
  const [type, setType] = useState('')
  const [minimumLevel, setMinimumLevel] = useState('')
  const [maximumLevel, setMaximumLevel] = useState('')
  const [membership, setMembership] = useState('')
  const [sort, setSort] = useState<'owned' | 'level' | 'dex' | 'obtained' | Stat>('owned')
  const members = profile.parties[team]
  const selectableTypes = [...new Set(profile.pokemon.flatMap(pokemon => pokemon.types))].sort()
  const filtered = profile.pokemon.filter(pokemon =>
    displayName(pokemon.name).includes(search.trim().toLowerCase()) &&
    (!type || pokemon.types.includes(type)) &&
    (!minimumLevel || pokemon.level >= Number(minimumLevel)) &&
    (!maximumLevel || pokemon.level <= Number(maximumLevel)) &&
    (!membership || (membership === 'unassigned'
      ? !profile.parties.adventure.includes(pokemon.id) && !profile.parties.career.includes(pokemon.id)
      : profile.parties[membership as PartyMode].includes(pokemon.id))))
  filtered.sort((a, b) => {
    if (sort === 'owned') return a.id - b.id
    if (sort === 'level') return b.level - a.level || a.id - b.id
    if (sort === 'dex') return a.speciesId - b.speciesId || a.id - b.id
    if (sort === 'obtained') return (b.obtainedAt ?? '').localeCompare(a.obtainedAt ?? '') || b.id - a.id
    return b.stats[sort] - a.stats[sort] || a.id - b.id
  })
  const boxCount = Math.max(1, Math.ceil(filtered.length / boxSize))
  const page = Math.min(box, boxCount - 1)
  const visible = showParty
    ? members.flatMap(id => profile.pokemon.find(pokemon => pokemon.id === id) ?? [])
    : filtered.slice(page * boxSize, (page + 1) * boxSize)
  const preview = visible.find(pokemon => pokemon.id === selected) ?? visible[0]
  const assigned = !!preview && members.includes(preview.id)
  const full = members.length === partySizes[team]
  const eligible = !!preview && canBattle(preview)
  const outgoing = replacement !== undefined && members.includes(replacement) ? replacement : undefined
  const partyLocked = busy || (team === 'career' && careerLocked)
  const lastExplorer = team === 'adventure' && exploring && members.length === 1

  return (
    <section className="pc-screen" aria-label="Pokémon PC">
      <div className="pc-layout">
        <div className="pc-side">
          <div className="pc-preview">
            {preview ? <>
              <div className="pc-identity">
                <h3>{displayName(preview.name)} {preview.capturedAsBoss && <BossBadge />}</h3>
                <span>Lv. {preview.level}</span>
                <span>#{String(preview.speciesId).padStart(3, '0')}</span>
              </div>
              <div className="pc-preview-body">
                <button type="button" className="pc-portrait" aria-label={'Open summary for ' + displayName(preview.name)}
                  onClick={() => openDetails(preview)}>
                  <FieldSprite name={preview.name} boss={preview.capturedAsBoss} trim />
                </button>
                <div className="pc-preview-data">
                  <div className="sheet-types">
                    {preview.types.map(type => <span key={type} className="move-badge" data-type={type}>{type}</span>)}
                  </div>
                  <PokemonHealth pokemon={preview} hp={currentHp(preview)} />
                </div>
              </div>
            </> : <p>{showParty ? 'This party is empty.' : 'No Pokémon match these filters.'}</p>}
          </div>
          <label className="pc-team">Party
            <select value={team} onChange={event => { setTeam(event.target.value as PartyMode); setReplacement(undefined) }}>
              <option value="adventure">Adventure Party</option>
              <option value="career">Career Party</option>
            </select>
          </label>
          {full && preview && !assigned && eligible && (
            <label className="pc-team">Replace
              <select value={outgoing ?? ''} disabled={partyLocked}
                onChange={event => setReplacement(event.target.value ? Number(event.target.value) : undefined)}>
                <option value="">Choose a party slot</option>
                {members.map((id, index) => {
                  const member = profile.pokemon.find(pokemon => pokemon.id === id)
                  return <option key={id} value={id}>{index + 1} · {member && displayName(member.name)}</option>
                })}
              </select>
            </label>
          )}
          {preview && !assigned && !eligible && <small>Equip a damaging move before adding this Pokémon.</small>}
          <div className="pc-actions" role="group" aria-label="PC actions">
            <button type="button" className="quiet-button" aria-pressed={showParty}
              onClick={() => setShowParty(!showParty)}>{showParty ? 'Boxes' : 'Party'}</button>
            <button type="button" className="quiet-button" disabled={partyLocked || assigned || !eligible || (full && outgoing === undefined)}
              onClick={() => preview && saveParty(team, full
                ? members.map(id => id === outgoing ? preview.id : id)
                : [...members, preview.id])}>{full && !assigned ? 'Replace' : 'Withdraw'}</button>
            <button type="button" className="quiet-button" disabled={!preview || partyLocked || !assigned || lastExplorer}
              onClick={() => preview && saveParty(team, members.filter(id => id !== preview.id))}>Deposit</button>
          </div>
        </div>
        <div className="pc-box">
          <div className="pc-box-header">
            <button type="button" className="quiet-button" aria-label="Previous box" disabled={showParty || page === 0}
              onClick={() => setBox(page - 1)}>◀</button>
            <h3>{showParty ? (team === 'adventure' ? 'Adventure Party' : 'Career Party') : 'Box ' + (page + 1)}</h3>
            <button type="button" className="quiet-button" aria-label="Next box" disabled={showParty || page + 1 >= boxCount}
              onClick={() => setBox(page + 1)}>▶</button>
          </div>
          <ol className="pc-slots" aria-label={showParty ? 'Party slots' : 'Box slots'}>
            {Array.from({ length: showParty ? partySizes[team] : boxSize }, (_, index) => {
              const pokemon = visible[index]
              return (
                <li key={pokemon?.id ?? 'empty-' + index}>
                  {pokemon ? (
                    <button type="button" className="pc-slot" aria-pressed={preview?.id === pokemon.id}
                      aria-label={displayName(pokemon.name) + ' · Lv. ' + pokemon.level}
                      title={displayName(pokemon.name) + ' · Lv. ' + pokemon.level}
                      data-assigned={members.includes(pokemon.id) || undefined}
                      onClick={() => setSelected(pokemon.id)} onDoubleClick={() => openDetails(pokemon)}>
                      <FieldSprite name={pokemon.name} boss={pokemon.capturedAsBoss} trim />
                    </button>
                  ) : <span className="pc-slot-empty" aria-hidden="true" />}
                </li>
              )
            })}
          </ol>
        </div>
      </div>
      <details className="management-section pc-filters" hidden={showParty}>
        <summary>Filters</summary>
        <div className="storage-filters" onChange={() => setBox(0)}>
          <label>Search Pokémon<input value={search} onChange={event => setSearch(event.target.value)} /></label>
          <label>Type<select value={type} onChange={event => setType(event.target.value)}>
            <option value="">All types</option>
            {selectableTypes.map(entry => <option key={entry} value={entry}>{entry}</option>)}
          </select></label>
          <label>Minimum level<input type="number" min={1} max={100} value={minimumLevel} onChange={event => setMinimumLevel(event.target.value)} /></label>
          <label>Maximum level<input type="number" min={1} max={100} value={maximumLevel} onChange={event => setMaximumLevel(event.target.value)} /></label>
          <label>Party<select value={membership} onChange={event => setMembership(event.target.value)}>
            <option value="">Any</option>
            <option value="adventure">Adventure Party</option>
            <option value="career">Career Party</option>
            <option value="unassigned">Unassigned</option>
          </select></label>
          <label>Sort by<select value={sort} onChange={event => setSort(event.target.value as typeof sort)}>
            <option value="owned">Collection order</option><option value="level">Level</option>
            <option value="dex">Pokédex number</option><option value="obtained">Date obtained</option>
            {stats.map(stat => <option key={stat} value={stat}>{statLabels[stat]}</option>)}
          </select></label>
        </div>
      </details>
      <div className="pc-footer">
        {money !== undefined && <strong>₽{money.toLocaleString('en')}</strong>}
        <span>{profile.pokemon.length} owned · Pokédex {profile.dex.discovered}/{profile.dex.total}</span>
        <span>{showParty ? members.length + '/' + partySizes[team] : 'Box ' + (page + 1) + '/' + boxCount}</span>
      </div>
    </section>
  )
}

export function ManagementPanel({ profile, areas, money, busy, battle, exploring, careerLocked, saveParty, update, release,
  view, selectedId, evolvedId, openPokemon }: Props) {
  const [mode, setMode] = useState<PartyMode>('adventure')
  const [editing, setEditing] = useState(false)
  const partyEditor = useRef<HTMLOListElement>(null)
  const [featuredId, setFeaturedId] = useState<number>()
  const [selected, setSelected] = useState<number | null>(null)
  const [confirm, setConfirm] = useState<number | null>(null)
  const parties = profile.parties
  const members = parties[mode]
  const featured = profile.pokemon.find(pokemon => pokemon.id === (featuredId && members.includes(featuredId) ? featuredId : members[0]))
  const current = view === 'pokemon'
    ? profile.pokemon.find(pokemon => pokemon.id === selectedId)
    : profile.pokemon.find(pokemon => pokemon.id === selected) ?? profile.pokemon[0]
  const liveParty = battle?.phase === 'center' || battle?.phase === 'complete' ? [] : (battle?.party ?? [])
  const currentHp = (pokemon: Pokemon) => liveParty.find(member => member.id === pokemon.id)?.hp ?? pokemon.stats.hp
  const partyLocked = busy || (mode === 'career' && careerLocked)
  const pending = exploring && (liveParty.length !== parties.adventure.length ||
    liveParty.some((member, i) => member.id !== parties.adventure[i]))
  const belongs = (id: number) => parties.adventure.includes(id) || parties.career.includes(id)

  function pick(id: number) {
    setSelected(id)
    setConfirm(null)
  }

  function editSlot(index: number) {
    if (partyLocked) return
    setEditing(true)
    requestAnimationFrame(() => partyEditor.current?.querySelector<HTMLSelectElement>('select[data-slot="' + index + '"]')?.focus())
  }

  function move(from: number, to: number) {
    if (partyLocked || from === to || from < 0 || from >= members.length || to < 0 || to >= members.length) return
    const reordered = [...members]
    const [member] = reordered.splice(from, 1)
    reordered.splice(to, 0, member)
    saveParty(mode, reordered)
  }

  function drop(event: DragEvent<HTMLLIElement>, index: number) {
    event.preventDefault()
    const value = event.dataTransfer.getData('application/x-pokemon-party-slot')
    if (value !== '') move(Number(value), index)
  }

  const openDetails = (pokemon: Pokemon) => {
    if (openPokemon) { openPokemon(pokemon.id); return }
    pick(pokemon.id)
    requestAnimationFrame(() => document.getElementById('pokemon-detail')?.scrollIntoView({ block: 'nearest' }))
  }

  return (
    <section className="panel management-panel" aria-labelledby="management-heading">
      <h2 id="management-heading">{view === 'party' ? 'Pokémon Party' : view === 'storage' ? 'PC' :
        view === 'pokemon' ? 'Pokémon Details' : 'Pokémon Management'}</h2>
      {(!view || view === 'party') && <section className="party-screen" aria-label="Party">
        <div className="pokemon-heading party-header">
          <div className="battle-actions party-mode" role="group" aria-label="Team">
            <button type="button" aria-pressed={mode === 'adventure'} onClick={() => setMode('adventure')}>Adventure Party</button>
            <button type="button" aria-pressed={mode === 'career'} onClick={() => setMode('career')}>Career Party</button>
          </div>
          <span className="party-capacity">{members.length}/{partySizes[mode]}</span>
        </div>
        {mode === 'adventure' && pending && <p role="status">Party changes apply after the current battle.</p>}
        {mode === 'career' && careerLocked && <p role="status">Career Party is locked until the challenge ends.</p>}
        <div className="party-layout">
          <div className="party-menu" role="group" aria-label="Party actions">
            <button type="button" className="quiet-button" disabled={!featured}
              onClick={() => featured && openDetails(featured)}>Summary</button>
            <button type="button" className="quiet-button" aria-expanded={editing} disabled={partyLocked && !editing}
              onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit party'}</button>
          </div>
          <div className="party-feature">
            {featured ? <>
              <div className="party-feature-info">
                <div className="party-feature-heading">
                  <span className="ball-icon" aria-hidden="true" />
                  <h3>{displayName(featured.name)} {featured.capturedAsBoss && <BossBadge />}</h3>
                </div>
                <button type="button" className="party-feature-portrait" aria-label={'Open summary for ' + displayName(featured.name)}
                  onClick={() => openDetails(featured)}>
                  <FieldSprite name={featured.name} boss={featured.capturedAsBoss} trim />
                </button>
                <small>Lv. {featured.level}</small>
                <PokemonHealth pokemon={featured} hp={currentHp(featured)} />
              </div>
              <EquippedMoves pokemon={featured} />
            </> : <p>No Pokémon in this party.</p>}
          </div>
          {editing ? (
            <ol className="party-edit" ref={partyEditor} aria-label="Edit party slots">
              {Array.from({ length: partySizes[mode] }, (_, index) => {
                const id = members[index]
                const pokemon = profile.pokemon.find(entry => entry.id === id)
                if (index > members.length) return <li key={index}><small>Slot {index + 1} · Empty</small></li>
                return (
                  <li key={index} draggable={!partyLocked && Boolean(pokemon)}
                    onDragStart={event => event.dataTransfer.setData('application/x-pokemon-party-slot', String(index))}
                    onDragOver={event => { if (pokemon) event.preventDefault() }}
                    onDrop={event => drop(event, index)}>
                    <div className="party-slot">
                      <label>{pokemon ? 'Replace ' + displayName(pokemon.name) : 'Choose Pokémon for slot ' + (index + 1)}
                        <select data-slot={index} value={id ?? ''} disabled={partyLocked} onChange={event => {
                          const next = [...members]
                          if (event.target.value) next[index] = Number(event.target.value)
                          else next.splice(index, 1)
                          saveParty(mode, next)
                        }}>
                          <option value="" disabled={mode === 'adventure' && exploring && members.length === 1 && Boolean(id)}>Empty</option>
                          {profile.pokemon.filter(candidate => candidate.id === id || !members.includes(candidate.id))
                            .map(candidate => <option key={candidate.id} value={candidate.id} disabled={!canBattle(candidate)}>
                              {displayName(candidate.name)} · Lv. {candidate.level} · #{candidate.id}
                              {!canBattle(candidate) ? ' · needs a damaging move' : ''}
                            </option>)}
                        </select>
                      </label>
                      {pokemon && (
                        <div className="party-slot-actions">
                          <FieldSprite name={pokemon.name} boss={pokemon.capturedAsBoss} />
                          {pokemon.capturedAsBoss && <BossBadge />}
                          <button type="button" disabled={partyLocked || index === 0} onClick={() => move(index, index - 1)} aria-label={'Move slot ' + (index + 1) + ' up'}>↑</button>
                          <button type="button" disabled={partyLocked || index === members.length - 1} onClick={() => move(index, index + 1)} aria-label={'Move slot ' + (index + 1) + ' down'}>↓</button>
                          <button type="button" onClick={() => openDetails(pokemon)}>Details</button>
                        </div>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          ) : (
            <ol className="party-roster" aria-label="Party slots">
              {Array.from({ length: partySizes[mode] }, (_, index) => {
                const pokemon = profile.pokemon.find(entry => entry.id === members[index])
                return (
                  <li key={index} draggable={!partyLocked && Boolean(pokemon)}
                    onDragStart={event => event.dataTransfer.setData('application/x-pokemon-party-slot', String(index))}
                    onDragOver={event => { if (pokemon) event.preventDefault() }}
                    onDrop={event => drop(event, index)}>
                    {pokemon ? <>
                      <button type="button" className="party-member" data-current={pokemon.id === featured?.id}
                        onFocus={() => setFeaturedId(pokemon.id)} onMouseEnter={() => setFeaturedId(pokemon.id)}
                        onClick={() => { setFeaturedId(pokemon.id); openDetails(pokemon) }}>
                        <span className="party-member-icon">
                          <span className="ball-icon" aria-hidden="true" />
                          <FieldSprite name={pokemon.name} boss={pokemon.capturedAsBoss} />
                        </span>
                        <span className="party-member-name">
                          <strong>{displayName(pokemon.name)}</strong>
                          <small>Lv. {pokemon.level} {pokemon.capturedAsBoss && <BossBadge />}</small>
                        </span>
                        <PokemonHealth pokemon={pokemon} hp={currentHp(pokemon)} />
                      </button>
                      <button type="button" className="party-replace quiet-button" disabled={partyLocked}
                        aria-label={'Replace ' + displayName(pokemon.name) + ' in slot ' + (index + 1)}
                        onClick={() => editSlot(index)}>Replace</button>
                    </> : (
                      <button type="button" className="party-empty quiet-button" disabled={partyLocked || index > members.length}
                        onClick={() => editSlot(index)}>Slot {index + 1} · Empty</button>
                    )}
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </section>}
      {(!view || view === 'storage') && <PokemonPC profile={profile} money={money} currentHp={currentHp} busy={busy}
        exploring={exploring} careerLocked={careerLocked} saveParty={saveParty} openDetails={openDetails} />}
      {view === 'pokemon' && !current && <p>This Pokémon is no longer in the PC.</p>}
      {(!view || view === 'pokemon') && current && (
        <>
          <PokemonDetails key={current.id} pokemon={current} trainer={profile.name}
            location={current.originArea === 'pallet-town' ? 'Pallet Town' :
              areas.find(area => area.id === current.originArea)?.name ?? 'Unrecorded'}
            hp={currentHp(current)}
            locked={liveParty.some(member => member.id === current.id)} busy={busy} update={update} evolved={evolvedId === current.id} />
          <div className="battle-actions">
            {(['adventure', 'career'] as const).map(team => (
              <button type="button" key={team} disabled={busy || (team === 'career' && careerLocked) ||
                parties[team].includes(current.id) || parties[team].length >= partySizes[team]}
                onClick={() => saveParty(team, [...parties[team], current.id])}>
                {team === 'adventure' ? 'Add to Adventure Party' : 'Add to Career Party'}
              </button>
            ))}
            {confirm !== current.id && (
              <button type="button" className="release-button" disabled={busy || belongs(current.id) ||
                liveParty.some(member => member.id === current.id) || profile.pokemon.length < 2}
                onClick={() => setConfirm(current.id)}>Release</button>
            )}
          </div>
          {confirm === current.id && (
            <div className="unlock-notice" role="group" aria-label="Confirm Pokémon release">
              <p>Release {displayName(current.name)} permanently?</p>
              <div className="battle-actions">
                <button type="button" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button>
                <button type="button" className="release-button" disabled={busy} onClick={() => {
                  release(current.id)
                  setConfirm(null)
                }}>Confirm release</button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}
