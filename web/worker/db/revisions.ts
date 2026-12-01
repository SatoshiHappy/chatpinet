import { z } from 'zod'
import { revisionSnapshot } from '../../shared/contracts/snapshot'
import { read, write } from './run'

const VIAS = ['screen', 'mcp', 'import'] as const
const REVISION_ACTIONS = ['create', 'update', 'delete', 'restore', 'import'] as const
export type Via = (typeof VIAS)[number]
export type RevisionAction = (typeof REVISION_ACTIONS)[number]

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
  action: z.enum(REVISION_ACTIONS),
  /** 保存した JSON を読んだ時に解く */
  snapshot: z.string().transform((x): unknown => JSON.parse(x)).pipe(revisionSnapshot),
  user_id: z.number().nullable(),
  via: z.enum(VIAS),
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
