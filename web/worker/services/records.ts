// レコードを書く(作る・直す。データモデル §2 の 6・7・10・12・13 と テーブル RW・VL)。呼び手の tx の中で呼ぶ同期の関数。
// 消す(テーブル DL = 線 1B)と戻す(テーブル RS = 線 1C)も、書いた後の仕事は finishWrite を通す(履歴と検索用の文字列を 1 か所に保つ)
import { must } from '../../shared/must'
import { revisionSnapshot, snapshotLabels } from '../../shared/contracts/snapshot'
import { isEmptyValue, tagName, TAGS_MAX, validNote, validRefList, validValue } from '../../shared/field-types'
import { ok, type Tx, type TxResult } from '../db/run'
import { fieldsOfModule, moduleById, optionsOfModule } from '../db/modules'
import {
  deleteRecordRefs,
  deleteRecordTags,
  insertRecord,
  insertRecordRef,
  insertRecordTag,
  insertTag,
  markRecordDeleted,
  recordById,
  recordModuleOf,
  refsOf,
  tagByName,
  tagsOf,
  updateRecord,
} from '../db/records'
import { insertRevision, type RevisionAction } from '../db/revisions'
import { deleteSearch, insertSearch, searchValues } from '../db/search'
import type { Actor } from '../types'
import { configOf, fieldView, optionsByField } from './fields'

export type RecordInput = {
  title: string
  body: string
  vals: Record<string, unknown>
  notes: Record<string, unknown>
  tags: readonly string[]
  refs: Record<string, readonly unknown[]>
}
export type WriteTarget = { kind: 'create'; moduleId: number } | { kind: 'update'; recordId: number; baseVersion: number }
export type WriteError = 'not_found' | 'version_conflict' | 'unknown_field' | 'invalid_value'

/**
 * テーブル RW の判定と書き込み。断りの優先順: 対象が無い → バージョンが違う → 知らないフィールド → 型に合わない値。
 * 断りの detail は、知らないフィールドならそのモジュールのフィールドの一覧(要求 R9。AI が既存のフィールドから選び直せるように)、
 * 合わない値なら合わなかったフィールドの id とタグ
 */
