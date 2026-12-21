// 保存条件のチップ(見た目.md の「画面: 一覧とレコード」): その一覧(モジュールか横断)の保存条件を 1 行で横に流す。
// 押すと条件を当てた一覧(?ss=)、当てているチップを押すと外す。多いときは先頭の分だけ出し、最後の「すべて(n)」で全部の一覧を開く。
// 条件を読み込めなかった(消された・別のモジュールのもの)ときは、その旨と「外す」を出す
import { ChevronRight, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { lightDismiss } from '../../lib/dialog'
import { useSavedSearches } from '../../lib/queries'
import { chipsOf, type SavedFilterState } from '../../lib/saved-filter'
import { savedListPath } from '../../lib/saved-search'
import { Button } from '../ui/button'

/** チップ(Soft Cute): 白の地・緑の字 600・高さ 36 のピル・部品の影。当てているものは緑の地に白い字 */
const CHIP = 'inline-flex h-9 flex-none items-center gap-1 rounded-full px-4 text-label font-semibold whitespace-nowrap shadow-puffy'
/** 押す所(見た目の札は高さ 36。押せる所は上下に広げて 44 = HIG) */
const HIT = 'flex min-h-11 flex-none items-center no-underline'
const OFF = `${CHIP} bg-background text-primary`
const ON = `${CHIP} bg-primary text-primary-foreground`

export function SavedChips({ moduleId, state, clearTo }: { moduleId: number | null; state: SavedFilterState; clearTo: string }) {
  const list = useSavedSearches()
  const all = useRef<HTMLDialogElement>(null)
  const row = useRef<HTMLUListElement>(null)
  const on = state.kind === 'on' ? state.saved.id : null
  // 当てているチップを行の見える所へ(1 行に 30 まで並べるので、後ろの方を当てると画面の外になる。外さずに 1 行のまま)
  const loaded = list.data !== undefined
  // 行だけを横に送る(scrollIntoView は画面ごと縦にも動かし、戻ったときに元の位置から一覧の頭へ飛ばす)
  useEffect(() => {
    const el = row.current
    const chip = el?.querySelector('[aria-current="true"]')
    if (!el || !chip) return
    const c = chip.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    if (c.left < r.left) el.scrollLeft += c.left - r.left
    else if (c.right > r.right) el.scrollLeft += c.right - r.right
  }, [on, loaded])
  if (state.kind === 'broken')
    return (
      <p role="group" aria-label="当てている条件" className="mt-3 flex items-center gap-3">
        <span className="error">条件を読み込めませんでした。</span>
        <Link to={clearTo}>外す</Link>
      </p>
    )
  const saved = (list.data?.savedSearches ?? []).filter((s) => s.moduleId === moduleId)
  if (saved.length === 0) return null
  const { shown, more } = chipsOf(saved, on)
  return (
    <>
      <ul ref={row} aria-label="保存した条件" className="chip-row m-0 mt-1.5 flex list-none gap-2 p-0">
        {shown.map((s) => (
          <li key={s.id} className="flex flex-none">
            {s.id === on ? (
              <Link to={clearTo} className={HIT} aria-current="true" aria-label={`${s.name}(当てている。押すと外す)`}>
                <span className={ON}>
                  {s.name}
                  <X aria-hidden="true" className="size-3.5" strokeWidth={2.6} />
                </span>
              </Link>
            ) : (
              <Link to={savedListPath(s)} className={HIT}>
                <span className={OFF}>{s.name}</span>
              </Link>
            )}
          </li>
        ))}
        {more && (
          <li className="flex flex-none">
            <button type="button" data-variant="chip" className={`${HIT} chip-plain bg-transparent p-0`} aria-haspopup="dialog" onClick={() => all.current?.showModal()}>
              <span className={OFF}>
                すべて({saved.length})
                <ChevronRight aria-hidden="true" className="size-3.5" strokeWidth={2.4} />
              </span>
            </button>
          </li>
        )}
      </ul>
      <dialog ref={all} className="sheet" aria-label="保存した条件" onClick={lightDismiss}>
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
          <Button variant="text" onClick={() => all.current?.close()}>
            閉じる
          </Button>
        </div>
      </dialog>
    </>
  )
}
