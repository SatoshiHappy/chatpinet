import { Link, useParams } from 'react-router'
import { RecordRows } from '../components/RecordRows'
import { SavedFilterBar } from '../components/SavedFilter'
import { Loading, Screen } from '../components/Shell'
import { SearchBox } from '../components/SearchBox'
import { useModule, useQueryRecords, useRecords } from '../lib/queries'
import { useSavedFilter } from '../lib/saved-filter'
import { queryOf } from '../lib/saved-search'

export function ModulePage() {
  const moduleId = Number(useParams().moduleId)
  const { module: mod } = useModule(moduleId)
  const filter = useSavedFilter(moduleId)
  // 保存条件を当てていれば条件で探す(先頭の 50 件)。当てていなければモジュールの全部
  const plain = useRecords(moduleId)
  const filtered = useQueryRecords(filter.kind === 'on' ? queryOf(filter.saved) : undefined)
  const records = filter.kind === 'none' ? plain : filtered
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
      {filter.kind === 'broken' ? null : filter.kind === 'loading' || records.isPending ? (
        <Loading />
      ) : records.isError ? (
        <p className="error">読み込めませんでした。</p>
      ) : records.data.records.length === 0 ? (
        <p className="empty">{filter.kind === 'on' ? '当たるレコードはありません。' : 'レコードがまだありません。'}</p>
      ) : (
        <>
          <RecordRows records={records.data.records} fields={mod?.fields} />
          {filtered.data && filter.kind === 'on' && <More shown={filtered.data.records.length} total={filtered.data.total} />}
        </>
      )}
    </Screen>
  )
}

/** 条件で探すは先頭の 50 件まで(続きを読むのは絞り込みの画面と一緒に作る) */
export function More({ shown, total }: { shown: number; total: number }) {
  return total > shown ? <p className="hint">先頭の {shown} 件を出しています(全部で {total} 件)。</p> : null
}
