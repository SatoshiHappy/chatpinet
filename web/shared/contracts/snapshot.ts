// 履歴の snapshot の形(データモデル §2 の 10)。書く(finishWrite)・戻す(線 1C)・v1 の取り込み(線 4A)・履歴の一覧が同じ形を使う。
// 保存した履歴は書き換えないので、形を変えるときは足すだけにする(読む側が古い形も読める)
import { z } from 'zod'

const id = z.number().int().positive()

export const revisionSnapshot = z.strictObject({
  title: z.string(),
  body: z.string(),
  /** キー = フィールドの id(10 進の文字) */
  vals: z.record(z.string(), z.unknown()),
  notes: z.record(z.string(), z.string()),
  /** タグの id(名前は変わりうるので id で持つ = §2 の 4) */
  tagIds: z.array(id),
  refs: z.array(z.strictObject({ fieldId: id, targetRecordId: id })),
  /** その時点の名前(2026-12-05 に足した。それより前の履歴には無く、今の名前で読む)。キー = id(10 進の文字) */
  labels: z
    .strictObject({
      fields: z.record(z.string(), z.strictObject({ name: z.string(), label: z.string(), type: z.string() })),
      options: z.record(z.string(), z.string()),
      tags: z.record(z.string(), z.string()),
    })
    .optional(),
})
export type RevisionSnapshot = z.output<typeof revisionSnapshot>
export type SnapshotLabels = NonNullable<RevisionSnapshot['labels']>
/** そのモジュールの今の定義と付けたタグ */
export type SnapshotDefs = { fields: readonly { id: number; name: string; label: string; type: string }[]; options: readonly { id: number; label: string }[]; tags: readonly { id: number; name: string }[] }

/** snapshot に写す、その時点の名前(値・補足・関連で使ったフィールド、選んだ選択肢、付けたタグだけ) */
export function snapshotLabels(
  content: Pick<RevisionSnapshot, 'vals' | 'notes' | 'tagIds' | 'refs'>,
  defs: SnapshotDefs,
): SnapshotLabels {
  const used = new Set([...Object.keys(content.vals), ...Object.keys(content.notes), ...content.refs.map((r) => String(r.fieldId))])
  const fields = defs.fields.filter((f) => used.has(String(f.id)))
  const chosen = new Set(fields.filter((f) => f.type === 'enum').flatMap((f) => {
    const v = content.vals[String(f.id)]
    return Array.isArray(v) ? v : [v]
  }))
  const tagIds = new Set(content.tagIds)
  return {
    fields: Object.fromEntries(fields.map((f) => [String(f.id), { name: f.name, label: f.label, type: f.type }])),
    options: Object.fromEntries(defs.options.filter((o) => chosen.has(o.id)).map((o) => [String(o.id), o.label])),
    tags: Object.fromEntries(defs.tags.filter((t) => tagIds.has(t.id)).map((t) => [String(t.id), t.name])),
  }
}
