import { useSearchParams } from 'react-router'
import { RecordPages } from '../components/list/RecordPages'
import { Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { useModules, useSearch } from '../lib/queries'

/** 検索の結果。行は一覧と同じ形(見た目.md の「レコードの行の形」)。横断の検索は行にモジュールのマークと名前を添える */
export function SearchPage() {
  const [params] = useSearchParams()
  const q = params.get('q') ?? ''
  const raw = params.get('moduleId')
  const moduleId = raw === null ? null : Number(raw)
  const result = useSearch(q, moduleId)
  const modules = useModules()
  return (
    <Screen title={`「${q}」の検索`} back={moduleId === null ? '/' : `/m/${moduleId}`}>
      <SearchBox moduleId={moduleId ?? undefined} />
      <RecordPages records={result} modules={modules.data?.modules ?? []} cross={moduleId === null} empty="見つかりませんでした。" />
    </Screen>
  )
}
