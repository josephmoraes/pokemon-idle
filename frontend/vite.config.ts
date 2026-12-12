import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const audioRoot = fileURLToPath(new URL('./public/assets/audio/', import.meta.url))
const localTracks = readdirSync(audioRoot, { recursive: true, encoding: 'utf8' })
  .map(name => name.replaceAll('\\', '/'))
  .filter(name => /^gen[1-8]\/[a-z0-9-]+\.(ogg|mp3|wav)$/.test(name))
  .map(name => '/assets/audio/' + name)

export default defineConfig({
  define: { __POKEFY_FILES__: JSON.stringify(localTracks) },
  devtools: {
    apply: 'serve',
  },

  plugins: [react()],

  server: {
    host: '127.0.0.1',
    port: 5175,
    strictPort: true,
  },
})