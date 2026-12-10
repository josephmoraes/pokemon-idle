export type DesktopMode = 'compact' | 'extended'
export type Panel = 'map' | 'party' | 'storage' | 'pokemon' | 'career' | 'training' | 'settings'

export type Preferences = {
  mode: DesktopMode
  alwaysOnTop: boolean
  sound: boolean
  volume: number
  notifications: boolean
  reduceMotion: boolean
}

export const defaultPreferences: Preferences = {
  mode: 'compact',
  alwaysOnTop: false,
  sound: false,
  volume: 25,
  notifications: false,
  reduceMotion: false,
}

type DesktopBridge = {
  readonly session?: string
  setOnboarding?(enabled: boolean): Promise<void>
  getPreferences(): Promise<Preferences | null>
  setPreferences(changes: Partial<Preferences>): Promise<Preferences | null>
  openPanel(name: Panel, pokemonId?: number): Promise<void>
  notify(title: string, body: string): Promise<void>
  exportBackup(): Promise<boolean>
  restoreBackup(): Promise<boolean>
  getVersion(): Promise<string>
  checkForUpdates(): Promise<boolean>
  onPreferences(listener: (value: Preferences) => void): () => void
}

declare global {
  interface Window {
    idleDesktop?: DesktopBridge
  }
}

export const desktop = window.idleDesktop
const query = new URLSearchParams(window.location.search)
const candidate = query.get('panel')
const panels: readonly Panel[] = ['map', 'party', 'storage', 'pokemon', 'career', 'training', 'settings']
export const desktopPanel = desktop ? panels.find(name => name === candidate) : undefined
export const detailId = query.has('pokemon') ? Number(query.get('pokemon')) : undefined
