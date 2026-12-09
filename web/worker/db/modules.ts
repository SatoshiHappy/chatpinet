import { z } from 'zod'
import { read, write } from './run'
import { FIELD_TYPE_NAMES, type FieldType } from '../../shared/field-types'

const moduleRow = z.strictObject({
  id: z.number(),
  name: z.string(),
  label: z.string(),
  description: z.string(),
  category: z.string(),
  icon: z.string().nullable(),
  color: z.string().nullable(),
  /** JSON の文字列か null(DB の CHECK がオブジェクトを守る。形は契約の rowLayout) */
  row_layout: z.string().nullable(),
  sort_order: z.number(),
  archived_at: z.string().nullable(),
})
const fieldRow = z.strictObject({
  id: z.number(),
  module_id: z.number(),
  block_id: z.number().nullable(),
  name: z.string(),
  label: z.string(),
  description: z.string(),
  /** 型の表にある名前だけ(型の名前は足すだけ = データモデル §2 の 8。無い名前は読みで落とす = 型を足した後に前の Worker へ切り替えると読めない) */
  type: z.enum(FIELD_TYPE_NAMES),
  /** JSON の文字列(DB の CHECK がオブジェクトを守る) */
  config: z.string(),
  sort_order: z.number(),
  list_order: z.number().nullable(),
  unit: z.string().nullable(),
  short_label: z.string().nullable(),
  archived_at: z.string().nullable(),
})
const blockRow = z.strictObject({ id: z.number(), module_id: z.number(), name: z.string(), sort_order: z.number() })
const optionRow = z.strictObject({ id: z.number(), field_id: z.number(), label: z.string(), color: z.string().nullable(), sort_order: z.number(), archived_at: z.string().nullable() })

const MODULE_COLS = 'id, name, label, description, category, icon, color, row_layout, sort_order, archived_at'
const FIELD_COLS = 'id, module_id, block_id, name, label, description, type, config, sort_order, list_order, unit, short_label, archived_at'
const BLOCK_COLS = 'id, module_id, name, sort_order'
const OPTION_COLS = 'id, field_id, label, color, sort_order, archived_at'

export const allModules = read(`SELECT ${MODULE_COLS} FROM module ORDER BY sort_order, id`, moduleRow)
export const moduleById = read(`SELECT ${MODULE_COLS} FROM module WHERE id = ?`, moduleRow, (id: number) => [id])
export const moduleByName = read(`SELECT ${MODULE_COLS} FROM module WHERE name = ?`, moduleRow, (name: string) => [name])
export const allFields = read(`SELECT ${FIELD_COLS} FROM field ORDER BY module_id, sort_order, id`, fieldRow)
export const fieldsOfModule = read(`SELECT ${FIELD_COLS} FROM field WHERE module_id = ? ORDER BY sort_order, id`, fieldRow, (moduleId: number) => [moduleId])
export const allBlocks = read(`SELECT ${BLOCK_COLS} FROM block ORDER BY module_id, sort_order, id`, blockRow)
export const blockById = read(`SELECT ${BLOCK_COLS} FROM block WHERE id = ?`, blockRow, (id: number) => [id])
export const allOptions = read(`SELECT ${OPTION_COLS} FROM field_option ORDER BY field_id, sort_order, id`, optionRow)
/** そのモジュールのフィールドの選択肢の全部(廃止を含む。値の検査 = テーブル VL の VL9〜VL12) */
export const optionsOfModule = read(
  'SELECT o.id, o.field_id, o.label, o.color, o.sort_order, o.archived_at FROM field_option o JOIN field f ON f.id = o.field_id WHERE f.module_id = ? ORDER BY o.field_id, o.sort_order, o.id',
  optionRow,
  (moduleId: number) => [moduleId],
)

