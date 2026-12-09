// レコードの行の中身とページ(見た目.md の「レコードの行の形」・表 LV・表 RV)。
// 行 = 題 / 2 段目 / 3 段目。段の項目は、行の形(module.rowLayout)があればその項目(項目名を出さない = 表 RV)、無ければ既定の行の形(一覧の列から作る。項目名を出す = 表 LV)。
// 描く処理は 1 つ(RecordRow の RowBody)で、項目ごとの caption で項目名を出すかを決める
import { isShortType } from '../../shared/field-types'
import { rowFieldIds, type RowItem, type RowLayout } from '../../shared/row-layout'
import { unreachable } from '../../shared/must'
import { archivedLabel, displayValue, listColumns, numberShown, type Field } from './vals'

/** 1 ページの行の数 */
const PAGE_SIZE = 10
/** 行の高さの下限(px)。小さい画面は 10 行が入らず少しスクロールする */
const ROW_MIN = 64
const SHORT_MAX = 3
const TEXT_MAX = 2

/** 値の見せ方: バッジ(選択肢 = 選択肢の色かモジュールの色)・あり/なしのバッジ・◯✕? の小さなバッジ・星・数(単位を小さく添える)・ただの字 */
type CellLook = 'option' | 'yes' | 'no' | 'mark-yes' | 'mark-no' | 'mark-unknown' | 'stars' | 'number' | 'plain'
/** 選択肢のバッジ(color = 選択肢の色。null = モジュールの色) */
export type Badge = { text: string; color: string | null }
/**
 * 段の 1 つの項目。key = 段の中で重ならない名前。caption = 項目名(出さないなら null)。text = 字の全部(関連の短い説明に使う)。
 * badges = 選択肢のバッジ(選んだ順に 1 つずつ。選択肢でなければ null)。unit = 数の後ろに小さく添える単位
 */
export type Cell = { key: string; caption: string | null; text: string; look: CellLook; badges: Badge[] | null; unit: string | null }
export type RowModule = { fields: readonly Field[]; rowLayout: RowLayout | null }
type Vals = Readonly<Record<string, unknown>>

const valueOf = (f: Field, vals: Vals) => (f.archived ? undefined : vals[String(f.id)])

/** 選んだ選択肢のバッジ(選んだ順。廃止した選択肢は「廃止」と添える = テーブル VS の VS6) */
function optionBadges(f: Field, v: unknown): Badge[] {
  return (Array.isArray(v) ? v : [v]).map((id) => {
    const o = f.options.find((x) => x.id === id)
    return o === undefined ? { text: String(id), color: null } : { text: archivedLabel(o), color: o.color }
  })
}

/** 既定の行の形の項目(表 LV。項目名を出す) */
function captionCell(f: Field, v: unknown): Cell {
  const base = { key: String(f.id), caption: f.label, badges: null, unit: null }
  switch (f.type) {
    case 'enum':
      return { ...base, text: displayValue(f, v), look: 'option', badges: optionBadges(f, v) }
    case 'rating':
      return { ...base, text: displayValue(f, v), look: 'stars' }
    case 'tristate':
      return { ...base, text: displayValue(f, v), look: v === 'yes' ? 'yes' : v === 'no' ? 'no' : 'plain' }
    case 'integer':
    case 'decimal':
      return { ...base, text: numberShown(f, v), look: 'number', unit: f.unit }
    case 'text':
    case 'date':
    case 'relation': // 行に来ない(listColumns と行の形の検査が除く)
      return { ...base, text: displayValue(f, v), look: 'plain' }
    default:
      return unreachable(f.type)
  }
}

/** 書いた行の形の field の項目(表 RV の RV2〜RV9。項目名を出さない) */
function layoutCell(f: Field, v: unknown): Cell {
  const cell = { ...captionCell(f, v), caption: null }
  if (f.type !== 'tristate') return cell
  // RV4〜RV6: ◯✕? と短い名前
  const name = f.shortLabel ?? f.label
  return v === 'yes' ? { ...cell, text: `◯${name}`, look: 'mark-yes' } : v === 'no' ? { ...cell, text: `✕${name}`, look: 'mark-no' } : { ...cell, text: `?${name}`, look: 'mark-unknown' }
}

