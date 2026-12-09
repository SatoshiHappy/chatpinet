// 検索用の文字列(データモデル §2 の 13・基盤 §6)。record_search は record から作り直せる派生の物で、DO が起きるときに
// 版(SEARCH_VERSION)が違えば作り直す(移行のファイルに置かない = 書き出しに入れず、取り込みの後にも作り直す)。
import { z } from 'zod'
import { normalizeText, splitTerms, TRIGRAM_MIN } from '../../shared/normalize'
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

const hit = z.strictObject({ id: z.number(), moduleId: z.number(), title: z.string(), vals: z.string(), updatedAt: z.string() })

/**
 * 全文検索(§2 の 13。語の間は AND・列の間は OR。消したレコードと廃止したモジュールのレコードを除く = テーブル VS の VS2・VS8。更新の新しい順・100 件まで)。
 * 3 文字以上の語は MATCH の句をつないだ 1 つの式(句を並べると AND)、3 文字未満の語は LIKE の型の配列(json_each で全部の語が当たる行だけを残す)。
 * ?3 = モジュール(null = 横断)・?4 = 非表示を除くユーザー(null = 除かない。横断で入口が画面のときだけ = VS9)。MATCH の語が無ければ LIKE だけの文を使う(呼び手 = searchQuery)
 */
const TAIL = `AND NOT EXISTS (SELECT 1 FROM json_each(?2) j WHERE NOT (s.title LIKE j.value ESCAPE '\\' OR s.body LIKE j.value ESCAPE '\\' OR s.tags LIKE j.value ESCAPE '\\'))
AND r.deleted_at IS NULL AND m.archived_at IS NULL AND (?3 IS NULL OR r.module_id = ?3)
AND (?4 IS NULL OR r.module_id NOT IN (SELECT module_id FROM user_hidden_module WHERE user_id = ?4))
ORDER BY r.updated_at DESC, r.id DESC LIMIT 100`
const HEAD = 'SELECT r.id, r.module_id AS moduleId, r.title, r.vals, r.updated_at AS updatedAt FROM record_search s JOIN record r ON r.id = s.rowid JOIN module m ON m.id = r.module_id'
type Scope = { moduleId: number | null; hiddenFor: number | null }
const searchByMatch = read(`${HEAD}\nWHERE record_search MATCH ?1 ${TAIL}`, hit, (match: string, likes: string, scope: Scope) => [match, likes, scope.moduleId, scope.hiddenFor])
// LIKE だけの文の ?1 は常に null(束ねる値の番号を MATCH の文とそろえる)
const searchByLike = read(`${HEAD}\nWHERE ?1 IS NULL ${TAIL}`, hit, (likes: string, scope: Scope) => [null, likes, scope.moduleId, scope.hiddenFor])

/** 検索語を語に分け、MATCH の式(3 文字以上の語。無ければ null)と LIKE の型(3 文字未満の語)にする。句は " で囲み、OR・* を構文にしない */
export function searchTerms(q: string): { match: string | null; likes: string[] } {
  const terms = splitTerms(q)
  const long = terms.filter((t) => [...t].length >= TRIGRAM_MIN)
  const short = terms.filter((t) => [...t].length < TRIGRAM_MIN)
  return {
    match: long.length === 0 ? null : long.map((t) => `"${t.replace(/"/g, '""')}"`).join(' '),
    likes: short.map((t) => `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%`),
  }
}

export function searchQuery(q: string, scope: Scope) {
  const { match, likes } = searchTerms(q)
  return match === null ? searchByLike(JSON.stringify(likes), scope) : searchByMatch(match, JSON.stringify(likes), scope)
}
