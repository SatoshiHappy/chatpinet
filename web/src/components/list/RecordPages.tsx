// レコードの一覧のページ(見た目.md の「画面: 一覧とレコード」・modern-web-guidance の carousel):
// ページの帯(左 = 追加、右 = n / m ページ(k 件)と ‹ ›)→ 10 件ずつのページを横に並べた帯(横にスワイプか ‹ › で替える。scroll-snap)→ ページの下の帯。
// 行の高さ = 一覧の頭から画面下部のメニューまで ÷ 10(縦の scroll-snap で一覧の頭に止まり、10 件がちょうど画面に入る)。
// ページを替えたとき一覧の頭より下まで読んでいたら、一覧の頭へ戻す。替わったページは読み上げる(落ち着いてから)
import type { UseQueryResult } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { rowHeight, toPages } from '../../lib/list-rows'
import { useLongPress } from '../../lib/long-press'
import { listColumns } from '../../lib/vals'
import { Button } from '../ui/button'
import { Loading } from '../Shell'
import { RecordRow, type Module, type Row } from './RecordRow'
import { RowMenu } from './RowMenu'

/** 一覧の頭と画面下部のメニューの間のすき間(px) */
const GAP = 8

type Props = {
  records: UseQueryResult<{ records: Row[]; total?: number }>
  modules: readonly Module[]
  /** 横断の一覧(行にモジュールのマークと名前を出す) */
  cross: boolean
  /** 追加のリンク(モジュールの一覧だけ) */
  addTo?: string
  empty: string
}

export function RecordPages({ records, modules, cross, addTo, empty }: Props) {
  const [menu, setMenu] = useState<Row | null>(null)
  const rows = records.data?.records ?? []
  const press = useLongPress((id) => setMenu(rows.find((r) => r.id === id) ?? null))
  const add = addTo !== undefined && (
    <Button variant="tonal" asChild>
      <Link to={addTo}>
        <Plus aria-hidden="true" className="size-3.5" strokeWidth={2.6} />
        追加
      </Link>
    </Button>
  )
  if (records.isPending) return <Loading />
  if (records.isError) return <p className="error">読み込めませんでした。</p>
  if (rows.length === 0)
    return (
      <>
        {add && <div className="mt-3 mb-2 flex">{add}</div>}
        <p className="empty">{empty}</p>
      </>
    )
  const { total } = records.data
  return (
    <>
      <Pages rows={rows} modules={modules} cross={cross} add={add} press={press} />
      {/* 条件で探すは先頭の 200 件まで */}
      {total !== undefined && total > rows.length && <p className="hint text-label">先頭の {rows.length} 件を出しています(全部で {total} 件)。</p>}
      <RowMenu row={menu} onClose={() => setMenu(null)} />
    </>
  )
}

