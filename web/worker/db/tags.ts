// タグを直す(テーブル TG。データモデル §2.21)。tag の行は消さない(§2 の 3)
import { z } from 'zod'
import { read, write } from './run'

const idRow = z.strictObject({ id: z.number() })
export const tagById = read('SELECT id, name FROM tag WHERE id = ?', z.strictObject({ id: z.number(), name: z.string() }), (id: number) => [id])
/** 同じ名前のほかのタグ(使っていないタグを含む = TG3) */
export const otherTagNamed = read('SELECT id FROM tag WHERE name = ? AND id <> ?', idRow, (name: string, exceptId: number) => [name, exceptId])
export const renameTag = write('UPDATE tag SET name = ?, updated_at = ? WHERE id = ?', (id: number, name: string, now: string) => [name, now, id])
/** そのタグが付いた消していないレコード(統合・削除で書き直す) */
export const recordIdsWithTag = read(
  'SELECT rt.record_id AS id FROM record_tag rt JOIN record r ON r.id = rt.record_id WHERE rt.tag_id = ? AND r.deleted_at IS NULL ORDER BY rt.record_id',
  idRow,
  (tagId: number) => [tagId],
)
/** 改名で検索用の文字列を作り直すレコード(消したものも)の題・本文・付いたタグの名前(tagsOf と同じ id の順) */
export const searchTextsWithTag = read(
  `SELECT r.id, r.title, r.body, (SELECT json_group_array(t.name ORDER BY t.id) FROM record_tag x JOIN tag t ON t.id = x.tag_id WHERE x.record_id = r.id) AS tags
  FROM record_tag rt JOIN record r ON r.id = rt.record_id WHERE rt.tag_id = ?`,
  z.strictObject({
    id: z.number(),
    title: z.string(),
    body: z.string(),
    tags: z
      .string()
      .transform((s) => JSON.parse(s) as unknown)
      .pipe(z.array(z.string()).transform((names) => names.map((name) => ({ name })))),
  }),
  (tagId: number) => [tagId],
)
/** 条件木にそのタグの葉(tag・not_tag)を持つ保存条件(全部のユーザー。木は呼び手が直す = TG6) */
export const savedSearchesWithTag = read(
  "SELECT s.id, s.condition FROM saved_search s WHERE EXISTS (SELECT 1 FROM json_tree(s.condition) j WHERE j.key = 'tagId' AND j.atom = ?)",
  z.strictObject({ id: z.number(), condition: z.string() }),
  (tagId: number) => [tagId],
)
export const setSavedSearchCondition = write('UPDATE saved_search SET condition = ?, updated_at = ? WHERE id = ?', (id: number, condition: string, now: string) => [condition, now, id])
