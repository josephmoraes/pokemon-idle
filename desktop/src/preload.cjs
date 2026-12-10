const { contextBridge, ipcRenderer } = require('electron')
const option = process.argv.find(value => value.startsWith('--idle-session='))

contextBridge.exposeInMainWorld('idleDesktop', {
  session: option?.slice('--idle-session='.length),
  setOnboarding: enabled => ipcRenderer.invoke('idle:onboarding', enabled),
  getPreferences: () => ipcRenderer.invoke('idle:preferences:get'),
  setPreferences: changes => ipcRenderer.invoke('idle:preferences:set', changes),
  openPanel: (name, pokemonId) => ipcRenderer.invoke('idle:panel:open', name, pokemonId),
  notify: (title, body) => ipcRenderer.invoke('idle:notify', title, body),
  exportBackup: () => ipcRenderer.invoke('idle:backup:export'),
  restoreBackup: () => ipcRenderer.invoke('idle:backup:restore'),
  getVersion: () => ipcRenderer.invoke('idle:version:get'),
  checkForUpdates: () => ipcRenderer.invoke('idle:update:check'),
  onPreferences: listener => {
    const forward = (_event, value) => listener(value)
    ipcRenderer.on('idle:preferences:changed', forward)
    return () => ipcRenderer.removeListener('idle:preferences:changed', forward)
  },
})
