import { write } from './run'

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
