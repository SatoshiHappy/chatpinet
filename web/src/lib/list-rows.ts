// 一覧の行の中身とページ(見た目.md の「画面: 一覧とレコード」)。
// 行 = 題 / 短い値(型の表 FIELD_TYPES の short = 選択肢・はい/いいえ・評価・数・日付)を 3 つまで / テキストを 2 つまで。出す順は一覧の列の順(list_order)で、型で 2 行目と 3 行目に振り分ける
import { isShortType } from '../../shared/field-types'
import { columnValues, type Field } from './vals'
import { unreachable } from '../../shared/must'

/** 1 ページの行の数(2026-12-05 利用者「一覧に 10 レコード」) */
const PAGE_SIZE = 10
/** 行の高さの下限(px)。小さい画面は 10 行が入らず少しスクロールする */
const ROW_MIN = 64
const SHORT_MAX = 3
const TEXT_MAX = 2

/** 値の見せ方: 札(選択肢 = モジュールの色・はい・いいえ)・星・ただの字 */
type CellLook = 'option' | 'yes' | 'no' | 'stars' | 'plain'
export type Cell = { field: Field; text: string; look: CellLook }

function lookOf(f: Field, v: unknown): CellLook {
  switch (f.type) {
    case 'enum':
      return 'option'
    case 'rating':
      return 'stars'
    case 'tristate':
      return v === 'yes' ? 'yes' : v === 'no' ? 'no' : 'plain'
    case 'text':
    case 'integer':
    case 'decimal':
    case 'date':
    case 'relation': // 一覧の列に出さない(listColumns が除く)
      return 'plain'
    default:
      return unreachable(f.type)
  }
}

/** 行の 2 行目と 3 行目の値(columns = listColumns の結果。値の無い列は飛ばし、型ごとの数で打ち切る) */
export function rowCells(columns: readonly Field[], vals: Readonly<Record<string, unknown>>): { short: Cell[]; text: Cell[] } {
  const short: Cell[] = []
  const text: Cell[] = []
  for (const { field: f, text: shown } of columnValues(columns, vals)) {
    const to = isShortType(f.type) ? short : text
    const max = to === short ? SHORT_MAX : TEXT_MAX
    if (to.length < max) to.push({ field: f, text: shown, look: lookOf(f, vals[String(f.id)]) })
  }
  return { short, text }
}

/** 行を PAGE_SIZE ずつのページに分ける(行が無ければページも無い) */
export function toPages<T>(rows: readonly T[], size = PAGE_SIZE): T[][] {
  const pages: T[][] = []
  for (let i = 0; i < rows.length; i += size) pages.push(rows.slice(i, i + size))
  return pages
}

/** 行の高さ = 使える高さ(一覧の頭から画面下部のメニューまで)÷ 1 ページの行の数。ROW_MIN より低くしない */
export const rowHeight = (avail: number, size = PAGE_SIZE) => Math.max(ROW_MIN, Math.floor(avail / size))
