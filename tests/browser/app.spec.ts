import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

async function navigate(page: Page, label: string) {
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name: label, exact: true }).click()
  await expect(page.getByRole('heading', { name: label, level: 1 })).toBeVisible()
}

function movementConfirmation(page: Page) {
  return page.getByRole('dialog', { name: /^(Gasto registrado|Ingreso registrado|Retirada registrada)$/ })
}

async function dismissMovementConfirmation(page: Page) {
  const confirmation = movementConfirmation(page)
  await confirmation.getByRole('button', { name: 'Cerrar confirmación' }).click()
  await expect(confirmation).toHaveCount(0)
}

async function add(page: Page, concept: string, amount: string, date: string, category = 'food') {
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  const dialog = page.getByRole('dialog')
  if (category === 'salary') await dialog.getByRole('button', { name: 'Ingreso', exact: true }).click()
  await dialog.getByLabel('Importe', { exact: true }).fill(amount)
  await dialog.getByLabel('Concepto').fill(concept)
  await dialog.getByLabel('Categoría').selectOption(category)
  await dialog.getByLabel('Fecha').fill(date)
  await dialog.getByRole('button', { name: 'Guardar movimiento' }).click()
  await dismissMovementConfirmation(page)
}

async function usePreviousCategoryList(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('mi-dinero')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const transaction = db.transaction('settings', 'readwrite')
      transaction.objectStore('settings').delete('categories')
      transaction.oncomplete = () => { db.close(); resolve() }
      transaction.onerror = () => { db.close(); reject(transaction.error) }
    }
  }))
  await page.reload()
  await expect(page.getByRole('button', { name: 'Nuevo movimiento' })).toBeEnabled()
}

