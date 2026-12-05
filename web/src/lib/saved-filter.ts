// 一覧に当てる絞り込みを URL から読む: ?ss=<保存条件の id>(ホームのウィジェットの「すべて見る」・保存条件のチップ)か、?f=<絞り込み>(絞り込みのモーダルで当てたもの = lib/filter.ts)
import { useSearchParams } from 'react-router'
import type { Body } from '../../shared/contracts'
import { emptyFilter, filterOfSaved, queryOfFilter, readFilter, type Filter } from './filter'
import { useSavedSearches } from './queries'
import { queryOf, type SavedSearch } from './saved-search'

/** 条件で探すの件数(API の上限。一覧はページを手元で分ける) */
const QUERY_LIMIT = 200

export type SavedFilterState = { kind: 'none' } | { kind: 'loading' } | { kind: 'broken' } | { kind: 'on'; saved: SavedSearch } | { kind: 'adhoc'; filter: Filter }

/** ?ss= の保存条件を読む。読み終えるまでは探さない(読む前に全件を出さない)。無い・別のモジュールのもの・読めない ?f= = broken */
export function useSavedFilter(moduleId: number | null): SavedFilterState {
  const [params] = useSearchParams()
  const ss = params.get('ss')
  const f = params.get('f')
  const list = useSavedSearches(ss !== null)
  if (f !== null) {
    const filter = readFilter(f, moduleId)
    return filter === undefined ? { kind: 'broken' } : { kind: 'adhoc', filter }
  }
  if (ss === null) return { kind: 'none' }
  if (list.isPending) return { kind: 'loading' }
  const saved = list.data?.savedSearches.find((s) => String(s.id) === ss)
  return saved === undefined || saved.moduleId !== moduleId ? { kind: 'broken' } : { kind: 'on', saved }
}

/** 絞り込みのモーダルの始めの形(当てている保存条件か絞り込み。無ければ何も絞らない形) */
export function filterOfState(state: SavedFilterState, moduleId: number | null): Filter {
  if (state.kind === 'on') return filterOfSaved(state.saved)
  if (state.kind === 'adhoc') return state.filter
  return emptyFilter(moduleId)
}

/** 一覧を条件で探す体(先頭の QUERY_LIMIT 件)。何も当てていなければ何も絞らない形。読み込み中・読めないときは探さない(undefined) */
export function queryOfState(state: SavedFilterState, moduleId: number | null): Body<'POST /api/records/query'> | undefined {
  if (state.kind === 'on') return queryOf(state.saved, QUERY_LIMIT)
  if (state.kind === 'loading' || state.kind === 'broken') return undefined
  return queryOfFilter(filterOfState(state, moduleId), QUERY_LIMIT)
}
