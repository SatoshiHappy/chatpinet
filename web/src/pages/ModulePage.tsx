import { useParams } from 'react-router'
import { FilterButton } from '../components/list/FilterDialog'
import { AddButton, RecordPages } from '../components/list/RecordPages'
import { SavedChips } from '../components/list/SavedChips'
import { Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { useModule, useQueryRecords, useRecords } from '../lib/queries'
import { queryOfFilter } from '../lib/filter'
import { filterOfState, useSavedFilter } from '../lib/saved-filter'
import { queryOf } from '../lib/saved-search'

/** 条件で探すの件数(API の上限。一覧はページを手元で分ける) */
const QUERY_LIMIT = 200

/** モジュールの一覧(見た目.md の「画面: 一覧とレコード」): 検索 → 保存条件のチップ → ページの帯と 10 件ずつのページ */
export function ModulePage() {
  const moduleId = Number(useParams().moduleId)
  const { module: mod } = useModule(moduleId)
  const filter = useSavedFilter(moduleId)
  // 保存条件か絞り込みを当てていれば条件で探す(先頭の 200 件)。当てていなければモジュールの全部
  const plain = useRecords(moduleId, filter.kind === 'none')
  const filtered = useQueryRecords(filter.kind === 'on' ? queryOf(filter.saved, QUERY_LIMIT) : filter.kind === 'adhoc' ? queryOfFilter(filter.filter, QUERY_LIMIT) : undefined)
  return (
    <Screen title={mod?.label ?? ''} back="/" tabs={moduleId}>
      {/* 廃止したモジュールのレコードは検索に出ない(テーブル VS の VS2)ので、検索の箱を出さない */}
      {mod?.archived !== true && (
        <SearchBox moduleId={moduleId}>
          <FilterButton initial={filterOfState(filter, moduleId)} />
        </SearchBox>
      )}
      <SavedChips moduleId={moduleId} state={filter} clearTo={`/m/${moduleId}`} />
      {/* 条件を読めなくても、追加はできる */}
      {filter.kind === 'broken' && (
        <div className="mt-3 mb-2 flex">
          <AddButton to={`/m/${moduleId}/new`} />
        </div>
      )}
      {filter.kind !== 'broken' && (
        <RecordPages
          records={filter.kind === 'none' ? plain : filtered}
          modules={mod === undefined ? [] : [mod]}
          cross={false}
          addTo={`/m/${moduleId}/new`}
          empty={filter.kind === 'none' ? 'レコードがまだありません。' : '当たるレコードはありません。'}
        />
      )}
    </Screen>
  )
}
