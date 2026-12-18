import { isLevel, standard, type Level } from '../src/dialogue/levels.ts'
import { scripts } from '../src/dialogue/scripts.ts'
import { topics } from '../src/dialogue/topics.ts'
import Fastify from 'fastify'
import rateLimit from '@fastify/rate-limit'
import assets from '@fastify/static'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID, createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { libraries, deckVersion, deal, validPosition, type Position } from '../src/library/deck.ts'
import { stages, type Chart } from '../src/charts.ts'
import { validate, replay, type Turn } from '../src/rules.ts'

export async function server(file: string, serve = true) {
  const db = new DatabaseSync(file)
  db.exec(`CREATE TABLE IF NOT EXISTS ranks(
 version TEXT,stage INTEGER, mode INTEGER, name TEXT,score INTEGER,best INTEGER,date TEXT);
 CREATE INDEX IF NOT EXISTS rankIndex ON ranks(version,stage,mode,score DESC);
 CREATE TABLE IF NOT EXISTS charts(id TEXT PRIMARY KEY,chart TEXT,date TEXT,hidden INTEGER DEFAULT 0);`)
  const app = Fastify({ bodyLimit: 96 * 1024 })
  const version = createHash('sha256')
    .update(deckVersion + JSON.stringify([stages, libraries]))
    .digest('hex')
  // The original middle tier keeps its historical scores.
  const dialogueVersion = createHash('sha256')
    .update(version + JSON.stringify([scripts, topics]))
    .digest('hex')
  const boardVersion = (level: Level) =>
    level === standard ? version : dialogueVersion + ':' + level
  const sessions = new Map<
    string,
    { start: number; stage: number; mode: 0 | 1; position: Position; level: Level }
  >()
  await app.register(rateLimit, { global: false })
  app.addHook('onClose', () => {
    db.close()
  })
  app.addHook('onSend', async (_req, res) => {
    res.header('X-Content-Type-Options', 'nosniff')
    res.header('Referrer-Policy', 'no-referrer')
    res.header(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'",
    )
  })
  app.setErrorHandler((err, _req, res) => {
    res.code((err as { statusCode?: number }).statusCode ?? 400).send({ error: '请求无效' })
  })
  const limited = { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }
  function ids(stage: number, mode: number) {
    if (!Number.isInteger(stage) || !stages[stage] || (mode !== 0 && mode !== 1)) throw Error()
  }
  app.post<{ Body: { stage: number; mode: 0 | 1; position: Position; level: Level } }>(
    '/api/start',
    limited,
    async (req) => {
      const { stage, mode, position, level = standard } = req.body
      if (!isLevel(level) || !validPosition(position)) throw Error()
      ids(stage, mode)
      const start = Date.now(),
        ticket = randomUUID()
      for (const [id, s] of sessions) if (start - s.start > 900000) sessions.delete(id)
      sessions.set(ticket, {
        start,
        stage,
        mode,
        level,
        position: { seed: position.seed, cursor: position.cursor },
      })
      return { ticket }
    },
  )
  app.post<{ Body: { ticket: string; name: string; turns: Turn[] } }>(
    '/api/submit',
    limited,
    async (req) => {
      const { ticket, name, turns } = req.body,
        s = sessions.get(ticket)
      if (
        !s ||
        typeof name !== 'string' ||
        !name.trim() ||
        name.length > 12 ||
        /[\p{Cc}\p{Cf}]/u.test(name)
      )
        throw Error()
      const { start, stage, mode } = s,
        chart = deal(stage, s.position, false, s.level)
      if (Date.now() - start < chart.seconds * 1000 - 1000 || Date.now() - start > 900000)
        throw Error()
      const { score, best } = replay(chart, mode, turns)
      if (!score) throw Error()
      db.prepare('INSERT INTO ranks VALUES(?,?,?,?,?,?,?)').run(
        boardVersion(s.level),
        stage,
        mode,
        name.trim(),
        score,
        best,
        new Date().toISOString(),
      )
      sessions.delete(ticket)
      return { score, best }
    },
  )
  app.get<{ Querystring: { stage: string; mode: string; level?: string } }>(
    '/api/board',
    limited,
    async (req) => {
      const stage = Number(req.query.stage),
        mode = Number(req.query.mode)
      ids(stage, mode)
      const level = Number(req.query.level ?? standard)
      if (!isLevel(level)) throw Error()
      return db
        .prepare(
          'SELECT name,score,best,date FROM ranks WHERE version=? AND stage=? AND mode=? ORDER BY score DESC,date ASC LIMIT 30',
        )
        .all(boardVersion(level), stage, mode)
    },
  )
  app.post<{ Body: Chart }>(
    '/api/charts',
    { config: { rateLimit: { max: 8, timeWindow: 60000 } } },
    async (req) => {
      const chart = JSON.stringify(validate(req.body))
      if (Buffer.byteLength(chart) > 32768) throw Error()
      const id = createHash('sha256').update(chart).digest('hex').slice(0, 20)
      db.prepare('INSERT OR IGNORE INTO charts(id,chart,date) VALUES(?,?,?)').run(
        id,
        chart,
        new Date().toISOString(),
      )
      return { id }
    },
  )
  app.get('/api/charts', limited, async () =>
    db
      .prepare('SELECT id,chart FROM charts WHERE hidden=0 ORDER BY date DESC LIMIT 30')
      .all()
      .map((r) => ({ id: r.id, chart: JSON.parse(String(r.chart)) })),
  )
  if (serve) await app.register(assets, { root: resolve('dist') })
  return app
}
if (import.meta.main) {
  mkdirSync('data', { recursive: true })
  const app = await server(
    process.env.DB_FILE || 'data/type-parry.sqlite',
    !process.argv.includes('--api'),
  )
  console.log(await app.listen({ port: Number(process.env.PORT || 3000), host: '0.0.0.0' }))
}
