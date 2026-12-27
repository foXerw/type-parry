import { backup, DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { databaseFile } from '../server/community.ts'

const source = new DatabaseSync(databaseFile, { readOnly: true })
try {
  const root = process.env.BACKUP_DIR || 'data/backups'
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const prefix = new Date().toISOString().replaceAll(':', '-') + '-'
  const target = join(mkdtempSync(join(root, prefix)), 'type-parry.sqlite')
  await backup(source, target)
  const saved = new DatabaseSync(target, { readOnly: true })
  try {
    if (saved.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok')
      throw Error('数据库备份未通过完整性检查')
    console.log('备份已验证', target)
  } finally {
    saved.close()
  }
} finally {
  source.close()
}
