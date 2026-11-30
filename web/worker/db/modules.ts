import { z } from 'zod'
import { read, write } from './run'

const moduleRow = z.strictObject({
  id: z.number(),
  name: z.string(),
  label: z.string(),
  description: z.string(),
  category: z.string(),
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
  type: z.string(),
  /** JSON の文字列(DB の CHECK がオブジェクトを守る) */
  config: z.string(),
  sort_order: z.number(),
  list_order: z.number().nullable(),
  archived_at: z.string().nullable(),
})
const blockRow = z.strictObject({ id: z.number(), module_id: z.number(), name: z.string(), sort_order: z.number() })
const optionRow = z.strictObject({ id: z.number(), field_id: z.number(), label: z.string(), sort_order: z.number(), archived_at: z.string().nullable() })

const MODULE_COLS = 'id, name, label, description, category, sort_order, archived_at'
const FIELD_COLS = 'id, module_id, block_id, name, label, description, type, config, sort_order, list_order, archived_at'

export const allModules = read(`SELECT ${MODULE_COLS} FROM module ORDER BY sort_order, id`, moduleRow)
export const moduleById = read(`SELECT ${MODULE_COLS} FROM module WHERE id = ?`, moduleRow, (id: number) => [id])
export const moduleByName = read(`SELECT ${MODULE_COLS} FROM module WHERE name = ?`, moduleRow, (name: string) => [name])
export const allFields = read(`SELECT ${FIELD_COLS} FROM field ORDER BY module_id, sort_order, id`, fieldRow)
export const fieldsOfModule = read(`SELECT ${FIELD_COLS} FROM field WHERE module_id = ? ORDER BY sort_order, id`, fieldRow, (moduleId: number) => [moduleId])
export const allBlocks = read('SELECT id, module_id, name, sort_order FROM block ORDER BY module_id, sort_order, id', blockRow)
export const blockById = read('SELECT id, module_id, name, sort_order FROM block WHERE id = ?', blockRow, (id: number) => [id])
export const allOptions = read('SELECT id, field_id, label, sort_order, archived_at FROM field_option ORDER BY field_id, sort_order, id', optionRow)
/** そのモジュールのフィールドの選択肢の全部(廃止を含む。値の検査 = テーブル VL の VL9〜VL12) */
export const optionsOfModule = read(
  'SELECT o.id, o.field_id, o.label, o.sort_order, o.archived_at FROM field_option o JOIN field f ON f.id = o.field_id WHERE f.module_id = ? ORDER BY o.field_id, o.sort_order, o.id',
  optionRow,
  (moduleId: number) => [moduleId],
)

/** 並びは足した順(sort_order = 今の最大 + 1)。名前の重なりは呼び手が読みで断る(UNIQUE は最後の守り) */
export const insertModule = write(
  'INSERT INTO module (name, label, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM module), ?, ?)',
  (v: { name: string; label: string; description: string }, now: string) => [v.name, v.label, v.description, now, now],
)
export const insertField = write(
  'INSERT INTO field (module_id, block_id, name, label, description, type, config, sort_order, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM field WHERE module_id = ?1), ?8, ?8)',
  (moduleId: number, v: { blockId: number | null; name: string; label: string; description: string; type: string; config: string }, now: string) => [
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
