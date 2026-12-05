import { RecordPages } from '../components/list/RecordPages'
import { SavedChips } from '../components/list/SavedChips'
import { Screen } from '../components/Shell'
import { useModules, useQueryRecords } from '../lib/queries'
import { useSavedFilter } from '../lib/saved-filter'
import { queryOf } from '../lib/saved-search'

/** 条件で探すの件数(API の上限。一覧はページを手元で分ける) */
const QUERY_LIMIT = 200
/** 全部のモジュールをまたぐ空の条件(廃止と非表示のモジュールのレコードは API が除く = テーブル QS の QS5) */
const EVERYTHING = { condition: { op: 'and' as const, children: [] }, limit: QUERY_LIMIT }

/** 横断の一覧(/all。横断のウィジェットの「すべて見る」から ?ss= 付きで来る)。モジュールの一覧と同じ形で、行にモジュールのマークと名前を添える */
export function AllRecords() {
  const filter = useSavedFilter(null)
  const modules = useModules()
  const records = useQueryRecords(filter.kind === 'on' ? queryOf(filter.saved, QUERY_LIMIT) : filter.kind === 'none' ? EVERYTHING : undefined)
  return (
    <Screen title="すべてのモジュール" back="/">
      <SavedChips moduleId={null} state={filter} clearTo="/all" />
      {filter.kind !== 'broken' && <RecordPages records={records} modules={modules.data?.modules ?? []} cross empty="当たるレコードはありません。" />}
    </Screen>
  )
}
