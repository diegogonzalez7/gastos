import { accountBalances, monthly, netExpense, shiftMonth, summarize, type Entry } from './ledger.ts'

function periodReport(entries: Entry[], openingCents: number, movements: Entry[], firstMonth: string, lastMonth: string) {
  const totals = summarize(movements)
  const expenses = movements.filter(entry => entry.kind === 'expense')
  const largestExpense = expenses.reduce<Entry | null>((largest, expense) =>
    netExpense(expense) > (largest ? netExpense(largest) : 0) ? expense : largest, null)
  const refundsCount = entries.reduce((count, entry) => count + (entry.refunds?.filter(refund => {
    const month = refund.date.slice(0, 7)
    return month >= firstMonth && month <= lastMonth
  }).length ?? 0), 0)
  const { closing } = accountBalances({ entries, openingCents }, lastMonth)
  const before = shiftMonth(firstMonth, -1)
  const opening = before < firstMonth ? accountBalances({ entries, openingCents }, before).closing : openingCents
  return {
    totals, opening, closing, largestExpense,
    savingsRate: totals.income > 0 ? totals.balance / totals.income : null,
    movementCount: movements.length + refundsCount,
    expenseCount: expenses.length,
    spendingDays: new Set(expenses.map(entry => entry.date)).size,
  }
}

export function monthlyReport(entries: Entry[], openingCents: number, month: string, firstHistoryMonth: string) {
  const movements = monthly(entries, month)
  const report = periodReport(entries, openingCents, movements, month, month)
  const previousMonth = shiftMonth(month, -1)
  const previousEntries = previousMonth >= firstHistoryMonth && previousMonth < month ? monthly(entries, previousMonth) : null
  return {
    ...report, month,
    previous: previousEntries && (report.movementCount || previousEntries.length) ? { month: previousMonth, expense: summarize(previousEntries).expense } : null,
  }
}

export function annualReport(entries: Entry[], openingCents: number, year: string, firstHistoryMonth: string) {
  const january = year + '-01'
  const firstMonth = firstHistoryMonth > january ? firstHistoryMonth : january
  const lastMonth = year + '-12'
  const movements = entries.filter(entry => entry.date >= firstMonth + '-01' && entry.date <= lastMonth + '-31')
  const report = periodReport(entries, openingCents, movements, firstMonth, lastMonth)
  const expensesByMonth = new Map<string, number>()
  for (const entry of movements) {
    if (entry.kind !== 'expense') continue
    const net = netExpense(entry)
    const month = entry.date.slice(0, 7)
    if (net > 0) expensesByMonth.set(month, (expensesByMonth.get(month) ?? 0) + net)
  }
  const rankedMonths = [...expensesByMonth].map(([month, expense]) => ({ month, expense }))
    .sort((a, b) => b.expense - a.expense || a.month.localeCompare(b.month))
  const previousYear = shiftMonth(january, -12).slice(0, 4)
  const previous = previousYear !== year && previousYear + '-01' >= firstHistoryMonth
    ? { year: previousYear, expense: summarize(entries.filter(entry => entry.date.startsWith(previousYear + '-'))).expense } : null
  const days = (Date.parse(year + '-12-31T00:00:00Z') - Date.parse(firstMonth + '-01T00:00:00Z')) / 86_400_000 + 1
  return { ...report, year, firstMonth, days, rankedMonths, previous }
}

export type MonthlyReport = ReturnType<typeof monthlyReport>
export type AnnualReport = ReturnType<typeof annualReport>
