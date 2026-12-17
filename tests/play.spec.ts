import { test, expect } from '@playwright/test'
import { stages } from '../src/charts.ts'

test('IME commit, pause, miss and exit', async ({ page: p }) => {
  await p.goto('/')
  await p.locator('.start').click()
  const field = p.getByLabel('回应')
  await expect(field).toBeEditable()
  await field.dispatchEvent('compositionstart')
  await field.fill(stages[0].cues[0].reply)
  await p.keyboard.press('Enter')
  await expect(p.locator('.duel h2')).toContainText('0-3')
  await field.dispatchEvent('compositionend')
  await p.waitForTimeout(200)
  await p.keyboard.press('Enter')
  await expect(p.locator('.duel h2')).toContainText('职业')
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
  await f.fill('我去下路支援过')
  await p.waitForTimeout(200)
  await p.keyboard.press('Enter')
  await expect(p.locator('.scoreline')).toContainText('× 1')
})

test('preview plays the selected stage and closes silently', async ({ page }) => {
  // Tap the actual output without replacing the browser's audio clock.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (args[0] instanceof AudioDestinationNode) {
        const analyser = this.context.createAnalyser()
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
  const peak = () => page.evaluate(() => (window as unknown as { peak: () => number }).peak())
  await page.goto('/')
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
