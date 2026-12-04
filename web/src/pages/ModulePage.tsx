import { Link, useParams } from 'react-router'
import { Loading, Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { useModule, useRecords } from '../lib/queries'
import { displayValue, listColumns } from '../lib/vals'

export function ModulePage() {
  const moduleId = Number(useParams().moduleId)
  const { module: mod } = useModule(moduleId)
  const records = useRecords(moduleId)
  // 一覧の列(テーブル VS の VS3)。関連は一覧の行に値を持たないので出さない(vals に無い = データモデル §2 の 6)
  const columns = listColumns(mod?.fields ?? [])
  return (
    <Screen title={mod?.label ?? ''} back="/" tabs={moduleId}>
      {/* 廃止したモジュールのレコードは検索に出ない(テーブル VS の VS2)ので、検索の箱を出さない */}
      {mod?.archived !== true && <SearchBox moduleId={moduleId} />}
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
          {records.data.records.map((r) => {
            const meta = columns.filter((f) => r.vals[String(f.id)] !== undefined).map((f) => `${f.label} ${displayValue(f, r.vals[String(f.id)])}`)
            return (
              <li key={r.id}>
                <Link to={`/r/${r.id}`}>
                  <span>
                    {r.title}
                    {meta.length > 0 && <small className="hint">{meta.join('・')}</small>}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </Screen>
  )
}
