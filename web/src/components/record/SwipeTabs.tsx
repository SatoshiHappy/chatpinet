// 横にスワイプでも替わるタブ(見た目.md の表 RX・modern-web-guidance の tabs と carousel): タブの列 → 板を横に並べた帯(scroll-snap)。
// タブを押す・板を横にスワイプする・タブで ← → Home End のどれでも替わる(選ぶと焦点も移る = 選びは焦点に従う。タブの列は Tab の 1 つの止まり)。
// 帯の高さは見えている板の高さに合わせる(RX4)。選んでいない板は inert(焦点と読み上げの外)
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { onScrollSettle, pageIndex, pagesInView } from '../../lib/scroll-settle'

type SwipeTab = { key: string; tab: ReactNode; panel: ReactNode }

/** list = タブの列を出すか(出さなければ板だけ) */
export function SwipeTabs({ label, items, list }: { label: string; items: readonly SwipeTab[]; list: boolean }) {
  const id = useId()
  const track = useRef<HTMLDivElement>(null)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const [at, setAt] = useState(0)
  const current = Math.min(at, items.length - 1)

  // スワイプが止まったら、その板のタブを選ぶ
  useEffect(() => {
    const el = track.current
    if (el === null) return
    // 焦点が隠れる板の中にあれば、新しいタブへ移す(inert で焦点を失わない)。選んだタブをタブの列の見える所へ
    return onScrollSettle(el, () => {
      const i = pageIndex(el)
      setAt(i)
      const tab = tabs.current[i]
      tab?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
      if (el.contains(document.activeElement) && !el.children[i]?.contains(document.activeElement)) tab?.focus({ preventScroll: true })
    })
  }, [])

  // 帯の高さ = 見えている板の高さ(止まっていればその板。送っている途中は隣り合う 2 枚の高い方 = 下を切らない)。
  // 番号の状態でなく今の板の DOM の位置から決める(板の並びが替わっても、板の中身の高さが変わっても追う)
  const keys = items.map((t) => t.key).join('\n')
  useLayoutEffect(() => {
    const el = track.current
    if (el === null) return
    const fit = () => {
      const box = el.getBoundingClientRect()
      const rects = [...el.children].map((c) => c.getBoundingClientRect())
      const heights = pagesInView(rects.map((r) => ({ left: r.left - box.left, right: r.right - box.left })), box.width).map((i) => rects[i]?.height ?? 0)
      if (heights.length === 0) return
      const next = Math.max(...heights)
      // 伸びるときは動かさずに一度で(動かすと伸びきるまで高い板の下が切れる)。縮むときだけ動かす(styles.css の .swiper[data-grow])
      el.toggleAttribute('data-grow', next > box.height)
      el.style.blockSize = `${next}px`
    }
    fit()
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(fit)
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    const observer = new ResizeObserver(fit)
    for (const pane of el.children) observer.observe(pane)
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, [keys])

  /** i の板を出す(動きは styles.css の .swiper の scroll-behavior。動きを減らす設定では動かさない) */
  const select = (i: number, focus: boolean) => {
    setAt(i)
    const el = track.current
    if (el !== null) el.scrollTo({ left: i * el.clientWidth })
    if (focus) tabs.current[i]?.focus()
  }
  const onKey = (e: KeyboardEvent) => {
    const last = items.length - 1
    const next = { ArrowRight: current === last ? 0 : current + 1, ArrowLeft: current === 0 ? last : current - 1, Home: 0, End: last }[e.key]
    if (next === undefined) return
    e.preventDefault()
    select(next, true)
  }
  const tabId = (i: number) => `${id}-tab-${i}`
  return (
    <>
      {list && (
        <div role="tablist" aria-label={label} className="rtabs" onKeyDown={onKey}>
          {items.map((t, i) => (
            <button
              key={t.key}
              ref={(el) => {
                tabs.current[i] = el
              }}
              type="button"
              role="tab"
              id={tabId(i)}
              data-variant="tab"
              aria-selected={i === current}
              tabIndex={i === current ? 0 : -1}
              onClick={() => select(i, false)}
            >
              {t.tab}
            </button>
          ))}
        </div>
      )}
      <div ref={track} className="swiper">
        {items.map((t, i) => (
          <div key={t.key} className="pane" role={list ? 'tabpanel' : undefined} aria-labelledby={list ? tabId(i) : undefined} tabIndex={list && i === current ? 0 : undefined} inert={i !== current}>
            {t.panel}
          </div>
        ))}
      </div>
    </>
  )
}
