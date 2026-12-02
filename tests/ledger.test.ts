import test from 'node:test'
import assert from 'node:assert/strict'
import {
  accountBalances, calendarDay, categoryCatalog, compareEntries, defaultCategories, legacyCategories, mergeCategoryConfigs, latestFirst, parseOpening, makeBackup, monthly, parseAmount, readBackup,
  searchText, shiftMonth, summarize, validDay, type CategoryConfig, type Entry, type PaymentSource, type Refund,
} from '../src/ledger.ts'

const expense: Entry = {
  id: '11111111-1111-4111-8111-111111111111', kind: 'expense', cents: 1205, category: 'food',
  date: '2024-02-29', concept: 'Mercado', createdAt: 1,
}
const income: Entry = {
  ...expense, id: '22222222-2222-4222-8222-222222222222', kind: 'income',
  cents: 20000, category: 'salary', concept: 'Nómina', createdAt: 2,
}

test('el importe se convierte a céntimos incluso con coma decimal', () => {
  for (const [raw, expected] of Object.entries({
    '0,10': 10, '12.05': 1205, '1.234,56': 123456, '9': 900, ',5': 50, ' 2,1 ': 210, '999999999,99': 99999999999,
  })) assert.equal(parseAmount(raw), expected)
  for (const raw of ['', '0', '-1', '1.005', 'NaN', '1e3', '€2', '1000000000', '99,999']) assert.equal(parseAmount(raw), null)
})

test('las fechas locales respetan años bisiestos y cambios de mes', () => {
  for (const day of ['2000-02-29', '2024-02-29', '0001-01-01', '9999-12-31']) assert.ok(validDay(day))
  for (const day of ['2025-02-29', '1900-02-29', '2024-02-30', '0000-02-01', '2024-13-01', '2024-3-1']) assert.ok(!validDay(day))
  assert.equal(calendarDay(new Date(2024, 1, 29, 23, 59)), '2024-02-29')
  assert.equal(shiftMonth('2024-01', -1), '2023-12')
  assert.equal(shiftMonth('2024-12', 1), '2025-01')
  assert.equal(shiftMonth('0001-01', -1), '0001-01')
  assert.equal(shiftMonth('9999-12', 1), '9999-12')
})

test('el resumen solo agrega el mes y ordena las categorías por gasto', () => {
  const bus = { ...expense, category: 'transport' as const, cents: 500 }
  const entries = monthly([expense, income, bus, { ...expense, date: '2024-03-01' }], '2024-02')
  const { income: total, expense: spent, balance, breakdown } = summarize(entries)
  assert.deepEqual([total, spent, balance], [20000, 1705, 18295])
  assert.deepEqual(breakdown.map(x => [x.category, x.cents]), [['food', 1205], ['transport', 500]])
  assert.equal(breakdown[0].share, 1205 / 1705)
  assert.deepEqual(summarize([]), { income: 0, expense: 0, balance: 0, breakdown: [] })
  assert.equal(summarize([expense]).balance, -1205)
  assert.equal(latestFirst([expense, income])[0].id, income.id)
  assert.equal(searchText('  NÓMINA  '), 'nomina')
})

test('la copia versionada admite todos los movimientos y también una cartera vacía', () => {
  const withdrawal: Entry = { ...income, id: '33333333-3333-4333-8333-333333333333', kind: 'withdrawal', category: 'withdrawal' }
  for (const entries of [[], [income, { ...expense, payment: 'cash' as const, fromFavorite: true as const }, withdrawal]]) {
    const ledger = { entries, openingCents: -1234 }
    assert.deepEqual(readBackup(JSON.stringify(makeBackup(ledger))), ledger)
  }
})

test('las preferencias de una copia son opcionales y se validan como parte del archivo', () => {
  const ledger = { entries: [], openingCents: 0 }
  const favorites = [{ id: expense.id, concept: 'Café', category: 'machine' as const, cents: 42 }]
  const settings = { historyStart: '2024-02', design: 'midnight' as const, theme: 'dark' as const }
  assert.deepEqual(readBackup(JSON.stringify(makeBackup(ledger))), ledger)
  const copy = makeBackup(ledger, { favorites, settings })
  assert.deepEqual(readBackup(JSON.stringify(copy)), { ...ledger, favorites, settings })
  for (const patch of [{ favorites: [...favorites, ...favorites] }, { settings: { ...settings, historyStart: '2024-13' } }]) {
    assert.throws(() => readBackup(JSON.stringify({ ...copy, ...patch })))
  }
})

test('una copia dañada, incompatible o duplicada se rechaza entera', () => {
  for (const patch of [
    { cents: 0 }, { cents: 1.5 }, { cents: 1e15 }, { concept: 9 }, { kind: 'something' },
    { category: 'salary' }, { category: '__proto__' }, { date: '2024-02-31' }, { id: 'x' }, { createdAt: -1 }, { payment: 'card' },
  ]) assert.throws(() => readBackup(JSON.stringify({ ...makeBackup({ entries: [], openingCents: 0 }), transactions: [income, { ...expense, ...patch }] })))
  for (const text of ['{', 'null', '{}', JSON.stringify(makeBackup({ entries: [expense, expense], openingCents: 0 })),
    JSON.stringify({ ...makeBackup({ entries: [], openingCents: 0 }), version: 6 }), JSON.stringify({ ...makeBackup({ entries: [], openingCents: 0 }), currency: 'USD' })]) {
    assert.throws(() => readBackup(text))
  }
})

