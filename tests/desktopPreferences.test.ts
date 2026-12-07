import { describe, expect, it } from 'vitest'
import { checkedPreferences, visibleBounds } from '../desktop/src/preferences.cjs'

describe('desktop preferences', () => {
  it('accepts known preferences, keeps unaffected controls and clamps volume', () => {
    const compact = checkedPreferences({ alwaysOnTop: true, sound: true, volume: 120, unexpected: true })
    expect(compact).toEqual({
      mode: 'compact', alwaysOnTop: true, sound: true, volume: 100,
      notifications: false, reduceMotion: false,
    })
    expect(checkedPreferences({ mode: 'extended', sound: 'false', notifications: true }, compact))
      .toMatchObject({ mode: 'extended', sound: true, notifications: true, alwaysOnTop: true })
  })

  it('restores bounds only when they overlap an available monitor and clamps oversized or off-edge windows', () => {
    const displays = [{ workArea: { x: 0, y: 0, width: 1280, height: 680 } }]
    const size = { width: 650, height: 220 }
    const minimum = { width: 570, height: 220 }
    expect(visibleBounds({ x: 2000, y: 30, width: 650, height: 220 }, size, displays, minimum)).toEqual(size)
    expect(visibleBounds({ x: 900, y: 550, width: 650, height: 220 }, size, displays, minimum))
      .toEqual({ x: 630, y: 460, width: 650, height: 220 })
    expect(visibleBounds({ x: 10, y: 10, width: 1800, height: 900 }, size, displays, minimum))
      .toEqual({ x: 0, y: 0, width: 1280, height: 680 })
  })
})
