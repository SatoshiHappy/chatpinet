import { z } from 'zod'
import type { RecordContent } from './records'
import { read, write } from './run'

export type Via = 'screen' | 'mcp' | 'import'
export type RevisionAction = 'create' | 'update' | 'delete' | 'restore' | 'import'

/** 履歴の 1 行(データモデル §2 の 10)。snapshot は書いた後の内容の全体 */
export const insertRevision = write(
  'INSERT INTO record_revision (record_id, version, action, snapshot, user_id, via, client, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  (r: { recordId: number; version: number; action: RevisionAction; snapshot: string; userId: number | null; via: Via; client: string | null }, now: string) => [
    r.recordId,
    r.version,
    r.action,
    r.snapshot,
    r.userId,
    r.via,
    r.client,
    now,
    now,
  ],
)

const revisionRow = z.strictObject({
  version: z.number(),
  action: z.enum(['create', 'update', 'delete', 'restore', 'import']),
  snapshot: z.string(),
  user_id: z.number().nullable(),
  via: z.enum(['screen', 'mcp', 'import']),
  client: z.string().nullable(),
  created_at: z.string(),
})

/** レコードの履歴の全部(古い順。消したレコードも読む = テーブル RS) */
export const revisionsOf = read(
  'SELECT version, action, snapshot, user_id, via, client, created_at FROM record_revision WHERE record_id = ? ORDER BY version',
  revisionRow,
  (recordId: number) => [recordId],
)
/** 戻す先の履歴の 1 行(RS3) */
export const revisionAt = read(
  'SELECT version, action, snapshot, user_id, via, client, created_at FROM record_revision WHERE record_id = ? AND version = ?',
  revisionRow,
  (recordId: number, version: number) => [recordId, version],
)
/** 戻す(RS5): 履歴の内容で書き直し、消した印を外す */
export const restoreRecordRow = write(
  'UPDATE record SET title = ?, body = ?, vals = ?, notes = ?, version = ?, deleted_at = NULL, updated_at = ? WHERE id = ?',
  (id: number, v: RecordContent, version: number, now: string) => [v.title, v.body, v.vals, v.notes, version, now, id],
)