test('un reembolso corrige el gasto original y afecta al banco por su propia fecha y forma de cobro', () => {
  const refund: Refund = { id: '44444444-4444-4444-8444-444444444444', cents: 2000, date: '2024-03-01', payment: 'bank' }
  const cases: [PaymentSource, PaymentSource, number, number][] = [
    ['bank', 'bank', 6000, 8000], ['cash', 'bank', 10000, 12000], ['bank', 'cash', 6000, 6000],
  ]
  for (const [paid, received, february, march] of cases) {
    const entry: Entry = { ...expense, cents: 4000, payment: paid, refunds: [{ ...refund, payment: received }] }
    const ledger = { entries: [entry], openingCents: 10000 }
    assert.deepEqual(summarize(monthly(ledger.entries, '2024-02')), {
      income: 0, expense: 2000, balance: -2000, breakdown: [{ category: 'food', cents: 2000, share: 1 }],
    })
    assert.equal(summarize(monthly(ledger.entries, '2024-03')).income, 0)
    assert.deepEqual(accountBalances(ledger, '2024-02'), { closing: february, total: march })
    assert.equal(accountBalances(ledger, '2024-03').closing, march)
    assert.deepEqual(readBackup(JSON.stringify(makeBackup(ledger))), ledger)
    assert.deepEqual(compareEntries([{ ...entry, refunds: [] }], [entry]), { added: 0, changed: 1, removed: 0 })
  }

  const paid = { ...expense, cents: 4000, refunds: [refund, { ...refund, id: '55555555-5555-4555-8555-555555555555' }] }
  assert.deepEqual(summarize([paid]), { income: 0, expense: 0, balance: 0, breakdown: [] })
  for (const refunds of [[refund, refund], [{ ...refund, cents: 4001 }], [{ ...refund, payment: 'card' }]]) {
    const file = { ...makeBackup({ entries: [paid], openingCents: 0 }), transactions: [{ ...paid, refunds }] }
    assert.throws(() => readBackup(JSON.stringify(file)))
  }
})

test('el efectivo cuenta como gasto y la retirada solo reduce el saldo bancario', () => {
  const coffee: Entry = { ...expense, id: 'coffee', category: 'machine', cents: 42 }
  const withdrawal: Entry = { ...expense, id: 'withdrawal', kind: 'withdrawal', category: 'withdrawal', cents: 3000 }
  const cashMeal: Entry = { ...expense, id: 'lunch', category: 'meal', cents: 500, payment: 'cash' }
  const entries = [expense, income, coffee, withdrawal, cashMeal]
  const totals = summarize(entries)
  assert.deepEqual([totals.income, totals.expense, totals.balance], [20000, 1747, 18253])
  assert.deepEqual(accountBalances({ entries, openingCents: 10000 }, '2024-02'), { closing: 25795, total: 25795 })
  assert.deepEqual(compareEntries([expense, coffee], [{ ...expense, payment: 'cash' }, { ...coffee, payment: 'cash' }]),
    { added: 0, changed: 1, removed: 0 })
})

test('el saldo inicial se arrastra una vez, incluso en meses sin movimientos', () => {
  const ledger = { openingCents: 10000, entries: [
    { ...expense, date: '2024-09-10' }, { ...income, date: '2024-11-02' },
  ] }
  assert.deepEqual(accountBalances(ledger, '2024-08'), { closing: 10000, total: 28795 })
  assert.deepEqual(accountBalances(ledger, '2024-10'), { closing: 8795, total: 28795 })
  assert.deepEqual(accountBalances(ledger, '2024-11'), { closing: 28795, total: 28795 })
  assert.equal(parseOpening('-123,50'), -12350)
  assert.equal(parseOpening('0'), 0)
  assert.equal(parseOpening(''), null)
  assert.equal(parseOpening('-1,234'), null)
})

test('el ingreso en efectivo suma al mes y se conserva en copias sin aumentar el saldo bancario', () => {
  const cash: Entry = { ...income, id: '66666666-6666-4666-8666-666666666666', category: 'gift', cents: 2000, payment: 'cash' }
  const ledger = { entries: [income, cash], openingCents: 10000 }
  assert.deepEqual(accountBalances(ledger, '2024-02'), { closing: 30000, total: 30000 })
  assert.equal(summarize(ledger.entries).income, 22000)
  const copy = makeBackup(ledger)
  assert.equal(copy.version, 5)
  assert.deepEqual(readBackup(JSON.stringify(copy)), ledger)
  assert.throws(() => readBackup(JSON.stringify({ ...copy, version: 4 })))
  assert.equal(makeBackup({ ...ledger, entries: [{ ...income, payment: 'bank' }] }).version, 3)
  assert.deepEqual(compareEntries([{ ...cash, payment: 'bank' }], [cash]), { added: 0, changed: 1, removed: 0 })
})

