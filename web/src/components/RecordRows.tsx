// レコードの一覧の行(モジュールの一覧・横断の一覧)。2 行目 = 一覧の列の値(テーブル VS の VS3)か、横断ではモジュール名
import { Link } from 'react-router'
import type { Res } from '../../shared/contracts'
import { displayValue, listColumns, type Field } from '../lib/vals'

type Row = Res<'POST /api/records/query'>['records'][number]

export function RecordRows({ records, fields, moduleLabel }: { records: readonly Row[]; fields?: readonly Field[]; moduleLabel?: (moduleId: number) => string }) {
  // 関連は一覧の行に値を持たないので出さない(vals に無い = データモデル §2 の 6)
  const columns = listColumns(fields ?? [])
  return (
    <ul className="list" aria-label="レコード">
      {records.map((r) => {
        const meta = moduleLabel ? [moduleLabel(r.moduleId)] : columns.filter((f) => r.vals[String(f.id)] !== undefined).map((f) => `${f.label} ${displayValue(f, r.vals[String(f.id)])}`)
        return (
          <li key={r.id}>
            <Link to={`/r/${r.id}`}>
              <span>
                {r.title}
                {meta.length > 0 && meta[0] !== '' && <small className="hint">{meta.join('・')}</small>}
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
