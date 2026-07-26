import { test, expect } from '@playwright/test'

const LAB_URL = '/india-dcf-explorer/#/liquidity-risk-lab'

test.describe('Liquidity Risk Lab — filter buttons', () => {
  test('page loads with title visible', async ({ page }) => {
    await page.goto(LAB_URL)
    await page.waitForSelector('h1', { timeout: 15000 })
    await expect(page.locator('h1')).toContainText('Liquidity Risk Lab')
  })

  test('ELI5 box visible after load', async ({ page }) => {
    await page.goto(LAB_URL)
    await expect(page.getByText('A bank borrows short and lends long')).toBeVisible({ timeout: 10000 })
  })

  test('data loads — loading skeleton disappears', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(`PAGE ERROR: ${err.message}`))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`CONSOLE ERROR: ${msg.text()}`)
    })

    await page.goto(LAB_URL)
    await page.waitForSelector('h1', { timeout: 10000 })

    // Wait up to 25 seconds for DuckDB to load parquet
    await page.waitForFunction(
      () => document.querySelector('canvas') !== null,
      { timeout: 25000 },
    )

    const canvas = page.locator('canvas').first()
    await expect(canvas).toBeVisible()
    console.log('Console/page errors during load:', errors)
  })

  const filters = [
    { label: 'Historical crisis' },
    { label: 'Recovering' },
    { label: 'Improving' },
    { label: 'Stable' },
  ]

  for (const { label } of filters) {
    test(`filter "${label}" keeps page structure intact`, async ({ page }) => {
      const errors: string[] = []
      page.on('pageerror', (err) => errors.push(`PAGE ERROR: ${err.message}\n${err.stack ?? ''}`))
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(`CONSOLE ERROR: ${msg.text()}`)
      })

      await page.goto(LAB_URL)
      await page.waitForSelector('h1', { timeout: 10000 })

      // Wait for data — canvas appears when ECharts renders
      await page.waitForFunction(
        () => document.querySelector('canvas') !== null,
        { timeout: 25000 },
      )

      // Capture the filter button and click it
      const btn = page.getByRole('button', { name: label, exact: true })
      await expect(btn).toBeVisible({ timeout: 5000 })

      console.log(`Clicking "${label}" filter...`)
      errors.length = 0 // clear errors before click
      await btn.click()

      // Give React time to re-render
      await page.waitForTimeout(500)

      // Verify the page did NOT go blank
      const h1Text = await page.locator('h1').textContent().catch(() => null)
      console.log(`h1 after clicking "${label}":`, h1Text)
      console.log('Errors after click:', errors)

      expect(h1Text, `h1 missing after clicking "${label}"`).toContain('Liquidity Risk Lab')
      expect(errors, `Errors after clicking "${label}"`).toHaveLength(0)

      // ELI5 box should still be visible
      await expect(page.getByText('A bank borrows short and lends long')).toBeVisible()
    })
  }

  test('cycling through all filters does not crash', async ({ page }) => {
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

    for (const { label } of filters) {
      await page.getByRole('button', { name: label, exact: true }).click()
      await page.waitForTimeout(400)
    }

    // Back to all
    await page.getByRole('button', { name: 'All entities', exact: true }).click()
    await page.waitForTimeout(400)

    const h1Text = await page.locator('h1').textContent()
    expect(h1Text).toContain('Liquidity Risk Lab')
    expect(errors).toHaveLength(0)
  })
})