function Pages({ rows, modules, cross, add, press }: { rows: Row[]; modules: readonly Module[]; cross: boolean; add: ReactNode; press: ReturnType<typeof useLongPress> }) {
  const track = useRef<HTMLDivElement>(null)
  const pages = toPages(rows)
  const [page, setPage] = useState(0)
  const [status, setStatus] = useState('')
  const pending = useRef<number | null>(null)
  const byId = new Map(modules.map((m) => [m.id, { module: m, columns: listColumns(m.fields) }]))

  // 行の高さ(画面の大きさが変わるたびに測り直す)
  useLayoutEffect(() => {
    const fit = () => {
      const el = track.current
      if (el === null) return
      const bottom = document.querySelector('.bottom-tabs')?.getBoundingClientRect().top ?? innerHeight
      const safeTop = Number.parseFloat(getComputedStyle(el).scrollMarginTop) || 0
      el.style.setProperty('--rowh', `${rowHeight(bottom - safeTop - GAP)}px`)
    }
    fit()
    addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [])

  // 今のページを帯の位置から読む(動いている間は印だけ、落ち着いたら読み上げと一覧の頭への戻し)
  useEffect(() => {
    const el = track.current
    if (el === null) return
    const at = () => Math.round(el.scrollLeft / Math.max(1, el.clientWidth))
    let settled = at()
    let frame = 0
    const onScroll = () => {
      if (pending.current !== null) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setPage(at()))
    }
    const onSettle = () => {
      pending.current = null
      const i = at()
      setPage(i)
      if (i === settled) return
      settled = i
      setStatus(`${i + 1} / ${pages.length} ページ`)
      const top = el.getBoundingClientRect().top - (Number.parseFloat(getComputedStyle(el).scrollMarginTop) || 0)
      if (top < 0) scrollBy({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    }
    // scrollend の無いブラウザは、止まってしばらくしたら落ち着いたとみなす
    let idle: ReturnType<typeof setTimeout> | undefined
    const onScrollIdle = () => {
      clearTimeout(idle)
      idle = setTimeout(onSettle, 150)
    }
    const hasEnd = 'onscrollend' in window
    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener(hasEnd ? 'scrollend' : 'scroll', hasEnd ? onSettle : onScrollIdle, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(idle)
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener(hasEnd ? 'scrollend' : 'scroll', hasEnd ? onSettle : onScrollIdle)
    }
  }, [pages.length])

  /** dir = -1(前)か 1(次)。続けて押したときは、向かっているページから数える */
  const go = (dir: -1 | 1, button: HTMLButtonElement) => {
    const el = track.current
    if (el === null) return
    const to = Math.min(pages.length - 1, Math.max(0, (pending.current ?? page) + dir))
    pending.current = to
    setPage(to)
    const first = el.firstElementChild as HTMLElement
    const target = el.children[to] as HTMLElement
    el.scrollTo({ left: target.offsetLeft - first.offsetLeft, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    // 端に着いて押したボタンが押せなくなったら、焦点を反対のボタンへ移す
    if (to === 0 || to === pages.length - 1) button.closest('[data-pagebar]')?.querySelector<HTMLButtonElement>(`[data-dir="${-dir}"]`)?.focus()
  }
  const arrows = (bottom: boolean) => {
    const prev = bottom ? '‹ 前の 10 件' : undefined
    const next = bottom ? '次の 10 件 ›' : undefined
    return {
      prev: (
        <Button variant={bottom ? 'text' : 'icon'} data-dir="-1" aria-label={prev === undefined ? '前のページ' : undefined} disabled={page === 0} onClick={(e) => go(-1, e.currentTarget)}>
          {prev ?? <ChevronLeft aria-hidden="true" className="size-5 text-primary" strokeWidth={2.4} />}
        </Button>
      ),
      next: (
        <Button variant={bottom ? 'text' : 'icon'} data-dir="1" aria-label={next === undefined ? '次のページ' : undefined} disabled={page === pages.length - 1} onClick={(e) => go(1, e.currentTarget)}>
          {next ?? <ChevronRight aria-hidden="true" className="size-5 text-primary" strokeWidth={2.4} />}
        </Button>
      ),
    }
  }
  const top = arrows(false)
  const bottom = arrows(true)
  return (
    <section aria-roledescription="ページ送り" aria-label="レコード">
      <div data-pagebar className="mt-3 mb-2 flex items-center gap-1">
        {add}
        <span className="flex-1" />
        <span className="mr-1 text-label text-muted-foreground">
          <b className="text-body text-foreground">{page + 1}</b> / {pages.length} ページ<small className="ml-1 text-note">({rows.length} 件)</small>
        </span>
        {top.prev}
        {top.next}
      </div>
      <div ref={track} className="pager" {...press}>
        {pages.map((p, i) => (
          <div key={i} className="page" role="group" aria-roledescription="ページ" aria-label={`${i + 1} / ${pages.length}`}>
            <ul aria-label="レコード" className="m-0 list-none rounded-surface bg-background p-0 shadow-card [&>li+li]:[border-block-start:1px_dashed_var(--line)]">
              {p.map((r) => {
                const m = byId.get(r.moduleId)
                return <RecordRow key={r.id} row={r} module={m?.module} columns={m?.columns ?? []} cross={cross} />
              })}
            </ul>
          </div>
        ))}
      </div>
      {pages.length > 1 && (
        <div data-pagebar className="pager-foot mt-2 flex items-center">
          {bottom.prev}
          <span className="flex-1" />
          <span className="text-label text-muted-foreground">
            <b className="text-body text-foreground">{page + 1}</b> / {pages.length}
          </span>
          <span className="flex-1" />
          {bottom.next}
        </div>
      )}
      <p className="visually-hidden" role="status" aria-live="polite">
        {status}
      </p>
    </section>
  )
}
