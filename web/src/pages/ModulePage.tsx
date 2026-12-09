import { useParams } from 'react-router'
import { FilterButton } from '../components/list/FilterDialog'
import { RecordPages } from '../components/list/RecordPages'
import { SavedChips } from '../components/list/SavedChips'
import { Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { ViewTabs } from '../components/views/ViewTabs'
import { useModule, useQueryRecords, useRecords } from '../lib/queries'
import { filterOfState, listModuleOf, queryOfState, showsSearch, useSavedFilter } from '../lib/saved-filter'

/** モジュールの一覧(見た目.md の「画面: 一覧とレコード」): ビューの切り替えのピル(「画面: ビュー」の表 VT)→ 検索 → 保存条件のチップ → ページの帯と 9 件(PAGE_SIZE)ずつのページ */
export function ModulePage() {
  const moduleId = Number(useParams().moduleId)
  const definitions = useModule(moduleId)
  const mod = definitions.module
  const listModule = listModuleOf(definitions)
  const filter = useSavedFilter(moduleId, listModule)
  // 保存条件か絞り込みを当てていれば条件で探す(先頭の 200 件)。当てていなければモジュールの全部
  const plain = useRecords(moduleId, filter.kind === 'none')
  const filtered = useQueryRecords(filter.kind === 'none' ? undefined : queryOfState(filter, moduleId))
  return (
    <Screen title={mod?.label ?? ''} back="/" tabs={{ kind: 'list', module: moduleId }}>
      <ViewTabs moduleId={moduleId} open={null} />
      {/* 廃止したモジュールのレコードは検索に出ない(テーブル VS の VS2)ので、検索の箱と保存条件のチップを出さない(定義を読むまでも = 表 FL の FL7・FL8) */}
      {showsSearch(listModule) && (
        <>
          <SearchBox moduleId={moduleId}>
            <FilterButton initial={filterOfState(filter, moduleId)} />
          </SearchBox>
          <SavedChips moduleId={moduleId} state={filter} clearTo={`/m/${moduleId}`} />
        </>
      )}
      {/* 条件を読めなくても、追加はできる */}
      <RecordPages
        records={filter.kind === 'broken' ? undefined : filter.kind === 'none' ? plain : filtered}
        modules={mod === undefined ? [] : [mod]}
        cross={false}
        addTo={`/m/${moduleId}/new`}
        empty={filter.kind === 'none' ? 'レコードがまだありません。' : '当たるレコードはありません。'}
      />
    </Screen>
  )
}