/** range の項目(表 RV の RV10〜RV13) */
function rangeCell(lo: Field, hi: Field, vals: Vals): Cell | null {
  const a = valueOf(lo, vals)
  const b = valueOf(hi, vals)
  if (a === undefined && b === undefined) return null // RV13
  const key = `${lo.id}-${hi.id}`
  const base = { key, caption: null, look: 'number' as const, badges: null }
  if (a === undefined) return { ...base, text: `〜${numberShown(hi, b)}`, unit: hi.unit } // RV12
  if (b === undefined) return { ...base, text: `${numberShown(lo, a)}〜`, unit: lo.unit } // RV11
  // RV10: 単位が同じか片方だけなら後ろに 1 つ、違えばそれぞれの値の後ろ
  if (lo.unit === null || hi.unit === null || lo.unit === hi.unit) return { ...base, text: `${numberShown(lo, a)}〜${numberShown(hi, b)}`, unit: lo.unit ?? hi.unit }
  return { ...base, text: `${numberShown(lo, a)}${lo.unit}〜${numberShown(hi, b)}`, unit: hi.unit }
}

function itemCell(item: RowItem, byId: ReadonlyMap<number, Field>, vals: Vals): Cell | null {
  if ('range' in item) {
    const lo = byId.get(item.range[0])
    const hi = byId.get(item.range[1])
    return lo && hi ? rangeCell(lo, hi, vals) : null
  }
  const f = byId.get(item.field)
  const v = f === undefined ? undefined : valueOf(f, vals)
  return f === undefined || v === undefined ? null : layoutCell(f, v) // RV1
}

/** 既定の行の形の 2 段目と 3 段目(表 LV。columns = listColumns の結果。値の無い列は飛ばし、型ごとの数で打ち切る) */
export function rowCells(columns: readonly Field[], vals: Vals): { short: Cell[]; text: Cell[] } {
  const short: Cell[] = []
  const text: Cell[] = []
  for (const f of columns) {
    const v = vals[String(f.id)]
    if (v === undefined) continue // LV8
    const to = isShortType(f.type) ? short : text
    const max = to === short ? SHORT_MAX : TEXT_MAX
    if (to.length < max) to.push(captionCell(f, v))
  }
  return { short, text }
}

/** 行の 2 段目と 3 段目(行の形があれば表 RV、無ければ表 LV)。項目の出ない段は空の配列 */
export function rowLines(module: RowModule, vals: Vals): Cell[][] {
  if (module.rowLayout === null) {
    const { short, text } = rowCells(listColumns(module.fields), vals)
    return [short, text]
  }
  const byId = new Map(module.fields.map((f) => [f.id, f]))
  return module.rowLayout.lines.map((line) => line.flatMap((item) => itemCell(item, byId, vals) ?? []))
}

/** 行に出すフィールド(のぞき見の主な項目 = 表 PK の PK1。範囲は 2 つとも) */
export function rowFields(module: RowModule): Field[] {
  const byId = new Map(module.fields.map((f) => [f.id, f]))
  return rowFieldIds(module.rowLayout, module.fields).flatMap((id) => byId.get(id) ?? [])
}

/** 項目を 1 つの字にする(関連の箱の短い説明。単位を添える) */
export const cellText = (c: Cell) => `${c.text}${c.unit ?? ''}`

/** 行を PAGE_SIZE ずつのページに分ける(行が無ければページも無い) */
export function toPages<T>(rows: readonly T[], size = PAGE_SIZE): T[][] {
  const pages: T[][] = []
  for (let i = 0; i < rows.length; i += size) pages.push(rows.slice(i, i + size))
  return pages
}

/** 行の高さ = 使える高さ(一覧の頭から画面下部のメニューまで)÷ 1 ページの行の数。ROW_MIN より低くしない */
export const rowHeight = (avail: number, size = PAGE_SIZE) => Math.max(ROW_MIN, Math.floor(avail / size))