export function writeRecord(t: Tx, target: WriteTarget, input: RecordInput, actor: Actor, now: string): TxResult<{ id: number; version: number }, WriteError> {
  // 書く前の状態(作るときは version 0)
  let base: { moduleId: number; version: number }
  let current: { title: string; body: string; vals: string; notes: string } | undefined
  if (target.kind === 'create') {
    if (!t.first(moduleById(target.moduleId))) return t.refuse('not_found') // RW2
    base = { moduleId: target.moduleId, version: 0 }
  } else {
    const rec = t.first(recordById(target.recordId))
    if (!rec || rec.deleted_at !== null) return t.refuse('not_found') // RW2
    if (rec.version !== target.baseVersion) return t.refuse('version_conflict') // RW3
    base = { moduleId: rec.module_id, version: rec.version }
    current = rec
  }

  // RW4: vals・notes・refs のキーが、そのモジュールのフィールド(廃止を含む = §2 の 9)か
  const fields = t.all(fieldsOfModule(base.moduleId))
  const options = optionsByField(t.all(optionsOfModule(base.moduleId)))
  const byId = new Map(fields.map((f) => [String(f.id), f]))
  const unknown = [...new Set([...Object.keys(input.vals), ...Object.keys(input.notes), ...Object.keys(input.refs)])].filter((k) => !byId.has(k))
  if (unknown.length > 0) return t.refuse('unknown_field', { unknown, fields: fields.map((f) => fieldView(f, options.get(f.id) ?? [])) })

  // RW5: 値(テーブル VL)
  const invalid = new Set<string>()
  const vals: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(input.vals)) {
    // 置き場 → 空 → 型 の順(relation は空でも vals に置けない = VL13)
    const f = must(byId.get(k), 'RW4 で確かめた')
    const config = configOf(f)
    if (f.type === 'relation') invalid.add(k)
    else if (isEmptyValue(f.type, config, v)) continue // 未記入はキーを消す(§2 の 6)
    else if (validValue(f.type, config, v, { optionIds: new Set((options.get(f.id) ?? []).map((o) => o.id)) })) vals[k] = v
    else invalid.add(k)
  }
  const notes: Record<string, string> = {}
  for (const [k, v] of Object.entries(input.notes)) {
    if (v === null || v === '') continue // VL18
    if (validNote(v)) notes[k] = v
    else invalid.add(k) // VL19
  }
  const refs: [fieldId: number, targetId: number][] = []
  for (const [k, v] of Object.entries(input.refs)) {
    const f = must(byId.get(k), 'RW4 で確かめた')
    const config = configOf(f)
    // VL14〜VL17: relation のフィールドで、個数と形が合い、指す先がそのモジュールのレコード(消したものを含む)
    if (f.type !== 'relation' || !validRefList(v, config) || !v.every((id) => t.first(recordModuleOf(id))?.module_id === config.targetModuleId)) invalid.add(k)
    else for (const id of v) refs.push([f.id, id])
  }
  // VL20・VL21: 使えない名前と、重ねを除いた 51 個目以降の名前を断る
  const tagNames = [...new Set(input.tags.map(tagName).filter((x) => x !== null))]
  const over = new Set(tagNames.slice(TAGS_MAX))
  const badTags = [...new Set(input.tags.filter((x) => tagName(x) === null || over.has(tagName(x) ?? '')))] // 送った文字のまま返す(同じ文字は 1 つ)
  if (invalid.size > 0 || badTags.length > 0) return t.refuse('invalid_value', { fieldIds: [...invalid], tags: badTags })

  // RW6・RW7: 書く(record → タグと関連 → 履歴 → 検索用の文字列を同じ tx で)
  const content = { title: input.title, body: input.body, vals: JSON.stringify(vals), notes: JSON.stringify(notes) }
  const knownTagIds = tagNames.map((name) => t.first(tagByName(name))?.id)
  // RW8: 書いた後の内容が今と同じなら書かない(版・履歴・更新日時を変えない)
  if (target.kind === 'update' && current && sameContent(t, target.recordId, current, content, knownTagIds, refs)) return ok({ id: target.recordId, version: base.version })
  const version = base.version + 1
  let id: number
  if (target.kind === 'create') {
    const [meta] = t.run(insertRecord(base.moduleId, content, now))
    id = meta.lastRowId
  } else {
    id = target.recordId
    t.run(updateRecord(id, content, version, now))
  }
  const tagIds = tagNames.map((name, i) => knownTagIds[i] ?? t.run(insertTag(name, now))[0].lastRowId)
  replaceRelations(t, id, tagIds, refs)
  finishWrite(t, id, version, target.kind, actor, now)
  return ok({ id, version })
}

