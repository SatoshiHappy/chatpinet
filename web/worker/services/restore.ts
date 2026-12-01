// レコードを戻す(データモデル §2 の 11・12 と テーブル RS)。呼び手の tx の中で呼ぶ同期の関数。
// 履歴の内容は当時に検査を通った値で、参照は物理削除しないので、値の検査(テーブル VL)は通さない(§2.5)
import { revisionSnapshot } from '../../shared/contracts/snapshot'
import { ok, type Tx, type TxResult } from '../db/run'
import { recordById } from '../db/records'
import { restoreRecordRow, revisionAt } from '../db/revisions'
import type { Actor } from '../types'
import { finishWrite, replaceRelations } from './records'

export type RestoreError = 'not_found' | 'version_conflict'

/** テーブル RS の判定と書き込み。断りの優先順: レコードが無い → 戻す先の履歴が無い → 版が違う */
export function restoreRecord(
  t: Tx,
  target: { recordId: number; version: number; baseVersion: number },
  actor: Actor,
  now: string,
): TxResult<{ id: number; version: number }, RestoreError> {
  const rec = t.first(recordById(target.recordId))
  if (!rec) return t.refuse('not_found') // RS2(消したレコードは「ある」)
  const rev = t.first(revisionAt(target.recordId, target.version))
  if (!rev) return t.refuse('not_found') // RS3
  if (rec.version !== target.baseVersion) return t.refuse('version_conflict') // RS4

  // RS5: 履歴の内容(title・body・vals・notes・タグ・関連)で書き直し、消した印を外す
  const snap = revisionSnapshot.parse(JSON.parse(rev.snapshot))
  const version = rec.version + 1
  t.run(restoreRecordRow(rec.id, { title: snap.title, body: snap.body, vals: JSON.stringify(snap.vals), notes: JSON.stringify(snap.notes) }, version, now))
  replaceRelations(
    t,
    rec.id,
    snap.tagIds,
    snap.refs.map((r) => [r.fieldId, r.targetRecordId] as const),
  )
  finishWrite(t, rec.id, version, 'restore', actor, now)
  return ok({ id: rec.id, version })
}
