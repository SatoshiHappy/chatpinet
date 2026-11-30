// レコードを書く(作る・直す。データモデル §2 の 6・7・10・12・13 と テーブル RW)。呼び手の tx の中で呼ぶ同期の関数
import { validValue } from '../../shared/field-types'
import { ok, type Tx, type TxResult } from '../db/run'
import { fieldsOfModule, moduleById } from '../db/modules'
import { insertRecord, recordById, refsOf, tagIdsOf, tagNamesOf, updateRecord } from '../db/records'
import { insertRevision } from '../db/revisions'
import { deleteSearch, insertSearch, searchValues } from '../db/search'
import type { Actor } from '../types'

export type RecordInput = { title: string; body: string; vals: Record<string, unknown> }
export type WriteTarget = { kind: 'create'; moduleId: number } | { kind: 'update'; recordId: number; baseVersion: number }
export type WriteError = 'not_found' | 'version_conflict' | 'unknown_field' | 'invalid_value'
export type WriteRefusal = { ok: false; error: WriteError; detail?: unknown }

/**
 * テーブル RW の判定と書き込み。断りの優先順: 対象が無い → 版が違う → 知らないフィールド → 型に合わない値。
 * 断りの detail は、知らないフィールドならそのモジュールのフィールドの一覧(要求 R9。AI が既存のフィールドから選び直せるように)
 */
export function writeRecord(t: Tx, target: WriteTarget, input: RecordInput, actor: Actor, now: string): TxResult<{ id: number; version: number }, WriteError> | WriteRefusal {
  let moduleId: number
  let current: { notes: string; version: number } | null = null
  if (target.kind === 'create') {
    if (!t.first(moduleById(target.moduleId))) return t.refuse('not_found') // RW2
    moduleId = target.moduleId
  } else {
    const rec = t.first(recordById(target.recordId))
    if (!rec || rec.deleted_at !== null) return t.refuse('not_found') // RW2
    if (rec.version !== target.baseVersion) return t.refuse('version_conflict') // RW3
    moduleId = rec.module_id
    current = { notes: rec.notes, version: rec.version }
  }

  const fields = t.all(fieldsOfModule(moduleId))
  const byId = new Map(fields.map((f) => [String(f.id), f]))
  const unknown = Object.keys(input.vals).filter((k) => !byId.has(k))
  if (unknown.length > 0) {
    // RW4(断りの値を作り、detail を足して返す。作った断りを返さずに ok を返すと包みが投げる)
    const r = t.refuse('unknown_field')
    return { ...r, detail: { unknown, fields: fields.map((f) => ({ id: f.id, name: f.name, label: f.label, type: f.type, archived: f.archived_at !== null })) } }
  }
  const vals: Record<string, unknown> = {}
  const invalid: string[] = []
  for (const [k, v] of Object.entries(input.vals)) {
    if (v === null) continue // 未記入はキーを消す(§2 の 6)
    const f = byId.get(k)
    if (f && validValue(f.type, v)) vals[k] = v
    else invalid.push(k)
  }
  if (invalid.length > 0) {
    const r = t.refuse('invalid_value') // RW5
    return { ...r, detail: { fieldIds: invalid } }
  }

  // RW6・RW7: 書く(record → 履歴 → 検索用の文字列を同じ tx で)
  const content = { title: input.title, body: input.body, vals: JSON.stringify(vals), notes: current?.notes ?? '{}' }
  let id: number
  let version: number
  if (target.kind === 'create') {
    const [meta] = t.run(insertRecord(moduleId, content, now))
    id = meta.lastRowId
    version = 1
  } else {
    id = target.recordId
    version = (current?.version ?? 0) + 1
    t.run(updateRecord(id, content, version, now))
  }
  const tagIds = t.all(tagIdsOf(id)).map((r) => r.tag_id)
  const refs = t.all(refsOf(id)).map((r) => ({ fieldId: r.field_id, targetRecordId: r.target_record_id }))
  const snapshot = JSON.stringify({ title: content.title, body: content.body, vals, notes: JSON.parse(content.notes) as unknown, tagIds, refs })
  const tags = t.all(tagNamesOf(id)).map((r) => r.name)
  t.run(
    insertRevision({ recordId: id, version, action: target.kind, snapshot, userId: actor.userId, via: actor.via, client: actor.client }, now),
    deleteSearch(id),
    insertSearch(id, searchValues(content.title, content.body, tags)),
  )
  return ok({ id, version })
}
