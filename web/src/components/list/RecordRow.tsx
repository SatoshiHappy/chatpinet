// 一覧の 1 行(見た目.md の「画面: 一覧とレコード」): 1 行目 = 題、2 行目 = 短い値を 3 つまで、3 行目 = テキストを 2 つまで。
// 値は 項目名(10.5・補助の字)と値(12・主の字・太字)の組。選択肢 = モジュールの色の札、はい/いいえ = 緑と灰の札、星 = モジュールの色。
// 横断の一覧では左にモジュールのマーク、2 行目の頭にモジュール名(モジュールの色の字)。行の高さは一覧が決める(--rowh)
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import type { Res } from '../../../shared/contracts'
import { rowCells, type Cell } from '../../lib/list-rows'
import type { Field } from '../../lib/vals'
import { ModuleMark } from '../app/ModuleMark'

export type Row = Res<'POST /api/records/query'>['records'][number]
export type Module = Res<'GET /api/modules'>['modules'][number]

/** 値の札の形(型ごと) */
const PILL = 'inline-block rounded-full px-1.75 py-0.5 text-note leading-none font-bold'
const LOOKS: Record<Cell['look'], string> = {
  option: `${PILL} bg-(--mc-bg) text-(--mc-fg)`,
  yes: `${PILL} bg-secondary text-primary`,
  no: `${PILL} bg-chip font-medium text-muted-foreground`,
  stars: 'text-note text-(--mc-fg)',
  plain: '',
}

function Pair({ cell, text }: { cell: Cell; text?: boolean }) {
  return (
    <span className={`inline-flex items-baseline gap-1 ${text ? 'min-w-0 flex-[0_1_auto]' : 'flex-none'}`}>
      <span className="flex-none text-note text-muted-foreground">{cell.field.label}</span>
      <span className={`text-label ${text ? 'truncate font-medium' : 'font-bold'}`}>
        <span className={LOOKS[cell.look]}>{cell.text}</span>
      </span>
    </span>
  )
}

/** module = 行のモジュール(横断の一覧では cross = true でマークと名前を出す)。columns = そのモジュールの一覧の列 */
export function RecordRow({ row, module, columns, cross }: { row: Row; module: Module | undefined; columns: readonly Field[]; cross: boolean }) {
  const { short, text } = rowCells(columns, row.vals)
  return (
    <li data-module-color={module?.color ?? 'unset'}>
      <Link
        to={`/r/${row.id}`}
        data-record-id={row.id}
        className="record-row box-border flex h-(--rowh,72px) items-center gap-2 py-1.5 pr-3 pl-3.5 text-foreground no-underline"
      >
        {cross && module !== undefined && <ModuleMark module={module} size="row" />}
        <span className="grid min-w-0 flex-1 gap-0.5 leading-[1.3]">
          <span className="truncate text-body font-bold">{row.title}</span>
          {(cross || short.length > 0) && (
            <span className="flex items-center gap-x-3 overflow-hidden whitespace-nowrap">
              {cross && <span className="flex-none text-label font-bold text-(--mc-fg)">{module?.label ?? ''}</span>}
              {short.map((c) => (
                <Pair key={c.field.id} cell={c} />
              ))}
            </span>
          )}
          {text.length > 0 && (
            <span className="flex gap-x-3 overflow-hidden whitespace-nowrap">
              {text.map((c) => (
                <Pair key={c.field.id} cell={c} text />
              ))}
            </span>
          )}
        </span>
        <ChevronRight aria-hidden="true" className="size-5.5 shrink-0 rounded-full bg-chip p-0.5 text-primary" />
      </Link>
    </li>
  )
}