async function backups(page: Page) {
  const settings = await openSettings(page)
  await settings.getByRole('button', { name: 'Copias de seguridad', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Copias de seguridad' })).toBeVisible()
}

async function openSettings(page: Page) {
  const more = page.getByRole('button', { name: 'Más', exact: true })
  if (await more.isVisible()) await more.click()
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Ajustes' })
  await expect(dialog).toBeVisible()
  return dialog
}

async function openGeneral(page: Page) {
  const settings = await openSettings(page)
  await settings.getByRole('button', { name: 'General', exact: true }).click()
  return page.getByRole('dialog', { name: 'General' })
}

async function openAppearance(page: Page) {
  const settings = await openSettings(page)
  await settings.getByRole('button', { name: 'Apariencia', exact: true }).click()
  return page.getByRole('dialog', { name: 'Apariencia' })
}

async function setHistoryStart(page: Page, year: string, month: string) {
  const dialog = await openGeneral(page)
  await dialog.getByLabel('Año', { exact: true }).fill(year)
  await dialog.getByLabel('Mes', { exact: true }).selectOption(month)
  await dialog.getByRole('button', { name: 'Guardar mes de inicio' }).click()
  await expect(dialog).toHaveCount(0)
}

const signed = (value: string) => value.replace(/\s/g, '')
async function balance(page: Page, expected: string) {
  await expect.poll(async () => signed(await page.locator('.balance-amount').innerText())).toBe(expected)
}

function bankAmount(page: Page, label = 'Saldo bancario actual') {
  return page.getByRole('region', { name: 'Saldos de la cuenta' })
    .getByText(label, { exact: true }).locator('..').locator('strong')
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-25T12:00:00+01:00') })
  await page.goto('./')
  await expect(page.getByRole('button', { name: 'Nuevo movimiento' })).toBeEnabled()
})

test('el filtro por forma de pago aplica el cobro de cada reembolso y suma las filas visibles', async ({ page }) => {
  const id = (sequence: number) => `12345678-1234-4234-8234-${String(sequence).padStart(12, '0')}`
  const date = '2026-11-25'
  const move = (sequence: number, entry: object) => ({ id: id(sequence), date, createdAt: sequence, ...entry })
  const transactions = [
    move(1, { kind: 'income', category: 'salary', concept: 'Nómina', cents: 10000 }),
    move(2, { kind: 'expense', category: 'machine', concept: 'Café especial', cents: 42 }),
    move(3, { kind: 'expense', category: 'meal', concept: 'Comida en efectivo', cents: 1500, payment: 'cash',
      refunds: [{ id: id(7), date, cents: 800, payment: 'bank' }] }),
    move(4, { kind: 'expense', category: 'meal', concept: 'Cena con tarjeta', cents: 4000,
      refunds: [{ id: id(8), date, cents: 2000, payment: 'cash' }] }),
    move(5, { kind: 'withdrawal', category: 'withdrawal', concept: 'Cajero', cents: 3000 }),
    move(6, { kind: 'income', category: 'gift', concept: 'Regalo especial', cents: 1000, payment: 'cash' }),
  ]
  await backups(page)
  await page.getByLabel('Archivo de copia').setInputFiles({
    name: 'pagos.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
      app: 'mi-dinero', version: 5, currency: 'EUR', openingCents: 0, transactions,
    })),
  })
  await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
  await navigate(page, 'Movimientos')
  const totals = page.locator('.history-totals')
  const net = totals.locator('.history-net dd')
  const method = page.getByRole('group', { name: 'Filtrar por forma de pago' })
  await expect(net).toContainText('52,58')
  await method.getByRole('button', { name: 'Efectivo', exact: true }).click()
  await expect(page.locator('.entry-row')).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Editar Reembolso · Cena con tarjeta', exact: true })).toBeVisible()
  await expect(totals).toContainText('Gastos15,42')
  await expect(net).toContainText('14,58')
  const alignment = () => totals.locator(':scope > div').evaluateAll(columns => columns.map(column => getComputedStyle(column).textAlign))
  await page.getByRole('searchbox').fill('especial')
  await expect(totals.locator('dt')).toHaveText(['Ingresos', 'Gastos', 'Neto visible'])
  expect(await alignment()).toEqual(['start', 'center', 'end'])
  await page.getByRole('searchbox').fill('maquina trabajo')
  await expect(page.locator('.entry-row')).toHaveCount(1)
  await expect(net).toContainText('-0,42')
  expect(await alignment()).toEqual(['start', 'end'])

  await method.getByRole('button', { name: 'Cuenta bancaria', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Sin resultados' })).toBeVisible()
  await page.getByRole('button', { name: 'Quitar filtros' }).click()
  await expect(method.getByRole('button', { name: 'Todas', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.entry-row')).toHaveCount(8)

  await method.getByRole('button', { name: 'Cuenta bancaria', exact: true }).click()
  await expect(page.locator('.entry-row')).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Editar Reembolso · Comida en efectivo', exact: true })).toBeVisible()
  await expect(net).toContainText('38,00')
  await page.getByRole('group', { name: 'Filtrar por tipo' }).getByRole('button', { name: 'Retiradas', exact: true }).click()
  await expect(page.locator('.entry-row')).toHaveCount(1)
  await expect(net).toContainText('-30,00')
})

test('las copias permiten elegir si se exportan y restauran favoritos y ajustes', async ({ page }) => {
  const preferences = {
    favorites: [{ id: '12345678-1234-4234-8234-000000000007', category: 'machine', concept: 'Café guardado', cents: 42 }],
    settings: { historyStart: '2020-04', design: 'plum', theme: 'dark' },
  }
  const restore = async (withSettings: boolean) => {
    await backups(page)
    await page.getByLabel('Archivo de copia').setInputFiles({
      name: 'preferencias.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
        app: 'mi-dinero', version: 3, currency: 'EUR', openingCents: 0, transactions: [], ...preferences,
      })),
    })
    await expect(page.getByRole('checkbox', { name: 'Restaurar ajustes', exact: true })).not.toBeChecked()
    await expect(page.getByRole('checkbox', { name: /Restaurar favoritos/ })).not.toBeChecked()
    await page.getByRole('checkbox', { name: /Restaurar favoritos/ }).check()
    if (withSettings) await page.getByRole('checkbox', { name: 'Restaurar ajustes', exact: true }).check()
    await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await restore(false)
  await expect(page.getByRole('button', { name: /Registrar Café guardado/ })).toBeVisible()
  await expect(page.locator('html')).not.toHaveAttribute('data-design', /.+/)
  await restore(true)
  await expect(page.locator('html')).toHaveAttribute('data-design', 'plum')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-design', 'plum')
  const general = await openGeneral(page)
  await expect(general.getByLabel('Año', { exact: true })).toHaveValue('2020')
  await expect(general.getByLabel('Mes', { exact: true })).toHaveValue('04')
  await general.getByRole('button', { name: 'Cerrar', exact: true }).click()

  await backups(page)
  await page.getByRole('checkbox', { name: 'Incluir favoritos', exact: true }).check()
  await page.getByRole('checkbox', { name: /Incluir ajustes/ }).check()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar copia', exact: true }).click()
  const exported = JSON.parse(await readFile((await (await download).path())!, 'utf8'))
  expect(exported.favorites).toEqual(preferences.favorites)
  expect(exported.settings).toEqual(preferences.settings)
})

test('Ajustes agrupa las opciones y permite volver desde sus secciones', async ({ page }) => {
  const more = page.getByRole('button', { name: 'Más', exact: true })
  let menu = page.locator('.sidebar-bottom')
  if (await more.isVisible()) {
    await more.click()
    menu = page.getByRole('dialog', { name: 'Más opciones' })
  }
  await expect(menu.getByRole('button', { name: 'Recordatorios', exact: true })).toBeVisible()
  await expect(menu.getByRole('button', { name: 'Copias de seguridad', exact: true })).toHaveCount(0)
  await expect(menu.getByRole('button', { name: 'Aviso mensual', exact: true })).toHaveCount(0)
  await menu.getByRole('button', { name: 'Ajustes', exact: true }).click()
  const settings = page.getByRole('dialog', { name: 'Ajustes' })
  for (const [section, name] of [
    ['General', 'General'], ['Categorías', 'Categorías'], ['Apariencia', 'Apariencia'],
    ['Notificaciones', 'Aviso del cierre mensual'], ['Copias de seguridad', 'Copias de seguridad'],
  ]) {
    await settings.getByRole('button', { name: section, exact: true }).click()
    const dialog = page.getByRole('dialog', { name, exact: true })
    await expect(dialog).toBeVisible()
    await dialog.getByRole('button', { name: 'Volver', exact: true }).click()
    await expect(settings).toBeVisible()
  }
  await settings.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('el acceso de nuevo movimiento abre el formulario una vez y conserva un borrador abierto', async ({ page }) => {
  const shortcut = './#nuevo-movimiento'
  await page.goto('about:blank')
  await page.goto(shortcut)
  const editor = page.getByRole('dialog', { name: 'Nuevo movimiento', exact: true })
  const amount = editor.getByLabel('Importe', { exact: true })
  await expect(amount).toBeFocused()
  await expect(editor.getByLabel('Fecha')).toHaveValue('2026-11-25')

  await amount.fill('12,34')
  await page.evaluate(() => { location.hash = 'nuevo-movimiento' })
  await expect(page).toHaveURL(/#resumen$/)
  await expect(amount).toHaveValue('12,34')

  await page.reload()
  await expect(page.getByRole('button', { name: 'Nuevo movimiento' })).toBeEnabled()
  await expect(editor).toHaveCount(0)
  await navigate(page, 'Movimientos')
  await page.goto(shortcut)
  await expect(amount).toBeFocused()
  await expect(page).toHaveURL(/#movimientos$/)
})

test('el mes de inicio se puede ampliar, se recuerda y controla los periodos visibles', async ({ page }) => {
  const settings = await openGeneral(page)
  await expect(settings.getByLabel('Mes', { exact: true })).toHaveValue('01')
  await settings.getByRole('button', { name: 'Cerrar' }).click()
  await setHistoryStart(page, '2020', '04')
  await page.reload()
  const period = page.getByRole('button', { name: 'Elegir periodo' })
  await add(page, 'Registro de abril', '20', '2020-04-06')
  await expect(period).toHaveAttribute('title', 'Abril 2020')
  await expect(page.getByRole('button', { name: 'Mes anterior' })).toBeDisabled()
  await period.click()
  await expect(page.getByRole('button', { name: 'Marzo', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Año anterior' })).toBeDisabled()
  await page.getByRole('button', { name: 'Cerrar' }).click()
  await page.getByRole('button', { name: 'Mes siguiente' }).click()
  await expect(page.getByRole('button', { name: 'Cierre de abril de 2020', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Mes anterior' }).click()
  await setHistoryStart(page, '2020', '05')
  await expect(period).toHaveAttribute('title', 'Mayo 2020')
  await expect(page.getByRole('button', { name: 'Mes anterior' })).toBeDisabled()
  await expect(page.getByRole('region', { name: 'Saldos de la cuenta' }).locator('strong').last()).toContainText('-20,00')
  await navigate(page, 'Movimientos')
  await period.click()
  await page.getByRole('button', { name: 'Todos los meses', exact: true }).click()
  const entry = page.getByRole('button', { name: 'Editar Registro de abril' })
  await expect(entry).toHaveCount(0)
  await setHistoryStart(page, '2020', '04')
  await expect(entry).toBeVisible()
})

test('el selector mantiene su posición con meses largos y cortos en las tres pantallas', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: testInfo.project.name === 'móvil' ? 393 : 810, height: 850 })
  await page.clock.setFixedTime(new Date('2026-11-24T12:00:00+01:00'))
  await page.reload()
  const period = page.getByRole('group', { name: 'Periodo', exact: true })
  const choose = page.getByRole('button', { name: 'Elegir periodo' })
  const initialPosition = await period.boundingBox()
  for (const screen of ['Resumen', 'Movimientos', 'Categorías']) {
    await navigate(page, screen)
    const heading = await page.getByRole('heading', { level: 1, name: screen }).boundingBox()
    expect(initialPosition?.y).toBe(heading?.y)
    for (const month of ['Octubre', 'Septiembre', 'Noviembre']) {
      await choose.click()
      await page.getByRole('dialog').getByRole('button', { name: month, exact: true }).click()
      await expect(choose).toHaveAttribute('title', `${month} 2026`)
      expect(await period.boundingBox()).toEqual(initialPosition)
      expect(await choose.locator('span:visible').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
    if (screen === 'Movimientos') {
      await choose.click()
      await page.getByRole('button', { name: 'Todos los meses', exact: true }).click()
      expect(await period.boundingBox()).toEqual(initialPosition)
    }
  }
})

test('el libro mensual se calcula, persiste y se corrige desde el historial', async ({ page }) => {
  await balance(page, '0,00€')
  await add(page, 'Nómina de septiembre', '2000', '2026-09-03', 'salary')
  await add(page, 'Mercado central', '36,50', '2026-09-29')
  await add(page, 'Abono de metro', '18.25', '2026-09-10', 'transport')
  await balance(page, '1.945,25€')
  await expect(page.locator('.hero-metric').first()).toContainText('2.000,00')
  await expect(page.locator('.hero-metric').last()).toContainText('54,75')
  await expect(page.locator('.entry-list .entry-row')).toHaveCount(3)
  await navigate(page, 'Categorías')
  const ranks = page.locator('.rank-row')
  await expect(ranks).toHaveCount(2)
  await expect(ranks.first()).toContainText('Alimentación')
  await expect(ranks.first()).toContainText('67')
  await ranks.first().click()
  await expect(page.getByRole('button', { name: 'Editar Mercado central' })).toBeVisible()
  await expect(page.locator('.entry-row')).toHaveCount(1)
  await page.getByRole('button', { name: 'Quitar filtro de Alimentación' }).click()
  await page.getByRole('button', { name: 'Editar Mercado central' }).click()
  await page.getByLabel('Importe', { exact: true }).fill('46,50')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await navigate(page, 'Resumen')
  await balance(page, '1.935,25€')
  await page.getByRole('button', { name: 'Mes siguiente' }).click()
  await balance(page, '0,00€')
  await page.getByRole('button', { name: 'Mes anterior' }).click()
  await balance(page, '1.935,25€')
  // Tras recargar se abre el mes actual. El historial conserva los meses anteriores.
  await page.reload()
  await navigate(page, 'Movimientos')
  await page.getByRole('button', { name: 'Elegir periodo' }).click()
  await page.getByRole('button', { name: 'Todos los meses' }).click()
  await page.getByRole('searchbox').fill('nomina')
  await expect(page.locator('.entry-row')).toHaveCount(1)
  await expect(page.locator('.entry-row')).toContainText('Nómina de septiembre')
  await page.getByRole('searchbox').fill('')
  await page.getByRole('button', { name: 'Gastos', exact: true }).click()
  await expect(page.locator('.entry-row')).toHaveCount(2)
  await page.getByRole('button', { name: 'Editar Abono de metro' }).click()
  await page.getByRole('button', { name: 'Eliminar movimiento' }).click()
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByRole('dialog', { name: 'Editar movimiento' })).toBeVisible()
  await page.getByRole('button', { name: 'Eliminar movimiento' }).click()
  await page.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(page.getByRole('button', { name: 'Editar Abono de metro' })).toHaveCount(0)
  await expect(page.locator('.entry-row')).toHaveCount(1)
})

test('nuevo movimiento, validación, tema y tamaño de pantalla', async ({ page }) => {
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Categoría').selectOption('transport')
  await expect(dialog.getByLabel('Importe', { exact: true })).toHaveAttribute('inputmode', 'decimal')
  await dialog.getByLabel('Importe', { exact: true }).fill('-2')
  await dialog.getByLabel('Concepto').fill('Autobús')
  await dialog.getByRole('button', { name: 'Guardar movimiento' }).click()
  await expect(dialog.getByRole('alert')).toContainText('dos decimales')
  await dialog.getByLabel('Importe', { exact: true }).fill('1,25')
  await dialog.getByRole('button', { name: 'Guardar movimiento' }).click()
  await dismissMovementConfirmation(page)
  await balance(page, '-1,25€')
  const appearance = await openAppearance(page)
  await appearance.getByRole('button', { name: 'Tema oscuro' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await balance(page, '-1,25€')
  await expect(page.getByRole('button', { name: 'Editar Autobús' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('exportar y restaurar conserva todas las fechas y exige confirmación', async ({ page }) => {
  await add(page, 'Libro', '15', '2026-09-29', 'meal')
  await add(page, 'Billete', '3,55', '2026-10-02', 'transport')
  await backups(page)
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar copia' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^mi-dinero-\d{4}-\d{2}-\d{2}\.json$/)
  const file = JSON.parse(await readFile((await download.path())!, 'utf8'))
  expect(file.transactions.map((t: { date: string }) => t.date).sort()).toEqual(['2026-09-29', '2026-10-02'])
  await expect(page.getByText('Última exportación:')).toBeVisible()
  const upload = (data: unknown) => page.getByLabel('Archivo de copia').setInputFiles({
    name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  })
  await upload({ ...file, transactions: [...file.transactions, file.transactions[0]] })
  await expect(page.getByRole('alert')).toContainText('duplicados')
  await upload({ ...file, transactions: [] })
  await expect(page.getByText('Esta copia dejará tu historial vacío.')).toBeVisible()
  await expect(page.locator('.restore-removals')).toHaveText('Se eliminarán2')
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await page.getByRole('button', { name: 'Cerrar' }).click()
  await balance(page, '-3,55€')
  await backups(page)
  await expect(page.getByText('Última exportación:')).toBeVisible()
  await upload({ ...file, transactions: [] })
  const rescuePromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar copia del historial actual' }).click()
  const rescue = await rescuePromise
  expect(rescue.suggestedFilename()).toMatch(/^mi-dinero-antes-de-restaurar-/)
  expect(JSON.parse(await readFile((await rescue.path())!, 'utf8')).transactions).toEqual(file.transactions)
  await expect(page.getByRole('dialog', { name: 'Confirmar restauración' })).toBeVisible()
  await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
  await balance(page, '0,00€')
  await backups(page)
  await upload(file)
  await expect(page.getByText('Septiembre de 2026 a Octubre de 2026')).toBeVisible()
  await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
  await balance(page, '-3,55€')
  await page.getByRole('button', { name: 'Mes anterior' }).click()
  await balance(page, '-15,00€')
})

test('la PWA abre bajo una subruta y el libro funciona sin red', async ({ page, context }) => {
  const manifestURL = await page.locator('link[rel=manifest]').evaluate(el => (el as HTMLLinkElement).href)
  const manifest = await (await page.request.get(manifestURL)).json()
  expect(manifest.display).toBe('standalone')
  expect(new URL(manifest.start_url, manifestURL).pathname).toBe('/gastos/')
  for (const icon of manifest.icons) {
    const response = await page.request.get(new URL(icon.src, manifestURL).href)
    expect(response.headers()['content-type']).toContain('image/png')
    expect((await response.body()).readUInt32BE(16)).toBe(Number(icon.sizes.split('x')[0]))
  }
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Últimos movimientos' })).toBeVisible()
  await expect.poll(() => page.locator('.hero-wallet').evaluate(node => (node as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await add(page, 'Sin conexión', '7,95', '2026-10-10')
  await balance(page, '-7,95€')
  const newPage = await context.newPage()
  await newPage.goto(page.url())
  await navigate(newPage, 'Movimientos')
  await newPage.getByRole('button', { name: 'Elegir periodo' }).click()
  await newPage.getByRole('button', { name: 'Todos los meses' }).click()
  await expect(newPage.getByRole('button', { name: 'Editar Sin conexión' })).toBeVisible()
})

test('Dropbox conserva varias copias y permite restaurarlas entre dispositivos', async ({ page, context, browser, baseURL }) => {
  await usePreviousCategoryList(page)
  const appKey = 'mi-dinero-pruebas'
  const challenges = new Map<string, string>()
  const cloud = new Map<string, { name: string, server_modified: string, rev: string, contents: string }>()

  async function fakeDropbox(target: BrowserContext) {
    await target.route('https://api.dropboxapi.com/oauth2/token', async route => {
      const body = new URLSearchParams(route.request().postData() ?? '')
      expect(body.get('client_id')).toBe(appKey)
      expect(body.has('client_secret')).toBe(false)
      if (body.get('grant_type') === 'authorization_code') {
        const verifier = body.get('code_verifier') ?? ''
        const challenge = createHash('sha256').update(verifier).digest('base64url')
        expect(challenge).toBe(challenges.get(body.get('code')!))
        await route.fulfill({ json: { refresh_token: 'refresh-token-pruebas' } })
      } else {
        expect(body.get('grant_type')).toBe('refresh_token')
        expect(body.get('refresh_token')).toBe('refresh-token-pruebas')
        await route.fulfill({ json: { access_token: 'access-token-pruebas' } })
      }
    })
    await target.route(/^https:\/\/(?:api|content)\.dropboxapi\.com\/2\/files\//, async route => {
      const request = route.request()
      expect(request.headers().authorization).toBe('Bearer access-token-pruebas')
      const endpoint = new URL(request.url()).pathname.split('/2/files/')[1]
      if (endpoint.startsWith('list_folder')) {
        const next = endpoint.endsWith('/continue')
        expect(request.postDataJSON()).toEqual(next ? { cursor: 'test-cursor' } : { path: '', limit: 100 })
        const entries = Array.from(cloud, ([id, { name, server_modified, rev }]) => ({ '.tag': 'file', id, name, server_modified, rev }))
        await route.fulfill({ json: {
          entries: next ? entries.slice(1) : [{ '.tag': 'file', id: 'otro', name: 'otro.json' }, ...entries.slice(0, 1)],
          has_more: !next && entries.length > 1, cursor: 'test-cursor',
        } })
      } else {
        const args = JSON.parse(request.headers()['dropbox-api-arg'])
        if (endpoint === 'upload') {
          expect(args.mode).toBe('add')
          const id = 'id:copy-' + (cloud.size + 1)
          const name = args.path.slice(1)
          expect(name).toMatch(/^mi-dinero-\S+\.json$/)
          expect(Array.from(cloud.values()).some(file => file.name === name)).toBe(false)
          const server_modified = new Date(Date.UTC(2026, 10, 24, 12, cloud.size)).toISOString()
          const rev = 'rev-' + id
          cloud.set(id, { name, server_modified, rev, contents: request.postData()! })
          await route.fulfill({ json: { id, name, server_modified, rev } })
        } else {
          expect(endpoint).toBe('download')
          await route.fulfill({ body: cloud.get(args.path)!.contents, contentType: 'application/octet-stream' })
        }
      }
    })
  }

  async function connect(target: Page, code: string) {
    await backups(target)
    await target.getByRole('button', { name: 'Conectar con Dropbox' }).click()
    await target.getByLabel('App key de Dropbox').fill(appKey)
    await target.getByRole('button', { name: 'Continuar', exact: true }).click()
    const url = new URL((await target.getByRole('link', { name: 'Abrir Dropbox' }).getAttribute('href'))!)
    expect(url.origin).toBe('https://www.dropbox.com')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('token_access_type')).toBe('offline')
    challenges.set(code, url.searchParams.get('code_challenge')!)
    await target.getByLabel('Código de Dropbox').fill(code)
    await target.getByRole('button', { name: 'Conectar cuenta' }).click()
    await expect(target.getByRole('button', { name: 'Buscar copias en la nube' })).toBeVisible()
  }

  await fakeDropbox(context)
  const other = await browser.newContext({ baseURL, serviceWorkers: 'block', locale: 'es-ES', timezoneId: 'Europe/Madrid' })
  try {
    await fakeDropbox(other)
    const second = await other.newPage()
    await second.clock.setFixedTime(new Date('2026-11-24T12:00:00+01:00'))
    await second.goto('./')
    await connect(page, 'codigo-iphone')
    await page.getByRole('button', { name: 'Buscar copias en la nube' }).click()
    await expect(page.getByText('Todavía no hay copias guardadas')).toBeVisible()
    await page.getByRole('button', { name: 'Cerrar' }).click()
    await add(page, 'Café desde el móvil', '0,90', '2026-11-24', 'machine')
    await backups(page)
    const upload = (target: Page) => target.getByRole('button', { name: 'Subir copia a la nube' }).click()
    await page.getByRole('checkbox', { name: /Incluir ajustes/ }).check()
    await upload(page)
    await expect(page.getByText('Copia subida a Dropbox.')).toBeInViewport()
    expect(JSON.parse(cloud.get('id:copy-1')!.contents).settings).toEqual({ historyStart: '2026-01', theme: 'system', design: 'original' })

    await connect(second, 'codigo-pc')
    const openLatest = async (target: Page, count: number) => {
      await target.getByRole('button', { name: 'Buscar copias en la nube' }).click()
      const list = target.getByRole('list', { name: 'Copias guardadas en Dropbox' }).getByRole('button')
      await expect(list).toHaveCount(count)
      await expect(list.first()).toContainText(Array.from(cloud.values()).at(-1)!.name)
      await list.first().click()
      await expect(target.getByRole('dialog', { name: 'Confirmar restauración' })).toBeVisible()
    }
    await openLatest(second, 1)
    await balance(second, '0,00€')
    await second.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
    await expect(second.getByRole('button', { name: 'Editar Máquina Trabajo · Café desde el móvil' })).toBeVisible()
    await add(second, 'Comida desde el PC', '9', '2026-11-24', 'meal')
    await backups(second)
    await upload(second)
    await expect(second.getByText('Copia subida a Dropbox.')).toBeInViewport()

    await page.clock.setFixedTime(new Date('2026-11-24T12:00:00+01:00'))
    await page.reload()
    await page.getByRole('button', { name: 'Editar Máquina Trabajo · Café desde el móvil' }).click()
    await page.getByLabel('Importe', { exact: true }).fill('1,00')
    await page.getByRole('button', { name: 'Guardar cambios' }).click()
    await add(page, 'Solo en el móvil', '5', '2026-11-24', 'transport')
    await backups(page)
    await openLatest(page, 2)
    await expect(page.getByText('La copia contiene')).toContainText('2 movimientos')
    await expect(page.locator('.restore-comparison dd')).toHaveText(['1', '1', '1'])
    await page.getByRole('button', { name: 'Guardar mi historial actual en Dropbox' }).click()
    await expect(page.getByText('Historial actual guardado en Dropbox.')).toBeVisible()
    const rescue = Array.from(cloud.values()).at(-1)!
    expect(rescue.name).toMatch(/^mi-dinero-antes-de-restaurar-/)
    expect(JSON.parse(rescue.contents).transactions).toEqual(expect.arrayContaining([
      expect.objectContaining({ concept: 'Solo en el móvil', cents: 500 }),
      expect.objectContaining({ concept: 'Café desde el móvil', cents: 100 }),
    ]))
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
    await expect(page.getByRole('list', { name: 'Copias guardadas en Dropbox' })).toHaveCount(0)
    await balance(page, '-6,00€')
    await page.getByRole('button', { name: 'Buscar copias en la nube' }).click()
    const cloudList = page.getByRole('list', { name: 'Copias guardadas en Dropbox' })
    await expect(cloudList.getByRole('button')).toHaveCount(3)
    await cloudList.getByText(cloud.get('id:copy-2')!.name).click()
    await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Editar Comida desde el PC' })).toBeVisible()
    await backups(page)
    await page.getByRole('button', { name: 'Desconectar Dropbox en este dispositivo' }).click()
    await expect(page.getByRole('button', { name: 'Conectar con Dropbox' })).toBeVisible()
    expect(cloud.size).toBe(3)
  } finally {
    await other.close()
  }
})

test('un favorito conserva importe y categoría y abre un movimiento con fecha de hoy', async ({ page }) => {
  await usePreviousCategoryList(page)
  await page.clock.setFixedTime(new Date('2026-11-24T12:00:00+01:00'))
  await page.reload()
  const quick = page.getByRole('region', { name: 'Registro rápido' })
  await expect(quick.getByRole('button')).toHaveCount(1)
  await quick.getByRole('button', { name: 'Añadir favorito' }).click()
  const favorite = page.getByRole('dialog', { name: 'Nuevo favorito' })
  await favorite.getByLabel('Importe', { exact: true }).fill(',9')
  await favorite.getByLabel('Concepto').fill('Café')
  await favorite.getByLabel('Categoría').selectOption('machine')
  await favorite.getByRole('button', { name: 'Guardar favorito' }).click()
  await expect(favorite).toHaveCount(0)
  await balance(page, '0,00€')
  await page.reload()
  await page.getByRole('button', { name: 'Mes anterior' }).click()
  await expect(quick.getByRole('button')).toHaveCount(2)
  await quick.getByRole('button', { name: /Registrar Café.*0,90/ }).click()
  const entry = page.getByRole('dialog', { name: 'Nuevo movimiento' })
  await expect(entry.getByLabel('Importe', { exact: true })).toHaveValue('0,90')
  await expect(entry.getByLabel('Concepto')).toHaveValue('Café')
  await expect(entry.getByLabel('Categoría')).toHaveValue('machine')
  await expect(entry.getByLabel('Fecha', { exact: true })).toHaveValue('2026-11-24')
  await entry.getByRole('button', { name: 'Guardar movimiento' }).click()
  await dismissMovementConfirmation(page)
  await balance(page, '-0,90€')

  const openFavorite = async () => {
    await page.getByRole('button', { name: 'Gestionar favoritos' }).click()
    await page.getByRole('button', { name: /Editar favorito Café/ }).click()
  }
  await openFavorite()
  await page.getByLabel('Importe', { exact: true }).fill('1,10')
  await page.getByRole('button', { name: 'Guardar favorito' }).click()
  await expect(page.getByRole('button', { name: /Registrar Café.*1,10/ })).toBeVisible()
  await openFavorite()
  await page.getByRole('button', { name: 'Eliminar favorito' }).click()
  await page.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(page.getByRole('button', { name: 'Añadir favorito' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Editar Máquina Trabajo · Café', exact: true })).toBeVisible()
  await balance(page, '-0,90€')
  await add(page, '', '0,90', '2026-11-24', 'machine')
  await navigate(page, 'Movimientos')
  const machineRows = page.getByRole('button', { name: /^Editar Máquina Trabajo/ })
  await expect(machineRows.locator('.entry-info strong')).toHaveText(['Máquina Trabajo', 'Máquina Trabajo'])
  await expect(machineRows.locator('.entry-info small')).toHaveText(['Gasto · Efectivo', 'Gasto · Efectivo'])
  await page.getByRole('searchbox').fill('cafe')
  await expect(machineRows).toHaveCount(1)
  await machineRows.click()
  await expect(page.getByRole('dialog').getByLabel('Concepto')).toHaveValue('Café')
})

test('un ingreso en efectivo cuenta para el mes y conserva su forma de cobro en favoritos y copias', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-24T12:00:00+01:00'))
  await page.reload()
  await add(page, 'Nómina', '1000', '2026-11-10', 'salary')
  await page.getByRole('button', { name: 'Añadir favorito' }).click()
  const favorite = page.getByRole('dialog', { name: 'Nuevo favorito' })
  await favorite.getByRole('button', { name: 'Ingreso', exact: true }).click()
  await favorite.getByLabel('Importe', { exact: true }).fill('20')
  await favorite.getByLabel('Concepto').fill('Regalo en mano')
  await favorite.getByLabel('Categoría').selectOption('gift')
  await favorite.getByRole('group', { name: 'Recibido en' }).getByRole('button', { name: 'Efectivo' }).click()
  await favorite.getByRole('button', { name: 'Guardar favorito' }).click()
  await page.getByRole('button', { name: /Registrar Regalo en mano/ }).click()
  const editor = page.getByRole('dialog')
  await expect(editor.getByRole('button', { name: 'Efectivo', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await editor.getByRole('button', { name: 'Guardar movimiento' }).click()
  await dismissMovementConfirmation(page)
  await balance(page, '1.020,00€')
  const bank = bankAmount(page)
  await expect(bank).toContainText('1.000,00')
  await page.reload()
  const row = page.getByRole('button', { name: 'Editar Regalo en mano' })
  await expect(row).toContainText('Efectivo')
  await backups(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar copia', exact: true }).click()
  const exported = JSON.parse(await readFile((await (await download).path())!, 'utf8'))
  expect(exported.version).toBe(5)
  expect(exported.transactions).toContainEqual(expect.objectContaining({ concept: 'Regalo en mano', payment: 'cash' }))
  await page.getByRole('button', { name: 'Cerrar' }).click()
  await row.click()
  await editor.getByRole('button', { name: 'Cuenta bancaria' }).click()
  await editor.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(bank).toContainText('1.020,00')
  await balance(page, '1.020,00€')

  await backups(page)
  await page.getByLabel('Archivo de copia').setInputFiles({
    name: 'ingreso-efectivo.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported)),
  })
  await expect(page.locator('.restore-comparison dd')).toHaveText(['0', '1', '0'])
  await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
  await expect(row).toContainText('Efectivo')
  await expect(bank).toContainText('1.000,00')
})

test('el saldo bancario separa el efectivo y las retiradas del balance mensual al recuperar una copia antigua', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-24T12:00:00+01:00'))
  await page.reload()
  await backups(page)
  const expense = { kind: 'expense', date: '2026-11-20', createdAt: 1 }
  const oldBackup = { app: 'mi-dinero', version: 2, currency: 'EUR', openingCents: 10000, transactions: [
    { ...expense, id: '11111111-1111-4111-8111-111111111111', category: 'machine', concept: 'Café anterior', cents: 42 },
    { ...expense, id: '22222222-2222-4222-8222-222222222222', category: 'meal', concept: 'Comida anterior', cents: 800 },
  ] }
  await page.getByLabel('Archivo de copia').setInputFiles({
    name: 'copia-antigua.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(oldBackup)),
  })
  await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
  const verifyBank = async (value: string) => {
    await expect(bankAmount(page)).toContainText(value)
  }
  await verifyBank('92,00')
  await balance(page, '-8,42€')

  const dialog = page.getByRole('dialog')
  const cash = dialog.getByRole('button', { name: 'Efectivo', exact: true })
  const bankButton = dialog.getByRole('button', { name: 'Cuenta bancaria', exact: true })
  await page.getByRole('button', { name: 'Editar Máquina Trabajo · Café anterior' }).click()
  await expect(cash).toHaveAttribute('aria-pressed', 'true')
  await expect(bankButton).toBeDisabled()
  await dialog.getByRole('button', { name: 'Cerrar' }).click()

  await page.getByRole('button', { name: 'Editar Comida anterior' }).click()
  await expect(bankButton).toHaveAttribute('aria-pressed', 'true')
  await cash.click()
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click()
  await verifyBank('100,00')
  await balance(page, '-8,42€')
  await expect(page.getByRole('button', { name: 'Editar Comida anterior' })).toContainText('Efectivo')

  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  await dialog.getByRole('button', { name: 'Retirada', exact: true }).click()
  await dialog.getByLabel('Importe', { exact: true }).fill('20')
  await dialog.getByLabel('Fecha').fill('2026-11-19')
  await dialog.getByRole('button', { name: 'Guardar movimiento' }).click()
  await dismissMovementConfirmation(page)
  await verifyBank('80,00')
  await page.reload()
  await verifyBank('80,00')
  await balance(page, '-8,42€')
  await navigate(page, 'Movimientos')
  await page.getByRole('button', { name: 'Retiradas', exact: true }).click()
  await expect(page.locator('.entry-row')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Editar Retirada de efectivo' })).toContainText('Cuenta bancaria → Efectivo')
})

test('un reembolso en otro mes se ve por fecha y corrige el gasto original', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-24T12:00:00+01:00'))
  await page.reload()
  await add(page, 'Cena compartida', '40', '2026-10-25', 'meal')
  await page.getByRole('button', { name: 'Editar Cena compartida' }).click()
  await page.getByRole('button', { name: 'Registrar reembolso', exact: true }).click()
  const refund = page.getByRole('dialog', { name: 'Registrar reembolso' })
  await refund.getByLabel('Importe del reembolso').fill('41')
  await refund.getByRole('button', { name: 'Guardar reembolso' }).click()
  await expect(refund.getByRole('alert')).toContainText('40,00')
  await refund.getByLabel('Importe del reembolso').fill('20')
  await expect(refund.getByLabel('Fecha del reembolso')).toHaveValue('2026-11-24')
  await refund.getByRole('button', { name: 'Efectivo', exact: true }).click()
  await refund.getByRole('button', { name: 'Guardar reembolso' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await balance(page, '-20,00€')
  const bank = bankAmount(page)
  await expect(bank).toContainText('-40,00')
  await page.getByRole('button', { name: 'Editar Cena compartida' }).click()
  await page.getByRole('button', { name: 'Ver reembolsos', exact: true }).click()
  const refunds = page.getByRole('dialog', { name: 'Reembolsos' })
  await expect(refunds.locator('dd')).toHaveText([/40,00/, /20,00/, /20,00/])
  await refunds.getByRole('button', { name: 'Cerrar' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click()

  await page.getByRole('button', { name: 'Mes siguiente' }).click()
  await balance(page, '0,00€')
  await navigate(page, 'Movimientos')
  const row = page.getByRole('button', { name: 'Editar Reembolso · Cena compartida' })
  await expect(row).toContainText('Efectivo')
  await row.click()
  const editRefund = page.getByRole('dialog', { name: 'Editar reembolso' })
  await editRefund.getByRole('button', { name: 'Cuenta bancaria' }).click()
  await editRefund.getByRole('button', { name: 'Guardar reembolso' }).click()
  await expect(row).toContainText('Cuenta bancaria')
  await navigate(page, 'Resumen')
  await expect(bank).toContainText('-20,00')
  await row.click()
  await editRefund.getByRole('button', { name: 'Eliminar reembolso' }).click()
  await page.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(bank).toContainText('-40,00')
  await expect(row).toHaveCount(0)
  await page.getByRole('button', { name: 'Deshacer', exact: true }).click()
  await expect(row).toBeVisible()
  await expect(bank).toContainText('-20,00')
  await page.getByRole('button', { name: 'Mes anterior' }).click()
  await balance(page, '-20,00€')
  const purchase = page.getByRole('button', { name: 'Editar Cena compartida' })
  await purchase.click()
  await page.getByRole('button', { name: 'Eliminar movimiento', exact: true }).click()
  await page.getByRole('button', { name: 'Sí, eliminar' }).click()
  await balance(page, '0,00€')
  await page.getByRole('button', { name: 'Deshacer', exact: true }).click()
  await balance(page, '-20,00€')
  await expect(bank).toContainText('-20,00')
  await page.getByRole('button', { name: 'Mes siguiente' }).click()
  await expect(row).toBeVisible()
})

test('editar el tipo y la fecha traslada el importe al mes correcto', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-01T12:00:00+01:00'))
  await page.reload()
  await add(page, 'Devolución', '12,40', '2026-12-31', 'clothes')
  await page.getByRole('button', { name: 'Editar Devolución' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Ingreso', exact: true }).click()
  await dialog.getByLabel('Categoría').selectOption('otherIncome')
  await dialog.getByLabel('Fecha').fill('2027-01-01')
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click()
  await balance(page, '12,40€')
  await expect(page.getByRole('button', { name: 'Elegir periodo' })).toContainText('Enero 2027')
  await expect(page.locator('.hero-metric').last()).toContainText('0,00')
  await page.getByRole('button', { name: 'Elegir periodo' }).click()
  await page.getByRole('button', { name: 'Año anterior' }).click()
  await page.getByRole('button', { name: 'Diciembre', exact: true }).click()
  await balance(page, '0,00€')
})

test('una restauración detecta cambios posteriores a la vista previa', async ({ page, context }) => {
  await backups(page)
  await page.getByLabel('Archivo de copia').setInputFiles({
    name: 'vacía.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ app: 'mi-dinero', version: 1, currency: 'EUR', transactions: [] })),
  })
  await expect(page.getByRole('dialog', { name: 'Confirmar restauración' })).toBeVisible()
  const second = await context.newPage()
  await second.goto('./')
  await add(second, 'Movimiento simultáneo', '9,99', '2026-10-10')
  await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('otra ventana')
  await page.getByRole('button', { name: 'Cerrar' }).click()
  await navigate(page, 'Movimientos')
  await page.getByRole('button', { name: 'Elegir periodo' }).click()
  await page.getByRole('button', { name: 'Todos los meses' }).click()
  await expect(page.getByRole('button', { name: 'Editar Movimiento simultáneo' })).toBeVisible()
})

test('dos ventanas no sobrescriben una edición ya guardada', async ({ page, context }) => {
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  await page.getByRole('dialog').getByLabel('Categoría').selectOption('clothes')
  await page.getByLabel('Importe', { exact: true }).fill('30')
  await page.getByLabel('Concepto').fill('Luz')
  await page.getByRole('button', { name: 'Guardar movimiento' }).click()
  await dismissMovementConfirmation(page)
  const second = await context.newPage()
  await second.goto('./')
  await second.getByRole('button', { name: 'Editar Luz' }).click()
  await page.getByRole('button', { name: 'Editar Luz' }).click()
  await page.getByLabel('Importe', { exact: true }).fill('40')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await balance(page, '-40,00€')
  await second.getByLabel('Importe', { exact: true }).fill('50')
  await second.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(second.getByRole('alert')).toContainText('otra ventana')
  await second.getByRole('button', { name: 'Cerrar' }).click()
  await second.getByRole('button', { name: 'Descartar cambios' }).click()
  await balance(second, '-40,00€')
})

test('el saldo inicial acompaña el historial y se restaura con la copia', async ({ page }) => {
  const setOpening = async (amount: string) => {
    await page.getByRole('button', { name: 'Editar saldo inicial' }).click()
    await page.getByLabel('Saldo inicial en euros').fill(amount)
    await page.getByRole('button', { name: 'Guardar saldo inicial' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await setOpening('500')
  await add(page, '', '15,25', '2026-09-01', 'food')
  await expect(page.getByRole('button', { name: 'Editar Alimentación' })).toBeVisible()
  await add(page, '', '120', '2026-11-15', 'salary')
  await balance(page, '120,00€')
  const current = bankAmount(page)
  const closing = bankAmount(page, 'Saldo bancario al cierre')
  await expect(current).toContainText('604,75')
  await expect(closing).toHaveCount(0)
  await page.getByRole('button', { name: 'Mes anterior' }).click()
  await balance(page, '0,00€')
  await expect(closing).toContainText('484,75')
  await expect(current).toContainText('604,75')
  await backups(page)
  const filePromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar copia' }).click()
  const path = (await (await filePromise).path())!
  expect(JSON.parse(await readFile(path, 'utf8')).openingCents).toBe(50000)
  await page.getByRole('button', { name: 'Cerrar' }).click()
  await page.getByRole('button', { name: 'Editar saldo inicial' }).click()
  await page.getByLabel('Saldo inicial en euros').fill('50')
  await page.getByRole('button', { name: 'Saldo positivo o cero' }).click()
  await page.getByRole('button', { name: 'Guardar saldo inicial' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(current).toContainText('54,75')
  await backups(page)
  await page.getByLabel('Archivo de copia').setInputFiles(path)
  await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(bankAmount(page, 'Saldo inicial del banco')).toContainText('500,00')
  await expect(current).toContainText('604,75')
  await expect(closing).toHaveCount(0)
})

test('actualizar la app conserva la base de datos anterior', async ({ browser, page }) => {
  const fresh = await browser.newContext()
  try {
    const tab = await fresh.newPage()
    await tab.goto(new URL('icons/apple-touch.png', page.url()).href)
    await tab.evaluate(() => new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('mi-dinero', 1)
      req.onupgradeneeded = () => {
        req.result.createObjectStore('entries', { keyPath: 'id' }).add({
          id: crypto.randomUUID(), kind: 'expense', cents: 1400, category: 'food',
          concept: 'Registro anterior', date: '2024-09-18', createdAt: 1,
        })
      }
      req.onsuccess = () => { req.result.close(); resolve() }
      req.onerror = () => reject(req.error)
    }))
    await tab.goto(page.url())
    await tab.getByRole('button', { name: 'Nuevo movimiento' }).click()
    const editor = tab.getByRole('dialog', { name: 'Nuevo movimiento' })
    await expect(editor.getByRole('option', { name: 'Máquina Trabajo', exact: true })).toBeAttached()
    await expect(editor.getByRole('option', { name: 'Comer fuera', exact: true })).toBeAttached()
    await editor.getByRole('button', { name: 'Ingreso', exact: true }).click()
    await expect(editor.getByRole('option', { name: 'Quiniela', exact: true })).toBeAttached()
    await editor.getByRole('button', { name: 'Cerrar', exact: true }).click()
    await tab.getByRole('dialog', { name: '¿Descartar cambios?' }).getByRole('button', { name: 'Descartar cambios' }).click()
    const strip = tab.getByRole('region', { name: 'Saldos de la cuenta' })
    await expect(strip.locator('strong').last()).toContainText('-14,00')
    await expect(strip.locator('strong').first()).toContainText('0,00')
    const settings = await openGeneral(tab)
    await expect(settings.getByLabel('Año', { exact: true })).toHaveValue('2026')
    await expect(settings.getByLabel('Mes', { exact: true })).toHaveValue('09')
    await settings.getByRole('button', { name: 'Cerrar' }).click()
    await navigate(tab, 'Movimientos')
    await tab.getByRole('button', { name: 'Elegir periodo' }).click()
    await tab.getByRole('button', { name: 'Todos los meses', exact: true }).click()
    await expect(tab.getByRole('button', { name: 'Editar Registro anterior' })).toHaveCount(0)
  } finally { await fresh.close() }
})

test('el balance de cuatro cifras y los importes largos caben en una línea', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await add(page, 'Ingreso de prueba', '1179,88', '2026-10-01', 'salary')
  await balance(page, '1.179,88€')
  const amount = page.locator('.balance-amount .fitted-amount-value')
  await page.evaluate(() => document.fonts.ready)
  const fits = () => amount.evaluate(node => {
    const text = document.createRange()
    text.selectNodeContents(node)
    const [line, ...rest] = text.getClientRects()
    return !!line && rest.length === 0 && line.right <= node.parentElement!.getBoundingClientRect().right
  })
  await expect.poll(fits).toBe(true)
  await page.setViewportSize({ width: 320, height: 700 })
  await expect.poll(fits).toBe(true)
  await add(page, 'Importe largo', '999999999,99', '2026-10-02')
  await balance(page, '-999.998.820,11€')
  await expect.poll(fits).toBe(true)
})

test('el arranque muestra el icono y el crédito hasta que el historial está listo', async ({ browser, page }) => {
  const context = await browser.newContext({ colorScheme: 'dark', reducedMotion: 'reduce', serviceWorkers: 'block' })
  let loadApp!: () => void
  const moduleGate = new Promise<void>(resolve => { loadApp = resolve })
  try {
    const holder = await context.newPage()
    await holder.goto(new URL('icons/apple-touch.png', page.url()).href)
    await holder.evaluate(() => new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('mi-dinero', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('entries', { keyPath: 'id' })
      req.onsuccess = () => { Reflect.set(window, 'startupTestDb', req.result); resolve() }
      req.onerror = () => reject(req.error)
    }))
    const tab = await context.newPage()
    await tab.route('**/assets/index-*.js', async route => {
      await moduleGate
      await route.continue()
    })
    await tab.goto(page.url(), { waitUntil: 'commit' })
    const loading = tab.getByRole('status', { name: 'Cargando Mi Dinero' })
    await expect(loading).toContainText('Powered by diegogonzalez7')
    await expect(loading).toHaveCSS('background-color', 'rgb(17, 27, 26)')
    await expect.poll(() => loading.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    loadApp()
    await expect(tab.locator('.app-shell')).toHaveAttribute('inert', '')
    await expect(loading).toBeVisible()
    await holder.close()
    await expect(loading).toBeHidden()
    await expect(tab.getByRole('button', { name: 'Nuevo movimiento' })).toBeEnabled()
    await expect(tab.locator('.page-content')).toHaveCSS('animation-name', 'none')
  } finally {
    loadApp()
    await context.close()
  }
})

test('categorías solicitadas, teclado y movimientos de versiones anteriores', async ({ page }) => {
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  const dialog = page.getByRole('dialog')
  const amount = dialog.getByLabel('Importe', { exact: true })
  await expect(amount).toHaveAttribute('inputmode', 'decimal')
  await expect(amount).not.toBeFocused()
  await expect(dialog.getByLabel('Concepto')).toHaveAttribute('inputmode', 'text')
  const options = await dialog.getByLabel('Categoría').locator('option').allTextContents()
  expect(options).toEqual(['Alimentación', 'Transporte', 'Ropa', 'Peluquería', 'Comer fuera', 'Regalo', 'Hogar', 'Salud', 'Ocio', 'Mascotas', 'Suscripciones', 'Otro'])
  await dialog.getByRole('button', { name: 'Ingreso', exact: true }).click()
  expect(await dialog.getByLabel('Categoría').locator('option').allTextContents()).toEqual(['Nómina', 'Regalos', 'Otro'])
  await dialog.getByRole('button', { name: 'Cerrar' }).click()
  await dialog.getByRole('button', { name: 'Descartar cambios' }).click()
  await page.getByRole('button', { name: 'Editar saldo inicial' }).click()
  await expect(page.getByLabel('Saldo inicial en euros')).toHaveAttribute('inputmode', 'decimal')
})

test('las categorías personalizadas se pueden renombrar, ocultar y llevar en una copia', async ({ page, browser }) => {
  const settings = await openSettings(page)
  await settings.getByRole('button', { name: 'Categorías', exact: true }).click()
  const manager = page.getByRole('dialog', { name: 'Categorías', exact: true })
  await manager.getByRole('button', { name: 'Nueva categoría' }).click()
  const form = page.getByRole('dialog', { name: 'Nueva categoría' })
  await form.getByLabel('Nombre', { exact: true }).fill('Material de dibujo')
  await form.getByRole('button', { name: 'Guardar categoría' }).click()
  await expect(manager.getByText('Material de dibujo', { exact: true })).toBeVisible()
  await manager.getByRole('button', { name: 'Cerrar', exact: true }).click()

  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  const editor = page.getByRole('dialog', { name: 'Nuevo movimiento' })
  await editor.getByLabel('Importe', { exact: true }).fill('7,50')
  await editor.getByLabel('Categoría').selectOption({ label: 'Material de dibujo' })
  await editor.getByRole('button', { name: 'Guardar movimiento' }).click()
  await dismissMovementConfirmation(page)

  await openSettings(page)
  await settings.getByRole('button', { name: 'Categorías', exact: true }).click()
  await manager.getByRole('button', { name: 'Editar Material de dibujo · gastos' }).click()
  const rename = page.getByRole('dialog', { name: 'Editar categoría' })
  await rename.getByLabel('Nombre', { exact: true }).fill('Dibujo')
  await rename.getByLabel(/Ocultar en los movimientos nuevos/).check()
  await rename.getByRole('button', { name: 'Guardar categoría' }).click()
  await expect(manager.getByRole('button', { name: 'Editar Dibujo · gastos' })).toContainText('Oculta')
  await page.reload()
  const entry = page.getByRole('button', { name: 'Editar Dibujo', exact: true })
  await expect(entry).toBeVisible()
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  await expect(editor.getByRole('option', { name: 'Dibujo', exact: true })).toHaveCount(0)
  await editor.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await entry.click()
  const edit = page.getByRole('dialog', { name: 'Editar movimiento' })
  await expect(edit.getByLabel('Categoría').locator('option:checked')).toHaveText('Dibujo')
  await edit.getByRole('button', { name: 'Cerrar', exact: true }).click()

  await backups(page)
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar copia', exact: true }).click(),
  ])
  const copy = await readFile((await download.path())!)
  const second = await browser.newContext()
  try {
    const tab = await second.newPage()
    await tab.clock.setFixedTime(new Date('2026-11-25T12:00:00+01:00'))
    await tab.goto(page.url())
    await backups(tab)
    await tab.locator('input[type="file"]').setInputFiles({ name: 'categorias.json', mimeType: 'application/json', buffer: copy })
    await tab.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
    await expect(tab.getByRole('button', { name: 'Editar Dibujo', exact: true })).toBeVisible()
    const otherSettings = await openSettings(tab)
    await otherSettings.getByRole('button', { name: 'Categorías', exact: true }).click()
    await expect(tab.getByRole('button', { name: 'Editar Dibujo · gastos' })).toContainText('Oculta')
    await expect(tab.getByRole('button', { name: 'Editar Máquina Trabajo · gastos' })).toHaveCount(0)
  } finally { await second.close() }
})

test('eliminar una categoría conserva sus movimientos y su nombre al restaurar la copia', async ({ page }) => {
  await add(page, 'Autobús', '7,50', '2026-11-25', 'transport')
  const settings = await openSettings(page)
  await settings.getByRole('button', { name: 'Categorías', exact: true }).click()
  const manager = page.getByRole('dialog', { name: 'Categorías', exact: true })
  const transport = manager.getByRole('button', { name: 'Editar Transporte · gastos' })
  await transport.click()
  const edit = page.getByRole('dialog', { name: 'Editar categoría' })
  await edit.getByRole('button', { name: 'Eliminar categoría' }).click()
  const confirmation = page.getByRole('dialog', { name: 'Eliminar categoría' })
  await confirmation.getByRole('button', { name: 'Cancelar' }).click()
  await edit.getByRole('button', { name: 'Eliminar categoría' }).click()
  await confirmation.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(manager.getByRole('status')).toHaveText('Categoría eliminada')
  await expect(transport).toHaveCount(0)

  await page.reload()
  const entry = page.getByRole('button', { name: 'Editar Autobús' })
  await expect(entry).toContainText('Transporte')
  await expect(entry).toContainText('7,50')
  await entry.click()
  const old = page.getByRole('dialog', { name: 'Editar movimiento' })
  const select = old.getByRole('combobox')
  await expect(select).toHaveValue('transport')
  await old.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  const fresh = page.getByRole('dialog', { name: 'Nuevo movimiento' })
  await expect(fresh.locator('option[value="transport"]')).toHaveCount(0)
  await fresh.getByRole('button', { name: 'Cerrar', exact: true }).click()

  await backups(page)
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar copia', exact: true }).click(),
  ])
  const copy = await readFile((await download.path())!)
  await page.locator('input[type="file"]').setInputFiles({ name: 'categorias.json', mimeType: 'application/json', buffer: copy })
  await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
  await expect(entry).toContainText('Transporte')
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  await expect(fresh.locator('option[value="transport"]')).toHaveCount(0)
})

test('mantener pulsada una categoría permite arrastrarla y conserva el orden en el selector', async ({ page, isMobile }) => {
  const settings = await openSettings(page)
  await settings.getByRole('button', { name: 'Categorías', exact: true }).click()
  const manager = page.getByRole('dialog', { name: 'Categorías', exact: true })
  const expenses = manager.locator('section').filter({ has: page.getByRole('heading', { name: 'Gastos', exact: true }) })
  const source = expenses.getByRole('button', { name: 'Editar Alimentación · gastos' })
  const target = expenses.getByRole('button', { name: 'Editar Transporte · gastos' })
  await target.scrollIntoViewIfNeeded()
  const from = (await source.boundingBox())!
  const to = (await target.boundingBox())!
  const x = Math.round(from.x + from.width / 2)
  const startY = Math.round(from.y + from.height / 2)
  const endY = Math.round(to.y + to.height / 2)
  const floating = manager.locator('.category-drag-overlay')
  async function expectMoved() {
    await expect(floating).toContainText('Alimentación')
    await expect.poll(async () => Math.abs((await floating.boundingBox())!.y - (from.y + endY - startY))).toBeLessThan(3)
    await expect.poll(async () => Math.abs((await target.boundingBox())!.y - from.y)).toBeLessThan(3)
  }
  if (isMobile) {
    const touch = await page.context().newCDPSession(page)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: startY }] })
    await page.clock.fastForward(380)
    await expect(source).toHaveAttribute('data-dragged', 'true')
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: endY }] })
    await expectMoved()
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await touch.detach()
  } else {
    await page.mouse.move(x, startY)
    await page.mouse.down()
    await page.clock.fastForward(380)
    await expect(source).toHaveAttribute('data-dragged', 'true')
    await page.mouse.move(x, endY)
    await expectMoved()
    await page.mouse.up()
  }
  await expect(expenses.getByRole('button').first()).toHaveText('Transporte')
  await expect(floating).toHaveCount(0)
  await expect(expenses.getByRole('button').last()).toHaveText('Otro')
  await source.focus()
  await page.keyboard.press('Alt+ArrowDown')
  await expect(expenses.getByRole('button').nth(1)).toHaveText('Ropa')
  await page.reload()
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  const editor = page.getByRole('dialog', { name: 'Nuevo movimiento' })
  const select = editor.getByRole('combobox')
  expect((await select.locator('option').allTextContents()).slice(0, 3)).toEqual(['Transporte', 'Ropa', 'Alimentación'])
  await expect(select).toHaveValue('food')
  await editor.getByRole('button', { name: 'Cerrar', exact: true }).click()

  await backups(page)
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar copia', exact: true }).click(),
  ])
  const copy = JSON.parse(await readFile((await download.path())!, 'utf8'))
  expect(copy.categoryConfig.order.slice(0, 3)).toEqual(['transport', 'clothes', 'food'])
})

test('Supermercado anterior se agrupa en Alimentación sin perder movimientos', async ({ page }) => {
  const ledger = {
    app: 'mi-dinero', version: 2, currency: 'EUR', openingCents: 0,
    transactions: [
      { id: '11111111-1111-4111-8111-111111111111', kind: 'expense', category: 'supermarket', cents: 1000, date: '2026-09-01', concept: 'Compra antigua', createdAt: 1 },
      { id: '22222222-2222-4222-8222-222222222222', kind: 'expense', category: 'food', cents: 500, date: '2026-09-01', concept: 'Compra nueva', createdAt: 2 },
      { id: '33333333-3333-4333-8333-333333333333', kind: 'expense', category: 'home', cents: 200, date: '2026-09-01', concept: 'Anterior hogar', createdAt: 3 },
    ],
  }
  await backups(page)
  await page.getByLabel('Archivo de copia').setInputFiles({ name: 'anterior.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(ledger)) })
  await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
  await navigate(page, 'Movimientos')
  await page.getByRole('button', { name: 'Elegir periodo' }).click()
  await page.getByRole('button', { name: 'Todos los meses' }).click()
  await page.getByRole('button', { name: 'Editar Compra antigua' }).click()
  await expect(page.getByLabel('Categoría')).toHaveValue('food')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()
  await page.getByRole('button', { name: 'Editar Anterior hogar' }).click()
  await expect(page.getByLabel('Categoría')).toHaveValue('home')
  await page.getByRole('button', { name: 'Cerrar' }).click()
  await page.getByRole('button', { name: 'Elegir periodo' }).click()
  await page.getByRole('button', { name: 'Septiembre' }).click()
  await navigate(page, 'Categorías')
  await expect(page.getByRole('button', { name: 'Ver movimientos de Alimentación' })).toContainText('15,00')
})

test('escribir la coma primero completa el cero y guarda el gasto en céntimos', async ({ page }) => {
  await usePreviousCategoryList(page)
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  const dialog = page.getByRole('dialog')
  const amount = dialog.getByLabel('Importe', { exact: true })
  await amount.pressSequentially(',')
  await expect(amount).toHaveValue('0,')
  await amount.pressSequentially('9')
  await expect(amount).toHaveValue('0,9')
  await amount.pressSequentially('07')
  await expect(amount).toHaveValue('0,90')
  await amount.fill('1,999')
  await expect(amount).toHaveValue('0,90')
  await dialog.getByLabel('Categoría').selectOption('machine')
  await dialog.getByRole('button', { name: 'Guardar movimiento' }).click()
  await dismissMovementConfirmation(page)
  await balance(page, '-0,90€')
  await expect(page.getByRole('button', { name: 'Editar Máquina Trabajo' })).toContainText('0,90\u202f€')

  await page.getByRole('button', { name: 'Editar saldo inicial' }).click()
  const opening = dialog.getByLabel('Saldo inicial en euros')
  await opening.fill('.25')
  await expect(opening).toHaveValue('0,25')
  await opening.pressSequentially('4')
  await expect(opening).toHaveValue('0,25')
})

test('un mes anterior se destaca, Hoy cambia la fecha y cerrar protege el borrador', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-23T12:00:00+01:00'))
  await page.reload()
  await page.getByRole('button', { name: 'Mes anterior' }).click()
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Fecha')).toHaveValue('2026-10-01')
  await expect(dialog.getByLabel('Fecha')).toHaveAccessibleDescription('Mes del movimiento: Octubre de 2026')
  await dialog.getByRole('button', { name: 'Hoy', exact: true }).click()
  await dialog.getByLabel('Importe', { exact: true }).fill('0,95')
  await dialog.getByLabel('Concepto').fill('Café')
  await dialog.getByRole('button', { name: 'Cerrar' }).click()
  await expect(dialog).toHaveAccessibleName('¿Descartar cambios?')
  await dialog.getByRole('button', { name: 'Seguir editando' }).click()
  await expect(dialog.getByLabel('Importe', { exact: true })).toHaveValue('0,95')
  await expect(dialog.getByLabel('Concepto')).toHaveValue('Café')
  await expect(dialog.getByLabel('Fecha')).toHaveValue('2026-11-23')
  await page.keyboard.press('Escape')
  await dialog.getByRole('button', { name: 'Descartar cambios' }).click()
  await expect(dialog).toHaveCount(0)
  await balance(page, '0,00€')
})

test('duplicar un movimiento permite confirmar una copia con fecha de hoy', async ({ page }) => {
  await usePreviousCategoryList(page)
  await page.clock.setFixedTime(new Date('2026-11-23T12:00:00+01:00'))
  await add(page, 'Café', '0,90', '2026-10-01', 'machine')
  await page.getByRole('button', { name: 'Editar Máquina Trabajo · Café' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Importe', { exact: true }).fill('0,95')
  await dialog.getByRole('button', { name: 'Duplicar movimiento' }).click()
  await expect(dialog).toHaveAccessibleName('¿Descartar cambios?')
  await dialog.getByRole('button', { name: 'Descartar cambios' }).click()
  await expect(dialog).toHaveAccessibleName('Duplicar movimiento')
  await expect(dialog.getByLabel('Importe', { exact: true })).toHaveValue('0,90')
  await expect(dialog.getByLabel('Concepto')).toHaveValue('Café')
  await expect(dialog.getByLabel('Categoría')).toHaveValue('machine')
  await expect(dialog.getByLabel('Fecha')).toHaveValue('2026-11-23')
  await dialog.getByRole('button', { name: 'Cerrar' }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Mes siguiente' }).click()
  await balance(page, '0,00€')
  await page.getByRole('button', { name: 'Mes anterior' }).click()
  await page.getByRole('button', { name: 'Editar Máquina Trabajo · Café' }).click()
  await dialog.getByRole('button', { name: 'Duplicar movimiento' }).click()
  await dialog.getByLabel('Importe', { exact: true }).fill('0,95')
  await dialog.getByRole('button', { name: 'Guardar movimiento' }).click()
  await dismissMovementConfirmation(page)
  await balance(page, '-0,95€')
  await page.getByRole('button', { name: 'Mes anterior' }).click()
  await balance(page, '-0,90€')
})

test('Compartir entrega la copia JSON al sistema y anota la fecha', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: (data: ShareData) => data.files?.[0]?.type === 'application/json' })
    Object.defineProperty(navigator, 'share', { value: async (data: ShareData) => {
      const active = navigator.userActivation.isActive
      const file = data.files?.[0]
      const backup = file ? JSON.parse(await file.text()) : null
      Reflect.set(window, 'sharedBackup', { active, backup })
    } })
  })
  await page.reload()
  await add(page, 'Copia compartida', '1,20', '2026-10-02')
  await backups(page)
  await page.getByRole('button', { name: 'Compartir copia' }).click()
  await expect(page.getByText('Última exportación:')).toBeVisible()
  expect(await page.evaluate(() => Reflect.get(window, 'sharedBackup'))).toMatchObject({
    active: true,
    backup: { version: 3, transactions: [{ concept: 'Copia compartida', cents: 120, payment: 'bank' }] },
  })
})

async function openReminders(page: Page) {
  const more = page.getByRole('button', { name: 'Más', exact: true })
  if (await more.isVisible()) await more.click()
  await page.getByRole('button', { name: 'Recordatorios', exact: true }).click()
  return page.getByRole('dialog')
}

test('programar un pago genera una cita con alerta y permite marcarlo como pagado', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-23T12:00:00+01:00'))
  const dialog = await openReminders(page)
  await dialog.getByRole('button', { name: 'Nuevo recordatorio' }).click()
  await dialog.getByLabel('Qué quieres pagar').fill('Seguro')
  await dialog.getByLabel('Fecha y hora del aviso').fill('2026-11-22T09:30')
  await dialog.getByRole('button', { name: 'Guardar recordatorio' }).click()
  await expect(dialog.getByRole('alert')).toContainText('fecha y hora futuras')
  await dialog.getByLabel('Fecha y hora del aviso').fill('2026-11-25T09:30')
  await dialog.getByRole('button', { name: 'Guardar recordatorio' }).click()
  await expect(dialog.getByText('Recordatorio guardado.')).toBeVisible()
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Descargar cita' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/\.ics$/)
  const calendar = await readFile((await file.path())!, 'utf8')
  expect(calendar).toContain('DTSTART:20261125T083000Z')
  expect(calendar).toContain('TRIGGER:PT0M')
  await dialog.getByText('Usar Recordatorios de Apple').click()
  const shortcutUrl = new URL((await dialog.getByRole('link', { name: 'Abrir atajo' }).getAttribute('href'))!)
  expect(JSON.parse(shortcutUrl.searchParams.get('text')!)).toEqual({ titulo: 'Pagar Seguro', fecha: '2026-11-25T08:30:00.000Z' })

  await page.reload()
  await openReminders(page)
  await dialog.getByRole('button', { name: /Seguro/ }).click()
  await dialog.getByRole('button', { name: 'Marcar como pagado' }).click()
  await expect(dialog.getByRole('button', { name: 'Marcar como pendiente' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Cerrar' }).click()
  await expect(dialog.getByRole('button', { name: /Seguro/ })).toContainText('Pagado')
  await dialog.getByRole('button', { name: /Seguro/ }).click()
  await dialog.getByRole('button', { name: 'Eliminar recordatorio' }).click()
  await dialog.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(dialog.getByRole('button', { name: /Seguro/ })).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Cerrar' }).click()
  await balance(page, '0,00€')
})

test('recuperar una copia antigua conserva los recordatorios guardados', async ({ page }) => {
  await backups(page)
  const incoming = { app: 'mi-dinero', version: 2, currency: 'EUR', openingCents: 2000, transactions: [] }
  const reminder = { id: '11111111-1111-4111-8111-111111111111', title: 'Alquiler', at: Date.UTC(2030, 0, 12, 8), paid: false }
  async function restore(data: object, showCount = false) {
    await page.getByLabel('Archivo de copia').setInputFiles({
      name: 'copia.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
    })
    if (showCount) await expect(page.getByText('Recordatorios que se restaurarán:')).toBeVisible()
    await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await restore({ ...incoming, reminders: [reminder] }, true)
  await backups(page)
  await restore(incoming)
  await backups(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar copia', exact: true }).click()
  const file = await download
  const backup = JSON.parse(await readFile((await file.path())!, 'utf8'))
  expect(backup.reminders).toEqual([reminder])
})

test('el cierre aparece al cambiar de mes y se puede volver a ver o abrir su historial', async ({ page, isMobile }) => {
  await usePreviousCategoryList(page)
  await page.clock.setSystemTime(new Date('2026-11-30T23:58:00+01:00'))
  await page.reload()
  await setHistoryStart(page, '2026', '09')
  await add(page, 'Gasto de septiembre', '80', '2026-09-10', 'food')
  await add(page, 'Gasto anterior', '100', '2026-10-23', 'food')
  await add(page, 'Mercado', '70', '2026-11-22', 'food')
  await add(page, 'Café', '0,90', '2026-11-22', 'machine')
  await add(page, 'Nómina', '1000', '2026-11-01', 'salary')
  const story = page.getByRole('dialog', { name: 'Cierre mensual' })
  const scene = story.locator('.story-scene')
  const heading = scene.locator('.story-scene-heading')
  const main = scene.locator('.story-scene-details')
  const footer = scene.locator('.story-scene-footer')
  let illustrationPosition: number[] | undefined

  async function checkLayout(title: string, balance = false) {
    await expect(heading.getByRole('heading', { name: title, exact: true })).toBeVisible()
    await expect(heading.locator('.story-month')).toHaveText(/noviembre.*2026/i)
    await expect(heading.locator(balance ? '.story-wallet-image' : '.story-header-icon')).toBeVisible()
    const position = await heading.locator('.story-header-illustration').evaluate(element =>
      [element.offsetLeft, element.offsetTop, element.offsetWidth, element.offsetHeight])
    illustrationPosition ??= position
    expect(position).toEqual(illustrationPosition)
    await expect(main).toBeVisible()
    await expect(footer).toBeVisible()
    const layout = await scene.evaluate(element => {
      const bounds = element.getBoundingClientRect()
      const style = getComputedStyle(element)
      const heading = element.querySelector('.story-scene-heading')!
      const header = heading.getBoundingClientRect()
      const details = element.querySelector('.story-scene-details')!
      const firstDetail = details.firstElementChild!.getBoundingClientRect()
      const lastDetail = details.lastElementChild!.getBoundingClientRect()
      const footer = element.querySelector('.story-scene-footer')!.getBoundingClientRect()
      return {
        headerInset: header.top - bounds.top - parseFloat(style.paddingTop),
        footerInset: bounds.bottom - footer.bottom - parseFloat(style.paddingBottom),
        headerGap: firstDetail.top - header.bottom,
        footerGap: footer.top - lastDetail.bottom,
        centralOffset: (firstDetail.top + lastDetail.bottom - bounds.top - bounds.bottom) / 2,
        illustrationGap: heading.lastElementChild!.getBoundingClientRect().left - heading.firstElementChild!.getBoundingClientRect().right,
      }
    })
    expect(Math.abs(layout.headerInset)).toBeLessThan(12)
    expect(Math.abs(layout.footerInset)).toBeLessThan(12)
    expect(layout.headerGap).toBeGreaterThan(0)
    expect(layout.footerGap).toBeGreaterThan(0)
    expect(layout.illustrationGap).toBeGreaterThan(0)
    if (balance) expect(Math.abs(layout.centralOffset)).toBeLessThan(40)
  }

  await page.getByRole('button', { name: /Cierre de octubre de 2026/ }).click()
  await story.getByRole('button', { name: 'Porcentaje de ahorro', exact: true }).click()
  await expect(story.getByText('Sin ingresos registrados', { exact: true })).toBeVisible()
  await story.getByRole('button', { name: 'Frente al mes anterior', exact: true }).click()
  await expect(story.getByText('Gastaste más', { exact: true })).toBeVisible()
  await expect(story.getByText(/25\s*% más/)).toBeVisible()
  await story.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await page.getByRole('button', { name: 'Mes anterior', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Cierre de septiembre de 2026', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Mes anterior', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Cierre de/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Mes anterior', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Elegir periodo' }).click()
  await expect(page.getByRole('button', { name: 'Año anterior', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Agosto', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Ir al mes actual', exact: true }).click()

  await page.clock.fastForward(3 * 60 * 1000)
  await page.getByRole('button', { name: 'Cierre de noviembre de 2026, nuevo' }).click()
  const balanceHeading = story.getByRole('heading', { name: 'Balance del mes' })
  await expect(balanceHeading).toBeVisible()
  await checkLayout('Balance del mes', true)
  await expect(main.locator('.fitted-amount-value')).toContainText('929,10')
  await expect(footer.getByText('Ingresos', { exact: true })).toBeVisible()
  await expect(footer.getByText('Gastos', { exact: true })).toBeVisible()
  await expect(footer.getByText(/Gasto medio diario.*2,36/)).toBeVisible()
  await page.clock.fastForward(15_000)
  const activeFill = story.locator('[aria-current="step"] .story-progress-fill')
  const fraction = () => activeFill.evaluate(element => Number((element as HTMLElement).style.transform.slice(7, -1)))
  expect(await fraction()).toBeGreaterThan(.45)
  expect(await fraction()).toBeLessThan(.55)
  await story.getByRole('button', { name: 'Pausar historia' }).click()
  const paused = await fraction()
  await page.clock.fastForward(31_000)
  expect(await fraction()).toBe(paused)
  await expect(balanceHeading).toBeVisible()
  await story.getByRole('button', { name: 'Reanudar historia' }).click()
  await page.clock.fastForward(15_100)
  const savingsHeading = story.getByRole('heading', { name: 'Porcentaje de ahorro' })
  await expect(savingsHeading).toBeVisible()
  await checkLayout('Porcentaje de ahorro')
  const savingsRate = main.getByText(/^92,9\s*%$/)
  const savingsDetail = main.getByText('Es la parte de tus ingresos que te quedó al cerrar el mes.')
  await expect(savingsRate).toBeVisible()
  await expect(savingsDetail).toBeVisible()
  await expect(main.getByText(/Ahorro en euros.*929,10/)).toBeVisible()
  const savingsGap = await main.evaluate(element => {
    const rate = element.querySelector('.story-savings-rate')!.getBoundingClientRect()
    const detail = element.querySelector('.story-detail')!.getBoundingClientRect()
    return detail.top - rate.bottom
  })
  expect(savingsGap).toBeGreaterThanOrEqual(0)
  expect(savingsGap).toBeLessThanOrEqual(14)
  await expect(footer.getByText('Ingresos del mes', { exact: true })).toBeVisible()
  await expect(footer.getByText('Gastos del mes', { exact: true })).toBeVisible()

  const stage = story.locator('.story-stage')
  const area = (await stage.boundingBox())!
  await stage.click({ position: { x: 12, y: 50 } })
  await expect(balanceHeading).toBeVisible()
  await stage.click({ position: { x: area.width - 12, y: 50 } })
  await expect(savingsHeading).toBeVisible()
  await stage.click({ position: { x: area.width - 12, y: 50 } })
  await checkLayout('La categoría en la que más gastaste')
  await expect(main.locator('.story-category')).toContainText('Alimentación')
  await expect(footer.getByRole('list', { name: 'Siguientes categorías por gasto' })).toBeVisible()
  await stage.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: 200, clientY: 100 })
  await stage.dispatchEvent('pointerup', { pointerType: 'touch', clientX: 90, clientY: 105 })
  await checkLayout('Tu mayor gasto')
  await expect(main.getByText('Mercado', { exact: true })).toBeVisible()
  await expect(footer.getByText('2 gastos en 1 día.')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await checkLayout('Frente al mes anterior')
  await expect(main.locator('.fitted-amount-value')).toContainText('29,10')
  await expect(main.getByText(/29,1\s*% menos/)).toBeVisible()
  const comparison = footer.getByRole('list', { name: 'Gastos mensuales comparados' })
  await expect(comparison.getByRole('listitem').filter({ hasText: /octubre de 2026/i })).toContainText('100,00')
  await expect(comparison.getByRole('listitem').filter({ hasText: /noviembre de 2026/i })).toContainText('70,90')
  await story.getByRole('button', { name: 'Saldo bancario al cierre', exact: true }).click()
  await checkLayout('Saldo bancario al cierre')
  await expect(main.locator('.fitted-amount-value')).toContainText('750,00')
  await expect(footer.getByText('3 movimientos registrados.')).toBeVisible()
  await expect(footer.getByText('Variación del mes', { exact: true }).locator('..')).toContainText('+930,00')
  await page.clock.fastForward(31_000)
  await expect(story.getByRole('button', { name: 'Volver al inicio' })).toBeVisible()
  await story.getByRole('button', { name: 'Ver movimientos', exact: true }).click()
  await expect(story).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Movimientos', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Editar Mercado' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Editar Gasto anterior' })).toHaveCount(0)

  await page.goto('./')
  await page.getByRole('button', { name: 'Cierre de noviembre de 2026', exact: true }).click()
  await expect(balanceHeading).toBeVisible()
  const lastStep = story.getByRole('button', { name: 'Saldo bancario al cierre', exact: true })
  await lastStep.click()
  await stage.click({ position: { x: 12, y: 50 } })
  await expect(story.getByRole('heading', { name: 'Frente al mes anterior' })).toBeVisible()
  await lastStep.click()
  const { width } = (await stage.boundingBox())!
  const position = { x: width * .75, y: 50 }
  await story.evaluate(dialog => {
    dialog.querySelector('.sheet')!.addEventListener('animationstart', event => {
      if ((event as AnimationEvent).animationName === 'backdrop-out') document.documentElement.dataset.storyFade = 'started'
    })
  })
  if (isMobile) await stage.tap({ position })
  else await stage.click({ position })
  await expect(story).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Resumen', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Elegir periodo' })).toHaveAttribute('title', 'Diciembre 2026')
  await expect(page.locator('html')).toHaveAttribute('data-story-fade', 'started')
})

test('el cierre anual del año anterior solo se puede abrir en enero', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-31T12:00:00+01:00'))
  await page.reload()
  await setHistoryStart(page, '2026', '09')
  await add(page, 'Compra de septiembre', '30', '2026-09-10', 'food')
  await add(page, 'Compra de diciembre', '50', '2026-12-05', 'food')
  await add(page, 'Nómina de diciembre', '400', '2026-12-01', 'salary')
  const link = page.getByRole('button', { name: 'Cierre anual de 2026', exact: true })
  await expect(link).toHaveCount(0)

  await page.clock.setFixedTime(new Date('2027-01-08T09:00:00+01:00'))
  await page.reload()
  await expect(link).toBeVisible()
  await expect(page.getByRole('button', { name: /Cierre de diciembre de 2026/ })).toBeVisible()
  await page.getByRole('button', { name: 'Mes anterior', exact: true }).click()
  await link.click()
  const annual = page.getByRole('dialog', { name: 'Cierre anual' })
  await expect(annual.getByRole('heading', { name: 'Balance del año' })).toBeVisible()
  await expect(annual.getByText('Datos desde septiembre de 2026.')).toBeVisible()
  await expect(annual.locator('.fitted-amount-value')).toContainText('320,00')
  await annual.getByRole('button', { name: 'Porcentaje de ahorro', exact: true }).click()
  await expect(annual.getByText(/^80\s*%$/)).toBeVisible()
  await annual.getByRole('button', { name: 'El mes en que más gastaste', exact: true }).click()
  await expect(annual.locator('.story-scene-details')).toContainText('Diciembre de 2026')
  await expect(annual.locator('.fitted-amount-value')).toContainText('50,00')
  await expect(annual.getByRole('button', { name: 'Frente al año anterior' })).toHaveCount(0)
  await annual.getByRole('button', { name: 'Saldo bancario al cierre', exact: true }).click()
  await annual.getByRole('button', { name: 'Volver al inicio', exact: true }).click()
  await expect(annual).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Elegir periodo' })).toHaveAttribute('title', 'Enero 2027')

  await link.click()
  await page.clock.setFixedTime(new Date('2027-02-01T10:00:00+01:00'))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(annual).toHaveCount(0)
  await expect(link).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Cierre de enero de 2027/ })).toBeVisible()
})

test('el aviso mensual genera una cita recurrente y enlaza al atajo existente', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-24T12:00:00+01:00'))
  const settings = await openSettings(page)
  await settings.getByRole('button', { name: 'Notificaciones', exact: true }).click()
  const notice = page.getByRole('dialog', { name: 'Aviso del cierre mensual' })
  const shortcut = new URL((await notice.getByRole('link', { name: 'Abrir atajo' }).getAttribute('href'))!)
  expect(shortcut.searchParams.get('name')).toBe('Pago de Mi Dinero')
  expect(JSON.parse(shortcut.searchParams.get('text')!)).toEqual({
    titulo: 'Ver el cierre mensual en Mi Dinero', fecha: '2026-12-01T08:00:00.000Z',
  })
  const download = page.waitForEvent('download')
  await notice.getByRole('button', { name: 'Descargar cita mensual' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('mi-dinero-cierre-mensual.ics')
  expect(await readFile((await file.path())!, 'utf8')).toContain('RRULE:FREQ=MONTHLY;BYMONTHDAY=1')
})

test('los diseños se pueden previsualizar, se recuerdan y conservan el modo del original', async ({ page }) => {
  await usePreviousCategoryList(page)
  await page.clock.setFixedTime(new Date('2026-11-24T12:00:00+01:00'))
  const root = page.locator('html')
  const openDesigns = async () => {
    const appearance = await openAppearance(page)
    await appearance.getByRole('button', { name: 'Elegir diseño' }).click()
  }
  const picker = page.getByRole('dialog', { name: 'Diseños de Mi Dinero' })
  const balanceCard = page.getByRole('region', { name: 'Resumen financiero del mes' })

  await expect(root).not.toHaveAttribute('data-design', /.+/)
  await add(page, 'Café del día', '0,90', '2026-11-24', 'machine')
  const appearance = await openAppearance(page)
  await appearance.getByRole('button', { name: 'Tema oscuro' }).click()
  await appearance.getByRole('button', { name: 'Elegir diseño' }).click()
  await expect(picker.getByRole('button', { name: 'Original' })).toHaveAttribute('aria-pressed', 'true')

  for (const [name, id, mode, color, radius] of [
    ['Medianoche', 'midnight', 'dark', 'rgb(16, 25, 35)', '13px'],
    ['Grafito', 'graphite', 'dark', 'rgb(24, 24, 25)', '9px'],
    ['Ciruela', 'plum', 'dark', 'rgb(30, 23, 37)', '25px'],
    ['Arena', 'sand', 'light', 'rgb(234, 227, 215)', '18px'],
  ]) {
    const option = picker.getByRole('button', { name, exact: true })
    await option.click()
    await expect(option).toHaveAttribute('aria-pressed', 'true')
    await expect(root).toHaveAttribute('data-design', id)
    await expect(root).toHaveAttribute('data-theme', mode)
    await expect(root).toHaveCSS('background-color', color)
    await expect(balanceCard).toHaveCSS('border-top-left-radius', radius)
  }

  await page.reload()
  await expect(root).toHaveAttribute('data-design', 'sand')
  await expect(page.getByRole('button', { name: 'Editar Máquina Trabajo · Café del día' })).toBeVisible()
  await openDesigns()
  await expect(picker.getByRole('button', { name: 'Arena' })).toHaveAttribute('aria-pressed', 'true')
  await picker.getByRole('button', { name: 'Original' }).click()
  await expect(root).not.toHaveAttribute('data-design', /.+/)
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await expect(root).toHaveCSS('background-color', 'rgb(17, 27, 26)')
  await picker.getByRole('button', { name: 'Cerrar' }).click()
  await expect(page.getByRole('button', { name: 'Editar Máquina Trabajo · Café del día' })).toBeVisible()
})

test('la colección One Piece mantiene el paisaje en todas las pantallas y sin conexión', async ({ page, context }) => {
  const appearance = await openAppearance(page)
  await appearance.getByRole('button', { name: 'Elegir diseño' }).click()
  const picker = page.getByRole('dialog', { name: 'Diseños de Mi Dinero' })
  const collection = picker.locator('.design-collection')
  const toggle = collection.locator('summary')
  const root = page.locator('html')
  const landscape = page.locator('.app-shell > .app-landscape')
  const viewport = page.viewportSize()!
  const desktop = viewport.width >= 761
  const minimumWidth = desktop ? 1500 : 1000
  const imagePath = (id: string) => new RegExp(id + (desktop ? '-wide' : '') + '-[^/]+\\.webp')
  const readLandscapeSize = () => landscape.evaluate(async element => {
    const url = getComputedStyle(element).backgroundImage.match(/url\("([^"]+)"\)/)?.[1]
    if (!url) throw new Error('No se encontró la ilustración del fondo')
    const image = new Image()
    image.src = url
    await image.decode()
    return { width: image.naturalWidth, height: image.naturalHeight }
  })
  await expect(toggle).toHaveText('One Piece')
  await expect(collection.getByRole('button')).toHaveCount(0)
  await toggle.click()
  await expect(collection.getByRole('button')).toHaveCount(4)
  await toggle.click()
  await expect(collection.getByRole('button')).toHaveCount(0)
  await toggle.click()

  for (const [name, id] of [
    ['Raíces de Elbaph', 'elbaph'],
    ['Luna libre', 'luna'],
    ['Rumbo al alba', 'alba'],
    ['Faroles de Wano', 'wano'],
  ]) {
    const option = collection.getByRole('button', { name, exact: true })
    await option.click()
    await expect(option).toHaveAttribute('aria-pressed', 'true')
    await expect(root).toHaveAttribute('data-design', 'one-piece-' + id)
    await expect(landscape).toHaveCSS('background-image', imagePath(id))
    const { width, height } = await readLandscapeSize()
    expect(width).toBeGreaterThanOrEqual(minimumWidth)
    expect(width / height).toBeCloseTo(desktop ? 16 / 9 : 2 / 3, 1)
  }

  await picker.getByRole('button', { name: 'Cerrar' }).click()
  await expect(landscape).toHaveCSS('position', 'fixed')
  await expect(landscape).toBeEmpty()
  if (desktop) {
    await expect(landscape).toHaveCSS('background-size', /, contain$/)
  } else if (viewport.width <= 520) {
    await expect(landscape).toHaveCSS('background-size', /, 100%( auto)?$/)
  }
  await expect(page.getByRole('region', { name: 'Resumen financiero del mes' })).toHaveCSS('background-image', 'none')
  const fullScreen = await landscape.boundingBox()
  expect(fullScreen).toMatchObject({ x: 0, y: 0, ...page.viewportSize() })
  for (const tab of ['Movimientos', 'Categorías', 'Resumen']) {
    await navigate(page, tab)
    await expect(landscape).toHaveCSS('background-image', imagePath('wano'))
    expect(await landscape.boundingBox()).toEqual(fullScreen)
  }
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await expect(root).toHaveAttribute('data-design', 'one-piece-wano')
  await balance(page, '0,00€')
  expect((await readLandscapeSize()).width).toBeGreaterThanOrEqual(minimumWidth)
})

test('Dropbox confirma la subida y conserva las cinco copias más recientes', async ({ page }) => {
  type RemoteFile = { '.tag': 'file', id: string, name: string, server_modified: string, rev: string }
  const remote = new Map<string, RemoteFile>()
  function addRemote(id: string, name: string, day: number) {
    const server_modified = new Date(Date.UTC(2026, 10, day, 12)).toISOString()
    const file = { '.tag': 'file' as const, id, name, server_modified, rev: 'revision-' + id }
    remote.set(id, file)
    return file
  }
  for (const day of [23, 21, 24, 20, 22]) {
    const prefix = day === 20 ? 'mi-dinero-antes-de-restaurar-' : 'mi-dinero-'
    addRemote('id:backup-' + day, prefix + '2026-11-' + day + 'T12-00-00Z-abcdef12.json', day)
  }
  addRemote('id:manual', 'mi-dinero-manual.json', 12)
  addRemote('id:unrelated', 'otro.json', 10)

  let rejectUpload = true
  let rejectDeletion = true
  let uploadedCount = 0
  let hiddenUpload = ''
  const deleted: string[] = []
  await page.evaluate(() => localStorage.setItem('mi-dinero:dropbox', JSON.stringify({
    appKey: 'mi-dinero-pruebas', refreshToken: 'refresh-token-pruebas',
  })))
  await page.route('https://api.dropboxapi.com/oauth2/token', route => route.fulfill({ json: { access_token: 'token' } }))
  await page.route(/^https:\/\/(?:api|content)\.dropboxapi\.com\/2\/files\//, async route => {
    const request = route.request()
    switch (new URL(request.url()).pathname.split('/2/files/')[1]) {
      case 'upload': {
        if (rejectUpload) return route.fulfill({ status: 500 })
        const name = JSON.parse(request.headers()['dropbox-api-arg']).path.slice(1)
        hiddenUpload = 'id:new-' + ++uploadedCount
        return route.fulfill({ json: addRemote(hiddenUpload, name, 24 + uploadedCount) })
      }
      case 'list_folder':
      case 'list_folder/continue': {
        const firstPage = !request.postDataJSON().cursor
        const entries = Array.from(remote.values()).filter(file => file.id !== hiddenUpload)
        return route.fulfill({ json: {
          entries: firstPage ? entries.slice(0, 3) : entries.slice(3),
          has_more: firstPage, cursor: 'rotation-cursor',
        } })
      }
      case 'delete_v2': {
        const { path, parent_rev } = request.postDataJSON()
        expect(parent_rev).toBe(remote.get(path)?.rev)
        if (rejectDeletion) return route.fulfill({ status: 403 })
        deleted.push(path)
        remote.delete(path)
        return route.fulfill({ json: {} })
      }
      default: throw new Error('Operación inesperada en Dropbox')
    }
  })

  await backups(page)
  const upload = page.getByRole('button', { name: 'Subir copia a la nube' })
  const success = page.getByRole('status').filter({ hasText: 'Copia subida a Dropbox.' })
  await upload.click()
  await expect(page.getByRole('alert')).toContainText('Dropbox no ha podido completar la operación')
  await expect(success).toHaveCount(0)
  expect(remote.size).toBe(7)
  expect(deleted).toEqual([])

  rejectUpload = false
  await upload.click()
  await expect(success).toBeInViewport()
  await expect(page.getByText('Quedaron copias antiguas en Dropbox.')).toBeVisible()
  expect(remote.has('id:new-1')).toBe(true)
  expect(remote.size).toBe(8)

  rejectDeletion = false
  await upload.click()
  await expect(success).toBeInViewport()
  await expect(upload).toBeEnabled()
  await expect(page.getByText('Quedaron copias antiguas en Dropbox.')).toHaveCount(0)
  expect(deleted).toEqual(['id:backup-20', 'id:backup-21'])
  expect(Array.from(remote.keys()).sort()).toEqual([
    'id:backup-22', 'id:backup-23', 'id:backup-24', 'id:manual', 'id:new-1', 'id:new-2', 'id:unrelated',
  ])
})

test('el calendario oculta meses futuros y los formularios solo guardan hasta hoy', async ({ page }) => {
  const previous = page.getByRole('button', { name: 'Mes anterior', exact: true })
  const next = page.getByRole('button', { name: 'Mes siguiente', exact: true })
  const period = page.getByRole('button', { name: 'Elegir periodo' })
  const picker = page.getByRole('dialog', { name: 'Elegir periodo' })
  for (const tab of ['Resumen', 'Movimientos', 'Categorías']) {
    await navigate(page, tab)
    await expect(next).toBeDisabled()
    await period.click()
    await expect(picker.getByRole('button', { name: 'Año siguiente' })).toBeDisabled()
    await expect(picker.getByRole('button', { name: 'Diciembre', exact: true })).toHaveCount(0)
    await expect(picker.getByRole('button', { name: 'Noviembre', exact: true })).toBeVisible()
    await picker.getByRole('button', { name: 'Cerrar' }).click()
  }
  await navigate(page, 'Resumen')
  await previous.click()
  await expect(next).toBeEnabled()
  await next.click()
  await expect(period).toHaveAttribute('title', 'Noviembre 2026')

  await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
  const editor = page.getByRole('dialog', { name: 'Nuevo movimiento' })
  const date = editor.getByLabel('Fecha', { exact: true })
  await expect(date).toHaveValue('2026-11-25')
  await expect(date).toHaveAttribute('max', '2026-11-25')
  await editor.getByLabel('Importe', { exact: true }).fill('10')
  await editor.getByLabel('Concepto').fill('Compra de hoy')
  await date.fill('2026-11-26')
  expect(await date.evaluate(input => (input as HTMLInputElement).validity.rangeOverflow)).toBe(true)
  await editor.locator('form').dispatchEvent('submit')
  await expect(editor.getByRole('alert')).toHaveText('Elige la fecha de hoy o una anterior.')
  await editor.getByRole('button', { name: 'Ingreso', exact: true }).click()
  await date.fill('2026-12-01')
  await editor.locator('form').dispatchEvent('submit')
  await expect(editor.getByRole('alert')).toHaveText('Elige la fecha de hoy o una anterior.')
  await editor.getByRole('button', { name: 'Gasto', exact: true }).click()
  await editor.getByRole('button', { name: 'Hoy', exact: true }).click()
  await editor.getByRole('button', { name: 'Guardar movimiento' }).click()
  await dismissMovementConfirmation(page)
  await balance(page, '-10,00€')

  await page.getByRole('button', { name: 'Editar Compra de hoy' }).click()
  await page.getByRole('button', { name: 'Registrar reembolso' }).click()
  const refund = page.getByRole('dialog', { name: 'Registrar reembolso' })
  const refundDate = refund.getByLabel('Fecha del reembolso')
  await expect(refundDate).toHaveAttribute('max', '2026-11-25')
  await refund.getByLabel('Importe del reembolso').fill('1')
  await refundDate.fill('2026-12-01')
  await refund.locator('form').dispatchEvent('submit')
  await expect(refund.getByRole('alert')).toHaveText('Elige la fecha de hoy o una anterior.')
  await refundDate.fill('2026-11-25')
  await refund.getByRole('button', { name: 'Guardar reembolso' }).click()
  await balance(page, '-9,00€')
})

test('los movimientos futuros de una copia se conservan y aparecen al llegar su fecha', async ({ page }) => {
  const transactions = [
    { id: '12345678-1234-4234-8234-000000000001', kind: 'expense', category: 'food', date: '2026-11-22',
      concept: 'Mercado antiguo', cents: 1000, createdAt: 1, refunds: [
        { id: '12345678-1234-4234-8234-000000000002', date: '2026-12-01', cents: 200, payment: 'bank' },
      ] },
    { id: '12345678-1234-4234-8234-000000000003', kind: 'expense', category: 'food', date: '2026-11-26',
      concept: 'Mercado del día siguiente', cents: 300, createdAt: 1 },
    { id: '12345678-1234-4234-8234-000000000004', kind: 'income', category: 'salary', date: '2026-12-01',
      concept: 'Ingreso de diciembre', cents: 1500, createdAt: 1 },
  ]
  await backups(page)
  await page.getByLabel('Archivo de copia').setInputFiles({
    name: 'mi-dinero-anterior.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ app: 'mi-dinero', version: 4, currency: 'EUR', openingCents: 0, transactions })),
  })
  await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
  await balance(page, '-10,00€')
  const bankTotal = page.getByRole('region', { name: 'Saldos de la cuenta' }).locator('strong').last()
  await expect(bankTotal).toHaveText(/^-10,00\s*€$/)
  await navigate(page, 'Movimientos')
  await page.getByRole('button', { name: 'Elegir periodo' }).click()
  await page.getByRole('button', { name: 'Todos los meses', exact: true }).click()
  await expect(page.locator('.entry-row')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Editar Mercado antiguo' })).toBeVisible()

  await page.clock.fastForward(6 * 24 * 60 * 60 * 1000)
  await expect(page.locator('.entry-row')).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Editar Ingreso de diciembre' })).toBeVisible()
  await navigate(page, 'Resumen')
  await expect(page.getByRole('button', { name: 'Elegir periodo' })).toHaveAttribute('title', 'Diciembre 2026')
  await expect(bankTotal).toHaveText(/^4,00\s*€$/)
  await balance(page, '15,00€')
})

test('al abrir la app aparecen los pagos pendientes del día hasta completarlos', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-30T12:00:00+01:00'))
  await page.reload()
  const payments = [
    { title: 'Internet', at: Date.parse('2026-12-31T16:00:00+01:00'), paid: false, cents: 2950 },
    { title: 'Abono de transporte', at: Date.parse('2026-12-31T18:00:00+01:00'), paid: false, cents: 2000, category: 'transport' },
    { title: 'Seguro pagado', at: Date.parse('2026-12-31T18:15:00+01:00'), paid: true },
    { title: 'Vencido', at: Date.parse('2026-12-29T18:00:00+01:00'), paid: false },
    { title: 'Próximo mes', at: Date.parse('2027-01-01T09:00:00+01:00'), paid: false },
  ].map((payment, index) => ({ ...payment, id: '12345678-1234-4234-8234-00000000000' + index }))
  await backups(page)
  await page.locator('input[type="file"]').setInputFiles({
    name: 'pagos.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      app: 'mi-dinero', currency: 'EUR', version: 3, openingCents: 0, transactions: [], reminders: payments,
    })),
  })
  await page.getByRole('button', { name: 'Restaurar copia', exact: true }).click()
  const notice = page.getByRole('dialog', { name: 'Pagos pendientes de hoy' })
  await expect(page.getByText('Copia restaurada', { exact: true })).toBeVisible()
  await expect(notice).toHaveCount(0)

  await page.clock.setFixedTime(new Date('2026-12-31T07:00:00+01:00'))
  await page.reload()
  await expect(notice.getByRole('heading', { level: 3 })).toHaveText(['Internet', 'Abono de transporte'])
  const internet = notice.getByRole('region', { name: 'Internet', exact: true })
  const transport = notice.getByRole('region', { name: 'Abono de transporte', exact: true })
  await expect(internet).toContainText('29,50')
  await expect.poll(() => notice.evaluate(dialog => {
    const sheet = dialog.querySelector('.sheet')!.getBoundingClientRect()
    return Math.abs((sheet.top + sheet.bottom - innerHeight) / 2)
  })).toBeLessThan(3)
  expect(await notice.evaluate(dialog => getComputedStyle(dialog, '::backdrop').backgroundColor)).toBe('rgba(8, 12, 11, 0.65)')
  await page.clock.fastForward(10_000)
  await expect(notice).toBeVisible()
  await notice.evaluate(dialog => {
    dialog.querySelector('.sheet')!.addEventListener('animationstart', event => {
      if ((event as AnimationEvent).animationName === 'backdrop-out') document.documentElement.dataset.reminderFade = 'started'
    })
  })
  await notice.getByRole('heading', { name: 'Internet', exact: true }).click()
  await expect(notice).toHaveCount(0)
  await expect(page.locator('html')).toHaveAttribute('data-reminder-fade', 'started')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(notice).toBeVisible()
  await notice.click({ position: { x: 4, y: 4 } })
  await expect(notice).toHaveCount(0)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(notice).toBeVisible()

  await internet.getByRole('button', { name: 'Marcar como pagado' }).click()
  await expect(internet).toHaveCount(0)
  await expect(transport).toBeVisible()
  await balance(page, '0,00€')
  await transport.getByRole('button', { name: 'Registrar gasto' }).click()
  const editor = page.getByRole('dialog', { name: 'Registrar gasto' })
  await editor.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await expect(transport).toBeVisible()
  await transport.getByRole('button', { name: 'Registrar gasto' }).click()
  await expect(editor.getByLabel('Importe', { exact: true })).toHaveValue('20,00')
  await expect(editor.getByLabel('Fecha', { exact: true })).toHaveValue('2026-12-31')
  await editor.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(movementConfirmation(page).getByRole('status')).toHaveText('Recordatorio marcado como pagado')
  await dismissMovementConfirmation(page)
  await expect(notice).toHaveCount(0)
  await balance(page, '-20,00€')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Editar Abono de transporte' })).toBeVisible()
  await expect(notice).toHaveCount(0)
})

test('registrar un gasto desde Recordatorios rellena los datos y confirma el pago una sola vez', async ({ page, context }) => {
  await usePreviousCategoryList(page)
  const dialog = await openReminders(page)
  await dialog.getByRole('button', { name: 'Nuevo recordatorio' }).click()
  await dialog.getByLabel('Qué quieres pagar').fill('Spotify de noviembre')
  await dialog.getByLabel('Fecha y hora del aviso').fill('2026-12-01T09:30')
  await dialog.getByLabel('Importe previsto (opcional)').fill('12,34')
  await dialog.getByLabel('Categoría (opcional)').selectOption('spotify')
  await dialog.getByRole('button', { name: 'Guardar recordatorio' }).click()
  await expect(dialog.getByText('Recordatorio guardado.')).toBeVisible()

  await dialog.getByRole('button', { name: 'Registrar gasto' }).click()
  const editor = page.getByRole('dialog', { name: 'Registrar gasto' })
  await expect(editor.getByLabel('Importe', { exact: true })).toHaveValue('12,34')
  await expect(editor.getByLabel('Concepto')).toHaveValue('Spotify de noviembre')
  await expect(editor.getByLabel('Categoría')).toHaveValue('spotify')
  await expect(editor.getByLabel('Fecha', { exact: true })).toHaveValue('2026-11-25')
  await editor.getByRole('button', { name: 'Cerrar' }).click()
  const reminder = dialog.getByRole('button', { name: /Spotify de noviembre/ })
  await expect(reminder).toBeVisible()
  await expect(reminder).not.toContainText('Pagado')
  await balance(page, '0,00€')
  await reminder.click()
  await dialog.getByRole('button', { name: 'Registrar gasto' }).click()

  const otherPage = await context.newPage()
  try {
    await otherPage.clock.setFixedTime(new Date('2026-11-25T12:00:00+01:00'))
    await otherPage.goto('./')
    const otherDialog = await openReminders(otherPage)
    await otherDialog.getByRole('button', { name: /Spotify de noviembre/ }).click()
    await otherDialog.getByRole('button', { name: 'Registrar gasto' }).click()
    const otherEditor = otherPage.getByRole('dialog', { name: 'Registrar gasto' })

    await editor.getByLabel('Importe', { exact: true }).fill('13,00')
    await editor.getByLabel('Fecha', { exact: true }).fill('2026-11-24')
    await editor.getByRole('button', { name: 'Efectivo', exact: true }).click()
    await editor.getByRole('button', { name: 'Guardar gasto' }).click()
    await expect(movementConfirmation(page).getByRole('status')).toHaveText('Recordatorio marcado como pagado')
    await dismissMovementConfirmation(page)
    await balance(page, '-13,00€')

    await otherEditor.getByRole('button', { name: 'Guardar gasto' }).click()
    await expect(otherEditor.getByRole('alert')).toContainText('Los datos han cambiado en otra ventana.')
    await otherEditor.getByRole('button', { name: 'Cerrar' }).click()
    await expect(otherDialog.getByRole('button', { name: /Spotify de noviembre/ })).toContainText('Pagado')
  } finally {
    await otherPage.close()
  }

  await page.reload()
  const row = page.getByRole('button', { name: 'Editar Spotify de noviembre' })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('Efectivo')
  await expect(row).toContainText('13,00')
  await row.click()
  await expect(page.getByRole('dialog').getByLabel('Fecha', { exact: true })).toHaveValue('2026-11-24')
  await page.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click()
  await openReminders(page)
  await expect(reminder).toContainText('Pagado')
  await reminder.click()
  await expect(dialog.getByRole('button', { name: 'Registrar gasto' })).toHaveCount(0)
})

test('al registrar un movimiento, la tarjeta muestra su signo y sus totales y se cierra con transición', async ({ page }) => {
  await page.getByRole('button', { name: 'Mes anterior', exact: true }).click()
  const receipt = movementConfirmation(page)
  const amount = receipt.locator('.fitted-amount-value')
  const metric = (label: string) => receipt.getByText(label, { exact: true }).locator('..').locator('dd')
  async function register(kind: string, cents: string) {
    await page.getByRole('button', { name: 'Nuevo movimiento' }).click()
    const editor = page.getByRole('dialog', { name: 'Nuevo movimiento' })
    await editor.getByRole('button', { name: kind, exact: true }).click()
    await editor.getByLabel('Importe', { exact: true }).fill(cents)
    await editor.getByRole('button', { name: 'Guardar movimiento' }).click()
    await expect(receipt).toBeVisible()
    await expect(editor).toHaveCount(0)
  }

  await register('Gasto', '12,50')
  await expect(receipt.getByRole('heading')).toHaveText('Gasto registrado')
  await expect(receipt.locator('.movement-confirmation-card')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(receipt.getByRole('button', { name: 'Cerrar confirmación' })).toBeFocused()
  await expect(amount).toHaveText(/^-12,50\s*€$/)
  await expect(metric('Gastos del mes')).toHaveText(/12,50/)
  await expect(metric('Balance del mes')).toHaveText(/-12,50/)
  const fastExit = await receipt.evaluate(dialog => {
    ;(dialog as HTMLDialogElement).click()
    return dialog.getAnimations().some(animation => animation.effect?.getTiming().duration === 140)
  })
  expect(fastExit).toBe(true)
  await expect(receipt).toHaveCount(0)

  await register('Ingreso', '100')
  await expect(receipt.getByRole('heading')).toHaveText('Ingreso registrado')
  await expect(amount).toHaveText(/^\+100,00\s*€$/)
  await expect(metric('Ingresos del mes')).toHaveText(/100,00/)
  await expect(metric('Balance del mes')).toHaveText(/87,50/)
  await page.clock.fastForward(2500)
  await expect(receipt).toHaveCount(0)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await register('Retirada', '20')
  await expect(receipt.getByRole('heading')).toHaveText('Retirada registrada')
  await expect(amount).toHaveText(/^-20,00\s*€$/)
  await expect(metric('Retiradas del mes')).toHaveText(/20,00/)
  await expect(metric('Balance del mes')).toHaveText(/87,50/)
  await dismissMovementConfirmation(page)
})
