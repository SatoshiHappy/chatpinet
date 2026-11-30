// レコードを書く(作る・直す。データモデル §2 の 6・7・10・12・13 と テーブル RW)。呼び手の tx の中で呼ぶ同期の関数
import { validValue } from '../../shared/field-types'
import { ok, type Tx, type TxResult } from '../db/run'
import { fieldsOfModule, moduleById } from '../db/modules'
import { insertRecord, recordById, refsOf, tagsOf, updateRecord } from '../db/records'
import { insertRevision } from '../db/revisions'
import { deleteSearch, insertSearch, searchValues } from '../db/search'
import type { Actor } from '../types'
import { fieldView } from './fields'

export type RecordInput = { title: string; body: string; vals: Record<string, unknown> }
export type WriteTarget = { kind: 'create'; moduleId: number } | { kind: 'update'; recordId: number; baseVersion: number }
export type WriteError = 'not_found' | 'version_conflict' | 'unknown_field' | 'invalid_value'

/**
 * テーブル RW の判定と書き込み。断りの優先順: 対象が無い → バージョンが違う → 知らないフィールド → 型に合わない値。
 * 断りの detail は、知らないフィールドならそのモジュールのフィールドの一覧(要求 R9。AI が既存のフィールドから選び直せるように)
 */
export function writeRecord(t: Tx, target: WriteTarget, input: RecordInput, actor: Actor, now: string): TxResult<{ id: number; version: number }, WriteError> {
  // 書く前の状態(作るときは version 0・notes 空)
  let base: { moduleId: number; notes: string; version: number }
  if (target.kind === 'create') {
    if (!t.first(moduleById(target.moduleId))) return t.refuse('not_found') // RW2
    base = { moduleId: target.moduleId, notes: '{}', version: 0 }
  } else {
    const rec = t.first(recordById(target.recordId))
    if (!rec || rec.deleted_at !== null) return t.refuse('not_found') // RW2
    if (rec.version !== target.baseVersion) return t.refuse('version_conflict') // RW3
    base = { moduleId: rec.module_id, notes: rec.notes, version: rec.version }
  }

  const fields = t.all(fieldsOfModule(base.moduleId))
  const byId = new Map(fields.map((f) => [String(f.id), f]))
  const unknown = Object.keys(input.vals).filter((k) => !byId.has(k))
  if (unknown.length > 0) return t.refuse('unknown_field', { unknown, fields: fields.map(fieldView) }) // RW4
  const vals: Record<string, unknown> = {}
  const invalid: string[] = []
  for (const [k, v] of Object.entries(input.vals)) {
    if (v === null) continue // 未記入はキーを消す(§2 の 6)
    const f = byId.get(k)
    if (f && validValue(f.type, v)) vals[k] = v
    else invalid.push(k)
  }
  if (invalid.length > 0) return t.refuse('invalid_value', { fieldIds: invalid }) // RW5

  // RW6・RW7: 書く(record → 履歴 → 検索用の文字列を同じ tx で)
  const content = { title: input.title, body: input.body, vals: JSON.stringify(vals), notes: base.notes }
  const version = base.version + 1
  let id: number
  if (target.kind === 'create') {
    const [meta] = t.run(insertRecord(base.moduleId, content, now))
    id = meta.lastRowId
  } else {
    id = target.recordId
    t.run(updateRecord(id, content, version, now))
  }
  const tags = t.all(tagsOf(id))
  const refs = t.all(refsOf(id)).map((r) => ({ fieldId: r.field_id, targetRecordId: r.target_record_id }))
  const snapshot = JSON.stringify({ title: content.title, body: content.body, vals, notes: JSON.parse(content.notes) as unknown, tagIds: tags.map((x) => x.id), refs })
  t.run(
    insertRevision({ recordId: id, version, action: target.kind, snapshot, userId: actor.userId, via: actor.via, client: actor.client }, now),
    deleteSearch(id),
    insertSearch(
      id,
      searchValues(
        content.title,
        content.body,
        tags.map((x) => x.name),
      ),
    ),
  )
  return ok({ id, version })
}
