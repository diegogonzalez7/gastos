import { useEffect, useEffectEvent, useRef } from 'react'

type LiftedRow = {
  overlay: HTMLDivElement
  bounds: DOMRect
  rows: { element: HTMLButtonElement, top: number, bottom: number }[]
  origin: number
  destination: number
  offsetX: number
  offsetY: number
}
type Gesture = {
  source: 'pointer' | 'touch'
  pointer: number
  row: HTMLButtonElement
  list: HTMLElement
  x: number
  y: number
  timer: number
  lifted?: LiftedRow
}

export function useCategoryReorder(disabled: boolean, onDrop: (id: string, target: string) => Promise<void>) {
  const listRef = useRef<HTMLDivElement>(null)
  const drop = useEffectEvent(onDrop)

  useEffect(() => {
    const root = listRef.current
    if (!root || disabled) return
    const sheet = root.closest<HTMLElement>('.sheet')!
    const dialog = sheet.parentElement!
    let gesture: Gesture | null = null
    let suppressClick = false
    let frame = 0
    let settling: Animation | undefined
    let completing = false

    function lift(drag: Gesture) {
      const bounds = drag.row.getBoundingClientRect()
      const listTop = drag.list.getBoundingClientRect().top
      const rows = [...drag.list.querySelectorAll<HTMLButtonElement>('[data-reorder-id]')].map(element => {
        const rect = element.getBoundingClientRect()
        return { element, top: rect.top - listTop, bottom: rect.bottom - listTop }
      })
      const origin = rows.findIndex(item => item.element === drag.row)
      const overlay = document.createElement('div')
      overlay.className = 'settings-navigation category-drag-overlay'
      overlay.inert = true
      overlay.setAttribute('aria-hidden', 'true')
      const rowCopy = drag.row.cloneNode(true) as HTMLButtonElement
      rowCopy.removeAttribute('data-reorder-id')
      overlay.append(rowCopy)
      Object.assign(overlay.style, { left: bounds.left + 'px', top: bounds.top + 'px', width: bounds.width + 'px' })
      dialog.append(overlay)
      drag.list.setAttribute('data-category-sorting', '')
      drag.row.setAttribute('data-dragged', 'true')
      drag.lifted = { overlay, bounds, rows, origin, destination: origin, offsetX: 0, offsetY: 0 }
    }

    function stop(commit = false) {
      const drag = gesture
      if (!drag) return
      window.clearTimeout(drag.timer)
      cancelAnimationFrame(frame)
      gesture = null
      const lifted = drag.lifted
      if (!lifted) return
      suppressClick = true
      const { row, list } = drag
      const { overlay, rows, origin, destination, bounds, offsetX, offsetY } = lifted
      const target = rows[destination].element

      async function finish(save: boolean) {
        completing = true
        try {
          if (save && origin !== destination) await drop(row.dataset.reorderId!, target.dataset.reorderId!)
        } finally {
          overlay.remove()
          row.removeAttribute('data-dragged')
          list.removeAttribute('data-category-sorting')
          for (const { element } of rows) element.style.removeProperty('--category-shift')
          settling = undefined
          completing = false
        }
      }

      if (!commit || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        void finish(commit)
        return
      }
      const slot = destination > origin ? rows[destination].bottom - bounds.height : rows[destination].top
      const endY = list.getBoundingClientRect().top + slot - bounds.top
      overlay.style.translate = 'none'
      settling = overlay.animate([
        { transform: `translate3d(${offsetX}px, ${offsetY}px, 0) scale(1.025)` },
        { transform: `translate3d(0, ${endY}px, 0) scale(1)` },
      ], { duration: 150, easing: 'cubic-bezier(.2, .75, .3, 1)', fill: 'forwards' })
      void settling.finished.then(() => finish(true), () => finish(false))
    }

    function locate(drag: Gesture) {
      const lifted = drag.lifted!
      const { rows, origin, bounds, destination } = lifted
      const localY = drag.y - drag.list.getBoundingClientRect().top
      const index = rows.findIndex(row => localY <= row.bottom)
      const next = index === -1 ? rows.length - 1 : index
      if (next === destination) return
      lifted.destination = next
      for (let i = 0; i < rows.length; i++) {
        const shift = i > origin && i <= next ? -bounds.height : i >= next && i < origin ? bounds.height : 0
        rows[i].element.style.setProperty('--category-shift', shift + 'px')
      }
    }

    function autoScroll() {
      if (!gesture?.lifted) return
      const bounds = sheet.getBoundingClientRect()
      const distance = Math.min(gesture.y - bounds.top, bounds.bottom - gesture.y)
      const direction = gesture.y < (bounds.top + bounds.bottom) / 2 ? -1 : 1
      if (distance < 48) {
        sheet.scrollTop += direction * Math.min(16, Math.ceil((48 - distance) / 5))
        locate(gesture)
        frame = requestAnimationFrame(autoScroll)
      }
    }

    function start(event: Event, source: Gesture['source'], pointer: number, x: number, y: number) {
      if (gesture || settling || completing) return
      suppressClick = false
      const row = event.target instanceof Element && event.target.closest<HTMLButtonElement>('[data-reorder-id]')
      const list = row && row.closest<HTMLElement>('.settings-navigation')
      if (!row || row.disabled || !list) return
      const drag: Gesture = { source, pointer, row, list, x, y, timer: 0 }
      gesture = drag
      drag.timer = window.setTimeout(() => lift(drag), 350)
    }

    function move(event: Event, x: number, y: number) {
      if (!gesture) return
      if (!gesture.lifted) {
        if (Math.hypot(x - gesture.x, y - gesture.y) > 9) stop()
        return
      }
      if (event.cancelable) event.preventDefault()
      const lifted = gesture.lifted
      lifted.offsetX = Math.max(-18, Math.min(18, x - gesture.x))
      lifted.offsetY += y - gesture.y
      lifted.overlay.style.translate = `${lifted.offsetX}px ${lifted.offsetY}px`
      gesture.y = y
      locate(gesture)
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
      if (gesture.lifted && ev.cancelable) ev.preventDefault()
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
    const scroll = () => { if (!gesture?.lifted) stop() }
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
      settling?.cancel()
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

  return listRef
}
