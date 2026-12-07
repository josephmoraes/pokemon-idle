import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { AdventureState, Send } from './AdventurePanel'

type Stock = AdventureState['stock'][number]

function VendorSprite() {
  const sprite = import.meta.env.BASE_URL + 'poke-mart/vendor.png'
  return <img className="mart-vendor-sprite" src={sprite} width={1024} height={1024} alt="" draggable={false} />
}

export function MartPurchase({ adventure, busy, send }: { adventure: AdventureState; busy: boolean; send: Send }) {
  const [selected, setSelected] = useState<Stock['id']>('poke')
  const [quantities, setQuantities] = useState<Partial<Record<Stock['id'], number>>>({})
  const [message, setMessage] = useState('')
  const item = adventure.stock.find(ball => ball.id === selected) ?? adventure.stock[0]
  const count = item ? quantities[item.id] ?? 0 : 0
  const total = adventure.stock.reduce((sum, ball) => sum + ball.price * (quantities[ball.id] ?? 0), 0)
  const affordable = total <= adventure.money

  function change(amount: number) {
    if (!item) return
    setQuantities(current => ({ ...current, [item.id]: Math.max(0, Math.min(99, amount)) }))
    setMessage('')
  }

  async function buy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !affordable || total <= 0) return
    const items = Object.fromEntries(adventure.stock.map(ball => [ball.id, quantities[ball.id] ?? 0]))
    if (await send('adventure/cart', { items })) {
      setQuantities({})
      setMessage('Thank you!')
    } else {
      setMessage('Purchase could not be completed.')
    }
  }

  return (
    <form className="mart-purchase" onSubmit={buy}>
      <div className="mart-buy-list">
        <h3>Buy</h3>
        <ul aria-label="Items">
          {adventure.stock.map(ball => (
            <li key={ball.id}>
              <button className="quiet-button" type="button" disabled={busy}
                aria-pressed={item?.id === ball.id} onClick={() => setSelected(ball.id)}>
                <span className="ball-icon" data-ball={ball.id} aria-hidden="true" />
                <span>{ball.name}</span>
                {(quantities[ball.id] ?? 0) > 0 && <small>×{quantities[ball.id]}</small>}
                <b>₽{ball.price.toLocaleString('en')}</b>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {item && (
        <div className="mart-buy-details">
          <div className="mart-buy-greeting">
            <VendorSprite />
            <span role="status">{affordable ? message || 'How many?' : 'Not enough Pokédollars.'}</span>
          </div>
          <div className="mart-item-preview">
            <span className="ball-icon" data-ball={item.id} aria-hidden="true" />
            <strong>{item.name}</strong>
            <small>{item.quantity} in your bag</small>
          </div>
          <div className="mart-quantity">
            <button type="button" className="quiet-button" disabled={busy || count === 0}
              onClick={() => change(count - 1)} aria-label="Decrease quantity">−</button>
            <input type="number" min={0} max={99} value={count} disabled={busy} aria-label={item.name + ' quantity'}
              onChange={event => change(Math.trunc(Number(event.target.value)) || 0)} />
            <button type="button" className="quiet-button" disabled={busy || count >= 99}
              onClick={() => change(count + 1)} aria-label="Increase quantity">+</button>
          </div>
          <div className="mart-checkout">
            <span>Total ₽{total.toLocaleString('en')}</span>
            <button className="explore-button" disabled={busy || total <= 0 || !affordable}>Buy</button>
          </div>
        </div>
      )}
    </form>
  )
}

function MartDialog({ adventure, busy, send, close }: { adventure: AdventureState; busy: boolean; send: Send; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [])
  return (
    <dialog ref={dialog} className="mart-dialog" aria-labelledby="mart-heading"
      onCancel={event => { event.preventDefault(); close() }}>
      <div className="mart-title">
        <h2 id="mart-heading">Poké Mart</h2>
        <strong>₽{adventure.money.toLocaleString('en')}</strong>
        <button type="button" className="boss-button" aria-label="Close shop" onClick={close}>×</button>
      </div>
      <MartPurchase adventure={adventure} busy={busy} send={send} />
    </dialog>
  )
}

export function MartScene({ adventure, busy, send }: { adventure: AdventureState | null; busy: boolean; send: Send }) {
  const [shopping, setShopping] = useState(false)
  const vendor = useRef<HTMLButtonElement>(null)
  function close() {
    setShopping(false)
    requestAnimationFrame(() => vendor.current?.focus())
  }
  return (
    <section className="desktop-arena center-scene mart-scene" aria-label="Poké Mart">
      <button ref={vendor} type="button" className="mart-vendor" disabled={!adventure}
        aria-label="Welcome to the Poké Mart! Open shop" onClick={() => setShopping(true)}>
        <span className="center-dialogue">Welcome to the Poké Mart!</span>
        <span className="center-nurse-portrait"><VendorSprite /></span>
      </button>
      {shopping && adventure && <MartDialog adventure={adventure} busy={busy} send={send} close={close} />}
    </section>
  )
}
