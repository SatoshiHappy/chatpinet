import { z } from 'zod'
import { read, write } from './run'

const moduleRow = z.strictObject({ id: z.number(), name: z.string(), label: z.string(), description: z.string(), archived_at: z.string().nullable() })
const fieldRow = z.strictObject({
  id: z.number(),
  module_id: z.number(),
  name: z.string(),
  label: z.string(),
  description: z.string(),
  type: z.string(),
  archived_at: z.string().nullable(),
})

export const allModules = read('SELECT id, name, label, description, archived_at FROM module ORDER BY sort_order, id', moduleRow)
export const moduleById = read('SELECT id, name, label, description, archived_at FROM module WHERE id = ?', moduleRow, (id: number) => [id])
export const moduleByName = read('SELECT id, name, label, description, archived_at FROM module WHERE name = ?', moduleRow, (name: string) => [name])
export const allFields = read('SELECT id, module_id, name, label, description, type, archived_at FROM field ORDER BY module_id, sort_order, id', fieldRow)
export const fieldsOfModule = read('SELECT id, module_id, name, label, description, type, archived_at FROM field WHERE module_id = ? ORDER BY sort_order, id', fieldRow, (moduleId: number) => [
  moduleId,
])

/** 並びは足した順(sort_order = 今の最大 + 1)。名前の重なりは呼び手が読みで断る(UNIQUE は最後の守り) */
export const insertModule = write(
  'INSERT INTO module (name, label, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM module), ?, ?)',
  (v: { name: string; label: string; description: string }, now: string) => [v.name, v.label, v.description, now, now],
)
export const insertField = write(
  'INSERT INTO field (module_id, name, label, description, type, sort_order, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM field WHERE module_id = ?1), ?6, ?6)',
  (moduleId: number, v: { name: string; label: string; description: string; type: string }, now: string) => [moduleId, v.name, v.label, v.description, v.type, now],
)
