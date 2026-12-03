import test from 'node:test'
import assert from 'node:assert/strict'
import { changeUsageEnabled, defaultUsageState, recordFirstMovement, recordOpening } from '../src/usageState.ts'

test('el contador empieza activo y cuenta una apertura diaria y un primer regreso', () => {
  const first = recordOpening(defaultUsageState, '2026-12-03')
  assert.deepEqual(first.pending, ['open'])
  assert.equal(recordOpening(first, '2026-12-03'), first)
  const next = recordOpening(first, '2026-12-04')
  assert.deepEqual(next.pending, ['open', 'open', 'return'])
  assert.deepEqual(recordOpening(next, '2026-12-05').pending, ['open', 'open', 'return', 'open'])
})

test('apagar el contador descarta los eventos pendientes y conserva los ya contabilizados localmente', () => {
  const first = recordFirstMovement(recordOpening(defaultUsageState, '2026-12-03'))
  assert.deepEqual(first.pending, ['open', 'first_movement'])
  assert.equal(recordFirstMovement(first), first)
  const disabled = changeUsageEnabled(first, false)
  assert.deepEqual(disabled.pending, [])
  assert.equal(recordOpening(disabled, '2026-12-04'), disabled)
  assert.equal(recordFirstMovement(disabled), disabled)
  const reenabled = changeUsageEnabled(disabled, true)
  assert.equal(recordFirstMovement(reenabled), reenabled)
  assert.deepEqual(recordOpening(reenabled, '2026-12-04').pending, ['open', 'return'])
})
