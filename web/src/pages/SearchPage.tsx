import { Link, useSearchParams } from 'react-router'
import { Loading, Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { useSearch } from '../lib/queries'

export function SearchPage() {
  const [params] = useSearchParams()
  const q = params.get('q') ?? ''
  const raw = params.get('moduleId')
  const moduleId = raw === null ? null : Number(raw)
  const result = useSearch(q, moduleId)
  return (
    <Screen title={`「${q}」の検索`} back={moduleId === null ? '/' : `/m/${moduleId}`}>
      <SearchBox moduleId={moduleId ?? undefined} />
      {result.isPending ? (
        <Loading />
      ) : result.isError ? (
        <p className="error">検索できませんでした。</p>
      ) : result.data.records.length === 0 ? (
        <p className="empty">見つかりませんでした。</p>
      ) : (
        <ul className="list" aria-label="検索の結果">
          {result.data.records.map((r) => (
            <li key={r.id}>
              <Link to={`/r/${r.id}`}>{r.title}</Link>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  )
}
