// 行の長押し(0.5 秒。PC は右クリック)で行のメニューを開く(見た目.md の「画面: 一覧とレコード」・modern-web-guidance の context-menu)。
// 一覧の入れ物に付け、data-record-id を持つ行を探す(行ごとに付けない)。長押しの後に来るクリックは行のリンクに渡さない。
// iPhone の Safari は長押しで contextmenu を出さないので、指の押さえを時間で見る(動いたら = スクロールなら止める)
import { useRef, type MouseEvent, type PointerEvent } from 'react'

const HOLD_MS = 500
/** これより動いたら長押しではない(スクロール・スワイプ) */
const SLOP_PX = 10

const rowOf = (e: { target: EventTarget }) => (e.target as Element).closest<HTMLElement>('[data-record-id]')

export function useLongPress(onPress: (recordId: number) => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const from = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)
  const stop = () => {
    clearTimeout(timer.current)
    from.current = null
  }
  return {
    onPointerDown: (e: PointerEvent) => {
      const row = rowOf(e)
      if (row === null || e.button !== 0) return
      fired.current = false
      from.current = { x: e.clientX, y: e.clientY }
      clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        fired.current = true
        onPress(Number(row.dataset.recordId))
      }, HOLD_MS)
    },
    onPointerMove: (e: PointerEvent) => {
      if (from.current !== null && Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > SLOP_PX) stop()
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onClickCapture: (e: MouseEvent) => {
      if (!fired.current) return
      fired.current = false
      e.preventDefault()
      e.stopPropagation()
    },
    onContextMenu: (e: MouseEvent) => {
      const row = rowOf(e)
      if (row === null) return
      e.preventDefault()
      stop()
      onPress(Number(row.dataset.recordId))
    },
  }
}
