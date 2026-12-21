// 一覧に当てる絞り込みを URL から読む: ?ss=<保存条件の id>(ホームのウィジェットの「すべて見る」・保存条件のチップ)か、?f=<絞り込み>(絞り込みのモーダルで当てたもの = lib/filter.ts)
import { useSearchParams } from 'react-router'
import type { Body } from '../../shared/contracts'
import { emptyFilter, filterOfSaved, queryOfFilter, readFilter, type Filter } from './filter'
import { useSavedSearches } from './queries'
import { queryOf, type SavedSearch } from './saved-search'

/** 条件で探すの件数(API の上限。一覧はページを手元で分ける) */
const QUERY_LIMIT = 200

export type SavedFilterState = { kind: 'none' } | { kind: 'loading' } | { kind: 'broken' } | { kind: 'on'; saved: SavedSearch } | { kind: 'adhoc'; filter: Filter }

/** 一覧のモジュールの状態(表 FL の列。横断の一覧と、定義を読めない・そのモジュールが無いときは open) */
export type ListModule = 'loading' | 'archived' | 'open'

/** モジュールの一覧の画面の ListModule(定義の読みが終わるまで loading。読めない・無いは open = 一覧の読みが断りを出す) */
export const listModuleOf = (definitions: { isPending: boolean; module: { archived: boolean } | undefined }): ListModule =>
  definitions.isPending ? 'loading' : definitions.module?.archived === true ? 'archived' : 'open'

/** 検索の箱と保存条件のチップを出すか(FL7 = 定義を読むまで・FL8 = 廃止は出さない) */
export const showsSearch = (listModule: ListModule) => listModule === 'open'

/** ?ss= の保存条件を読む。読み終えるまでは探さない(読む前に全件を出さない)。無い・別のモジュールのもの・読めない ?f= = broken */
export function useSavedFilter(moduleId: number | null, listModule: ListModule): SavedFilterState {
  const [params] = useSearchParams()
  const ss = params.get('ss')
  const list = useSavedSearches(ss !== null)
  return stateOf({ f: params.get('f'), ss, saved: list.isPending ? undefined : (list.data?.savedSearches ?? []) }, moduleId, listModule)
}

/** URL と保存条件の一覧から、当てるものを決める(表 FL。saved = undefined は読み込み中) */
export function stateOf(
  url: { f: string | null; ss: string | null; saved: readonly SavedSearch[] | undefined },
  moduleId: number | null,
  listModule: ListModule,
): SavedFilterState {
  if (url.f === null && url.ss === null) return { kind: 'none' }
  // FL7・FL8: モジュールを読むまでは探さない。廃止したモジュールは検索の箱とチップを出さない(VS2)ので、外す手の無い条件を当てない
  if (listModule === 'loading') return { kind: 'loading' }
  if (listModule === 'archived') return { kind: 'none' }
  if (url.f !== null) {
    const filter = readFilter(url.f, moduleId)
    return filter === undefined ? { kind: 'broken' } : { kind: 'adhoc', filter }
  }
  if (url.saved === undefined) return { kind: 'loading' }
  const saved = url.saved.find((s) => String(s.id) === url.ss)
  return saved === undefined || saved.moduleId !== moduleId ? { kind: 'broken' } : { kind: 'on', saved }
}

/** チップの行に出す数(これより多いと「すべて(n)」。1 行で横に流すので多くてよい = 2026-12-22 利用者「絞り込みのチップは30くらい折り畳まなくても大丈夫」) */
const CHIPS_MAX = 30

/** その一覧の保存条件のうち、チップの行に出すもの(表 SC。当てているものは先頭に入らなくても出す)と、「すべて(n)」を出すか */
export function chipsOf<T extends { id: number }>(saved: readonly T[], on: number | null): { shown: T[]; more: boolean } {
  const shown = saved.slice(0, CHIPS_MAX)
  const active = saved.find((s) => s.id === on)
  if (active !== undefined && !shown.includes(active)) shown.splice(CHIPS_MAX - 1, 1, active)
  return { shown, more: saved.length > CHIPS_MAX }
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
