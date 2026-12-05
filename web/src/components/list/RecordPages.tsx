// レコードの一覧のページ(見た目.md の「画面: 一覧とレコード」・modern-web-guidance の carousel):
// ページの帯(左 = 追加、右 = n / m ページ(k 件)と ‹ ›)→ 10 件ずつのページを横に並べた帯(横にスワイプか ‹ › で替える。scroll-snap)→ ページの下の帯。
// 行の高さ = 一覧の頭から画面下部のメニューまで ÷ 10(縦の scroll-snap で一覧の頭に止まり、10 件がちょうど画面に入る)。
// ページを替えたとき一覧の頭より下まで読んでいたら、一覧の頭へ戻す。替わったページは読み上げる(落ち着いてから)
import type { UseQueryResult } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { rowHeight, toPages } from '../../lib/list-rows'
import { useLongPress } from '../../lib/long-press'
import { listColumns } from '../../lib/vals'
import { Button } from '../ui/button'
import { Loading } from '../Shell'
import type { Module } from '../../lib/filter'
import { RecordRow, type Row } from './RecordRow'
import { RowMenu } from './RowMenu'

/** 一覧の頭と画面下部のメニューの間のすき間(px) */
const GAP = 8
/** 一覧の頭を止める位置(画面の上の安全な領域 = styles.css の .pager の scroll-margin-top) */
const snapTop = (el: Element) => Number.parseFloat(getComputedStyle(el).scrollMarginTop) || 0

type Props = {
  /** undefined = 条件を読めなかった(一覧は出さず、追加だけ出す) */
  records: UseQueryResult<{ records: Row[]; total?: number }> | undefined
  modules: readonly Module[]
  /** 横断の一覧(行にモジュールのマークと名前を出す) */
  cross: boolean
  /** 追加のリンク(モジュールの一覧だけ) */
  addTo?: string
  empty: string
}

/** 追加のボタン(ページの帯の左。一覧を読めないときも出す) */
function AddButton({ to }: { to: string }) {
  return (
    <Button variant="tonal" asChild>
      <Link to={to}>
        <Plus aria-hidden="true" className="size-3.5" strokeWidth={2.6} />
        追加
      </Link>
    </Button>
  )
}

export function RecordPages({ records, modules, cross, addTo, empty }: Props) {
  const [menuId, setMenuId] = useState<number | null>(null)
  const rows = records?.data?.records ?? []
  // 開いているメニューの行が一覧から消えたら(消した・絞り込みを替えた)、メニューも閉じる
  const menu = rows.find((r) => r.id === menuId) ?? null
  const press = useLongPress(setMenuId)
  // 一覧(URL)が替わったら 1 ページ目から(モジュール・保存条件・絞り込みを替えても同じ画面のまま描き直すため)
  const { pathname, search } = useLocation()
  const add = addTo !== undefined && <AddButton to={addTo} />
  const total = records?.data?.total
  // ページを出せないとき(条件を読めない・読み込み中・読めない・0 件)も、追加は出す
  const instead =
    records === undefined ? null : records.isPending ? <Loading /> : records.isError ? <p className="error">読み込めませんでした。</p> : rows.length === 0 ? <p className="empty">{empty}</p> : undefined
  return (
    <>
      {instead === undefined ? (
        <Pages key={pathname + search} rows={rows} modules={modules} cross={cross} add={add} press={press} />
      ) : (
        <>
          {add && <div className="mt-3 mb-2 flex">{add}</div>}
          {instead}
        </>
      )}
      {/* 条件で探すは先頭の 200 件まで */}
      {total !== undefined && total > rows.length && <p className="hint text-label">先頭の {rows.length} 件を出しています(全部で {total} 件)。</p>}
      <RowMenu row={menu} onClose={() => setMenuId(null)} />
    </>
  )
}

