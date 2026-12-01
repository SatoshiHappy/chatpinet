// 検索用の文字列(データモデル §2 の 13・基盤 §6)。record_search は record から作り直せる派生の物で、DO が起きるときに
// バージョン(SEARCH_VERSION)が違えば作り直す(移行のファイルに置かない = 書き出しに入れず、取り込みの後にも作り直す)。
import { z } from 'zod'
import { normalizeText, TRIGRAM_MIN } from '../../shared/normalize'
import { read, write, type SqlValue, type TxDb } from './run'

/** 正規化の規則(shared/normalize.ts)か表の定義を変えたら上げる */
export const SEARCH_VERSION = '2'

const CREATE = "CREATE VIRTUAL TABLE record_search USING fts5(title, body, tags, tokenize = 'trigram')"

/** 器の仕事(DO の起動・取り込みの後): 表を作り直し、全部のレコードの検索用の文字列を入れる。消したレコードも入れる(見え方は読む側が決める) */
export function rebuildSearch(db: TxDb) {
  db.query('DROP TABLE IF EXISTS record_search')
  db.query(CREATE)
  const rows = db.query(
    "SELECT r.id, r.title, r.body, COALESCE((SELECT group_concat(name, ' ') FROM (SELECT t.name FROM record_tag rt JOIN tag t ON t.id = rt.tag_id WHERE rt.record_id = r.id ORDER BY t.id)), '') AS tags FROM record r",
  )
  // レコードを書くときと同じ文と同じ正規化(searchValues はタグを ' ' でつなぐ。ここは SQL で同じにつないだ 1 つを渡す)
  for (const r of rows) {
    const w = insertSearch(Number(r.id), searchValues(String(r.title), String(r.body), [String(r.tags)]))
    db.query(w.sql, ...(w.binds as SqlValue[]))
  }
}

/** レコードを書く同じ tx で、そのレコードの検索用の文字列を置き換える(呼び手は正規化した値を渡す = searchValues) */
export const deleteSearch = write('DELETE FROM record_search WHERE rowid = ?', (recordId: number) => [recordId])
export const insertSearch = write('INSERT INTO record_search (rowid, title, body, tags) VALUES (?, ?, ?, ?)', (recordId: number, v: { title: string; body: string; tags: string }) => [
  recordId,
  v.title,
  v.body,
  v.tags,
])

export const searchValues = (title: string, body: string, tags: readonly string[]) => ({
  title: normalizeText(title),
  body: normalizeText(body),
  tags: normalizeText(tags.join(' ')),
})

const hit = z.strictObject({ id: z.number(), moduleId: z.number(), title: z.string(), updatedAt: z.string() })

/**
 * 全文検索(消したレコードと廃止したモジュールのレコードを除く = テーブル VS の VS2・VS8。更新の新しい順・100 件まで)。語は正規化した後に句として囲む(OR・* を構文にしない)。
 * 3 文字未満は MATCH で当たらないので LIKE で探す(呼び手が q の長さで選ぶ = searchQuery)
 */
const MATCH_SQL = `SELECT r.id, r.module_id AS moduleId, r.title, r.updated_at AS updatedAt FROM record_search s JOIN record r ON r.id = s.rowid JOIN module m ON m.id = r.module_id
WHERE record_search MATCH ?1 AND r.deleted_at IS NULL AND m.archived_at IS NULL AND (?2 IS NULL OR r.module_id = ?2) ORDER BY r.updated_at DESC, r.id DESC LIMIT 100`
const LIKE_SQL = `SELECT r.id, r.module_id AS moduleId, r.title, r.updated_at AS updatedAt FROM record_search s JOIN record r ON r.id = s.rowid JOIN module m ON m.id = r.module_id
WHERE (s.title LIKE ?1 ESCAPE '\\' OR s.body LIKE ?1 ESCAPE '\\' OR s.tags LIKE ?1 ESCAPE '\\') AND r.deleted_at IS NULL AND m.archived_at IS NULL AND (?2 IS NULL OR r.module_id = ?2)
ORDER BY r.updated_at DESC, r.id DESC LIMIT 100`
const searchByMatch = read(MATCH_SQL, hit, (phrase: string, moduleId: number | null) => [phrase, moduleId])
const searchByLike = read(LIKE_SQL, hit, (pattern: string, moduleId: number | null) => [pattern, moduleId])

export function searchQuery(q: string, moduleId: number | null) {
  const n = normalizeText(q.trim())
  if ([...n].length >= TRIGRAM_MIN) return searchByMatch(`"${n.replace(/"/g, '""')}"`, moduleId)
  return searchByLike(`%${n.replace(/[\\%_]/g, (c) => `\\${c}`)}%`, moduleId)
}
