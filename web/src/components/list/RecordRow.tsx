// レコードの行(見た目.md の「レコードの行の形」・表 LV・表 RV): 1 段目 = 題、2 段目と 3 段目 = 行の項目(lib/list-rows の rowLines)。
// 項目名のある項目は 項目名(注記の字)と値の組、無い項目は値だけ(バッジ・星・数と単位)。選択肢のバッジは選択肢の色(無ければモジュールの色)。
// 横断の一覧では左にモジュールのマーク、2 段目の頭にモジュール名(モジュールの色の字)。一覧の行の高さは一覧が決める(--rowh)。ホームのウィジェットも RowBody で同じ形を出す
import { RowChevron } from '../app/RowChevron'
import { Link } from 'react-router'
import type { Res } from '../../../shared/contracts'
import type { Module } from '../../lib/filter'
import { rowLines, type Cell } from '../../lib/list-rows'
import { ModuleMark } from '../app/ModuleMark'

export type Row = Res<'POST /api/records/query'>['records'][number]

/** 値のバッジと字の形(見せ方ごと) */
const PILL = 'inline-block rounded-full px-1.75 py-0.5 text-note leading-none font-semibold'
const LOOKS: Record<Cell['look'], string> = {
  option: `${PILL} bg-(--mc-bg) text-(--mc-fg)`,
  yes: `${PILL} bg-secondary text-primary`,
  no: `${PILL} bg-chip text-muted-foreground`,
  'mark-yes': `${PILL} bg-secondary text-primary`,
  'mark-no': `${PILL} bg-(--mc-bg) text-(--mc-fg)`,
  'mark-unknown': `${PILL} bg-(--mc-bg) text-(--mc-fg)`,
  stars: 'text-note text-(--mc-fg)',
  number: 'tabular-nums',
  plain: '',
}
/** ◯✕? のバッジの色(✕ = 灰・? = 黄。ほかは行のモジュールの色のまま) */
const MARK_COLORS: Partial<Record<Cell['look'], string>> = { 'mark-no': 'gray', 'mark-unknown': 'yellow' }

function Value({ cell }: { cell: Cell }) {
  // 選択肢は選んだ順に 1 つずつのバッジ(選択肢の色。無ければ行のモジュールの色 = 表 LV の LV1・表 RV の RV2)
  if (cell.badges !== null)
    return (
      <span className="inline-flex gap-1">
        {cell.badges.map((b, i) => (
          <span key={i} className={LOOKS[cell.look]} data-module-color={b.color ?? undefined}>
            {b.text}
          </span>
        ))}
      </span>
    )
  return (
    <span className={LOOKS[cell.look]} data-module-color={MARK_COLORS[cell.look]}>
      {cell.text}
      {cell.unit !== null && <small className="ml-px text-note font-normal text-muted-foreground">{cell.unit}</small>}
    </span>
  )
}

function Item({ cell, wide }: { cell: Cell; wide: boolean }) {
  if (cell.caption === null)
    return (
      <span className={`text-label font-semibold ${wide ? 'min-w-0 truncate' : 'flex-none'}`}>
        <Value cell={cell} />
      </span>
    )
  return (
    <span className={`inline-flex items-baseline gap-1 ${wide ? 'min-w-0 flex-[0_1_auto]' : 'flex-none'}`}>
      <span className="flex-none text-note text-muted-foreground">{cell.caption}</span>
      <span className={`text-label font-medium ${wide ? 'truncate' : ''}`}>
        <Value cell={cell} />
      </span>
    </span>
  )
}

/** 行の中身(題と段)。module = 行のモジュール(横断のときは cross = true で 2 段目の頭にモジュール名) */
export function RowBody({ title, vals, module, cross }: { title: string; vals: Row['vals']; module: Module | undefined; cross: boolean }) {
  const [second = [], third = []] = module === undefined ? [] : rowLines(module, vals)
  // 項目名を出す段は間を広くとる(値の組どうしを見分ける)
  const gap = (line: Cell[]) => (line.some((c) => c.caption !== null) ? 'gap-x-3' : 'gap-x-2')
  return (
    <span className="grid min-w-0 flex-1 gap-0.5 leading-[1.3]">
      <span className="truncate text-body font-bold">{title}</span>
      {(cross || second.length > 0) && (
        <span className={`flex items-center overflow-hidden whitespace-nowrap ${gap(second)}`}>
          {cross && <span className="flex-none text-label font-bold text-(--mc-fg)">{module?.label ?? ''}</span>}
          {second.map((c) => (
            <Item key={c.key} cell={c} wide={c.look === 'plain'} />
          ))}
        </span>
      )}
      {third.length > 0 && (
        <span className={`flex items-center overflow-hidden whitespace-nowrap ${gap(third)}`}>
          {third.map((c) => (
            <Item key={c.key} cell={c} wide={c.look === 'plain'} />
          ))}
        </span>
      )}
    </span>
  )
}

/** 一覧の行(module = 行のモジュール。横断の一覧では cross = true でマークと名前を出す) */
export function RecordRow({ row, module, cross }: { row: Row; module: Module | undefined; cross: boolean }) {
  return (
    <li data-module-color={module?.color ?? 'unset'}>
      <Link
        to={`/r/${row.id}`}
        data-record-id={row.id}
        className="record-row box-border flex h-(--rowh,72px) items-center gap-2 py-1.5 pr-3 pl-3.5 text-foreground no-underline"
      >
        {cross && module !== undefined && <ModuleMark module={module} size="row" />}
        <RowBody title={row.title} vals={row.vals} module={module} cross={cross} />
        <RowChevron />
      </Link>
    </li>
  )
}
