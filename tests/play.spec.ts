import { test, expect, type Page } from '@playwright/test'
import { draw, deckVersion } from '../src/library/deck.ts'
import { stages } from '../src/charts.ts'

test('IME commit, pause, miss and exit', async ({ page: p }) => {
  await p.goto('/')
  await p.locator('.start').click()
  const field = p.getByLabel('回应')
  await expect(field).toBeEditable()
  await field.dispatchEvent('compositionstart')
  const question = await p.locator('.duel h2').innerText()
  await field.fill(await p.locator('.target').innerText())
  await p.keyboard.press('Enter')
  await expect(p.locator('.duel h2')).toHaveText(question)
  await field.dispatchEvent('compositionend')
  await p.waitForTimeout(200)
  await p.keyboard.press('Enter')
  await expect(p.locator('.duel h2')).not.toHaveText(question)
  await p.keyboard.press('Escape')
  await expect(p.getByText('对战暂停')).toBeVisible()
  await p.getByText('继续对战').click()
  await expect(field).toBeEditable()
  await field.fill('其他文字')
  await p.waitForTimeout(200)
  await p.keyboard.press('Enter')
  await expect(p.locator('.judge-stats')).toContainText(/MISS\s+1/)
  await p.keyboard.press('Escape')
  await p.getByText('回到大厅').click()
  await expect(p.locator('.home')).toBeVisible()
})
test('custom chart import, training, ignore, results, persistent leaderboard', async ({
  page: p,
}) => {
  await p.goto('/')
  await p.getByText('话谱工坊').click()
  p.on('dialog', (d) => d.accept())
  const c = { ...stages[0], title: '测试话谱', cues: [stages[0].cues[0], stages[0].cues[4]] }
  await p.locator('input[type=file]').setInputFiles({
    name: 'sample.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(c)),
  })
  await expect(p.locator('[role=status]')).toContainText('已载入')
  await p.getByText('上传本服').click()
  await expect(p.locator('[role=status]')).toContainText('已上传')
  await p.getByText('载入大厅').click()
  await p.getByText('节奏对线').click()
  await p.getByText('键盘训练').click()
  await p.locator('.start').click()
  const field = p.getByLabel('回应')
  await expect(field).toBeEditable()
  await field.fill(c.cues[0].reply)
  await p.waitForTimeout(210)
  await p.keyboard.press('Enter')
  await expect(p.locator('.flash')).toHaveCount(0)
  await p.waitForTimeout(280)
  await p.keyboard.press('Tab')
  await expect(p.locator('.summary')).toContainText('2 / 2')
  await p.getByText('排行榜').click()
  await expect(p.locator('tbody tr')).toHaveCount(1)
})
test('mobile and desktop layout, free response', async ({ page: p }) => {
  await p.goto('/')
  for (const width of [375, 768, 1366, 1920]) {
    await p.setViewportSize({ width, height: 850 })
    expect(
      await p
        .locator('.start')
        .evaluate((e) => e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth),
    ).toBeTruthy()
  }
  await p.getByText('节奏对线').click()
  await p.getByText('自由回应').click()
  await p.locator('.start').click()
  const f = p.getByLabel('回应')
  await expect(f).toBeEditable()
  const { seed } = await p.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    'tp:deck:' + deckVersion + ':0',
  )
  const cue = draw(0, { seed, cursor: 0 }, 1)[0]
  await f.fill('我觉得' + cue.reply)
  await p.waitForTimeout(200)
  await p.keyboard.press('Enter')
  await expect(p.locator('.scoreline')).toContainText('× 1')
})

async function listen(page: Page) {
  // Tap the actual output without replacing the browser's audio clock.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (args[0] instanceof AudioDestinationNode) {
        const analyser = this.context.createAnalyser()
        analyser.fftSize = 8192
        const data = new Float32Array(analyser.fftSize)
        Reflect.apply(connect, this, [analyser])
        Object.assign(window, {
          peak: () => {
            analyser.getFloatTimeDomainData(data)
            return Math.max(...data.map(Math.abs))
          },
        })
      }
      return Reflect.apply(connect, this, args)
    }
  })
  await page.goto('/')
  return () => page.evaluate(() => (window as unknown as { peak: () => number }).peak())
}
test('preview plays the selected stage and closes silently', async ({ page }) => {
  const peak = await listen(page)
  for (const [index, title] of ['Electro House', 'Trance', 'Drum & Bass'].entries()) {
    await page.locator('.card').nth(index).click()
    await page.getByTitle('设置').click()
    await page.getByText('试听高潮段', { exact: false }).click()
    await expect(page.locator('dialog')).toContainText(title)
    await expect.poll(peak).toBeGreaterThan(0.04)
    await page.keyboard.press('Escape')
    await expect.poll(peak).toBeLessThan(0.0001)
  }
})

