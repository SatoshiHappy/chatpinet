// 消したレコードを探す(GET /api/deleted-records。データモデル §2.14)。全部のモジュール(廃止を含む)・消した日時の降順・id の降順。
// 語は呼び手が正規化して分けた配列の JSON(§2 の 13)で渡し、全部の語が検索用のタイトル(正規化した文字)に含まれるものを返す。消したレコードは少ないので索引を使わない
import { z } from 'zod'
import { read } from './run'

const WHERE = `FROM record r JOIN record_search s ON s.rowid = r.id
WHERE r.deleted_at IS NOT NULL AND (?1 IS NULL OR r.module_id = ?1) AND NOT EXISTS (SELECT 1 FROM json_each(?2) j WHERE instr(s.title, j.value) = 0)`

export const deletedRecordsCount = read(`SELECT count(*) AS n ${WHERE}`, z.strictObject({ n: z.number() }), (moduleId: number | null, termsJson: string) => [moduleId, termsJson])
export const deletedRecordsPage = read(
  `SELECT r.id, r.module_id, r.title, r.deleted_at ${WHERE} ORDER BY r.deleted_at DESC, r.id DESC LIMIT ?3 OFFSET ?4`,
  z.strictObject({ id: z.number(), module_id: z.number(), title: z.string(), deleted_at: z.string() }),
  (moduleId: number | null, termsJson: string, limit: number, offset: number) => [moduleId, termsJson, limit, offset],
)
