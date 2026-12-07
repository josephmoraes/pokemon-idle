import type { FormEvent } from 'react'
import { FieldSprite } from './FieldArt'

export type Starter = { id: number; name: string; type_1: string; type_2: string | null }

export function TrainerSetup({ name, starter, starters, busy, error, setName, setStarter, create, restore }: {
  name: string
  starter: number | null
  starters: Starter[]
  busy: boolean
  error: string
  setName: (name: string) => void
  setStarter: (id: number) => void
  create: (event: FormEvent<HTMLFormElement>) => void
  restore?: () => void
}) {
  const portrait = import.meta.env.BASE_URL + 'trainer-setup/reference.png'
  return (
    <section className="trainer-setup" aria-labelledby="trainer-setup-title">
      <div className="trainer-lab" aria-hidden="true">
        <div className="trainer-lab-shelves" />
        <div className="trainer-lab-bench" />
        <div className="trainer-lab-terminal" />
        <div className="trainer-lab-plant" />
      </div>
      <div className="trainer-intro">
        <div className="trainer-professor"><img src={portrait} alt="" draggable={false} /></div>
        <div className="trainer-dialogue">
          <h1 id="trainer-setup-title">Hello there! What is your name?</h1>
          <p>Pick your first Pokémon!</p>
        </div>
      </div>
      <form className="trainer-form" onSubmit={create}>
        <div className="trainer-form-frame">
          <label className="trainer-name">Trainer name
            <input value={name} onChange={event => setName(event.target.value)}
              autoComplete="off" required maxLength={32} disabled={busy} />
          </label>
          {starters.length === 3 ? (
            <fieldset className="trainer-starters" disabled={busy}>
              <legend className="trainer-visually-hidden">Choose your starter Pokémon</legend>
              {starters.map(option => (
                <label className="trainer-starter" key={option.id} data-primary-type={option.type_1}>
                  <input className="trainer-visually-hidden" type="radio" name="starter" value={option.id}
                    checked={starter === option.id} onChange={() => setStarter(option.id)} required />
                  <span className="trainer-starter-name">
                    <span className="ball-icon" aria-hidden="true" />
                    <strong>{option.name.replaceAll('-', ' ')}</strong>
                  </span>
                  <span className="trainer-starter-art">
                    <FieldSprite name={option.name} trim />
                    <span className="trainer-types">
                      {[option.type_1, option.type_2].filter((type): type is string => type !== null).map(type =>
                        <span key={type} className="move-badge" data-type={type}>{type}</span>)}
                    </span>
                  </span>
                  <span className="trainer-dex">#{String(option.id).padStart(3, '0')}</span>
                </label>
              ))}
            </fieldset>
          ) : <p role="status">The starter catalog is incomplete.</p>}
          {error && <p role="alert" className="error">{error}</p>}
        </div>
        <div className="trainer-form-actions">
          {restore && <button type="button" className="quiet-button" disabled={busy} onClick={restore}>Restore existing save</button>}
          <button type="submit" className="explore-button trainer-start"
            disabled={busy || starters.length !== 3 || starter === null || !name.trim()}>
            {busy ? 'Starting…' : 'Start Journey'}
          </button>
        </div>
      </form>
    </section>
  )
}
