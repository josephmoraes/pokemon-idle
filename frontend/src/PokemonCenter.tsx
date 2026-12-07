export function PokemonCenter({ disabled, healing, heal }: {
  disabled: boolean
  healing: boolean
  heal: () => void
}) {
  const sprite = import.meta.env.BASE_URL + 'pokemon-center/nurse.png'
  return (
    <section className="desktop-arena center-scene" aria-label="Pokémon Center">
      <button type="button" className="center-nurse" onClick={heal} disabled={disabled}
        aria-label={healing ? 'Healing queued' : 'May I help you? Heal party'}>
        <span className="center-dialogue">{healing ? 'Healing queued' : 'May I help you?'}</span>
        <span className="center-nurse-portrait" aria-hidden="true">
          <img className="center-nurse-sprite" src={sprite} width={1024} height={1024} alt="" draggable={false} />
        </span>
      </button>
    </section>
  )
}
