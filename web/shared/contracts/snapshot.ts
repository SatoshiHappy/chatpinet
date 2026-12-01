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
})
export type RevisionSnapshot = z.output<typeof revisionSnapshot>
