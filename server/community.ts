import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

export const databaseFile = process.env.DB_FILE || 'data/type-parry.sqlite'

// Add review flags in place. Existing charts enter the same queue as new submissions.
export function openCommunity(file: string) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS ranks(
      version TEXT,stage INTEGER,mode INTEGER,name TEXT,score INTEGER,best INTEGER,date TEXT);
    CREATE TABLE IF NOT EXISTS charts(id TEXT PRIMARY KEY,chart TEXT,date TEXT,hidden INTEGER DEFAULT 0);`)
  try {
    for (const [table, additions] of [
      [
        'ranks',
        [
          'id TEXT',
          'hidden INTEGER DEFAULT 0',
          'reported INTEGER DEFAULT 0',
          'held INTEGER DEFAULT 0',
        ],
      ],
      ['charts', ['approved INTEGER DEFAULT 0', 'reported INTEGER DEFAULT 0']],
    ] as const) {
      const fields = db.prepare('PRAGMA table_info(' + table + ')').all()
      for (const column of additions)
        if (!fields.some((f) => f.name === column.split(' ')[0]))
          db.exec('ALTER TABLE ' + table + ' ADD COLUMN ' + column)
    }
    db.exec(`UPDATE ranks SET id=lower(hex(randomblob(16))) WHERE id IS NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS rankId ON ranks(id);
      CREATE INDEX IF NOT EXISTS visibleRanks ON ranks(version,stage,mode,score DESC,date ASC) WHERE hidden=0;
      CREATE INDEX IF NOT EXISTS recentCharts ON charts(approved,hidden,date DESC);
      COMMIT;`)
    return db
  } catch (error) {
    db.close()
    throw error
  }
}
export function report(db: DatabaseSync, kind: unknown, id: unknown) {
  if (typeof id !== 'string' || !id || id.length > 40) return false
  const query =
    kind === 'chart'
      ? 'UPDATE charts SET reported=1 WHERE id=? AND approved=1 AND hidden=0'
      : kind === 'rank'
        ? 'UPDATE ranks SET reported=1 WHERE id=? AND hidden=0 AND held=0'
        : null
  return !!query && db.prepare(query).run(id).changes === 1
}
// Only the local server operator can moderate. No admin credentials in the client.
export function moderate(db: DatabaseSync, action: string, id?: string) {
  if (action === 'list') {
    return {
      charts: db
        .prepare(
          'SELECT id,reported,date,chart FROM charts WHERE hidden=0 AND (approved=0 OR reported=1) ORDER BY reported DESC,date LIMIT 100',
        )
        .all()
        .map((row) => ({ ...row, chart: JSON.parse(String(row.chart)) })),
      ranks: db
        .prepare(
          'SELECT id,name,date,score,held,reported FROM ranks WHERE (reported=1 OR held=1) AND hidden=0 ORDER BY date LIMIT 100',
        )
        .all(),
    }
  }
  if (!id || !['approve', 'hide'].includes(action))
    throw Error('用法：npm run moderate -- list | approve <id> | hide <id>')
  const hide = Number(action === 'hide')
  const chart = db
    .prepare('UPDATE charts SET approved=1, hidden=?,reported=0 WHERE id=?')
    .run(hide, id)
  if (
    !chart.changes &&
    !db.prepare('UPDATE ranks SET hidden=?,reported=0,held=0 WHERE id=?').run(hide, id).changes
  )
    throw Error('找不到这条记录')
  return { action, id }
}
if (import.meta.main) {
  if (!existsSync(databaseFile)) throw Error('找不到数据库，请检查 DB_FILE 设置')
  const db = openCommunity(databaseFile)
  try {
    console.log(JSON.stringify(moderate(db, process.argv[2], process.argv[3]), null, 2))
  } finally {
    db.close()
  }
}
