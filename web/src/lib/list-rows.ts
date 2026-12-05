// 一覧の行の中身とページ(見た目.md の「画面: 一覧とレコード」= モック 18 版)。
// 行 = 題 / 短い値(選択肢・はい/いいえ・評価・数)を 3 つまで / テキストを 2 つまで。出す順は一覧の列の順(list_order)で、型で 2 行目と 3 行目に振り分ける
import type { FieldType } from '../../shared/field-types'
import { displayValue, type Field } from './vals'

/** 1 ページの行の数(2026-12-05 利用者「一覧に 10 レコード」) */
export const PAGE_SIZE = 10
/** 行の高さの下限(px)。小さい画面は 10 行が入らず少しスクロールする */
export const ROW_MIN = 64
const SHORT_MAX = 3
const TEXT_MAX = 2

/** 値の見せ方: 札(選択肢 = モジュールの色・はい・いいえ)・星・ただの字 */
export type CellLook = 'option' | 'yes' | 'no' | 'stars' | 'plain'
export type Cell = { field: Field; text: string; look: CellLook }

/** 2 行目(短い値)に出す型。テキストは 3 行目 */
const SHORT_TYPES: ReadonlySet<FieldType> = new Set(['enum', 'tristate', 'rating', 'integer'])

function lookOf(f: Field, v: unknown): CellLook {
  if (f.type === 'enum') return 'option'
  if (f.type === 'rating') return 'stars'
  if (f.type === 'tristate') return v === 'yes' ? 'yes' : v === 'no' ? 'no' : 'plain'
  return 'plain'
}

/** 行の 2 行目と 3 行目の値(columns = listColumns の結果。値の無い列は飛ばし、型ごとの数で打ち切る) */
export function rowCells(columns: readonly Field[], vals: Readonly<Record<string, unknown>>): { short: Cell[]; text: Cell[] } {
  const short: Cell[] = []
  const text: Cell[] = []
  for (const f of columns) {
    const v = vals[String(f.id)]
    if (v === undefined) continue
    const to = SHORT_TYPES.has(f.type as FieldType) ? short : text
    const max = to === short ? SHORT_MAX : TEXT_MAX
    if (to.length < max) to.push({ field: f, text: displayValue(f, v), look: lookOf(f, v) })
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
