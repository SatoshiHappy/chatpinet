// 条件で探す(データモデル §2.8〜§2.11 のテーブル QS)の文。文は定数なので、条件木は葉ごとに 1 つの文で「当たるレコードの id」を読み、
// 木の AND・OR・否定(補集合)は services/condition.ts が id の集合で組む。母集団と並びは populationIds が 1 つの文で決める
import { z } from 'zod'
import { read } from './run'

const idRow = z.strictObject({ id: z.number() })
/**
 * id の並びを 1 行の JSON の配列で返す(数千の行を 1 行ずつ読んで schema に通すと CPU の時間が嵩むため = 基盤 §12)。
 * 1 つの id は 16 桁まで(+ 区切り)なので、DO の文字の上限(8 MB)に当たるのは数十万件の後。値の文字は 1 行ずつ読む(fieldTextValues)
 */
const idsRow = z.strictObject({
  ids: z
    .string()
    .transform((s) => JSON.parse(s) as unknown)
    .pipe(z.array(z.number())),
})

/**
 * 母集団(テーブル QS の QS4・QS5)の id を並びの順で返す。moduleId = null は横断(廃止したモジュールを除き、hiddenFor のユーザーが非表示にしたモジュールも除く)。
 * 並びのキー: sortKey = title・created_at・updated_at か 'field'(sortPath = vals の JSON のパス)。未記入は向きによらず後ろ・同じ値は id の降順(§2.8)
 */
export const populationIds = read(
  `SELECT json_group_array(id ORDER BY k IS NULL, CASE WHEN ?5 = 'asc' THEN k END ASC, CASE WHEN ?5 = 'desc' THEN k END DESC, id DESC) AS ids FROM (
  SELECT r.id, CASE ?3 WHEN 'title' THEN r.title WHEN 'created_at' THEN r.created_at WHEN 'updated_at' THEN r.updated_at ELSE json_extract(r.vals, ?4) END AS k
  FROM record r
  WHERE r.deleted_at IS NULL
    AND r.module_id IN (SELECT m.id FROM module m WHERE (?1 IS NOT NULL AND m.id = ?1)
      OR (?1 IS NULL AND m.archived_at IS NULL AND NOT EXISTS (SELECT 1 FROM user_hidden_module h WHERE h.user_id = ?2 AND h.module_id = m.id)))
)`,
  idsRow,
  (q: { moduleId: number | null; hiddenFor: number | null; sortKey: string; sortPath: string | null; direction: 'asc' | 'desc' }) => [
    q.moduleId,
    q.hiddenFor,
    q.sortKey,
    q.sortPath,
    q.direction,
  ],
)

// ---- 葉ごとの文。どれも消していないレコードから当たる id を返す(moduleId = null なら全部のモジュール。母集団との積は呼び手が取る) ----

// モジュールは module の表から選んで IN で渡す(「?1 IS NULL OR r.module_id = ?1」と書くと索引を使えず、全部のモジュールの行を読む = 基盤 §12)
const SCOPE = 'r.deleted_at IS NULL AND r.module_id IN (SELECT id FROM module WHERE ?1 IS NULL OR id = ?1)'

/** フィールドの一致(text・integer・rating・decimal・date・enum)。json_each はスカラーなら 1 行・配列なら要素ごと(enum の multiple は「選んだ中にある」= OT7) */
export const fieldEqIds = read(
  `SELECT json_group_array(r.id) AS ids FROM record r WHERE ${SCOPE} AND EXISTS (SELECT 1 FROM json_each(r.vals, ?2) WHERE value = ?3)`,
  idsRow,
  (moduleId: number | null, path: string, value: string | number) => [moduleId, path, value],
)
/** フィールドの大小(integer・rating・decimal は数・date は YYYY-MM-DD の文字で比べる)。未記入は NULL で当たらない */
export const fieldCompareIds = read(
  `SELECT json_group_array(r.id) AS ids FROM record r WHERE ${SCOPE} AND CASE ?3 WHEN 'gt' THEN json_extract(r.vals, ?2) > ?4 WHEN 'lt' THEN json_extract(r.vals, ?2) < ?4
  WHEN 'gte' THEN json_extract(r.vals, ?2) >= ?4 WHEN 'lte' THEN json_extract(r.vals, ?2) <= ?4 END`,
  idsRow,
  (moduleId: number | null, path: string, op: 'gt' | 'lt' | 'gte' | 'lte', value: number | string) => [moduleId, path, op, value],
)
/** 三値の状態(blank = キーが無い) */
export const fieldStateIds = read(
  `SELECT json_group_array(r.id) AS ids FROM record r WHERE ${SCOPE} AND (json_extract(r.vals, ?2) IN (SELECT value FROM json_each(?3)) OR (?4 = 1 AND json_type(r.vals, ?2) IS NULL))`,
  idsRow,
  (moduleId: number | null, path: string, states: string[], blank: boolean) => [moduleId, path, JSON.stringify(states), blank ? 1 : 0],
)
/**
 * text のフィールドの値(含むの判定は正規化してから呼び手が見る = §2 の 13)。値は 1 万字までありうるので、id の文と違い 1 つの文字にまとめない
 * (まとめると DO の文字の上限 8 MB に数百件で当たる)。代わりに 1 行ずつ schema に通す CPU の時間を受け入れる(3,000 件で中央 14 ms の測定 = 基盤 §12 の確かめ)
 */