test('restart, mode switch and reload consume only displayed prompts', async ({ page: p }) => {
  const key = 'tp:deck:' + deckVersion + ':0'
  await p.goto('/')
  await p.locator('.start').click()
  const question = p.locator('.duel h2')
  await expect(question).toBeVisible()
  const { seed } = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key)
  const cues = draw(0, { seed, cursor: 0 }, 4)
  await expect(question).toHaveText(cues[0].text)
  await p.keyboard.press('Escape')
  await p.getByText('重新开始').click()
  await expect(question).toHaveText(cues[1].text)
  await p.reload()
  await p.getByText('节奏对线').click()
  await p.getByText('轻松对线').click()
  await p.locator('.start').click()
  await expect(question).toHaveText(cues[2].text)
  await expect(p.locator('.duel .row span')).toHaveText('16.0 s')
  await p.keyboard.press('Escape')
  await p.getByText('回到大厅').click()
  await p.getByText('轻松对线').click()
  await p.getByText('键盘训练').click()
  await p.locator('.start').click()
  await expect(question).toHaveText(cues[3].text)
})

test('intensity preview, stage preferences, training tips and separate local boards', async ({
  page: p,
}) => {
  test.setTimeout(60000)
  await p.goto('/')
  const picker = p.locator('.choose-level')
  await expect(picker).toContainText('针锋相对')
  await picker.click()
  const dialog = p.locator('dialog')
  const preview = dialog.locator('.exchange strong').first()
  const samples = new Set<string>()
  for (const name of ['心平气和', '各抒己见', '针锋相对', '剑拔弩张', '火力全开']) {
    await dialog.getByRole('button', { name: new RegExp(name) }).click()
    samples.add(await preview.innerText())
  }
  expect(samples.size).toBe(5)
  await p.keyboard.press('Escape')
  await expect(picker).toContainText('针锋相对')
  await picker.click()
  await dialog.getByRole('button', { name: /心平气和/ }).click()
  await dialog.getByText('确认选择').click()
  await expect(picker).toContainText('心平气和')
  await p.locator('.card').nth(1).click()
  await expect(picker).toContainText('针锋相对')
  await p.reload()
  await p.locator('.card').first().click()
  await expect(picker).toContainText('心平气和')
  await p.getByText('节奏对线').click()
  await p.getByText('键盘训练').click()
  await p.locator('.start').click()
  await expect(p.locator('.match-level')).toHaveText('心平气和')
  const field = p.getByLabel('回应', { exact: true })
  for (let i = 0; i < 12; i++) {
    await expect(p.locator('.flash')).toHaveCount(0)
    await p.waitForTimeout(240)
    if (await field.isEditable()) {
      await field.fill(await p.locator('.target').innerText())
      await p.keyboard.press('Enter')
    } else {
      await expect(p.locator('.target')).toContainText('尊重暂停')
      await p.keyboard.press('Tab')
    }
  }
  await expect(p.locator('.summary')).toContainText('12 / 12')
  await p.locator('summary').click()
  await expect(p.locator('.review .mentor')).toHaveCount(12)
  await expect(p.locator('.review').nth(7)).toContainText('给对方空间')
  await p.getByText('排行榜', { exact: true }).click()
  const select = dialog.getByLabel('激烈程度')
  await expect(select).toHaveValue('1')
  await expect(p.locator('tbody tr')).toHaveCount(1)
  await select.selectOption('5')
  await expect(p.locator('tbody tr')).toHaveCount(0)
})

test('effect pads play at the selected mix, stop on close and respect zero volume', async ({
  page,
}) => {
  const peak = await listen(page)
  await page.setViewportSize({ width: 375, height: 800 })
  const open = page.getByTitle('设置')
  const pads = page.getByRole('group', { name: '试听打击音效' }).getByRole('button')
  await open.click()
  await expect(pads).toHaveCount(6)
  for (const button of await pads.all()) {
    await expect.poll(peak).toBeLessThan(0.0001)
    await button.click()
    await expect.poll(peak, { intervals: [20, 40, 60] }).toBeGreaterThan(0.035)
    expect(await peak()).toBeLessThan(1)
  }
  await page.keyboard.press('Escape')
  await expect.poll(peak, { timeout: 650, intervals: [50] }).toBeLessThan(0.0001)
  await open.click()
  await page.getByRole('slider', { name: /打击音效/ }).fill('0')
  await pads.last().click()
  await page.waitForTimeout(150)
  expect(await peak()).toBe(0)
})

