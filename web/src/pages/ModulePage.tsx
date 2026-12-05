import { Link, useParams } from 'react-router'
import { RecordList } from '../components/RecordList'
import { SavedFilterBar } from '../components/SavedFilter'
import { Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { useModule, useQueryRecords, useRecords } from '../lib/queries'
import { useSavedFilter } from '../lib/saved-filter'
import { queryOf } from '../lib/saved-search'
import { columnValues, listColumns } from '../lib/vals'

export function ModulePage() {
  const moduleId = Number(useParams().moduleId)
  const { module: mod } = useModule(moduleId)
  const filter = useSavedFilter(moduleId)
  // 保存条件を当てていれば条件で探す(先頭の 50 件)。当てていなければモジュールの全部
  const plain = useRecords(moduleId, filter.kind === 'none')
  const filtered = useQueryRecords(filter.kind === 'on' ? queryOf(filter.saved) : undefined)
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
      <SavedFilterBar state={filter} clearTo={`/m/${moduleId}`} />
      {filter.kind !== 'broken' && (
        <RecordList
          records={filter.kind === 'none' ? plain : filtered}
          empty={filter.kind === 'none' ? 'レコードがまだありません。' : '当たるレコードはありません。'}
          second={(r) =>
            columnValues(columns, r.vals)
              .map((v) => `${v.field.label} ${v.text}`)
              .join('・')
          }
        />
      )}
    </Screen>
  )
}
