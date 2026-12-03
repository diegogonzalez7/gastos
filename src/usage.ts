import { calendarDay } from './ledger'
import { updateUsage } from './storage'
import { recordFirstMovement, recordOpening, type UsageEvent } from './usageState'

const endpoint = (() => {
  try {
    const url = new URL(import.meta.env.VITE_USAGE_ENDPOINT ?? '')
    if (url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) return url.href
  } catch { /* A build without an endpoint sends no events. */ }
  return null
})()

export const usageConfigured = endpoint !== null

export async function sendPendingUsage() {
  if (!endpoint) return
  try {
    while (navigator.onLine) {
      let event: UsageEvent | undefined
      await updateUsage(state => {
        if (!state.enabled || !state.pending.length) return state
        event = state.pending[0]
        return { ...state, pending: state.pending.slice(1) }
      })
      if (!event) return
      // An interrupted response may have reached the counter. Avoid re-sending a claimed event.
      const response = await fetch(endpoint, { method: 'POST', body: event, credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true })
      if (!response.ok) return
    }
  } catch { /* Keep analytics failures out of the ledger. */ }
}

export async function trackUsage(event: 'open' | 'first_movement') {
  if (!usageConfigured) return
  try {
    await updateUsage(event === 'open' ? state => recordOpening(state, calendarDay()) : recordFirstMovement)
    await sendPendingUsage()
  } catch { /* Keep analytics failures out of the ledger. */ }
}
