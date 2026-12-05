// 保存条件のチップ(見た目.md の「画面: 一覧とレコード」): その一覧(モジュールか横断)の保存条件を 1 行で横に流す。
// 押すと条件を当てた一覧(?ss=)、当てているチップを押すと外す。多いときは先頭の分だけ出し、最後の「すべて(n)」で全部の一覧を開く。
// 条件を読み込めなかった(消された・別のモジュールのもの)ときは、その旨と「外す」を出す
import { ChevronRight, X } from 'lucide-react'
import { useRef } from 'react'
import { Link } from 'react-router'
import { useSavedSearches } from '../../lib/queries'
import type { SavedFilterState } from '../../lib/saved-filter'
import { savedListPath } from '../../lib/saved-search'

/** チップの行に出す数(これより多いと「すべて(n)」) */
const CHIPS_MAX = 6
const CHIP = 'inline-flex h-7.5 flex-none items-center gap-1 rounded-full border-[1.5px] px-3 text-label font-bold whitespace-nowrap no-underline'
const OFF = `${CHIP} border-edge bg-background text-foreground`
const ON = `${CHIP} border-primary bg-primary text-primary-foreground`

export function SavedChips({ moduleId, state, clearTo }: { moduleId: number | null; state: SavedFilterState; clearTo: string }) {
  const list = useSavedSearches()
  const all = useRef<HTMLDialogElement>(null)
  if (state.kind === 'broken')
    return (
      <p role="group" aria-label="当てている条件" className="mt-3 flex items-center gap-3">
        <span className="error">条件を読み込めませんでした。</span>
        <Link to={clearTo}>外す</Link>
      </p>
    )
  const saved = (list.data?.savedSearches ?? []).filter((s) => s.moduleId === moduleId)
  if (saved.length === 0) return null
  const on = state.kind === 'on' ? state.saved.id : null
  // 当てている条件は、先頭に入らなくてもチップの行に出す
  const shown = saved.slice(0, CHIPS_MAX)
  const active = saved.find((s) => s.id === on)
  if (active !== undefined && !shown.includes(active)) shown.splice(CHIPS_MAX - 1, 1, active)
  return (
    <>
      <ul aria-label="保存した条件" className="chip-row m-0 mt-3.5 flex list-none gap-2 p-0">
        {shown.map((s) => (
          <li key={s.id} className="flex flex-none">
            {s.id === on ? (
              <Link to={clearTo} className={ON} aria-current="true" aria-label={`${s.name}(当てている。押すと外す)`}>
                {s.name}
                <X aria-hidden="true" className="size-3.5" strokeWidth={2.6} />
              </Link>
            ) : (
              <Link to={savedListPath(s)} className={OFF}>
                {s.name}
              </Link>
            )}
          </li>
        ))}
        {saved.length > CHIPS_MAX && (
          <li className="flex flex-none">
            <button type="button" className={`${CHIP} chip-plain border-dashed border-edge bg-transparent text-primary`} aria-haspopup="dialog" onClick={() => all.current?.showModal()}>
              すべて({saved.length})
              <ChevronRight aria-hidden="true" className="size-3.5" strokeWidth={2.4} />
            </button>
          </li>
        )}
      </ul>
      <dialog
        ref={all}
        className="row-menu"
        aria-label="保存した条件"
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as Element).closest('a')) all.current?.close()
        }}
      >
        <div className="grid gap-2 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <h2 className="m-0 text-head font-bold">保存した条件</h2>
          <ul className="list">
            {saved.map((s) => (
              <li key={s.id}>
                <Link to={s.id === on ? clearTo : savedListPath(s)} aria-current={s.id === on ? 'true' : undefined}>
                  {s.name}
                </Link>
              </li>
            ))}
          </ul>
          <button type="button" className="secondary" onClick={() => all.current?.close()}>
            閉じる
          </button>
        </div>
      </dialog>
    </>
  )
}
