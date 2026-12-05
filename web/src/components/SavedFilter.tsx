// 保存条件を当てた一覧(?ss=<保存条件の id>。ホームのウィジェットの「すべて見る」から来る)。
// 一覧の上には条件の名前と「外す」だけを出す(チップ・絞り込みのパネルは後のモックで決める = 2026-12-05 利用者)
import { Link } from 'react-router'
import type { SavedFilterState } from '../lib/saved-filter'

/** 一覧の上の帯: 当てている条件の名前と「外す」(外すと条件の無い一覧へ) */
export function SavedFilterBar({ state, clearTo }: { state: SavedFilterState; clearTo: string }) {
  if (state.kind === 'none' || state.kind === 'loading') return null
  return (
    <div role="group" className="row" aria-label="当てている条件">
      {state.kind === 'on' ? <span>条件: {state.saved.name}</span> : <span className="error">条件を読み込めませんでした。</span>}
      <Link to={clearTo}>外す</Link>
    </div>
  )
}
