// タグを直す(テーブル TG。データモデル §2.21)。改名はレコードの内容(タグの id)を変えないので検索用の文字列だけ、
// 統合と削除はレコードの内容が変わるので retagRecord で書き直す(版・履歴)
import type { ConditionNode } from '../../shared/contracts/condition'
import { ok, type Tx, type TxResult } from '../db/run'
import { recordById, tagsOf } from '../db/records'
import { otherTagNamed, recordIdsWithTag, renameTag, savedSearchesWithTag, setSavedSearchCondition, tagById } from '../db/tags'
import type { Actor } from '../types'
import { must } from '../../shared/must'
import { retagRecord, writeSearch } from './records'

type Done = TxResult<{ id: number }, 'not_found' | 'duplicate_name' | 'invalid_value'>

/** TG2〜TG4 */
export function renameTagIn(t: Tx, tagId: number, name: string, now: string): Done {
  if (!t.first(tagById(tagId))) return t.refuse('not_found')
  if (t.first(otherTagNamed(name, tagId))) return t.refuse('duplicate_name')
  t.run(renameTag(tagId, name, now))
  for (const { id } of t.all(recordIdsWithTag(tagId, false))) writeSearch(t, id, must(t.first(recordById(id)), 'タグの付いたレコード'), t.all(tagsOf(id)))
  return ok({ id: tagId })
}

/** TG2・TG5・TG6 */
export function mergeTagsIn(t: Tx, tagId: number, intoTagId: number, actor: Actor, now: string): Done {
  const from = t.first(tagById(tagId))
  const into = t.first(tagById(intoTagId))
  if (!from || !into) return t.refuse('not_found')
  if (from.id === into.id) return t.refuse('invalid_value')
  for (const { id } of t.all(recordIdsWithTag(from.id, true))) retagRecord(t, id, (tags) => [...tags.filter((x) => x.id !== from.id).map((x) => x.name), into.name], actor, now)
  for (const s of t.all(savedSearchesWithTag(from.id))) {
    const condition = JSON.stringify(withTag(JSON.parse(s.condition) as ConditionNode, from.id, into.id))
    if (condition !== s.condition) t.run(setSavedSearchCondition(s.id, condition, now))
  }
  return ok({ id: into.id })
}

/** TG2・TG7 */
export function deleteTagIn(t: Tx, tagId: number, actor: Actor, now: string): Done {
  if (!t.first(tagById(tagId))) return t.refuse('not_found')
  for (const { id } of t.all(recordIdsWithTag(tagId, true))) retagRecord(t, id, (tags) => tags.filter((x) => x.id !== tagId).map((x) => x.name), actor, now)
  return ok({ id: tagId })
}

/** 条件木の from のタグの葉(tag・not_tag)を to にした木(ほかは同じ形のまま) */
function withTag(node: ConditionNode, from: number, to: number): ConditionNode {
  if ('children' in node) return { ...node, children: node.children.map((c) => withTag(c, from, to)) }
  return 'tagId' in node && node.tagId === from ? { ...node, tagId: to } : node
}
