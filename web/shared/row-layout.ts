// レコードの行の形(データモデル §2.24・見た目.md の表 LV・表 RV)。行に出すフィールドを読む 1 か所(行・関連の短い説明・のぞき見・テーブル RD の RD5 が通す)。
// 形の検査は shared/contracts の rowLayout(LY1)、モジュールのフィールドとの突き合わせ(LY3〜LY6)は layoutProblem

/** 段の数と、1 段の項目の数の上限(LY1) */
export const ROW_LINES_MAX = 2
export const ROW_ITEMS_MAX = 4

export type RowItem = { field: number } | { range: [number, number] }
export type RowLayout = { lines: RowItem[][] }

/** 行の形が使うフィールドの id(項目の順。range は下限・上限の順) */
export const itemFieldIds = (item: RowItem): number[] => ('field' in item ? [item.field] : [...item.range])
export const layoutFieldIds = (layout: RowLayout): number[] => layout.lines.flatMap((line) => line.flatMap(itemFieldIds))

/** 突き合わせに要るフィールドの事実 */
type FieldFacts = { id: number; type: string; listOrder: number | null; archived: boolean }

/**
 * 行に出すフィールドの id(順は行に出す順)。行の形があればその項目のフィールド(廃止を除く)、無ければ一覧の列 = list_order のある有効なフィールド(関連を除く。list_order の順)
 */
export function rowFieldIds(layout: RowLayout | null, fields: readonly FieldFacts[]): number[] {
  const live = fields.filter((f) => !f.archived && f.type !== 'relation')
  if (layout !== null) {
    const ids = new Set(live.map((f) => f.id))
    return layoutFieldIds(layout).filter((id) => ids.has(id))
  }
  return live
    .filter((f) => f.listOrder !== null)
    .sort((a, b) => (a.listOrder as number) - (b.listOrder as number) || a.id - b.id)
    .map((f) => f.id)
}

/** 書く行の形がそのモジュールのフィールドに合うか(LY3〜LY6。合えば null)。fields = そのモジュールのフィールド(廃止を含む) */
export function layoutProblem(layout: RowLayout, fields: readonly Pick<FieldFacts, 'id' | 'type'>[]): 'not_in_module' | 'relation' | 'duplicate' | 'range_type' | null {
  const byId = new Map(fields.map((f) => [f.id, f]))
  const ids = layoutFieldIds(layout)
  if (ids.some((id) => !byId.has(id))) return 'not_in_module' // LY3
  if (ids.some((id) => byId.get(id)?.type === 'relation')) return 'relation' // LY4
  if (new Set(ids).size !== ids.length) return 'duplicate' // LY5
  const ranges = layout.lines.flat().flatMap((item) => ('range' in item ? [...item.range] : []))
  if (ranges.some((id) => byId.get(id)?.type !== 'integer')) return 'range_type' // LY6
  return null
}

/**
 * 単位と短い名前を、使わない型のフィールドに書こうとしているか(テーブル DF の DF4。データモデル §2.24)。
 * 単位 = integer・decimal、短い名前 = tristate だけ。null(消す)と送らない(undefined)はどの型でもよい
 */
export const looksMisplaced = (type: string, patch: { unit?: string | null; shortLabel?: string | null }) =>
  (patch.unit != null && type !== 'integer' && type !== 'decimal') || (patch.shortLabel != null && type !== 'tristate')
