import { backup, type DatabaseSync } from 'node:sqlite'
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export async function rotateBackup(db: DatabaseSync, folder: string, reason: 'auto' | 'pre-update', date = new Date()) {
  mkdirSync(folder, { recursive: true })
  const stamp = date.toISOString().replaceAll(':', '-')
  const name = 'battle-save-' + stamp + '-' + reason + '.db'
  const file = join(folder, name)
  const pending = file + '.tmp'
  try {
    await backup(db, pending)
    renameSync(pending, file)
  } finally {
    rmSync(pending, { force: true })
  }
  const snapshots = readdirSync(folder)
    .filter(file => /^battle-save-\d{4}-\d{2}-\d{2}T[\d.-]+Z-(?:auto|pre-update|pre-restore)\.db$/.test(file))
    .sort().reverse()
  for (const old of snapshots.slice(5)) rmSync(join(folder, old))
  return file
}
