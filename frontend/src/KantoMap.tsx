import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import type { AdventureState, Send } from './AdventurePanel'

const width = 960
const height = 640

const positions: Record<string, readonly [number, number, ('top' | 'bottom' | 'left' | 'right')?]> = {
  'indigo-plateau': [95, 89, 'top'], 'victory-road': [111, 154, 'left'], 'route-23': [125, 215],
  'route-22': [155, 341], 'viridian-gym': [200, 318, 'top'], viridian: [252, 347, 'right'],
  'route-1': [252, 426], 'route-2': [252, 282], 'viridian-forest': [253, 228, 'right'],
  pewter: [252, 168, 'top'], 'route-3': [327, 167], 'mt-moon': [398, 151, 'top'],
  'route-4': [470, 168], cerulean: [545, 168, 'bottom'], 'cerulean-cave': [470, 104, 'left'],
  'route-24': [552, 105], 'route-25': [617, 89],
  'route-5': [550, 241], saffron: [549, 326, 'top'], 'route-6': [553, 399], vermilion: [550, 464, 'left'],
  'route-11': [664, 454], 'digletts-cave': [735, 451, 'top'],
  'route-9': [664, 168], 'route-10': [761, 201], 'power-plant': [857, 187, 'top'],
  'rock-tunnel': [811, 245, 'left'], lavender: [818, 328, 'right'], 'pokemon-tower': [878, 271, 'top'],
  'route-8': [720, 326], 'route-7': [475, 329], celadon: [396, 329, 'top'],
  'route-12': [822, 401], 'route-13': [828, 476], 'route-14': [788, 526], 'route-15': [715, 540],
  fuchsia: [633, 542, 'bottom'], 'safari-zone': [628, 498, 'top'], 'route-18': [551, 542],
  'route-17': [353, 443], 'route-16': [332, 330], 'route-19': [627, 605],
  'route-20': [526, 605], seafoam: [442, 605, 'top'], cinnabar: [316, 585, 'left'],
  'pokemon-mansion': [269, 548, 'left'], 'route-21': [286, 486],
}

const paths = [
  ['indigo-plateau', 'victory-road', 'route-23', 'route-22', 'viridian-gym', 'viridian', 'route-1', 'route-21', 'cinnabar', 'pokemon-mansion'],
  ['viridian', 'route-2', 'viridian-forest', 'pewter', 'route-3', 'mt-moon', 'route-4', 'cerulean', 'route-24', 'route-25'],
  ['cerulean-cave', 'cerulean', 'route-9', 'route-10', 'power-plant'],
  ['route-10', 'rock-tunnel', 'lavender', 'pokemon-tower'],
  ['cerulean', 'route-5', 'saffron', 'route-6', 'vermilion', 'route-11', 'digletts-cave'],
  ['celadon', 'route-7', 'saffron', 'route-8', 'lavender', 'route-12', 'route-13', 'route-14', 'route-15', 'fuchsia', 'safari-zone'],
  ['celadon', 'route-16', 'route-17', 'route-18', 'fuchsia', 'route-19', 'route-20', 'seafoam', 'cinnabar'],
  ['digletts-cave', 'route-13'],
]

const mainland = [
  [32, 48], [252, 48], [274, 25], [690, 25], [697, 61], [770, 61], [800, 89], [873, 89],
  [892, 144], [914, 144], [914, 190], [936, 219], [936, 382], [897, 418], [897, 482],
  [857, 537], [783, 563], [651, 581], [515, 566], [497, 537], [411, 513], [361, 467],
  [339, 443], [310, 443], [310, 461], [229, 471], [204, 446], [175, 444], [175, 394], [124, 410],
  [82, 368], [49, 368], [49, 318], [27, 303], [27, 211], [10, 191], [10, 92],
]

