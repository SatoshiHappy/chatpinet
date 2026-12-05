// レコードの一覧(モジュールの一覧・横断の一覧)。2 行目は呼び手が決める(一覧の列の値 = テーブル VS の VS3 か、横断ではモジュール名)
import type { UseQueryResult } from '@tanstack/react-query'
import { Link } from 'react-router'
import type { Res } from '../../shared/contracts'
import { Loading } from './Shell'

type Result = Res<'POST /api/records/query'>
type Row = Result['records'][number]

/** 読み込み・誤り・空・行の一覧。total を持つ結果(条件で探す)は、先頭の分だけを出していると添える */
export function RecordList({ records, empty, second }: { records: UseQueryResult<{ records: Row[]; total?: number }>; empty: string; second: (r: Row) => string | undefined }) {
  if (records.isPending) return <Loading />
  if (records.isError) return <p className="error">読み込めませんでした。</p>
  const { records: rows, total } = records.data
  if (rows.length === 0) return <p className="empty">{empty}</p>
  return (
    <>
      <ul className="list" aria-label="レコード">
        {rows.map((r) => {
          const meta = second(r)
          return (
            <li key={r.id}>
              <Link to={`/r/${r.id}`}>
                <span>
                  {r.title}
                  {meta !== undefined && meta !== '' && <small className="hint">{meta}</small>}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
      {/* 条件で探すは先頭の 50 件まで(続きを読むのは絞り込みの画面と一緒に作る) */}
      {total !== undefined && total > rows.length && <p className="hint">先頭の {rows.length} 件を出しています(全部で {total} 件)。</p>}
    </>
  )
}
