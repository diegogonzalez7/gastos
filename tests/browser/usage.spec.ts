import { expect, test, type Page } from '@playwright/test'

async function openSettings(page: Page) {
  const more = page.getByRole('button', { name: 'Más', exact: true })
  if (await more.isVisible()) await more.click()
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click()
  return page.getByRole('dialog', { name: 'Ajustes', exact: true })
}

async function add(page: Page, concept: string, amount: string) {
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  const editor = page.getByRole('dialog', { name: 'Nuevo movimiento' })
  await editor.getByLabel('Importe', { exact: true }).fill(amount)
  await editor.getByLabel('Concepto').fill(concept)
  await editor.getByRole('button', { name: 'Guardar movimiento' }).click()
  await page.getByRole('button', { name: 'Cerrar confirmación' }).click()
}

test('las estadísticas de uso envían solo los eventos y se pueden desactivar', async ({ page, context }) => {
  const endpoint = process.env.VITE_USAGE_ENDPOINT
  test.skip(!endpoint, 'Configura un Worker local para verificar el envío real de eventos.')
  const events: string[] = []
  page.on('response', response => {
    if (response.url() === endpoint && response.status() === 204) {
      events.push(response.request().postData() ?? '')
    }
  })
  await page.clock.install({ time: new Date('2026-11-25T12:00:00+01:00') })
  await page.goto('./')
  await expect.poll(() => events).toEqual(['open'])
  await page.reload()
  await add(page, 'Concepto privado de prueba', '12,34')
  await add(page, 'Segundo gasto privado', '4,32')
  await expect.poll(() => events).toEqual(['open', 'first_movement'])

  await page.clock.setFixedTime(new Date('2026-11-26T12:00:00+01:00'))
  await page.reload()
  await expect.poll(() => events).toEqual(['open', 'first_movement', 'open', 'return'])
  await page.evaluate(() => navigator.serviceWorker.ready)
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)

  await context.setOffline(true)
  await page.clock.setFixedTime(new Date('2026-11-27T12:00:00+01:00'))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Resumen', level: 1 })).toBeVisible()
  expect(events).toHaveLength(4)
  await context.setOffline(false)
  await expect.poll(() => events).toEqual(['open', 'first_movement', 'open', 'return', 'open'])

  const settings = await openSettings(page)
  await settings.getByRole('button', { name: 'Privacidad', exact: true }).click()
  const privacy = page.getByRole('dialog', { name: 'Privacidad' })
  const toggle = privacy.getByRole('checkbox', { name: 'Compartir estadísticas anónimas' })
  await expect(toggle).toBeChecked()
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await page.clock.setFixedTime(new Date('2026-11-28T12:00:00+01:00'))
  await page.reload()
  await add(page, 'Gasto con estadísticas desactivadas', '2')
  expect(events).toHaveLength(5)
  await openSettings(page)
  await settings.getByRole('button', { name: 'Privacidad', exact: true }).click()
  await expect(toggle).not.toBeChecked()
})
