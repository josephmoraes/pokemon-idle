import { build } from 'esbuild'
import { createRequire } from 'node:module'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = resolve(process.argv[2] ?? join(root, 'release'))
const work = resolve(process.argv[3] ?? join(root, 'build'))
const version = JSON.parse(
  readFileSync(join(root, 'package.json'), 'utf8')
).version
const iconEditor = process.argv[4] ?? process.env.POKEMON_IDLE_RCEDIT
const icon = join(root, 'desktop', 'assets', 'pokeball.ico')
const name = 'PokemonIdle-' + version + '-win-' + process.arch
const require = createRequire(import.meta.url)

if (process.platform !== 'win32') throw new Error('This packager uses the installed Windows Electron runtime.')

for (const workspace of ['backend', 'frontend']) {
  const npm = spawnSync(process.execPath, [process.env.npm_execpath, 'run', 'build', '-w', workspace], { cwd: root, stdio: 'inherit' })
  if (npm.status !== 0) throw new Error(workspace + ' build failed.')
}

mkdirSync(work, { recursive: true })
mkdirSync(output, { recursive: true })
const staging = mkdtempSync(join(work, 'pokemon-release-'))
const directory = join(staging, name)
const runtime = dirname(require('electron'))
cpSync(runtime, directory, { recursive: true })
const executable = join(directory, 'PokemonIdle.exe')
renameSync(join(directory, 'electron.exe'), executable)
if (iconEditor) {
  const edited = spawnSync(resolve(iconEditor), [executable, '--set-icon', icon], { stdio: 'inherit' })
  if (edited.status !== 0) throw new Error('Unable to embed the Poké Ball icon in the game executable.')
}
if (existsSync(join(directory, 'electron_wer.dll'))) {
  renameSync(join(directory, 'electron_wer.dll'), join(directory, 'PokemonIdle_wer.dll'))
}

const app = join(directory, 'resources', 'app')
mkdirSync(app, { recursive: true })
writeFileSync(join(app, 'package.json'), JSON.stringify({
  name: 'pokemon-idle',
  version,
  productName: 'Pokémon Idle',
  main: 'desktop/src/main.cjs',
  private: true,
}, null, 2) + '\n')
for (const item of ['desktop/src', 'desktop/assets', 'frontend/dist', 'backend/src/migrations', 'data/kanto-catalog.json']) {
  cpSync(join(root, item), join(app, item), {
    recursive: true,
    filter: src => !/\.mp3$/i.test(src) ||
      (process.env.POKEMON_IDLE_INCLUDE_MP3 === '1' && /[\\/]gen1[\\/]/.test(src)),
  })
}

const entry = join(app, 'backend', 'dist', 'server.mjs')
await build({
  entryPoints: [join(root, 'backend', 'src', 'server.ts')],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  outfile: entry,
  banner: { js: "import { createRequire as createRuntimeRequire } from 'node:module'; const require = createRuntimeRequire(import.meta.url);" },
  legalComments: 'eof',
})

const installedPackage = require.resolve('electron/package.json')
const runtimeVersion = JSON.parse(readFileSync(installedPackage, 'utf8')).version
writeFileSync(join(directory, 'LEIA-ME.txt'), [
  'Pokémon Idle ' + version + ' · Windows ' + process.arch,
  '',
  'Extraia a pasta inteira e abra PokemonIdle.exe.',
  'O pacote usa Electron ' + runtimeVersion + ' e já inclui o catálogo local. Não precisa instalar Node.js.',
  'Para trazer um save existente, use Restore existing save na abertura ou Settings > Save backups.',
  'Feche a janela principal para encerrar o jogo e salvar a batalha.',
  '',
].join('\r\n'))
const archive = join(output, name + '.zip')
const zip = spawnSync('tar.exe', ['-a', '-cf', archive, '-C', staging, name], { stdio: 'inherit' })
if (zip.status !== 0) throw new Error('Unable to create the Windows archive.')
console.log('Package:', archive)
console.log('Staged executable:', join(directory, 'PokemonIdle.exe'))
