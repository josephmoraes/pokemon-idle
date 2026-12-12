const { existsSync, readFileSync, renameSync, writeFileSync } = require('node:fs')

const defaults = Object.freeze({
  mode: 'compact',
  alwaysOnTop: false,
  sound: false,
  volume: 25,
  notifications: false,
  reduceMotion: false,
})

function checkedPreferences(input, current = defaults) {
  if (!input || typeof input !== 'object') return { ...current }
  const settings = { ...current }
  if (input.mode === 'compact' || input.mode === 'extended') settings.mode = input.mode
  for (const key of ['alwaysOnTop', 'sound', 'notifications', 'reduceMotion']) {
    if (typeof input[key] === 'boolean') settings[key] = input[key]
  }
  if (typeof input.volume === 'number' && Number.isFinite(input.volume)) {
    settings.volume = Math.round(Math.max(0, Math.min(100, input.volume)))
  }
  const music = input.pokefy
  if (music && typeof music.id === 'string' && /^[1-8]-[a-z0-9-]{1,80}$/.test(music.id) &&
      Number.isFinite(music.volume) && ['off', 'track', 'playlist'].includes(music.isLoop)) {
    settings.pokefy = {
      id: music.id, volume: Math.max(0, Math.min(1, music.volume)), isLoop: music.isLoop,
      isShuffle: music.isShuffle === true, muted: music.muted === true, pinned: music.pinned === true,
    }
  }
  return settings
}

function loadPreferences(file) {
  try {
    if (!existsSync(file)) return { settings: { ...defaults }, bounds: {} }
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    return { settings: checkedPreferences(saved.settings), bounds: saved.bounds ?? {} }
  } catch (error) {
    console.warn('Unable to read desktop preferences:', error.message)
    return { settings: { ...defaults }, bounds: {} }
  }
}

function savePreferences(file, value) {
  const temporary = file + '.tmp'
  writeFileSync(temporary, JSON.stringify(value, null, 2) + '\n')
  renameSync(temporary, file)
}

function visibleBounds(raw, size, displays, minimum) {
  if (!raw || !['x', 'y', 'width', 'height'].every(key => Number.isInteger(raw[key]))) return size
  const overlap = displays.map(({ workArea }) => ({
    area: workArea,
    x: Math.max(0, Math.min(raw.x + raw.width, workArea.x + workArea.width) - Math.max(raw.x, workArea.x)),
    y: Math.max(0, Math.min(raw.y + raw.height, workArea.y + workArea.height) - Math.max(raw.y, workArea.y)),
  })).sort((a, b) => (b.x * b.y) - (a.x * a.y))[0]
  if (!overlap || overlap.x < 64 || overlap.y < 32) return size
  const area = overlap.area
  const width = Math.max(minimum.width, Math.min(raw.width, area.width))
  const height = Math.max(minimum.height, Math.min(raw.height, area.height))
  return {
    width, height,
    x: Math.max(area.x, Math.min(raw.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(raw.y, area.y + area.height - height)),
  }
}

function panelBounds(old, area, mode) {
  const height = Math.min(area.height, Math.max(old.height, 710))
  const width = Math.min(area.width, Math.max(old.width, mode === 'compact' ? 650 : 980))
  const x = Math.max(area.x, Math.min(old.x, area.x + area.width - width))
  const y = Math.max(area.y, Math.min(old.y + old.height - height, area.y + area.height - height))
  return { x, y, width, height }
}

module.exports = { panelBounds, checkedPreferences, loadPreferences, savePreferences, visibleBounds }
