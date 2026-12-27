import { deal } from '../src/library/deck.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { stages } from '../src/charts.ts'
import { initial, judge, check, clean, validate, replay, cueAt, type Turn } from '../src/rules.ts'
import { server } from '../server/index.ts'

const chart = stages[0]
test('official charts round trip and accept templates', () => {
  for (const c of stages) {
    const v = validate(JSON.parse(JSON.stringify(c)))
    for (const q of v.cues)
      if (!q.ignore) {
        assert.equal(check(q, 0, q.reply + '！'), '')
        assert.equal(check(q, 1, q.reply), '')
      }
  }
  assert.equal(clean('，Ｈello！ 你 好。'), 'hello你好')
})
test('alternative response needs both groups and no excluded phrase', () => {
  const q = chart.cues[0]
  assert.equal(check(q, 1, '我去下路支援过'), '')
  assert.ok(check(q, 1, '我去下路买装备'))
  assert.ok(check(q, 1, '下路我没去支援'))
  assert.ok(check(q, 1, '下路下路下路'))
  assert.ok(check(q, 0, '我去下路支援过'))
})
test('timing, miss reset and ignored taunts', () => {
  const t: Turn = { ms: 1095, value: chart.cues[0].reply, action: 'reply' }
  const p = judge(chart, 0, initial(), t)
  assert.equal(p.grade, 'perfect')
  assert.equal(judge(chart, 0, initial(), { ...t, ms: 1096 }).grade, 'great')
  const m = judge(chart, 0, p.stats, { ...t, ms: 2300 })
  assert.equal(m.stats.combo, 0)
  assert.equal(m.stats.best, t.value.length)
  assert.equal(
    judge(chart, 0, { ...initial(), count: 4 }, { ms: 1000, value: '', action: 'ignore' }).grade,
    'perfect',
  )
})
function fullRun(chart = stages[0], time = 2000) {
  const turns: Turn[] = []
  let s = initial()
  while (s.ready + time < 90000) {
    const c = cueAt(chart, s)
    const t: Turn = { ms: s.ready + time, value: c.reply, action: c.ignore ? 'ignore' : 'reply' }
    turns.push(t)
    s = judge(chart, 0, s, t).stats
  }
  return { turns, s }
}
test('replay rejects early finish, impossible actions and invalid charts', () => {
  const { turns, s } = fullRun()
  assert.deepEqual(replay(chart, 0, turns), s)
  assert.throws(() => replay(chart, 0, turns.slice(0, 2)))
  assert.throws(() => replay(chart, 0, [turns[0], ...turns]))
  assert.throws(() => replay(chart, 0, [{ ms: 999, value: '', action: 'timeout' }, ...turns]))
  assert.throws(() => validate({ ...chart, bpm: 0 }))
  assert.throws(() => validate({ ...chart, cues: [] }))
})
test('server enforces time gate, scores replay once, stores no reply text and validates uploads', async (t) => {
  const app = await server(':memory:', false)
  t.after(async () => await app.close())
  const post = (url: string, payload: object) =>
    app.inject({ url: '/api/' + url, method: 'POST', payload })
  const position = { seed: 151, cursor: 1670 }
  assert.equal(
    (await post('start', { stage: 0, mode: 0, position: { seed: 0, cursor: 1 } })).statusCode,
    400,
  )
  assert.equal((await post('start', { stage: 0, mode: 3, position })).statusCode, 400)
  const { ticket } = (await post('start', { stage: 0, mode: 0, position })).json()
  const { turns, s } = fullRun(deal(0, position, false))
  const payload = { ticket, turns, score: 999999, name: '新手' }
  assert.equal((await post('submit', payload)).statusCode, 400)
  t.mock.method(Date, 'now', () => new Date().getTime() + 93000)
  assert.equal((await post('submit', payload)).json().score, s.score)
  assert.equal((await post('submit', payload)).statusCode, 400)
  const board = (await app.inject('/api/board?stage=0&mode=0')).json()
  assert.equal(board.length, 1)
  assert.equal(board[0].turns, undefined)
  assert.equal((await post('charts', { ...chart, cues: [] })).statusCode, 400)
  assert.equal((await post('charts', chart)).statusCode, 200)
  assert.deepEqual((await app.inject('/api/charts')).json(), [])
})
test('the ticket locks the intensity for replay and leaderboard placement', async (t) => {
  const app = await server(':memory:', false)
  t.after(async () => await app.close())
  const position = { seed: 111, cursor: 76 }
  const start = (level: unknown) =>
    app.inject({
      url: '/api/start',
      method: 'POST',
      payload: { stage: 0, mode: 0, level, position },
    })
  for (const value of [6, 0, null, '1', 1.5]) assert.equal((await start(value)).statusCode, 400)
  const { ticket } = (await start(5)).json()
  const { turns, s } = fullRun(deal(0, position, false, 5))
  t.mock.method(Date, 'now', () => new Date().getTime() + 93000)
  const submitted = await app.inject({
    url: '/api/submit',
    method: 'POST',
    payload: { ticket, turns, name: '小试', level: 1 },
  })
  assert.equal(submitted.json().score, s.score)
  const board = '/api/board?stage=0&mode=0'
  assert.equal((await app.inject(board + '&level=5')).json()[0].score, s.score)
  for (const suffix of ['', '&level=1', '&level=3'])
    assert.deepEqual((await app.inject(board + suffix)).json(), [])
  assert.equal((await app.inject(board + '&level=8')).statusCode, 400)
})
test('sustained unrealistic input speed goes to review, not the live leaderboard', async (t) => {
  const app = await server(':memory:', false)
  t.after(() => app.close())
  const position = { seed: 101, cursor: 0 }
  const { ticket } = (
    await app.inject({
      url: '/api/start',
      method: 'POST',
      payload: { mode: 0, stage: 0, position },
    })
  ).json()
  const { turns } = fullRun(deal(0, position, false), 180)
  t.mock.method(Date, 'now', () => new Date().getTime() + 93000)
  const response = await app.inject({
    url: '/api/submit',
    method: 'POST',
    payload: { ticket, name: '测试', turns },
  })
  assert.equal(response.json().held, true)
  assert.deepEqual((await app.inject('/api/board?stage=0&mode=0')).json(), [])
})