function drawBoard(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = '#112e43'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#1a3b4f'
  for (let y = 12; y < height; y += 24) {
    for (let x = 10 + (y % 5) * 12; x < width; x += 133) ctx.fillRect(x, y, 16 + (x % 12), 2)
  }

  const shape = (points: number[][]) => {
    ctx.beginPath()
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
  ctx.fillStyle = '#273e4b'
  ctx.strokeStyle = '#456775'
  ctx.lineWidth = 3
  shape(mainland)
  shape([[247, 532], [292, 522], [338, 541], [350, 576], [341, 617], [294, 621], [258, 590]])
  shape([[410, 595], [434, 588], [465, 591], [475, 611], [448, 622], [415, 616]])

  ctx.save()
  ctx.beginPath()
  mainland.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
  ctx.closePath()
  ctx.clip()
  ctx.fillStyle = '#314c58'
  for (let y = 59; y < 572; y += 17) {
    for (let x = 25; x < 930; x += 23) {
      const offset = (x * 13 + y * 17) % 13
      if (offset < 7) ctx.fillRect(x + offset, y, 5 + offset, 2)
    }
  }
  for (const [left, top] of [[27, 96], [112, 264], [326, 69], [681, 80], [760, 548]]) {
    for (let i = 0; i < 9; i++) {
      const x = left + i % 5 * 17
      const y = top + Math.floor(i / 5) * 16 + i % 3 * 4
      ctx.fillStyle = '#1f333f'
      ctx.fillRect(x + 5, y, 6, 4)
      ctx.fillRect(x + 2, y + 4, 12, 4)
      ctx.fillRect(x, y + 8, 16, 3)
      ctx.fillStyle = '#52717d'
      ctx.fillRect(x + 5, y, 3, 4)
    }
  }
  ctx.restore()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  for (const [stroke, size] of [['#152632', 8], ['#89aab1', 3]] as const) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = size
    for (const path of paths) {
      ctx.beginPath()
      path.forEach((key, index) => {
        const [x, y] = positions[key]
        if (!index) ctx.moveTo(x, y)
        else {
          const [previousX, previousY] = positions[path[index - 1]]
          if (x !== previousX && y !== previousY) {
            const halfway = Math.round((previousX + x) / 2)
            ctx.lineTo(halfway, previousY)
            ctx.lineTo(halfway, y)
          }
          ctx.lineTo(x, y)
        }
      })
      ctx.stroke()
    }
  }
}

type Camera = { zoom: number; x: number; y: number }
const fittedCamera: Camera = { zoom: 1, x: 0, y: 0 }
const zoomStep = 1.25
const maxZoom = 5

function limitPan(camera: Camera, available: { width: number; height: number }, fitScale: number) {
  const scale = fitScale * camera.zoom
  const edgeX = Math.max(0, (width * scale - available.width) / 2)
  const edgeY = Math.max(0, (height * scale - available.height) / 2)
  return { x: Math.min(edgeX, Math.max(-edgeX, camera.x)), y: Math.min(edgeY, Math.max(-edgeY, camera.y)) }
}

