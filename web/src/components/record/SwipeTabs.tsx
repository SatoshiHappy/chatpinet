// 横にスワイプでも替わるタブ(見た目.md の表 RX・modern-web-guidance の tabs と carousel): タブの列 → 板を横に並べた帯(scroll-snap)。
// タブを押す・板を横にスワイプする・タブで ← → Home End のどれでも替わる(選ぶと焦点も移る = 選びは焦点に従う。タブの列は Tab の 1 つの止まり)。
// 板は横に並べた flex の行なので、帯の高さは一番高い板のまま(替えても下が動かない = RX4)。選んでいない板は inert(焦点と読み上げの外)
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

export type SwipeTab = { key: string; tab: ReactNode; panel: ReactNode }

/** 帯の位置から今の板(横の幅で割った位置) */
const indexAt = (el: HTMLElement) => Math.round(el.scrollLeft / Math.max(1, el.clientWidth))

export function SwipeTabs({ label, items, look, list }: { label: string; items: readonly SwipeTab[]; look: 'blocks' | 'modules'; list: boolean }) {
  const id = useId()
  const track = useRef<HTMLDivElement>(null)
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  const [at, setAt] = useState(0)
  const current = Math.min(at, items.length - 1)

  // スワイプが止まったら、その板のタブを選ぶ(scrollend の無いブラウザは、止まってしばらくしたら)
  useEffect(() => {
    const el = track.current
    if (el === null) return
    // 焦点が隠れる板の中にあれば、新しいタブへ移す(inert で焦点を失わない)。選んだタブをタブの列の見える所へ
    const settle = () => {
      const i = indexAt(el)
      setAt(i)
      const tab = tabs.current[i]
      tab?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
      if (el.contains(document.activeElement) && !el.children[i]?.contains(document.activeElement)) tab?.focus({ preventScroll: true })
    }
    let idle: ReturnType<typeof setTimeout> | undefined
    const onIdle = () => {
      clearTimeout(idle)
      idle = setTimeout(settle, 150)
    }
    const hasEnd = 'onscrollend' in window
    el.addEventListener(hasEnd ? 'scrollend' : 'scroll', hasEnd ? settle : onIdle, { passive: true })
    return () => {
      clearTimeout(idle)
      el.removeEventListener(hasEnd ? 'scrollend' : 'scroll', hasEnd ? settle : onIdle)
    }
  }, [])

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
        <div role="tablist" aria-label={label} className={`rtabs ${look}`} onKeyDown={onKey}>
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
