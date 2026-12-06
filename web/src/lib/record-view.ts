// レコードの画面(見た目.md の「画面: 一覧とレコード」)が応答から作るもの: 箱の頭(表 RG)・ブロックのタブ(表 RT)・
// 項目の出し方(表 RF)・関連の箱(表 RL)。部品はこの関数を呼ぶだけにする(DOM を使わない単体テストで表の各行を通す)
import type { Res } from '../../shared/contracts'
import { emptyFilter, filterPath, type Module } from './filter'
import { rowCells } from './list-rows'
import { archivedLabel, blockGroups, deletedTitle, displayValue, listColumns, type Field } from './vals'
import { unreachable } from '../../shared/must'

type Detail = Res<'GET /api/records/:recordId'>

/** 関連の札・関連の行の 1 つ(指す先のモジュールのマークと題。消した指す先は押せない = VS8) */
export type RefChip = { recordId: number; title: string; module: Module | undefined; deleted: boolean }

/** 項目の出し方(表 RF)。wide = 2 列をまたいで 1 行 */
export type FieldCell =
  | { field: Field; wide: boolean; kind: 'text'; text: string }
  | { field: Field; wide: true; kind: 'link'; href: string }
  | { field: Field; wide: false; kind: 'stars'; value: number }
  | { field: Field; wide: true; kind: 'refs'; refs: RefChip[] }

/** 長い字(改行がある・この字数より長い)は 1 行に出す(表 RF の RF2) */
const SHORT_TEXT = 20
const URL_TEXT = /^https?:\/\/\S+$/i

/** 関連の札の題(消した指す先は「削除済み」・指す先のモジュールが廃止なら「廃止」と添える = VS8・VS2) */
export const refLabel = (r: RefChip) => (r.deleted ? deletedTitle(r.title) : archivedLabel({ label: r.title, archived: r.module?.archived === true }))

/** 1 つのフィールドの出し方(表 RF)。値が無ければ undefined(RF10) */
export function fieldCell(field: Field, record: Pick<Detail, 'vals' | 'refs'>, modules: readonly Module[]): FieldCell | undefined {
  if (field.type === 'relation') {
    const refs = record.refs.filter((r) => r.fieldId === field.id).map((r) => ({ recordId: r.recordId, title: r.title, module: modules.find((m) => m.id === r.moduleId), deleted: r.deleted }))
    return refs.length === 0 ? undefined : { field, wide: true, kind: 'refs', refs }
  }
  const v = record.vals[String(field.id)]
  if (v === undefined || v === null) return undefined
  switch (field.type) {
    case 'text': {
      const s = String(v)
      if (URL_TEXT.test(s)) return { field, wide: true, kind: 'link', href: s }
      return { field, wide: s.includes('\n') || [...s].length > SHORT_TEXT, kind: 'text', text: s }
    }
    case 'rating':
      return { field, wide: false, kind: 'stars', value: Number(v) }
    case 'integer':
    case 'decimal':
    case 'date':
    case 'tristate':
    case 'enum':
      // 数・日付・三値・選択肢(複数は「・」でつなぎ 1 行)
      return { field, wide: Array.isArray(v), kind: 'text', text: displayValue(field, v, '・') }
    default:
      return unreachable(field.type)
  }
}

/** 箱のタブ(表 RT)。memo = 本文(Markdown で描く) */
type RecordTab = { key: string; label: string; cells: FieldCell[] } | { key: 'memo'; label: 'メモ'; body: string }

/** タブの並び: 基本(ブロックの外)→ ブロックの並び → メモ。出す値の無いまとまりは出さない */
export function recordTabs(module: Pick<Module, 'fields' | 'blocks'>, record: Pick<Detail, 'vals' | 'refs' | 'body'>, modules: readonly Module[]): RecordTab[] {
  const tabs: RecordTab[] = blockGroups(
    module.fields.filter((f) => !f.archived),
    module.blocks,
  )
    .map((g) => ({ key: g.block === null ? 'basic' : `b${g.block.id}`, label: g.block?.name ?? '基本', cells: g.fields.flatMap((f) => fieldCell(f, record, modules) ?? []) }))
    .filter((t) => t.cells.length > 0)
  return record.body.trim() === '' ? tabs : [...tabs, { key: 'memo', label: 'メモ', body: record.body }]
}

