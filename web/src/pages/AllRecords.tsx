import { RecordList } from '../components/RecordList'
import { SavedFilterBar } from '../components/SavedFilter'
import { Screen } from '../components/Shell'
import { labelsById } from '../lib/menu'
import { useModules, useQueryRecords } from '../lib/queries'
import { useSavedFilter } from '../lib/saved-filter'
import { queryOf } from '../lib/saved-search'

/** 全部のモジュールをまたぐ空の条件(廃止と非表示のモジュールのレコードは API が除く = テーブル QS の QS5) */
const EVERYTHING = { condition: { op: 'and' as const, children: [] } }

/** 横断の一覧(/all。横断のウィジェットの「すべて見る」から ?ss= 付きで来る)。行にモジュール名を添える */
export function AllRecords() {
  const filter = useSavedFilter(null)
  const modules = useModules()
  const records = useQueryRecords(filter.kind === 'on' ? queryOf(filter.saved) : filter.kind === 'none' ? EVERYTHING : undefined)
  const labels = labelsById(modules.data?.modules ?? [])
  return (
    <Screen title="すべてのモジュール" back="/">
      <SavedFilterBar state={filter} clearTo="/all" />
      {filter.kind !== 'broken' && <RecordList records={records} empty="当たるレコードはありません。" second={(r) => labels.get(r.moduleId)} />}
    </Screen>
  )
}
