const { DatabaseSync, backup } = require('node:sqlite')
const { existsSync, mkdirSync, readdirSync, renameSync, rmSync } = require('node:fs')
const { basename, dirname, join, resolve } = require('node:path')

async function copyDatabase(source, destination) {
  if (resolve(source).toLowerCase() === resolve(destination).toLowerCase()) throw new Error('Choose a different file.')
  const db = new DatabaseSync(source, { readOnly: true })
  try {
    await backup(db, destination)
    const copied = new DatabaseSync(destination)
    try {
      copied.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;')
    } finally {
      copied.close()
    }
  } finally {
    db.close()
  }
}

function validateBackup(file, migrations) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const valid = db.prepare('PRAGMA quick_check').all().every(row => row.quick_check === 'ok')
    if (!valid || db.prepare('PRAGMA foreign_key_check').get()) throw new Error('The backup failed the SQLite integrity check.')
    // Require an actual Pokémon Idle save and reject versions newer than the running executable.
    const names = new Set(readdirSync(migrations).filter(name => name.endsWith('.sql')))
    const applied = db.prepare('SELECT filename FROM schema_migrations').all().map(row => row.filename)
    if (!applied.includes('002_pokemon_core.sql') || applied.some(name => !names.has(name))) {
      throw new Error('This save requires a compatible version of Pokémon Idle.')
    }
    if (!db.prepare('SELECT 1 FROM players WHERE id = 1').get()) throw new Error('This file has no saved trainer.')
    if (Number(db.prepare('SELECT COUNT(*) AS count FROM pokemon_species').get().count) !== 151) {
      throw new Error('The save has an incomplete Kanto catalog.')
    }
  } finally {
    db.close()
  }
}

async function stageRestore(source, save, migrations) {
  validateBackup(source, migrations)
  const destination = join(dirname(save), 'restore-pending.db')
  const pending = destination + '.tmp'
  mkdirSync(dirname(save), { recursive: true })
  rmSync(pending, { force: true })
  try {
    await copyDatabase(source, pending)
    validateBackup(pending, migrations)
    renameSync(pending, destination)
  } finally {
    rmSync(pending, { force: true })
    rmSync(pending + '-shm', { force: true })
    rmSync(pending + '-wal', { force: true })
  }
}

async function applyRestore(save, migrations) {
  const source = join(dirname(save), 'restore-pending.db')
  if (!existsSync(source)) return
  validateBackup(source, migrations)
  if (existsSync(save)) {
    const folder = join(dirname(save), 'backups')
    mkdirSync(folder, { recursive: true })
    const stamp = new Date().toISOString().replaceAll(':', '-')
    await copyDatabase(save, join(folder, 'battle-save-' + stamp + '-pre-restore.db'))
    const snapshots = readdirSync(folder)
      .filter(file => /^battle-save-\d{4}-\d{2}-\d{2}T[\d.-]+Z-(?:auto|pre-update|pre-restore)\.db$/.test(file))
      .sort().reverse()
    for (const old of snapshots.slice(5)) rmSync(join(folder, old))
  }
  await copyDatabase(source, save)
  validateBackup(save, migrations)
  rmSync(source)
}

async function exportBackup(save, destination) {
  if (resolve(save).toLowerCase() === resolve(destination).toLowerCase()) throw new Error('Choose a path outside the active save.')
  const pending = join(dirname(destination), '.' + basename(destination) + '.' + process.pid + '.tmp')
  rmSync(pending, { force: true })
  try {
    await copyDatabase(save, pending)
    renameSync(pending, destination)
  } finally {
    rmSync(pending, { force: true })
  }
}

async function createUpdateBackup(save, migrations) {
  if (!existsSync(save)) return null

  const folder = join(dirname(save), 'update-backups')
  mkdirSync(folder, { recursive: true })

  const stamp = new Date().toISOString().replaceAll(':', '-')
  const destination = join(
    folder,
    'battle-save-' + stamp + '-pre-update.db'
  )

  const pending = destination + '.tmp'

  try {
    await copyDatabase(save, pending)
    validateBackup(pending, migrations)
    renameSync(pending, destination)

    return destination
  } finally {
    rmSync(pending, { force: true })
    rmSync(pending + '-shm', { force: true })
    rmSync(pending + '-wal', { force: true })
  }
}

module.exports = {
  applyRestore,
  exportBackup,
  stageRestore,
  validateBackup,
  createUpdateBackup
}
