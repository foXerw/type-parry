import { isLevel, standard, type Level } from '../src/dialogue/levels.ts'
import { scripts } from '../src/dialogue/scripts.ts'
import { topics } from '../src/dialogue/topics.ts'
import Fastify from 'fastify'
import rateLimit from '@fastify/rate-limit'
import assets from '@fastify/static'
import { openCommunity, databaseFile, report } from './community.ts'
import { randomUUID, createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { libraries, deckVersion, deal, validPosition, type Position } from '../src/library/deck.ts'
import { stages, type Chart } from '../src/charts.ts'
import { beat, validate, replay, type Turn } from '../src/rules.ts'

export async function server(file: string, serve = true) {
  const db = openCommunity(file)
  const app = Fastify({
    bodyLimit: 96 * 1024,
    requestTimeout: 15000,
    trustProxy: process.env.TRUST_PROXY === 'loopback' ? 'loopback' : false,
  })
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
  app.addHook('onSend', async (req, res) => {
    if (req.url.startsWith('/api/')) res.header('Cache-Control', 'no-store')
    else if (res.statusCode === 200 && req.url.startsWith('/assets/'))
      res.header('Cache-Control', 'public, max-age=31536000, immutable')
    else res.header('Cache-Control', 'no-cache')
    if (req.url.split('?')[0] === '/type-parry.html')
      res.header('Content-Disposition', 'attachment; filename="type-parry.html"')
    res.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    res.header('X-Content-Type-Options', 'nosniff')
    res.header('Referrer-Policy', 'no-referrer')
    res.header(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'",
    )
  })
  app.setErrorHandler((err, _req, res) => {
    const error = err as { statusCode?: number; code?: string }
    const status = error.statusCode ?? (error.code?.startsWith('ERR_SQLITE') ? 503 : 400)
    res
      .code(status)
      .send({
        error:
          status === 429
            ? '操作太频繁，请稍后重试'
            : status === 503
              ? '服务暂时不可用'
              : '请求无效',
      })
  })
  const limited = { config: { rateLimit: { max: 40, timeWindow: '1 minute' } } }
  app.get('/api/health', async () => {
    db.prepare('SELECT 1').get()
    return { ok: true }
  })
  app.post<{ Body: { kind: string; id: string } }>(
    '/api/report',
    { config: { rateLimit: { max: 10, timeWindow: 60000 } } },
    async (req, res) => {
      if (!report(db, req.body.kind, req.body.id))
        return res.code(404).send({ error: '内容已下架或不存在' })
      return { ok: true }
    },
  )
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
      // Insertion order is also expiry order. Bound memory during traffic spikes.
      for (const [id, s] of sessions) {
        if (start - s.start <= 900000) break
        sessions.delete(id)
      }
      if (sessions.size >= 10000) throw Object.assign(Error(), { statusCode: 503 })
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
      const { score, best, chars } = replay(chart, mode, turns)
      if (!score) throw Error()
      // A short IME commit can be instantaneous. Only hold sustained outliers, never disqualify a single fast reply.
      const inputMs = turns.at(-1)!.ms - (turns.length - 1) * Math.round(beat(chart) * 1.5)
      const held = chars > 80 && chars > inputMs / 50
      db.prepare(
        'INSERT INTO ranks(id,held,version,stage,mode,name,score,best,date) VALUES(?,?,?,?,?,?,?,?,?)',
      ).run(
        randomUUID(),
        Number(held),
        boardVersion(s.level),
        stage,
        mode,
        name.trim(),
        score,
        best,
        new Date().toISOString(),
      )
      sessions.delete(ticket)
      return { score, best, held }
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
          'SELECT id,name,score,best,date FROM ranks WHERE hidden=0 AND held=0 AND version=? AND stage=? AND mode=? ORDER BY score DESC,date ASC LIMIT 30',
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
      const previous = db.prepare('SELECT approved,hidden FROM charts WHERE id=?').get(id)
      if (previous)
        return {
          id,
          status: previous.hidden ? 'hidden' : previous.approved ? 'published' : 'pending',
        }
      if (
        Number(
          db.prepare('SELECT COUNT(*) AS n FROM charts WHERE approved=0 AND hidden=0').get()?.n,
        ) >= 500
      )
        throw Object.assign(Error(), { statusCode: 503 })
      db.prepare('INSERT INTO charts(id,chart,date) VALUES(?,?,?)').run(
        id,
        chart,
        new Date().toISOString(),
      )
      return { id, status: 'pending' }
    },
  )
  app.get('/api/charts', limited, async () =>
    db
      .prepare(
        'SELECT id,chart FROM charts WHERE approved=1 AND hidden=0 ORDER BY date DESC LIMIT 30',
      )
      .all()
      .map((r) => ({ id: r.id, chart: JSON.parse(String(r.chart)) })),
  )
  if (serve) await app.register(assets, { root: resolve('dist') })
  return app
}
if (import.meta.main) {
  const app = await server(databaseFile, !process.argv.includes('--api'))
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => void app.close())
  console.log(await app.listen({ port: Number(process.env.PORT || 3000), host: '0.0.0.0' }))
}