test('se restauran las copias anteriores y los conceptos vacíos', () => {
  const entries = [{ ...expense, concept: '' }]
  const old = { app: 'mi-dinero', currency: 'EUR', version: 1, transactions: entries }
  assert.deepEqual(readBackup(JSON.stringify(old)), { entries, openingCents: 0 })
  for (const openingCents of [undefined, null, '20', 0.5, 1e12]) {
    assert.throws(() => readBackup(JSON.stringify({ ...old, version: 2, openingCents })))
  }
})


test('las copias llevan las categorías personalizadas y validan sus referencias', () => {
  const id = 'custom-33333333-3333-4333-8333-333333333333'
  const categoryConfig: CategoryConfig = {
    legacy: false,
    changes: [{ id, name: 'Material', hidden: true, kind: 'expense' }],
  }
  const favorite = { id: income.id, category: id, concept: '', cents: 100 }
  const copy = makeBackup({ entries: [{ ...expense, category: id }], openingCents: 0 }, { categoryConfig, favorites: [favorite] })
  assert.equal(copy.version, 6)
  const restored = readBackup(JSON.stringify(copy))
  assert.deepEqual(restored.categoryConfig, categoryConfig)
  assert.deepEqual(restored.favorites, [favorite])
  assert.equal(restored.entries[0].category, id)
  const catalog = categoryCatalog(restored.categoryConfig!)
  assert.equal(catalog.categories[id].name, 'Material')
  assert.ok(catalog.ids.includes(id))
  assert.ok(!catalog.visibleIds.includes(id))
  assert.throws(() => readBackup(JSON.stringify({ ...copy, categoryConfig: defaultCategories })), /movimiento/)
  assert.throws(() => readBackup(JSON.stringify({
    ...copy, categoryConfig: { legacy: false, changes: [{ ...categoryConfig.changes[0], kind: 'income' }] },
  })), /movimiento/)
  assert.throws(() => readBackup(JSON.stringify({
    ...copy, categoryConfig: { legacy: false, changes: [...categoryConfig.changes, ...categoryConfig.changes] },
  })), /categoría/)
  assert.ok(!categoryCatalog(defaultCategories).visibleIds.includes('machine'))
  assert.ok(categoryCatalog(legacyCategories).visibleIds.includes('machine'))
  assert.ok(mergeCategoryConfigs(defaultCategories, undefined, ['machine']).legacy)
})

test('el orden de categorías viaja en las copias y Otro queda al final de su grupo', () => {
  const config = { ...defaultCategories, order: ['transport', 'food', 'gift', 'salary'] }
  const copy = makeBackup({ entries: [], openingCents: 0 }, { categoryConfig: config })
  const restored = readBackup(JSON.stringify(copy)).categoryConfig
  assert.deepEqual(restored, config)
  const catalog = categoryCatalog(mergeCategoryConfigs(legacyCategories, restored, []))
  const expenses = catalog.visibleIds.filter(id => catalog.categories[id].kind === 'expense')
  const income = catalog.visibleIds.filter(id => catalog.categories[id].kind === 'income')
  assert.deepEqual(expenses.slice(0, 2), ['transport', 'food'])
  assert.ok(expenses.includes('machine'))
  assert.equal(expenses.at(-1), 'otherExpense')
  assert.deepEqual(income.slice(0, 2), ['gift', 'salary'])
  assert.equal(income.at(-1), 'otherIncome')
  assert.deepEqual(mergeCategoryConfigs(config, undefined, []).order, config.order)
  for (const order of [['food', 'food'], ['otherExpense'], ['unknown']]) {
    assert.throws(() => readBackup(JSON.stringify({ ...copy, categoryConfig: { ...config, order } })), /orden/)
  }
})

test('una categoría eliminada conserva la definición necesaria para leer sus movimientos', () => {
  const id = 'custom-33333333-3333-4333-8333-333333333333'
  const config: CategoryConfig = { ...defaultCategories, changes: [
    { id, name: 'Material', kind: 'expense', hidden: true, deleted: true },
    { id: 'food', name: 'Alimentación', hidden: true, deleted: true },
  ] }
  const copy = makeBackup({ entries: [{ ...expense, category: id }], openingCents: 0 }, { categoryConfig: config })
  const restored = readBackup(JSON.stringify(copy))
  const merged = mergeCategoryConfigs({ ...legacyCategories, order: ['food', 'transport'] }, restored.categoryConfig, [id])
  assert.deepEqual(merged.order, ['transport'])
  const catalog = categoryCatalog(merged)
  assert.equal(catalog.categories[id].name, 'Material')
  assert.equal(restored.entries[0].category, id)
  assert.ok(!catalog.ids.includes(id))
  assert.ok(!catalog.ids.includes('food'))
  assert.ok(catalog.visibleIds.includes('otherExpense'))
})
