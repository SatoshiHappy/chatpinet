// ビュー(データモデル §2 の 18・テーブル VW・BR)。今の内容は、同じ version の saved_view_revision の行
import { z } from 'zod'
import { read, write } from './run'

const summaryRow = z.strictObject({
  id: z.number(),
  module_id: z.number(),
  name: z.string(),
  archived_at: z.string().nullable(),
  version: z.number(),
  updated_at: z.string(),
  /** 別名 → フィールドの id の JSON(DB の CHECK がオブジェクトを守る) */
  uses: z.string(),
  bridge_version: z.number(),
})
export type ViewSummaryRow = z.output<typeof summaryRow>
const detailRow = summaryRow.extend({ intent: z.string(), html: z.string() })
export type ViewRow = z.output<typeof detailRow>

const SUMMARY_COLS = 'v.id, v.module_id, v.name, v.archived_at, v.version, v.updated_at, r.uses, r.bridge_version'
const JOIN = 'FROM saved_view v JOIN saved_view_revision r ON r.view_id = v.id AND r.version = v.version'

/** 一覧(HTML を読まない)。並びはモジュールと名前 */
export const allViews = read(`SELECT ${SUMMARY_COLS} ${JOIN} ORDER BY v.module_id, v.name, v.id`, summaryRow)
export const viewById = read(`SELECT ${SUMMARY_COLS}, r.intent, r.html ${JOIN} WHERE v.id = ?`, detailRow, (id: number) => [id])
/** HTML と意図を読まない 1 件(ブリッジの読みは HTML が要らない。HTML は 30 万字まで) */
export const viewMetaById = read(`SELECT ${SUMMARY_COLS} ${JOIN} WHERE v.id = ?`, summaryRow, (id: number) => [id])
export const viewByName = read('SELECT id FROM saved_view WHERE module_id = ? AND name = ?', z.strictObject({ id: z.number() }), (moduleId: number, name: string) => [
  moduleId,
  name,
])

export const insertView = write(
  'INSERT INTO saved_view (module_id, name, archived_at, version, created_at, updated_at) VALUES (?1, ?2, NULL, 1, ?3, ?3)',
  (moduleId: number, name: string, now: string) => [moduleId, name, now],
)
export const updateView = write('UPDATE saved_view SET name = ?, archived_at = ?, version = ?, updated_at = ? WHERE id = ?', (v: { id: number; name: string; archivedAt: string | null; version: number }, now: string) => [
  v.name,
  v.archivedAt,
  v.version,
  now,
  v.id,
])

/** 履歴の行(その version の内容の全体) */
export type ViewRevision = {
  viewId: number
  version: number
  name: string
  archived: boolean
  intent: string
  html: string
  uses: Record<string, number>
  bridgeVersion: number
  userId: number
  via: 'screen' | 'mcp'
  client: string | null
}
export const insertViewRevision = write(
  `INSERT INTO saved_view_revision (view_id, version, name, archived, intent, html, uses, bridge_version, user_id, via, client, created_at, updated_at)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)`,
  (r: ViewRevision, now: string) => [r.viewId, r.version, r.name, r.archived ? 1 : 0, r.intent, r.html, JSON.stringify(r.uses), r.bridgeVersion, r.userId, r.via, r.client, now],
)

const revisionSummaryRow = z.strictObject({
  version: z.number(),
  name: z.string(),
  archived: z.number(),
  bridge_version: z.number(),
  via: z.enum(['screen', 'mcp']),
  created_at: z.string(),
})
const REVISION_SUMMARY_COLS = 'version, name, archived, bridge_version, via, created_at'
/** 履歴の一覧(古い順。HTML を読まない) */
export const revisionsOfView = read(`SELECT ${REVISION_SUMMARY_COLS} FROM saved_view_revision WHERE view_id = ? ORDER BY version`, revisionSummaryRow, (viewId: number) => [viewId])
/** 履歴の 1 つ(全体) */
export const revisionOfView = read(
  `SELECT ${REVISION_SUMMARY_COLS}, intent, html, uses FROM saved_view_revision WHERE view_id = ? AND version = ?`,
  revisionSummaryRow.extend({ intent: z.string(), html: z.string(), uses: z.string() }),
  (viewId: number, version: number) => [viewId, version],
)

const bridgeRow = z.strictObject({ id: z.number(), title: z.string(), vals: z.string(), created_at: z.string(), updated_at: z.string(), tags: z.string() })
export type BridgeRow = z.output<typeof bridgeRow>
/** ブリッジが返すレコードの行(テーブル BR の BR7)。タグの名前は 1 つの文で名前の順に集める */
export const bridgeRowsByIds = read(
  `SELECT r.id, r.title, r.vals, r.created_at, r.updated_at,
  (SELECT json_group_array(t.name ORDER BY t.name) FROM record_tag rt JOIN tag t ON t.id = rt.tag_id WHERE rt.record_id = r.id) AS tags
FROM record r WHERE r.id IN (SELECT value FROM json_each(?))`,
  bridgeRow,
  (ids: number[]) => [JSON.stringify(ids)],
)
