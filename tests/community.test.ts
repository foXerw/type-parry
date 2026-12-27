import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { moderate, openCommunity, report } from '../server/community.ts'
import { stages } from '../src/charts.ts'
import { server } from '../server/index.ts'

test('legacy charts require review and previous rankings survive reopening the database', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tp-legacy-'))
  try {
    const path = join(dir, 'history.sqlite')
    const original = new DatabaseSync(path)
    original.exec(`CREATE TABLE ranks(version TEXT,stage INTEGER,mode INTEGER,name TEXT,score INTEGER,best INTEGER,date TEXT);
 CREATE TABLE charts(id TEXT PRIMARY KEY,chart TEXT,date TEXT,hidden INTEGER DEFAULT 0);
 INSERT INTO ranks VALUES('v',0,0,'测试',123,4,'2026');
 INSERT INTO charts VALUES('old','{}','2026',0);`)
    original.close()
    const updated = openCommunity(path)
    const id = updated.prepare('select id from ranks where score=123').get()!.id
    assert.ok(id)
    assert.equal(report(updated, 'rank', id), true)
    assert.equal(report(updated, 'chart', 'old'), false)
    const list = moderate(updated, 'list')
    assert.ok('charts' in list && list.charts?.length === 1 && list.ranks?.length === 1)
    moderate(updated, 'approve', 'old')
    moderate(updated, 'hide', String(id))
    updated.close()
    const check = openCommunity(path)
    assert.equal(check.prepare('SELECT approved FROM charts').get()?.approved, 1)
    assert.equal(check.prepare('SELECT hidden FROM ranks').get()?.hidden, 1)
    assert.deepEqual(moderate(check, 'list'), { charts: [], ranks: [] })
    check.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
test('upload, manual approval, report, removal and duplicate submission', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tp-review-'))
  const path = join(dir, 'content.sqlite')
  const app = await server(path, false)
  const admin = openCommunity(path)
  try {
    const post = (url: string, payload: object) =>
      app.inject({ url: '/api/' + url, method: 'POST', payload })
    assert.equal((await app.inject('/api/health')).json().ok, true)
    const { id, status } = (await post('charts', stages[1])).json()
    assert.equal(status, 'pending')
    assert.deepEqual((await app.inject('/api/charts')).json(), [])
    moderate(admin, 'approve', id)
    assert.equal((await app.inject('/api/charts')).json()[0].chart.title, stages[1].title)
    assert.equal((await post('report', { kind: 'chart', id })).statusCode, 200)
    assert.equal((await post('report', { kind: 'invalid', id })).statusCode, 404)
    const list = moderate(admin, 'list')
    assert.ok('charts' in list && list.charts?.length === 1)
    moderate(admin, 'hide', id)
    assert.equal((await post('charts', stages[1])).json().status, 'hidden')
    assert.deepEqual((await app.inject('/api/charts')).json(), [])
  } finally {
    admin.close()
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