export const fieldTextValues = read(
  `SELECT r.id, json_extract(r.vals, ?2) AS v FROM record r WHERE ${SCOPE} AND json_type(r.vals, ?2) = 'text'`,
  z.strictObject({ id: z.number(), v: z.string() }),
  (moduleId: number | null, path: string) => [moduleId, path],
)
/** タイトルの一致(正規化しない完全一致) */
export const titleEqIds = read(`SELECT json_group_array(r.id) AS ids FROM record r WHERE ${SCOPE} AND r.title = ?2`, idsRow, (moduleId: number | null, value: string) => [moduleId, value])
/** 作った・直した日時の比べ(bound = UTC の ISO 8601。'gte' = 以上・'lt' = より前) */
export const dateCompareIds = read(
  `SELECT json_group_array(r.id) AS ids FROM record r WHERE ${SCOPE} AND CASE ?3 WHEN 'gte' THEN (CASE ?2 WHEN 'created_at' THEN r.created_at ELSE r.updated_at END) >= ?4
  ELSE (CASE ?2 WHEN 'created_at' THEN r.created_at ELSE r.updated_at END) < ?4 END`,
  idsRow,
  (moduleId: number | null, column: 'created_at' | 'updated_at', op: 'gte' | 'lt', bound: string) => [moduleId, column, op, bound],
)
/** タグが付いている */
export const taggedIds = read('SELECT json_group_array(record_id) AS ids FROM record_tag WHERE tag_id = ?', idsRow, (tagId: number) => [tagId])
/** 1 語が検索用の文字列に当たる(3 文字以上 = MATCH。expr は句を囲んだ式で、列を絞るときは `title : "語"`) */
export const termMatchIds = read('SELECT json_group_array(rowid) AS ids FROM record_search WHERE record_search MATCH ?', idsRow, (expr: string) => [expr])
/** 1 語が検索用の文字列に当たる(3 文字未満 = LIKE。column = all はタイトル・本文・タグのどれか) */
export const termLikeIds = read(
  `SELECT json_group_array(rowid) AS ids FROM record_search s WHERE (?2 IN ('all', 'title') AND s.title LIKE ?1 ESCAPE '\\')
  OR (?2 IN ('all', 'body') AND s.body LIKE ?1 ESCAPE '\\') OR (?2 = 'all' AND s.tags LIKE ?1 ESCAPE '\\')`,
  idsRow,
  (pattern: string, column: 'all' | 'title' | 'body') => [pattern, column],
)

// ---- 検査の読み(テーブル CD) ----

/** 全部のタグ(名前を引く・条件の選び欄)。used = 消していないレコードに付いている(統合の元と削除したタグは行が残り used = false = テーブル TG) */
export const allTags = read(
  'SELECT id, name, EXISTS (SELECT 1 FROM record_tag rt JOIN record r ON r.id = rt.record_id WHERE rt.tag_id = t.id AND r.deleted_at IS NULL) AS used FROM tag t ORDER BY name, id',
  z.strictObject({ id: z.number(), name: z.string(), used: z.number().transform((x) => x === 1) }),
)
/** 渡したタグの id のうち、あるもの */
export const existingTagIds = read('SELECT id FROM tag WHERE id IN (SELECT value FROM json_each(?))', idRow, (ids: number[]) => [JSON.stringify(ids)])

/** 一覧の 1 ページの行(並びは呼び手が ids の順に直す) */
export const listRowsByIds = read(
  'SELECT id, module_id, title, vals, version, updated_at FROM record WHERE id IN (SELECT value FROM json_each(?))',
  z.strictObject({ id: z.number(), module_id: z.number(), title: z.string(), vals: z.string(), version: z.number(), updated_at: z.string() }),
  (ids: number[]) => [JSON.stringify(ids)],
)