/** タブの列を出すか(タブが 1 つなら板だけ = RT7。0 なら板も出さない = RT6) */
export const showsTabList = (tabs: readonly RecordTab[]) => tabs.length > 1

/** 直した日(表 RG の RG2)。今年なら「M月D日に直した」、ほかの年は年も付ける(手元の時刻で見る) */
export function updatedText(iso: string, now: Date): string {
  const d = new Date(iso)
  const day = `${d.getMonth() + 1}月${d.getDate()}日`
  return d.getFullYear() === now.getFullYear() ? `${day}に直した` : `${d.getFullYear()}年${day}に直した`
}

/** タグの札の行き先: そのタグの付いたレコードをすべてのモジュールから出す横断の一覧(表 RG の RG4) */
export const tagPath = (tagId: number) => filterPath({ ...emptyFilter(null), leaves: [{ op: 'tag', tagId }] })

/** 関連の箱の行(表 RL の RL6): 題と短い説明(一覧の列の値を表 LV の出す順に先頭から 2 つ) */
type RelatedRow = { recordId: number; title: string; summary: string }
/** 関連の箱のタブ(モジュールごと) */
export type RelatedTab = { module: Module; label: string; rows: RelatedRow[] }

/** つながったレコードの短い説明(値は API が一覧の列だけ返す = データモデルのテーブル RD)。columns = そのモジュールの listColumns */
export function summaryOf(columns: readonly Field[], vals: Readonly<Record<string, unknown>>): string {
  const { short, text } = rowCells(columns, vals)
  return [...short, ...text]
    .slice(0, 2)
    .map((c) => c.text)
    .join('・')
}

/**
 * 関連の箱のタブ(表 RL)。指す先(消したもの・廃止したフィールドで指すものを除く)と指す側を、レコードごとに 1 行にまとめてモジュールで分ける。並びはメニューの順。
 * 指す側が廃止したフィールドだけで指していれば、題に「廃止」と添える(RL7・データモデル §2.7 の注)
 */
export function relatedTabs(module: Pick<Module, 'fields'>, record: Pick<Detail, 'refs' | 'referencedBy'>, modules: readonly Module[]): RelatedTab[] {
  const shown = new Set(module.fields.filter((f) => !f.archived).map((f) => f.id))
  const archivedFields = new Set(modules.flatMap((m) => m.fields.filter((f) => f.archived).map((f) => f.id)))
  const refs = record.refs.filter((r) => !r.deleted && shown.has(r.fieldId))
  const links = [...refs, ...record.referencedBy]
  // 有効なつながり(指す先と、有効なフィールドで指す側)があるレコード。無ければ題に「(廃止)」
  const live = new Set([...refs, ...record.referencedBy.filter((l) => !archivedFields.has(l.fieldId))].map((l) => l.recordId))
  // 一覧の列はモジュールごとに 1 回だけ求める
  const columns = new Map(modules.map((m) => [m.id, listColumns(m.fields)]))
  const byModule = new Map<number, Map<number, RelatedRow>>()
  for (const l of links) {
    const rows = byModule.get(l.moduleId) ?? new Map<number, RelatedRow>()
    byModule.set(l.moduleId, rows)
    if (!rows.has(l.recordId))
      rows.set(l.recordId, { recordId: l.recordId, title: archivedLabel({ label: l.title, archived: !live.has(l.recordId) }), summary: summaryOf(columns.get(l.moduleId) ?? [], l.vals) })
  }
  return modules
    .filter((m) => byModule.has(m.id))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)
    .map((m) => ({ module: m, label: archivedLabel(m), rows: [...(byModule.get(m.id)?.values() ?? [])] }))
}
