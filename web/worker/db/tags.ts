// タグを直す(テーブル TG。データモデル §2.21)。tag の行は消さない(§2 の 3)
import { z } from 'zod'
import { read, write } from './run'

const idRow = z.strictObject({ id: z.number() })
export const tagById = read('SELECT id, name FROM tag WHERE id = ?', z.strictObject({ id: z.number(), name: z.string() }), (id: number) => [id])
/** 同じ名前のほかのタグ(使っていないタグを含む = TG3) */
export const otherTagNamed = read('SELECT id FROM tag WHERE name = ? AND id <> ?', idRow, (name: string, exceptId: number) => [name, exceptId])
export const renameTag = write('UPDATE tag SET name = ?, updated_at = ? WHERE id = ?', (id: number, name: string, now: string) => [name, now, id])
/** そのタグが付いたレコード(live = 消していないものだけ。改名は消したものの検索用の文字列も作り直す) */
export const recordIdsWithTag = read(
  'SELECT rt.record_id AS id FROM record_tag rt JOIN record r ON r.id = rt.record_id WHERE rt.tag_id = ?1 AND (?2 = 0 OR r.deleted_at IS NULL) ORDER BY rt.record_id',
  idRow,
  (tagId: number, live: boolean) => [tagId, live ? 1 : 0],
)
/** 条件木にそのタグの葉を持ちうる保存条件(全部のユーザー。JSON の中を呼び手が確かめて直す = TG6) */
export const savedSearchesWithTag = read(
  'SELECT id, condition FROM saved_search WHERE condition LIKE ?',
  z.strictObject({ id: z.number(), condition: z.string() }),
  // 型を持たない ? に数を束ねると 1.0 の文字になりうるので、型は JS で文字にする(葉の JSON は {"op":…,"tagId":n} の形 = 契約の並び)
  (tagId: number) => [`%"tagId":${tagId}}%`],
)
export const setSavedSearchCondition = write('UPDATE saved_search SET condition = ?, updated_at = ? WHERE id = ?', (id: number, condition: string, now: string) => [condition, now, id])
