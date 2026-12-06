// レコードの項目の板(見た目.md の表 RF): 2 列の格子。長い値・URL・関連は 1 行。項目名 = 注記の字、値 = 本文の字。
// 関連の札は押すと のぞき見(表 PK)。消した指す先の札は押せない。onPeek が無ければ押せない札(のぞき見の中)
import { RATING_MAX } from '../../../shared/field-types'
import { refLabel, type FieldCell, type RefChip } from '../../lib/record-view'
import { ModuleMark } from '../app/ModuleMark'
import { unreachable } from '../../../shared/must'

const ALL = { label: '?', icon: null, color: null }

type OnPeek = ((recordId: number) => void) | undefined

export function FieldCells({ cells, onPeek }: { cells: readonly FieldCell[]; onPeek?: OnPeek }) {
  return (
    <dl className="rec-grid">
      {cells.map((c) => (
        <div key={c.field.id} className={c.wide ? 'wide' : undefined}>
          <dt>{c.field.label}</dt>
          <dd>
            <Value cell={c} onPeek={onPeek} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Value({ cell: c, onPeek }: { cell: FieldCell; onPeek: OnPeek }) {
  switch (c.kind) {
    case 'link':
      return (
        <a href={c.href} target="_blank" rel="noopener noreferrer">
          {c.href}
        </a>
      )
    case 'stars':
      return (
        <span className="stars" role="img" aria-label={`${c.value} / ${RATING_MAX}`}>
          {'★'.repeat(c.value)}
          <span className="off">{'★'.repeat(Math.max(0, RATING_MAX - c.value))}</span>
        </span>
      )
    case 'refs':
      return (
        <span className="ref-chips">
          {c.refs.map((r) => (
            <RefChipView key={r.recordId} chip={r} onPeek={onPeek} />
          ))}
        </span>
      )
    case 'text':
      return <span className={c.wide ? 'whitespace-pre-line' : undefined}>{c.text}</span>
    default:
      return unreachable(c)
  }
}

function RefChipView({ chip, onPeek }: { chip: RefChip; onPeek: OnPeek }) {
  const inner = (
    <>
      <ModuleMark module={chip.module ?? ALL} size="row" />
      <span className="truncate">{refLabel(chip)}</span>
    </>
  )
  // 消した指す先は押せない(VS8)
  if (chip.deleted || onPeek === undefined) return <span className="ref-chip">{inner}</span>
  return (
    <button type="button" className="ref-chip" data-variant="chip" aria-haspopup="dialog" onClick={() => onPeek(chip.recordId)}>
      {inner}
    </button>
  )
}
