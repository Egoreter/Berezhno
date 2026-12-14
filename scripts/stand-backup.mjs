// Выполняется через stdin в работающем контейнере старой версии. stdout — только SQLite.
import { backup, DatabaseSync } from 'node:sqlite'
import { createReadStream, mkdtempSync, rmSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { join } from 'node:path'

const dir = mkdtempSync('/tmp/stand-')
try {
  const file = join(dir, 'stand.db')
  const db = new DatabaseSync(join(process.env.DATA_DIR, 'stand.db'), { readOnly: true })
  await backup(db, file)
  db.close()
  const copy = new DatabaseSync(file, { readOnly: true })
  if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('Повреждённая копия SQLite')
  copy.prepare('SELECT users.id FROM users LEFT JOIN saves ON saves.user_id = users.id LIMIT 1').get()
  copy.close()
  await pipeline(createReadStream(file), process.stdout)
} finally {
  rmSync(dir, { recursive: true, force: true })
}
