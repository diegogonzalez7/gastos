export type UsageEvent = 'open' | 'first_movement' | 'return'
export type UsageState = {
  enabled: boolean
  lastOpenDay?: string
  hasMovement: boolean
  hasReturned: boolean
  pending: UsageEvent[]
}

export const defaultUsageState: UsageState = { enabled: true, hasMovement: false, hasReturned: false, pending: [] }

export function recordOpening(state: UsageState, day: string): UsageState {
  if (!state.enabled || (state.lastOpenDay && day <= state.lastOpenDay)) return state
  const returning = !!state.lastOpenDay && !state.hasReturned
  return {
    ...state, lastOpenDay: day, hasReturned: state.hasReturned || returning,
    pending: [...state.pending, 'open', ...(returning ? ['return' as const] : [])],
  }
}

export function recordFirstMovement(state: UsageState): UsageState {
  if (!state.enabled || state.hasMovement) return state
  return { ...state, hasMovement: true, pending: [...state.pending, 'first_movement'] }
}

export function changeUsageEnabled(state: UsageState, enabled: boolean): UsageState {
  if (state.enabled === enabled) return state
  return { ...state, enabled, pending: [] }
}
