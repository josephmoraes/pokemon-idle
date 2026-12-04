import express from 'express'
import cors from 'cors'
import { db } from './database.js'
import { runMigrations } from './migrate.js'

runMigrations()

const app = express()
const PORT = 3001

app.use(cors())
app.use(express.json())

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

app.listen(PORT, '127.0.0.1', () => {
  console.log(
    `Pokemon Idle Server running on port ${PORT}`
  )
})