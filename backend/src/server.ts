import express from 'express'
import { readdirSync } from 'node:fs'
import cors from 'cors'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { db, databasePath } from './database.js'
import { availableMigrations, runMigrations } from './migrate.js'
import { CoreError, PokemonCore } from './pokemonCore.js'
import type { ErrorRequestHandler } from 'express'
import { BattleSession } from './battleSession.js'
import { rotateBackup } from './backups.js'
import { seedCatalog } from './catalogSeed.js'

const backupFolder = process.env.POKEMON_IDLE_BACKUPS ?? join(dirname(databasePath), 'backups')
const existingSchema = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'schema_migrations' AND type = 'table'").get()
if (existingSchema) {
  const available = availableMigrations()
  const applied = new Set(db.prepare('SELECT filename FROM schema_migrations').all().map(row => String(row.filename)))
  if ([...applied].some(file => !available.includes(file))) throw new Error('This save requires a newer version of Pokémon Idle.')
  const players = db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'players' AND type = 'table'").get()
  if (available.some(file => !applied.has(file)) && players && db.prepare('SELECT 1 FROM players LIMIT 1').get()) {
    await rotateBackup(db, backupFolder, 'pre-update')
  }
}
runMigrations()
const catalog = process.env.POKEMON_IDLE_CATALOG ?? fileURLToPath(new URL('../../data/kanto-catalog.json', import.meta.url))
seedCatalog(db, catalog)

const app = express()
const PORT = Number(process.env.POKEMON_IDLE_PORT ?? 3001)
const frontend = process.env.POKEMON_IDLE_FRONTEND
const sessionToken = process.env.POKEMON_IDLE_SESSION_TOKEN
const core = new PokemonCore(db)
const battle = new BattleSession(db, core)
const simulation = setInterval(() => battle.tick(), 100).unref()
let writingBackup: Promise<string> | undefined
const backups = setInterval(() => {
  if (writingBackup || !db.prepare('SELECT 1 FROM players LIMIT 1').get()) return
  writingBackup = rotateBackup(db, backupFolder, 'auto')
  void writingBackup.catch(error => console.error('Periodic backup failed:', error)).finally(() => { writingBackup = undefined })
}, 60 * 60 * 1000).unref()

app.disable('x-powered-by')
if (sessionToken) {
  app.use('/api', (req, res, next) => {
    if (req.get('x-idle-session') === sessionToken) next()
    else res.status(403).json({ error: 'Invalid desktop session.' })
  })
} else {
  app.use(cors({ origin: ['http://127.0.0.1:5175'] }))
}
app.use(express.json())

app.get('/api/starters', (_req, res) => {
  res.json(core.starters())
})

app.get('/api/profile', (_req, res) => {
  res.json(core.profile())
})

app.post('/api/profile', (req, res) => {
  res.status(201).json(core.createProfile(req.body?.name, req.body?.starter))
})

app.get('/api/battle', (_req, res) => res.json(battle.snapshot()))
app.post('/api/battle/start', (_req, res) => res.json(battle.change(() => battle.start())))
app.post('/api/battle/stop', (_req, res) => {
  if (battle.challenging) throw new CoreError('Confirm Forfeit to leave the Career challenge.', 409)
  res.json(battle.change(() => battle.stop()))
})
app.post('/api/career/start', (req, res) => res.json(battle.change(() => battle.startCareer(req.body?.challenge))))
app.post('/api/career/forfeit', (req, res) => {
  if (req.body?.confirm !== true) throw new CoreError('Confirm Forfeit before continuing.')
  res.json(battle.change(() => battle.forfeitCareer()))
})
app.post('/api/adventure/start', (_req, res) => res.json(battle.change(() => battle.start('adventure'))))
app.post('/api/adventure/boss', (_req, res) => res.json(battle.change(() => battle.enterBoss())))
app.post('/api/adventure/travel', (req, res) => res.json(battle.change(() => battle.travel(req.body?.area))))
app.post('/api/adventure/stay', (_req, res) => res.json(battle.change(() => battle.stay())))
app.post('/api/adventure/center', (_req, res) => res.json(battle.change(() => battle.visitCenter())))
app.post('/api/adventure/buy', (req, res) => res.json(battle.buy(req.body?.ball, req.body?.quantity)))
app.post('/api/adventure/cart', (req, res) => res.json(battle.buyBasket(req.body?.items)))
app.put('/api/adventure/capture', (req, res) => res.json(battle.configureCapture(req.body?.mode, req.body?.choices)))