/** キーの順・タグの順・関連の順に依らず、題・本文・値・補足・タグ・関連が今と同じか(まだ無いタグの名前があれば違う) */
function sameContent(
  t: Tx,
  recordId: number,
  current: { title: string; body: string; vals: string; notes: string },
  next: { title: string; body: string; vals: string; notes: string },
  tagIds: readonly (number | undefined)[],
  refs: readonly (readonly [number, number])[],
): boolean {
  const sorted = (json: string) => JSON.stringify(Object.entries(JSON.parse(json) as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
  const ids = (xs: readonly number[]) => JSON.stringify([...xs].sort((a, b) => a - b))
  const pairs = (xs: readonly (readonly [number, number])[]) => JSON.stringify([...xs].sort(([f1, r1], [f2, r2]) => f1 - f2 || r1 - r2))
  if (current.title !== next.title || current.body !== next.body || sorted(current.vals) !== sorted(next.vals) || sorted(current.notes) !== sorted(next.notes)) return false
  if (tagIds.some((x) => x === undefined)) return false
  if (ids(tagIds as number[]) !== ids(t.all(tagsOf(recordId)).map((x) => x.id))) return false
  return pairs(refs) === pairs(t.all(refsOf(recordId)).map((r) => [r.field_id, r.target_record_id] as const))
}

/**
 * テーブル DL の判定と書き込み。断りの優先順: 対象が無い(消したものを含む)→ バージョンが違う。
 * タグ・関連・検索用の行は残す(読む側が消したものを除く = テーブル VS)。履歴の snapshot は消す前の内容(内容は変えないので書いた後と同じ)
 */
export function deleteRecord(t: Tx, recordId: number, baseVersion: number, actor: Actor, now: string): TxResult<{ id: number; version: number }, 'not_found' | 'version_conflict'> {
  const rec = t.first(recordById(recordId))
  if (!rec || rec.deleted_at !== null) return t.refuse('not_found') // DL2
  if (rec.version !== baseVersion) return t.refuse('version_conflict') // DL3
  const version = rec.version + 1
  t.run(markRecordDeleted(recordId, version, now)) // DL4
  finishWrite(t, recordId, version, 'delete', actor, now)
  return ok({ id: recordId, version })
}

/** タグと関連を置き換える(書く・戻す) */
export function replaceRelations(t: Tx, recordId: number, tagIds: readonly number[], refs: readonly (readonly [fieldId: number, targetId: number])[]) {
  t.run(deleteRecordTags(recordId), deleteRecordRefs(recordId))
  for (const tagId of tagIds) t.run(insertRecordTag(recordId, tagId))
  for (const [fieldId, targetId] of refs) t.run(insertRecordRef(recordId, fieldId, targetId))
}

/**
 * 書いた後の仕事(§2 の 10・13): 今の内容の全体を履歴に 1 行足し、検索用の文字列を置き換える。
 * record の行(version を含む)とタグ・関連を書き終えてから呼ぶ。作る・直す・消す・戻すの全部がここを通る
 */
export function finishWrite(t: Tx, recordId: number, version: number, action: RevisionAction, actor: Actor, now: string) {
  const rec = must(t.first(recordById(recordId)), '書き終えたレコード')
  const tags = t.all(tagsOf(recordId))
  const refs = t.all(refsOf(recordId)).map((r) => ({ fieldId: r.field_id, targetRecordId: r.target_record_id }))
  const content = revisionSnapshot.parse({ title: rec.title, body: rec.body, vals: JSON.parse(rec.vals) as unknown, notes: JSON.parse(rec.notes) as unknown, tagIds: tags.map((x) => x.id), refs })
  // §2 の 10: その時点の名前を写す(後で名前を変えても、履歴は書いた時の名前で読める)
  const labels = snapshotLabels(content, { fields: t.all(fieldsOfModule(rec.module_id)), options: t.all(optionsOfModule(rec.module_id)), tags })
  const snapshot = JSON.stringify({ ...content, labels })
  t.run(insertRevision({ recordId, version, action, snapshot, userId: actor.userId, via: actor.via, client: actor.client }, now))
  writeSearch(t, recordId, rec, tags)
}

/** 検索用の文字列を置き換える(§2 の 13。書いた後と、タグの改名 = テーブル TG の TG4) */
export function writeSearch(t: Tx, recordId: number, rec: { title: string; body: string }, tags: readonly { name: string }[]) {
  t.run(
    deleteSearch(recordId),
    insertSearch(
      recordId,
      searchValues(
        rec.title,
        rec.body,
        tags.map((x) => x.name),
      ),
    ),
  )
}

/**
 * 今の内容のまま、タグだけを置き換えて書き直す(テーブル TG の統合・削除)。writeRecord を通す(版・履歴・検索用の文字列を 1 か所に保つ)。
 * 今の内容は書けた値なので断らない(断れば 500)
 */
export function retagRecord(t: Tx, recordId: number, tagNames: (now: readonly { id: number; name: string }[]) => string[], actor: Actor, now: string) {
  const rec = must(t.first(recordById(recordId)), 'タグの付いたレコード')
  const refs: Record<string, number[]> = {}
  for (const r of t.all(refsOf(recordId))) (refs[String(r.field_id)] ??= []).push(r.target_record_id)
  const input = { title: rec.title, body: rec.body, vals: JSON.parse(rec.vals) as Record<string, unknown>, notes: JSON.parse(rec.notes) as Record<string, unknown>, tags: tagNames(t.all(tagsOf(recordId))), refs }
  const w = writeRecord(t, { kind: 'update', recordId, baseVersion: rec.version }, input, actor, now)
  if (!w.ok) throw new Error(`retagRecord: 今の内容が書けない(${w.error})`)
}
