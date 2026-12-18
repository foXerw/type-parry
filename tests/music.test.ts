import { milestone } from '../src/effects.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { tracks, section } from '../src/score.ts'
import { stages } from '../src/charts.ts'
import { beat } from '../src/rules.ts'
test('every stage has eight bars of playable notes in the same clock as input', () => {
  assert.equal(tracks.length, stages.length)
  for (const chart of stages) {
    const track = tracks[chart.art]
    assert.equal(track.roots.length, 8)
    assert.equal(track.hook.length, 8)
    assert.equal(beat(chart), (4 * 15000) / chart.bpm)
    for (const row of track.hook) {
      let next = 0
      for (const [start, , duration] of row) {
        assert.ok(Number.isInteger(start) && start >= next && duration > 0)
        next = start + duration
        assert.ok(next <= 16)
      }
    }
  }
})
test('build, drop and finale work even when combo is zero', () => {
  assert.ok(section(7, 45, 0).build)
  assert.ok(section(8, 45, 0).drop)
  assert.ok(section(39, 45, 0).rush)
  assert.ok(!section(39, 45, 0).build)
  assert.ok(!section(39, Infinity, 0).rush)
})
test('successively unlock bonus parts without changing the beat', () => {
  for (const [layer, n] of [
    ['arp', 12],
    ['harmony', 30],
    ['rush', 50],
  ] as const) {
    assert.equal(section(1, 45, n - 1)[layer], false)
    assert.equal(section(1, 45, n)[layer], true)
  }
})
test('combo audio follows the highest newly crossed milestone exactly once', () => {
  for (const [before, after, level] of [
    [0, 11, 0],
    [9, 12, 12],
    [12, 13, 0],
    [23, 31, 30],
    [8, 32, 30],
    [39, 51, 50],
    [50, 99, 0],
    [90, 101, 100],
    [100, 100, 0],
    [149, 150, 150],
    [180, 208, 200],
    [250, 0, 0],
    [0, 52, 50],
  ])
    assert.equal(milestone(before, after), level)
})
