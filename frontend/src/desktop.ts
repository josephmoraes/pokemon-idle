import type { MusicSettings } from './context/player'
export type DesktopMode = 'compact' | 'extended'
export type Panel = 'map' | 'party' | 'storage' | 'pokemon' | 'career' | 'training' | 'settings' | 'pokefy' | 'center' | 'mart'

export type Preferences = {
  pokefy?: MusicSettings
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
  setPanelExpanded(enabled: boolean): Promise<void>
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
