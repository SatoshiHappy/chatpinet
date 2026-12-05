// ?ss=<保存条件の id> の保存条件を読む(保存条件を当てた一覧 = components/SavedFilter.tsx)
import { useSearchParams } from 'react-router'
import { useSavedSearches } from './queries'
import type { SavedSearch } from './saved-search'

export type SavedFilterState = { kind: 'none' } | { kind: 'loading' } | { kind: 'broken' } | { kind: 'on'; saved: SavedSearch }

/** ?ss= の保存条件を読む。読み終えるまでは探さない(読む前に全件を出さない)。無い・別のモジュールのもの = broken */
export function useSavedFilter(moduleId: number | null): SavedFilterState {
  const [params] = useSearchParams()
  const ss = params.get('ss')
  const list = useSavedSearches(ss !== null)
  if (ss === null) return { kind: 'none' }
  if (list.isPending) return { kind: 'loading' }
  const saved = list.data?.savedSearches.find((s) => String(s.id) === ss)
  return saved === undefined || saved.moduleId !== moduleId ? { kind: 'broken' } : { kind: 'on', saved }
}