app.put('/api/profile/parties/:mode', (req, res) => {
  const { mode } = req.params
  if (mode !== 'adventure' && mode !== 'career') throw new CoreError('Unknown party.', 404)
  if (mode === 'career' && battle.challenging) throw new CoreError('The Career Party is locked during a challenge.', 409)
  core.saveParty(mode, req.body?.members, mode === 'adventure' && battle.exploring)
  res.json(core.profile())
})

app.delete('/api/profile/pokemon/:id', (req, res) => {
  if (req.body?.confirm !== true) throw new CoreError('Confirm release before continuing.')
  const id = Number(req.params.id)
  if (battle.participating(id)) throw new CoreError('Wait until this Pokémon leaves the active battle party.', 409)
  core.release(id)
  res.json(core.profile())
})

app.put('/api/profile/pokemon/:id/skills', (req, res) => {
  if (battle.participating(Number(req.params.id))) throw new CoreError('Stop battling to change this Pokémon’s skills.', 409)
  res.json(core.equipSkills(Number(req.params.id), req.body?.slots))
})

app.post('/api/profile/pokemon/:id/evolution', (req, res) => {
  if (battle.participating(Number(req.params.id))) throw new CoreError('Stop battling before evolving this Pokémon.', 409)
  res.json(core.evolve(Number(req.params.id), req.body?.target))
})

app.get('/api/health', (_req, res) => {
  const database = db.prepare(
    'SELECT 1 AS connected'
  ).get()

  res.json({
    status: 'online',
    game: 'Pokemon Idle',
    version: '0.1.0',
    database: database?.connected === 1
      ? 'connected'
      : 'disconnected'
  })
})

app.get('/api/pokemon', (_req, res) => {
  const pokemon = db.prepare(`
    SELECT *
    FROM pokemon_species
    ORDER BY id
  `).all()

  res.json({
    total: pokemon.length,
    pokemon
  })
})

app.get('/api/pokemon/:id', (req, res) => {
  const pokemon = db.prepare(`
    SELECT *
    FROM pokemon_species
    WHERE id = ?
  `).get(Number(req.params.id))

  if (!pokemon) {
    res.status(404).json({
      error: 'Pokemon not found'
    })
    return
  }

  res.json(pokemon)
})

const handleCoreError: ErrorRequestHandler = (error, _req, res, next) => {
  if (error instanceof CoreError) {
    res.status(error.status).json({ error: error.message })
    return
  }
  next(error)
}
if (frontend) {
  // Packs live beside the game directory so replacing the game keeps them intact.
  const packs = process.env.POKEMON_IDLE_MUSIC
  const roots = [join(frontend, 'assets', 'audio'), ...(packs ? [packs] : [])]
  const installed = new Set<string>()
  for (const root of roots) {
    for (let gen = 1; gen <= 8; gen++) {
      try {
        for (const name of readdirSync(join(root, 'gen' + gen))) {
          if (/^[a-z0-9-]+\.(mp3|ogg|wav)$/.test(name)) installed.add('/assets/audio/gen' + gen + '/' + name)
        }
      } catch { /* Optional generation not installed. */ }
    }
  }
  app.get('/pokefy-library.js', (_req, res) => {
    res.type('js').set('Cache-Control', 'no-store').send('window.pokefyFiles=' + JSON.stringify([...installed]))
  })
  app.use(express.static(frontend))
  if (packs) {
    const serve = express.static(packs, { index: false, redirect: false })
    app.use('/assets/audio', (req, res, next) => {
      if (installed.has('/assets/audio' + req.path)) serve(req, res, next)
      else next()
    })
  }
}
app.use(handleCoreError)

const server = app.listen(PORT, '127.0.0.1')
export const serverReady = new Promise<number>((resolve, reject) => {
  server.once('error', reject)
  server.once('listening', () => {
    const address = server.address()
    const port = address && typeof address !== 'string' ? address.port : PORT
    console.log(`Pokemon Idle Server running on port ${port}`)
    resolve(port)
  })
})

let shutdown: Promise<void> | undefined
export function stopServer() {
  return shutdown ??= (async () => {
    clearInterval(simulation)
    clearInterval(backups)
    server.close()
    server.closeAllConnections()
    await writingBackup?.catch(() => {})
    battle.save()
    db.close()
  })()
}

if (!frontend) {
  await serverReady
  function stopDevelopment() {
    void stopServer().then(() => process.exit(0)).catch(error => {
      console.error('Unable to close the save cleanly:', error)
      process.exit(1)
    })
  }
  process.once('SIGINT', stopDevelopment)
  process.once('SIGTERM', stopDevelopment)
}
