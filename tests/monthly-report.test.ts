import test from 'node:test'
import assert from 'node:assert/strict'
import { annualReport, monthlyReport } from '../src/monthlyReport.ts'
import { monthlyAlertCalendar, nextMonthlyAlert } from '../src/reminders.ts'
import type { Entry } from '../src/ledger.ts'

const expense: Entry = {
  id: 'expense', kind: 'expense', category: 'food', concept: 'Mercado', date: '2026-11-01', cents: 9000, createdAt: 0,
}
const entries: Entry[] = [
  expense,
  { ...expense, id: 'coffee', category: 'machine', cents: 90 },
  { ...expense, id: 'market2', category: 'supermarket', date: '2026-11-03', cents: 1500 },
  { ...expense, id: 'salary', kind: 'income', category: 'salary', cents: 100000 },
  { ...expense, id: 'last', date: '2026-10-20', cents: 20000 },
  { ...expense, id: 'future', date: '2026-12-01', cents: 40000 },
]

test('el cierre anual abarca el historial visible y conserva los saldos bancarios del periodo', () => {
  const report = annualReport([
    { ...expense, date: '2026-07-01' },
    { ...expense, date: '2026-09-10', cents: 5000, refunds: [{ id: 'refund', date: '2026-10-01', cents: 1000, payment: 'bank' }] },
    { ...expense, date: '2026-10-11', category: 'machine', cents: 90 },
    { ...expense, date: '2026-12-01', kind: 'income', category: 'salary', cents: 20000 },
    { ...expense, date: '2027-01-03' },
  ], 100000, '2026', '2026-09')
  assert.equal(report.days, 122)
  assert.equal(report.totals.income, 20000)
  assert.equal(report.totals.expense, 4090)
  assert.equal(report.totals.balance, 15910)
  assert.equal(report.movementCount, 4)
  assert.equal(report.opening, 91000)
  assert.equal(report.closing, 107000)
  assert.deepEqual(report.rankedMonths, [{ month: '2026-09', expense: 4000 }, { month: '2026-10', expense: 90 }])
  assert.equal(report.previous, null)
})

test('el cierre anual compara dos años cuando el historial cubre ambos completos', () => {
  const yearlyEntries = [{ ...expense, date: '2023-07-12' }, { ...expense, date: '2024-02-29', cents: 3000 }]
  const report = annualReport(yearlyEntries, 0, '2024', '2023-01')
  assert.equal(report.days, 366)
  assert.deepEqual(report.previous, { year: '2023', expense: 9000 })
  assert.equal(annualReport(yearlyEntries, 0, '2024', '2023-02').previous, null)
})

test('el cierre usa solo su mes, reúne categorías antiguas y arrastra el saldo correcto', () => {
  const report = monthlyReport(entries, 350000, '2026-11', '2026-09')
  assert.equal(report.totals.balance, 89410)
  assert.deepEqual(report.totals.breakdown.map(item => [item.category, item.cents]), [['food', 10500], ['machine', 90]])
  assert.equal(report.largestExpense, expense)
  assert.equal(report.expenseCount, 3)
  assert.equal(report.spendingDays, 2)
  assert.deepEqual(report.previous, { month: '2026-10', expense: 20000 })
  assert.equal(report.opening, 330000)
  assert.equal(report.closing, 419500)
})

test('un mes vacío no inventa gastos y mantiene su saldo acumulado', () => {
  const report = monthlyReport(entries, 350000, '2027-01', '2026-09')
  assert.equal(report.movementCount, 0)
  assert.equal(report.totals.expense, 0)
  assert.equal(report.largestExpense, null)
  assert.equal(report.closing, 379500)
})

test('la tasa de ahorro usa el balance del mes y requiere ingresos', () => {
  assert.equal(monthlyReport(entries, 350000, '2026-11', '2026-09').savingsRate, .8941)
  assert.equal(monthlyReport(entries, 350000, '2026-10', '2026-09').savingsRate, null)
  assert.equal(monthlyReport(entries, 350000, '2027-01', '2026-09').savingsRate, null)
  const salary = { ...entries[3], cents: 6000 }
  assert.equal(monthlyReport([expense, salary], 0, '2026-11', '2026-09').savingsRate, -.5)
  assert.equal(monthlyReport([expense, { ...salary, cents: expense.cents }], 0, '2026-11', '2026-09').savingsRate, 0)
})

test('septiembre abre el historial visible y una comparación puede partir de cero', () => {
  const august = { ...expense, date: '2026-08-31' }
  const september = monthlyReport([august], 0, '2026-09', '2026-09')
  assert.equal(september.previous, null)
  assert.equal(september.opening, -9000)
  assert.equal(september.closing, -9000)
  const october = monthlyReport(entries, 0, '2026-10', '2026-09')
  assert.deepEqual(october.previous, { month: '2026-09', expense: 0 })
  const april = { ...expense, date: '2020-04-01' }
  assert.deepEqual(monthlyReport([april], 0, '2020-05', '2020-04').previous, { month: '2020-04', expense: 9000 })
})

test('el aviso de calendario se repite el día 1 a las 09:00 también al cambiar de año', () => {
  const now = new Date(2026, 11, 31, 23, 59)
  assert.deepEqual(nextMonthlyAlert(now), new Date(2027, 0, 1, 9))
  const calendar = monthlyAlertCalendar(now)
  assert.match(calendar, /DTSTART:20270101T090000\r\n/)
  assert.match(calendar, /RRULE:FREQ=MONTHLY;BYMONTHDAY=1\r\n/)
  assert.match(calendar, /BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:PT0M/)
})
