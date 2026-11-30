// 定義を API の形にする(GET /api/modules と、知らないフィールドの断りの detail = 要求 R9 で同じ形を使う)
import type { allOptions, fieldsOfModule } from '../db/modules'
import type { FieldConfig } from '../../shared/field-types'

type FieldRow = ReturnType<typeof fieldsOfModule>['schema']['_zod']['output']
type OptionRow = ReturnType<typeof allOptions>['schema']['_zod']['output']

export const configOf = (f: Pick<FieldRow, 'config'>) => JSON.parse(f.config) as FieldConfig

/** options = そのフィールドの選択肢(廃止を含む。呼び手がフィールドで絞って渡す) */
export const fieldView = (f: FieldRow, options: readonly OptionRow[]) => ({
  id: f.id,
  name: f.name,
  label: f.label,
  description: f.description,
  type: f.type,
  config: configOf(f),
  blockId: f.block_id,
  sortOrder: f.sort_order,
  listOrder: f.list_order,
  archived: f.archived_at !== null,
  options: options.map((o) => ({ id: o.id, label: o.label, sortOrder: o.sort_order, archived: o.archived_at !== null })),
})

/** 選択肢をフィールドの id ごとに分ける */
export function optionsByField(options: readonly OptionRow[]): Map<number, OptionRow[]> {
  const m = new Map<number, OptionRow[]>()
  for (const o of options) m.set(o.field_id, [...(m.get(o.field_id) ?? []), o])
  return m
}
