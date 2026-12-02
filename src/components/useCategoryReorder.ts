import { useEffect, useEffectEvent, useRef, useState } from 'react'

type Preview = { id: string, target: string, side: 'before' | 'after' }
type Gesture = {
  source: 'pointer' | 'touch'
  pointer: number
  row: HTMLButtonElement
  list: HTMLElement
  x: number
  y: number
  timer: number
  active: boolean
  preview: Preview | null
}

export function useCategoryReorder(disabled: boolean, onDrop: (id: string, target: string) => void) {
  const listRef = useRef<HTMLDivElement>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const drop = useEffectEvent(onDrop)

  useEffect(() => {
    const root = listRef.current
    if (!root || disabled) return
    const sheet = root.closest<HTMLElement>('.sheet')!
    let gesture: Gesture | null = null
    let suppressClick = false
    let frame = 0

    function stop(commit = false) {
      if (!gesture) return
      const { active, preview: position } = gesture
      window.clearTimeout(gesture.timer)
      cancelAnimationFrame(frame)
      gesture = null
      setPreview(null)
      suppressClick = active
      if (commit && position && position.id !== position.target) drop(position.id, position.target)
    }

    function locate(drag: Gesture, y: number) {
      const rows = [...drag.list.querySelectorAll<HTMLButtonElement>('[data-reorder-id]')]
      const target = rows.find(row => y <= row.getBoundingClientRect().bottom) ?? rows.at(-1)!
      const next: Preview = {
        id: drag.row.dataset.reorderId!,
        target: target.dataset.reorderId!,
        side: rows.indexOf(target) > rows.indexOf(drag.row) ? 'after' : 'before',
      }
      if (drag.preview?.target !== next.target) {
        drag.preview = next
        setPreview(next)
      }
    }

    function autoScroll() {
      if (!gesture?.active) return
      const bounds = sheet.getBoundingClientRect()
      const distance = Math.min(gesture.y - bounds.top, bounds.bottom - gesture.y)
      const direction = gesture.y < (bounds.top + bounds.bottom) / 2 ? -1 : 1
      if (distance < 48) {
        sheet.scrollTop += direction * Math.min(16, Math.ceil((48 - distance) / 5))
        locate(gesture, gesture.y)
        frame = requestAnimationFrame(autoScroll)
      }
    }

    function start(event: Event, source: Gesture['source'], pointer: number, x: number, y: number) {
      suppressClick = false
      if (gesture) return
      const row = event.target instanceof Element && event.target.closest<HTMLButtonElement>('[data-reorder-id]')
      const list = row && row.closest<HTMLElement>('.settings-navigation')
      if (!row || row.disabled || !list) return
      const drag: Gesture = { source, pointer, row, list, x, y, active: false, timer: 0, preview: null }
      gesture = drag
      drag.timer = window.setTimeout(() => {
        drag.active = true
        locate(drag, drag.y)
      }, 350)
    }

    function move(event: Event, x: number, y: number) {
      if (!gesture) return
      if (!gesture.active) {
        if (Math.hypot(x - gesture.x, y - gesture.y) > 9) stop()
        return
      }
      if (event.cancelable) event.preventDefault()
      gesture.y = y
      locate(gesture, y)
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(autoScroll)
    }

    const pointerDown = (ev: PointerEvent) => { if (ev.pointerType !== 'touch' && ev.button === 0) start(ev, 'pointer', ev.pointerId, ev.clientX, ev.clientY) }
    const pointerMove = (ev: PointerEvent) => { if (gesture?.source === 'pointer' && gesture.pointer === ev.pointerId) move(ev, ev.clientX, ev.clientY) }
    const pointerUp = (ev: PointerEvent) => { if (gesture?.source === 'pointer' && gesture.pointer === ev.pointerId) stop(ev.type === 'pointerup') }
    const touchStart = (ev: TouchEvent) => {
      if (ev.touches.length !== 1) { stop(); return }
      const touch = ev.changedTouches[0]
      start(ev, 'touch', touch.identifier, touch.clientX, touch.clientY)
    }
    const touchMove = (ev: TouchEvent) => {
      if (gesture?.source !== 'touch') return
      const touch = Array.from(ev.changedTouches).find(item => item.identifier === gesture?.pointer)
      if (touch) move(ev, touch.clientX, touch.clientY)
    }
    const touchEnd = (ev: TouchEvent) => {
      if (gesture?.source !== 'touch' || !Array.from(ev.changedTouches).some(item => item.identifier === gesture?.pointer)) return
      if (gesture.active && ev.cancelable) ev.preventDefault()
      stop(ev.type === 'touchend')
    }
    const suppress = (ev: MouseEvent) => {
      if (suppressClick && ev.detail) {
        ev.preventDefault()
        ev.stopPropagation()
        suppressClick = false
      }
    }
    const contextMenu = (ev: MouseEvent) => { if (gesture) ev.preventDefault() }
    const scroll = () => { if (!gesture?.active) stop() }
    const cancel = () => stop()

    root.addEventListener('pointerdown', pointerDown)
    root.addEventListener('touchstart', touchStart, { passive: true })
    root.addEventListener('click', suppress, true)
    root.addEventListener('contextmenu', contextMenu)
    sheet.addEventListener('scroll', scroll)
    window.addEventListener('pointermove', pointerMove)
    window.addEventListener('pointerup', pointerUp)
    window.addEventListener('pointercancel', pointerUp)
    window.addEventListener('touchmove', touchMove, { passive: false })
    window.addEventListener('touchend', touchEnd, { passive: false })
    window.addEventListener('touchcancel', touchEnd)
    window.addEventListener('blur', cancel)
    return () => {
      stop()
      root.removeEventListener('pointerdown', pointerDown)
      root.removeEventListener('touchstart', touchStart)
      root.removeEventListener('click', suppress, true)
      root.removeEventListener('contextmenu', contextMenu)
      sheet.removeEventListener('scroll', scroll)
      window.removeEventListener('pointermove', pointerMove)
      window.removeEventListener('pointerup', pointerUp)
      window.removeEventListener('pointercancel', pointerUp)
      window.removeEventListener('touchmove', touchMove)
      window.removeEventListener('touchend', touchEnd)
      window.removeEventListener('touchcancel', touchEnd)
      window.removeEventListener('blur', cancel)
    }
  }, [disabled])

  return { listRef, preview }
}
