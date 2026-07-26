import { test, expect } from '@playwright/test'

const LAB_URL = '/india-dcf-explorer/#/valuation-lab'

test.describe('Valuation Lab — smoke tests', () => {
  test('page loads with title visible', async ({ page }) => {
    await page.goto(LAB_URL)
    await expect(page.locator('h1')).toContainText('Valuation Lab', { timeout: 15000 })
  })

  test('data loads — canvas appears', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(`PAGE ERROR: ${err.message}`))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`CONSOLE ERROR: ${msg.text()}`)
    })

    await page.goto(LAB_URL)
    await page.waitForSelector('h1', { timeout: 10000 })
    await page.waitForFunction(
      () => document.querySelector('canvas') !== null,
      { timeout: 25000 },
    )
    expect(errors, 'No errors on load').toHaveLength(0)
    await expect(page.locator('canvas').first()).toBeVisible()
  })

  test('sliders adjust Ke and g', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))

    await page.goto(LAB_URL)
    await page.waitForFunction(
      () => document.querySelector('canvas') !== null,
      { timeout: 25000 },
    )

    // Move Ke slider (increase to 16%)
    const keSlider = page.locator('input[type=range]').first()
    await keSlider.fill('16')
    await page.waitForTimeout(300)

    // Move g slider (lower to 5%)
    const gSlider = page.locator('input[type=range]').nth(1)
    await gSlider.fill('5')
    await page.waitForTimeout(300)

    // Page structure intact
    await expect(page.locator('h1')).toContainText('Valuation Lab')
    expect(errors).toHaveLength(0)
  })

  test('filter buttons (All / Bank / NBFC) stay stable', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })

    await page.goto(LAB_URL)
    await page.waitForFunction(
      () => document.querySelector('canvas') !== null,
      { timeout: 25000 },
    )

    for (const label of ['Bank', 'NBFC', 'All entities']) {
      await page.getByRole('button', { name: label, exact: true }).click()
      await page.waitForTimeout(400)
      const h1 = await page.locator('h1').textContent()
      expect(h1, `h1 missing after "${label}"`).toContain('Valuation Lab')
    }

    expect(errors).toHaveLength(0)
  })
})