test('IME key presses can be muted separately, without losing ready and hit sounds', async ({
  page,
}) => {
  const peak = await listen(page)
  const field = page.getByLabel('回应', { exact: true })
  const keys = page.getByLabel('逐键音效')
  await page.getByTitle('设置').click()
  await page.getByLabel(/背景音乐/).fill('0')
  await page.keyboard.press('Escape')
  for (const enabled of [true, false]) {
    await page.locator('.start').click()
    await expect(field).toBeEditable()
    await expect.poll(peak).toBeLessThan(0.0001)
    await field.dispatchEvent('compositionstart')
    await field.dispatchEvent('keydown', {
      code: 'KeyN',
      key: 'Process',
      isComposing: true,
      keyCode: 229,
    })
    if (enabled) await expect.poll(peak, { intervals: [20] }).toBeGreaterThan(0.03)
    await field.fill(await page.locator('.target').innerText())
    if (!enabled) {
      await page.waitForTimeout(90)
      expect(await peak()).toBe(0)
    }
    await expect.poll(peak).toBeLessThan(0.0001)
    await field.dispatchEvent('compositionend')
    await expect.poll(peak, { intervals: [20] }).toBeGreaterThan(0.02)
    await expect.poll(peak).toBeLessThan(0.0001)
    await page.keyboard.press('Enter')
    await expect.poll(peak, { intervals: [20] }).toBeGreaterThan(0.065)
    await page.keyboard.press('Escape')
    await expect.poll(peak).toBeLessThan(0.0001)
    await page.getByText('回到大厅').click()
    if (enabled) {
      await page.getByTitle('设置').click()
      await keys.uncheck()
      await page.reload()
      await page.getByTitle('设置').click()
      await expect(keys).not.toBeChecked()
      await page.keyboard.press('Escape')
    }
  }
})

test('guided practice validates the template, teaches the skip key and launches relaxed mode', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: '新手教学' }).click()
  const field = page.getByLabel('练习回应')
  await field.fill('随便')
  await field.press('Enter')
  await expect(page.getByRole('status')).toContainText('照着')
  await field.fill('我来守塔！')
  await field.press('Enter')
  await expect(page.locator('dialog .lane')).toBeVisible()
  await page.getByText('跳过练习').click()
  await page.keyboard.press('Tab')
  await page.getByText('开始轻松对线').click()
  await expect(page.locator('.hud')).toContainText('轻松对线')
  await expect(page.locator('.entry input')).toBeEditable()
  await page.setViewportSize({ width: 390, height: 393 })
  await expect(page.locator('.entry')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.duel')).toBeInViewport({ ratio: 1 })
})

test('downloaded edition works offline and the local PNG does not need a server', async ({
  page,
}) => {
  const file = await page.request.get('/type-parry.html')
  expect(file.headers()['content-disposition']).toContain('attachment')
  const body = await file.text()
  const requests: string[] = []
  page.on('request', (req) => {
    if (req.url().startsWith('http')) requests.push(req.url())
  })
  await page.context().setOffline(true)
  await page.setContent(body)
  await expect(page.getByText('离线版 · 仅本机')).toBeVisible()
  await expect(page.locator('h1 img')).toHaveJSProperty('complete', true)
  expect(
    await page.locator('h1 img').evaluate((e) => (e as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0)
  await page.getByText('话谱工坊').click()
  await expect(page.getByText('上传本服')).toHaveCount(0)
  await page.getByText('载入大厅').click()
  await page.getByText('节奏对线').click()
  await page.getByText('键盘训练').click()
  await page.locator('.start').click()
  for (let i = 0; i < 2; i++) {
    await expect(page.locator('.flash')).toHaveCount(0)
    await page.waitForTimeout(240)
    await page.getByLabel('回应').fill(await page.locator('.target').innerText())
    await page.keyboard.press('Enter')
  }
  await expect(page.locator('.summary')).toContainText('2 / 2')
  const download = page.waitForEvent('download')
  await page.getByText('保存战绩图').click()
  const { readFile } = await import('node:fs/promises')
  const png = await readFile(await (await download).path())
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1280, 720])
  await page.getByText('排行榜').click()
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.getByText('本服', { exact: true })).toHaveCount(0)
  expect(requests).toEqual([])
})