export function KantoMap({ adventure, busy, occupied, send }: {
  adventure: AdventureState; busy: boolean; occupied: boolean; send: Send
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointer: number; x: number; y: number; base: { x: number; y: number }; active: boolean } | null>(null)
  const suppressClick = useRef(false)
  const [dragging, setDragging] = useState(false)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [camera, setCamera] = useState(fittedCamera)
  const fitScale = Math.min(size.width / width, size.height / height)
  const scale = fitScale * camera.zoom
  const pan = limitPan(camera, size, fitScale)
  const zoom = useCallback((factor: number, anchor = { x: 0, y: 0 }) => {
    setCamera(previous => {
      const nextZoom = Math.max(1, Math.min(maxZoom, previous.zoom * factor))
      if (nextZoom === previous.zoom) return previous
      const origin = limitPan(previous, size, fitScale)
      const ratio = nextZoom / previous.zoom
      const target = {
        zoom: nextZoom,
        x: anchor.x - (anchor.x - origin.x) * ratio,
        y: anchor.y - (anchor.y - origin.y) * ratio,
      }
      return { ...target, ...limitPan(target, size, fitScale) }
    })
  }, [size, fitScale])

  useLayoutEffect(() => {
    const element = viewport.current
    if (!element) return
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const element = viewport.current
    if (!element) return
    const wheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return
      event.preventDefault()
      const bounds = element.getBoundingClientRect()
      zoom(event.deltaY < 0 ? zoomStep : 1 / zoomStep, {
        x: event.clientX - bounds.left - bounds.width / 2,
        y: event.clientY - bounds.top - bounds.height / 2,
      })
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [zoom])

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return
    suppressClick.current = false
    if (camera.zoom > 1) drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, base: pan, active: false }
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (!start || start.pointer !== event.pointerId) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (!start.active) {
      if (Math.hypot(dx, dy) < 5) return
      start.active = true
      suppressClick.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
      setDragging(true)
    }
    setCamera(previous => ({
      ...previous,
      ...limitPan({ zoom: previous.zoom, x: start.base.x + dx, y: start.base.y + dy }, size, fitScale),
    }))
  }

  function stopDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointer !== event.pointerId) return
    drag.current = null
    setDragging(false)
  }


  useEffect(() => {
    if (canvas.current) drawBoard(canvas.current)
  }, [])
  const { area, progress, pending } = adventure
  const pendingArea = pending && typeof pending === 'object' ? pending.area : null
  const pendingName = adventure.areas.find(entry => entry.id === pendingArea)?.name

  return (
    <div className="kanto-map">
      <div className="kanto-map-header">
        <div className="kanto-map-legend" aria-label="Map legend">
          <span><i data-state="open" /> Unlocked</span>
          <span><i data-state="locked" /> Locked</span>
          <span><i data-current="true" /> Current</span>
        </div>
        <span>{area.name} · Wild Lv. {area.levels.join('–')}</span>
        <div className="kanto-zoom" role="group" aria-label="Map zoom">
          <button type="button" className="quiet-button" aria-label="Zoom out" disabled={camera.zoom === 1}
            onClick={() => zoom(1 / zoomStep)}>−</button>
          <button type="button" className="quiet-button" onClick={() => setCamera(fittedCamera)}>Fit</button>
          <button type="button" className="quiet-button" aria-label="Zoom in" disabled={camera.zoom === maxZoom}
            onClick={() => zoom(zoomStep)}>+</button>
        </div>
      </div>
      <div className="kanto-map-viewport" ref={viewport} data-zoomed={camera.zoom > 1} data-dragging={dragging}
        tabIndex={0} role="region" aria-label="Interactive map. Scroll to zoom. Drag to pan."
        onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={stopDrag} onPointerCancel={stopDrag}
        onLostPointerCapture={stopDrag}
        onPointerLeave={event => { if (!drag.current?.active) stopDrag(event) }}
        onClickCapture={event => {
          if (suppressClick.current && event.detail > 0) {
            event.stopPropagation()
            suppressClick.current = false
          }
        }}
        onKeyDown={event => {
          const offsets: Record<string, [number, number]> = {
            ArrowLeft: [45, 0], ArrowRight: [-45, 0], ArrowUp: [0, 45], ArrowDown: [0, -45],
          }
          const offset = offsets[event.key]
          if (offset) {
            setCamera(previous => ({
              ...previous,
              ...limitPan({ zoom: previous.zoom, x: pan.x + offset[0], y: pan.y + offset[1] }, size, fitScale),
            }))
          } else if (event.key === '+' || event.key === '=') zoom(zoomStep)
          else if (event.key === '-') zoom(1 / zoomStep)
          else if (event.key === '0') setCamera(fittedCamera)
          else return
          event.preventDefault()
        }}>
        <div className="kanto-board" aria-label="Kanto destinations"
          style={{
            width, height, visibility: fitScale ? undefined : 'hidden',
            transform: 'translate(' + ((size.width - width * scale) / 2 + pan.x) + 'px,' +
              ((size.height - height * scale) / 2 + pan.y) + 'px) scale(' + scale + ')',
          }}>
          <canvas ref={canvas} width={width} height={height} aria-hidden="true" />
          {adventure.areas.map(entry => {
            const point = positions[entry.id]
            if (!point) return null
            const [x, y, label] = point
            const route = entry.id.startsWith('route-')
            const current = entry.id === area.id
            const queued = entry.id === pendingArea
            return (
              <button type="button" className="kanto-destination" key={entry.id}
                style={{ left: x / width * 100 + '%', top: y / height * 100 + '%' }}
                aria-label={entry.name + ' · ' + (current ? 'Current destination' : queued ? 'Travel queued' : entry.unlocked ? 'Unlocked' : 'Locked')}
                title={entry.name + (entry.unlocked ? '' : ' · Locked')}
                aria-current={current ? 'location' : undefined}
                data-state={entry.unlocked ? 'open' : 'locked'} data-current={current || undefined} data-queued={queued || undefined}
                data-route={route || undefined}
                aria-disabled={current || !entry.unlocked || busy || occupied || pending !== null}
                onClick={() => {
                  if (!current && entry.unlocked && !busy && !occupied && pending === null) {
                    void send('adventure/travel', { area: entry.id })
                  }
                }}>
                {route ? entry.id.slice(6) : <span data-label={label}>{entry.name}</span>}
              </button>
            )
          })}
        </div>
      </div>
      <div className="kanto-map-footer">
        <span>{progress.wins} wins · {progress.losses} losses · Cycle {progress.cycle}/5</span>
        <span>Boss Lv. {area.bossLevel}{area.bossTrainer ? ' · ' + area.bossTrainer : ''}</span>
        {pendingName && <span role="status">Travel to {pendingName} queued</span>}
        {occupied && <span role="status">Finish the current battle session before traveling.</span>}
      </div>
    </div>
  )
}
