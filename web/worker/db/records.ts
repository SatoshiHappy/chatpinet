import { z } from 'zod'
import { read, write } from './run'

const recordRow = z.strictObject({
  id: z.number(),
  module_id: z.number(),
  title: z.string(),
  body: z.string(),
  vals: z.string(),
  notes: z.string(),
  version: z.number(),
  deleted_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
})
const summaryRow = z.strictObject({ id: z.number(), module_id: z.number(), title: z.string(), updated_at: z.string() })

export const recordById = read('SELECT id, module_id, title, body, vals, notes, version, deleted_at, created_at, updated_at FROM record WHERE id = ?', recordRow, (id: number) => [id])
/** 一覧(消したレコードを除く・更新の新しい順)。絞り込みと並び替えはスライス 2 */
export const recordsOfModule = read(
  'SELECT id, module_id, title, updated_at FROM record WHERE module_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC, id DESC',
  summaryRow,
  (moduleId: number) => [moduleId],
)
export const tagIdsOf = read('SELECT tag_id FROM record_tag WHERE record_id = ? ORDER BY tag_id', z.strictObject({ tag_id: z.number() }), (recordId: number) => [recordId])
export const tagNamesOf = read(
  'SELECT t.name FROM record_tag rt JOIN tag t ON t.id = rt.tag_id WHERE rt.record_id = ? ORDER BY t.id',
  z.strictObject({ name: z.string() }),
  (recordId: number) => [recordId],
)
export const refsOf = read(
  'SELECT field_id, target_record_id FROM record_ref WHERE record_id = ? ORDER BY field_id, target_record_id',
  z.strictObject({ field_id: z.number(), target_record_id: z.number() }),
  (recordId: number) => [recordId],
)

export type RecordContent = { title: string; body: string; vals: string; notes: string }

export const insertRecord = write(
  'INSERT INTO record (module_id, title, body, vals, notes, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
  (moduleId: number, v: RecordContent, now: string) => [moduleId, v.title, v.body, v.vals, v.notes, now, now],
)
export const updateRecord = write('UPDATE record SET title = ?, body = ?, vals = ?, notes = ?, version = ?, updated_at = ? WHERE id = ?', (id: number, v: RecordContent, version: number, now: string) => [
  v.title,
  v.body,
  v.vals,
  v.notes,
  version,
  now,
  id,
])
