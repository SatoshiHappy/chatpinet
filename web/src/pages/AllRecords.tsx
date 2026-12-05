import { RecordRows } from '../components/RecordRows'
import { SavedFilterBar } from '../components/SavedFilter'
import { Loading, Screen } from '../components/Shell'
import { useModules, useQueryRecords } from '../lib/queries'
import { useSavedFilter } from '../lib/saved-filter'
import { queryOf } from '../lib/saved-search'
import { More } from './ModulePage'

/** 全部のモジュールをまたぐ空の条件(廃止と非表示のモジュールのレコードは API が除く = テーブル QS の QS5) */
const EVERYTHING = { condition: { op: 'and' as const, children: [] } }

/** 横断の一覧(/all。横断のウィジェットの「すべて見る」から ?ss= 付きで来る)。行にモジュール名を添える */
export function AllRecords() {
  const filter = useSavedFilter(null)
  const modules = useModules()
  const records = useQueryRecords(filter.kind === 'on' ? queryOf(filter.saved) : filter.kind === 'none' ? EVERYTHING : undefined)
  const label = (id: number) => modules.data?.modules.find((m) => m.id === id)?.label ?? ''
  return (
    <Screen title="すべてのモジュール" back="/">
      <SavedFilterBar state={filter} clearTo="/all" />
      {filter.kind === 'broken' ? null : filter.kind === 'loading' || records.isPending ? (
        <Loading />
      ) : records.isError ? (
        <p className="error">読み込めませんでした。</p>
      ) : records.data.records.length === 0 ? (
        <p className="empty">当たるレコードはありません。</p>
      ) : (
        <>
          <RecordRows records={records.data.records} moduleLabel={label} />
          <More shown={records.data.records.length} total={records.data.total} />
        </>
      )}
    </Screen>
  )
}
