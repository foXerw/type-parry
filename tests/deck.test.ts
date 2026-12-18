import { levels, standard, explain } from '../src/dialogue/levels.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { draw, deal, libraries, poolSize, validPosition } from '../src/library/deck.ts'
import { clean, check, budget, beat, validate } from '../src/rules.ts'
import { stages } from '../src/charts.ts'

test('all prompts and all nonempty replies are distinct after normalization', () => {
  const prompts = new Set<string>(),
    answers = new Set<string>()
  let ignored = 0
  for (const [stage, bank] of libraries.entries()) {
    assert.equal(bank.length, 70)
    for (const family of bank) {
      assert.equal(family.length, 24)
      validate({ ...stages[stage], cues: family })
      for (const cue of family) {
        const prompt = clean(cue.text),
          reply = clean(cue.reply)
        assert.doesNotMatch(JSON.stringify(cue), /[@#]|undefined/)
        assert.ok(!prompts.has(prompt), prompt)
        prompts.add(prompt)
        if (cue.ignore) {
          ignored++
          continue
        }
        assert.ok(!answers.has(reply), reply)
        answers.add(reply)
        assert.equal(check(cue, 1, reply), '')
        assert.ok(
          cue.groups.every((g) => g.some((w) => reply.includes(w))),
          reply,
        )
      }
    }
  }
  assert.equal(prompts.size, 5040)
  assert.equal(answers.size, 4676)
  assert.equal(ignored, 364)
})
test('continuous play and partial sessions traverse the entire bank; sibling prompts stay apart', () => {
  for (const [stage, bank] of libraries.entries()) {
    const family = new Map(bank.flatMap((cues, i) => cues.map((c) => [c, i] as const)))
    for (const seed of [1, 99, 17701765, 0xffffffff]) {
      const all = draw(stage, { seed, cursor: 0 }, poolSize * 2)
      const last = new Map<number, number>()
      for (let cursor = 0; cursor < all.length; cursor++) {
        const c = all[cursor],
          id = family.get(c)!
        assert.ok(cursor - (last.get(id) ?? -100) >= 60)
        last.set(id, cursor)
      }
      for (const start of [0, poolSize])
        assert.equal(new Set(all.slice(start, start + poolSize).map((c) => c.text)).size, poolSize)
      let cursor = 0
      for (let run = 0; run < 145; run++) {
        const chart = deal(stage, { seed, cursor }, run % 3 === 0)
        const used = Math.min(chart.cues.length, 1 + ((run * 17) % 31))
        assert.deepEqual(chart.cues.slice(0, used), all.slice(cursor, cursor + used))
        cursor += used
      }
    }
  }
})
test('deck bounds, casual timing and training caps', () => {
  for (const pos of [
    undefined,
    { seed: 1, cursor: -1 },
    { seed: 0, cursor: 0 },
    { seed: 1, cursor: 2.5 },
  ])
    assert.equal(validPosition(pos), false)
  for (const [i, c] of stages.entries()) {
    const pos = { seed: 4, cursor: 1667 }
    assert.equal(deal(i, pos, true).cues.length, 12)
    const maxTurns = Math.ceil((c.seconds * 1000) / (150 + Math.round(beat(c) * 1.5)))
    assert.ok(deal(i, pos, false).cues.length >= maxTurns)
    assert.equal(budget(c, 3), Math.round(32 * beat(c)))
  }
})

test('each intensity has a full reproducible deck, usable reply hints and unchanged timing', () => {
  const pos = { seed: 1534, cursor: 0 }
  for (const [i, c] of stages.entries()) {
    for (const { id } of levels) {
      const cues = draw(i, pos, poolSize, id)
      const training = deal(i, pos, true, id)
      assert.equal(budget(training, 0), budget(c, 0))
      assert.deepEqual(training.cues, cues.slice(0, 12))
      assert.deepEqual(deal(i, { ...pos, cursor: 37 }, false, id).cues, cues.slice(37, 165))
      assert.equal(new Set(cues.map((q) => clean(q.text))).size, poolSize)
      if (id === standard) assert.deepEqual(cues, draw(i, pos, poolSize))
      else {
        assert.equal(cues.filter((q) => q.ignore).length, 144)
        assert.equal(new Set(cues.filter((q) => !q.ignore).map((q) => clean(q.reply))).size, 1536)
      }
      for (const cue of cues) {
        assert.doesNotMatch(JSON.stringify(cue), /[@#]|undefined/)
        assert.ok(explain(cue.skill).length > 8)
        if (cue.ignore) {
          assert.equal(cue.skill, id < 3 ? '给对方空间' : '完美无视')
          continue
        }
        assert.equal(check(cue, 0, cue.reply), '')
        assert.ok(
          cue.groups.every((g) => g.some((k) => clean(cue.reply).includes(clean(k)))),
          cue.reply,
        )
        if (id < 3) assert.doesNotMatch(cue.text, /废物|羞辱|闭嘴|滚蛋/)
      }
    }
  }
})