/** 並びは足した順(sort_order = 今の最大 + 1)。名前の重なりは呼び手が読みで断る(UNIQUE は最後の守り) */
export const insertModule = write(
  'INSERT INTO module (name, label, description, category, icon, color, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM module), ?, ?)',
  (v: { name: string; label: string; description: string; category: string; icon: string | null; color: string | null }, now: string) => [
    v.name,
    v.label,
    v.description,
    v.category,
    v.icon,
    v.color,
    now,
    now,
  ],
)
export const insertField = write(
  'INSERT INTO field (module_id, block_id, name, label, description, type, config, sort_order, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM field WHERE module_id = ?1), ?8, ?8)',
  (moduleId: number, v: { blockId: number | null; name: string; label: string; description: string; type: FieldType; config: string }, now: string) => [
    moduleId,
    v.blockId,
    v.name,
    v.label,
    v.description,
    v.type,
    v.config,
    now,
  ],
)
/** 選択肢を足す(並びは足した順) */
export const insertOption = write(
  'INSERT INTO field_option (field_id, label, sort_order, created_at, updated_at) VALUES (?1, ?2, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM field_option WHERE field_id = ?1), ?3, ?3)',
  (fieldId: number, label: string, now: string) => [fieldId, label, now],
)

// ---- 定義を直す・ブロックと選択肢を足す(テーブル DF)。直すは呼び手が行を読んで変える列を重ね、全部の列を書く ----

export const updateModule = write(
  'UPDATE module SET name = ?, label = ?, description = ?, category = ?, icon = ?, color = ?, row_layout = ?, sort_order = ?, archived_at = ?, updated_at = ? WHERE id = ?',
  (
    v: {
      id: number
      name: string
      label: string
      description: string
      category: string
      icon: string | null
      color: string | null
      row_layout: string | null
      sort_order: number
      archived_at: string | null
    },
    now: string,
  ) => [
    v.name,
    v.label,
    v.description,
    v.category,
    v.icon,
    v.color,
    v.row_layout,
    v.sort_order,
    v.archived_at,
    now,
    v.id,
  ],
)

export const blocksOfModule = read(`SELECT ${BLOCK_COLS} FROM block WHERE module_id = ? ORDER BY sort_order, id`, blockRow, (moduleId: number) => [moduleId])
/** ブロックを足す(並びは足した順) */
export const insertBlock = write(
  'INSERT INTO block (module_id, name, sort_order, created_at, updated_at) VALUES (?1, ?2, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM block WHERE module_id = ?1), ?3, ?3)',
  (moduleId: number, name: string, now: string) => [moduleId, name, now],
)
export const updateBlock = write('UPDATE block SET name = ?, sort_order = ?, updated_at = ? WHERE id = ?', (v: { id: number; name: string; sort_order: number }, now: string) => [
  v.name,
  v.sort_order,
  now,
  v.id,
])

export const fieldById = read(`SELECT ${FIELD_COLS} FROM field WHERE id = ?`, fieldRow, (id: number) => [id])
/** 型と config は書かない(変えられない定義 = データモデル §2 の 8) */
export const updateField = write(
  'UPDATE field SET name = ?, label = ?, description = ?, block_id = ?, sort_order = ?, list_order = ?, unit = ?, short_label = ?, archived_at = ?, updated_at = ? WHERE id = ?',
  (
    v: {
      id: number
      name: string
      label: string
      description: string
      block_id: number | null
      sort_order: number
      list_order: number | null
      unit: string | null
      short_label: string | null
      archived_at: string | null
    },
    now: string,
  ) => [v.name, v.label, v.description, v.block_id, v.sort_order, v.list_order, v.unit, v.short_label, v.archived_at, now, v.id],
)

export const optionById = read(`SELECT ${OPTION_COLS} FROM field_option WHERE id = ?`, optionRow, (id: number) => [id])
export const optionsOfField = read(`SELECT ${OPTION_COLS} FROM field_option WHERE field_id = ? ORDER BY sort_order, id`, optionRow, (fieldId: number) => [
  fieldId,
])
export const updateOption = write(
  'UPDATE field_option SET label = ?, color = ?, sort_order = ?, archived_at = ?, updated_at = ? WHERE id = ?',
  (v: { id: number; label: string; color: string | null; sort_order: number; archived_at: string | null }, now: string) => [v.label, v.color, v.sort_order, v.archived_at, now, v.id],
)