function Pages({ rows, modules, cross, add, press }: { rows: Row[]; modules: readonly Module[]; cross: boolean; add: ReactNode; press: ReturnType<typeof useLongPress> }) {
  const track = useRef<HTMLDivElement>(null)
  const pages = useMemo(() => toPages(rows), [rows])
  const [current, setPage] = useState(0)
  // 行が減ってページが無くなったら、最後のページを今のページとする
  const page = Math.min(current, pages.length - 1)
  const [status, setStatus] = useState('')
  const pending = useRef<number | null>(null)
  // 行の中身はページを替えても(今のページ・読み上げが替わっても)作り直さない
  const list = useMemo(() => {
    const byId = new Map(modules.map((m) => [m.id, { module: m, columns: listColumns(m.fields) }]))
    return pages.map((p, i) => (
      <div key={i} className="page" role="group" aria-roledescription="ページ" aria-label={`${i + 1} / ${pages.length}`}>
        <ul aria-label="レコード" className="m-0 list-none rounded-surface bg-background p-0 shadow-card [&>li+li]:[border-block-start:1px_dashed_var(--line)]">
          {p.map((r) => {
            const m = byId.get(r.moduleId)
            return <RecordRow key={r.id} row={r} module={m?.module} columns={m?.columns ?? []} cross={cross} />
          })}
        </ul>
      </div>
    ))
  }, [pages, modules, cross])

  // 行の高さ(画面の大きさが変わるたび・画面下部のメニューが後から出たときに測り直す)
  useLayoutEffect(() => {
    const el = track.current
    if (el === null) return
    const fit = () => {
      const bottom = document.querySelector('.bottom-tabs')?.getBoundingClientRect().top ?? innerHeight
      el.style.setProperty('--rowh', `${rowHeight(bottom - snapTop(el) - GAP)}px`)
    }
    fit()
    addEventListener('resize', fit)
    // 画面下部のメニューは自分の行を読み終えてから描かれる(main の隣に足される)
    const frame = el.closest('main')?.parentElement
    const watch = new MutationObserver(fit)
    if (frame) watch.observe(frame, { childList: true })
    return () => {
      removeEventListener('resize', fit)
      watch.disconnect()
    }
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
      const top = el.getBoundingClientRect().top - snapTop(el)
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
    // 動きは styles.css の .pager の scroll-behavior(動きを減らす設定では動かさない)
    el.scrollTo({ left: target.offsetLeft - first.offsetLeft })
    // 端に着いて押したボタンが押せなくなったら、焦点を反対のボタンへ移す
    if (to === 0 || to === pages.length - 1) button.closest('[data-pagebar]')?.querySelector<HTMLButtonElement>(`[data-dir="${-dir}"]`)?.focus()
  }
  const arrow = (dir: -1 | 1, text?: string) => (
    <Button
      variant={text === undefined ? 'icon' : 'text'}
      data-dir={dir}
      aria-label={text === undefined ? (dir < 0 ? '前のページ' : '次のページ') : undefined}
      disabled={dir < 0 ? page === 0 : page === pages.length - 1}
      onClick={(e) => go(dir, e.currentTarget)}
    >
      {text ?? (dir < 0 ? <ChevronLeft aria-hidden="true" className="size-5 text-primary" strokeWidth={2.4} /> : <ChevronRight aria-hidden="true" className="size-5 text-primary" strokeWidth={2.4} />)}
    </Button>
  )
  return (
    <section aria-roledescription="ページ送り" aria-label="レコード">
      <div data-pagebar className="mt-3 mb-2 flex items-center gap-1">
        {add}
        <span className="flex-1" />
        <span className="mr-1 text-label text-muted-foreground">
          <b className="text-body text-foreground">{page + 1}</b> / {pages.length} ページ<small className="ml-1 text-note">({rows.length} 件)</small>
        </span>
        {arrow(-1)}
        {arrow(1)}
      </div>
      <div ref={track} className="pager" {...press}>
        {list}
      </div>
      {pages.length > 1 && (
        <div data-pagebar className="pager-foot mt-2 flex items-center">
          {arrow(-1, '‹ 前の 10 件')}
          <span className="flex-1" />
          <span className="text-label text-muted-foreground">
            <b className="text-body text-foreground">{page + 1}</b> / {pages.length}
          </span>
          <span className="flex-1" />
          {arrow(1, '次の 10 件 ›')}
        </div>
      )}
      <p className="visually-hidden" role="status" aria-live="polite">
        {status}
      </p>
    </section>
  )
}
