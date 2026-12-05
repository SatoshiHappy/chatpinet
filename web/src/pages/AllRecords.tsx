import { FilterButton } from '../components/list/FilterDialog'
import { RecordPages } from '../components/list/RecordPages'
import { SavedChips } from '../components/list/SavedChips'
import { Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { useModules, useQueryRecords } from '../lib/queries'
import { filterOfState, queryOfState, useSavedFilter } from '../lib/saved-filter'

/** 横断の一覧(/all。横断のウィジェットの「すべて見る」から ?ss= 付きで来る)。モジュールの一覧と同じ形で、行にモジュールのマークと名前を添える。
 *  何も当てていなければ全部のモジュールをまたぐ空の条件(廃止と非表示のモジュールのレコードは API が除く = テーブル QS の QS5) */
export function AllRecords() {
  const filter = useSavedFilter(null, 'open')
  const modules = useModules()
  const records = useQueryRecords(queryOfState(filter, null))
  return (
    <Screen title="すべてのモジュール" back="/">
      <SearchBox>
        <FilterButton initial={filterOfState(filter, null)} />
      </SearchBox>
      <SavedChips moduleId={null} state={filter} clearTo="/all" />
      {filter.kind !== 'broken' && <RecordPages records={records} modules={modules.data?.modules ?? []} cross empty="当たるレコードはありません。" />}
    </Screen>
  )
}
