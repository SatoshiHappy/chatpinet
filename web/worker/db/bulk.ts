// まとめて作るの送り直しを見分ける行(テーブル BK。データモデル §2.16)。行は消さない(§2 の 3)
import { z } from 'zod'
import { read, write } from './run'

export const bulkRequestOf = read(
  'SELECT body_hash, result FROM bulk_request WHERE user_id = ? AND request_id = ?',
  z.strictObject({ body_hash: z.string(), result: z.string() }),
  (userId: number, requestId: string) => [userId, requestId],
)
export const insertBulkRequest = write(
  'INSERT INTO bulk_request (user_id, request_id, body_hash, result, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  (v: { userId: number; requestId: string; bodyHash: string; result: string }, now: string) => [v.userId, v.requestId, v.bodyHash, v.result, now, now],
)
