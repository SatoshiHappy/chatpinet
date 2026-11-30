import { Link, useParams } from 'react-router'
import { Loading, Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { useModule, useRecords } from '../lib/queries'

export function ModulePage() {
  const moduleId = Number(useParams().moduleId)
  const { module: mod } = useModule(moduleId)
  const records = useRecords(moduleId)
  return (
    <Screen title={mod?.label ?? ''} back="/">
      <SearchBox moduleId={moduleId} />
      <p>
        <Link className="button" to={`/m/${moduleId}/new`}>
          新しく作る
        </Link>
      </p>
      {records.isPending ? (
        <Loading />
      ) : records.isError ? (
        <p className="error">読み込めませんでした。</p>
      ) : records.data.records.length === 0 ? (
        <p className="empty">レコードがまだありません。</p>
      ) : (
        <ul className="list" aria-label="レコード">
          {records.data.records.map((r) => (
            <li key={r.id}>
              <Link to={`/r/${r.id}`}>{r.title}</Link>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  )
}
