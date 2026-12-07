// ビュー(基盤 §13・データモデル §2 の 18・テーブル VW・BR)の契約。ビューの JS が使う形はブリッジの読みの応答で、
// API の CONTRACT_VERSION とは別の BRIDGE_VERSION で守る(保存したビューは読み込み直させられない呼び手なので、壊す変更のときだけ上げる)
import { z } from 'zod'
import { COMMON_ITEM_NAMES } from '../field-types'
import { CONDITION_COMMON_ITEMS } from './condition'

/** ブリッジの契約のバージョン。壊す変更(キーを消す・意味を変える)のときだけ 1 上げる。上げると、前のバージョンで保存したビューは描かない(BR3) */
export const BRIDGE_VERSION = 1
/**
 * ブリッジの読みの応答の形の hash(test/views.test.ts が形から出して比べる)。形を変えたら、壊す変更なら BRIDGE_VERSION を上げてから、
 * 足すだけの変更ならそのまま、テストが出す値をここに入れる
 */
export const BRIDGE_SHAPE = 'bf9b2e431daa'

/** HTML の大きさの上限(文字数)と、意図の文の上限 */
export const VIEW_HTML_MAX = 300_000
export const VIEW_INTENT_MAX = 4_000
export const VIEW_USES_MAX = 100

/** ビューの名前(モジュールの中で一意 = VW4) */
export const viewName = z.string().trim().min(1).max(100)
/** 別名(ビューの JS の名前の形。共通項目と条件の共通項目の名前は使えない = 応答で共通項目と並ぶため) */
const reserved: readonly string[] = [...COMMON_ITEM_NAMES, ...CONDITION_COMMON_ITEMS]
export const alias = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/)
  .refine((a) => !reserved.includes(a) && !a.startsWith('__'), '共通項目の名前と __ で始まる名前は別名に使えない')
/** 使う項目の宣言 = 別名 → フィールドの id。1 つのフィールドを 2 つの別名で指さない(VW1) */
export const uses = z
  .record(alias, z.number().int().positive())
  .refine((u) => Object.keys(u).length <= VIEW_USES_MAX, `${VIEW_USES_MAX} 個まで`)
  .refine((u) => new Set(Object.values(u)).size === Object.keys(u).length, '同じフィールドを 2 つの別名で指す')

/** ビューを開いたときの version(テーブル BR の BR3。直されていたら 409) */
const viewVersion = z.number().int().positive()
/** 枠と GET のブリッジの読みの問い合わせ */
export const bridgeQuery = z.strictObject({
  version: z
    .string()
    .regex(/^[1-9]\d{0,15}$/)
    .transform(Number),
})
/** その HTML が書かれたブリッジの契約のバージョン(呼び手が送る = データモデル §2 の 18) */
export const bridgeVersionOf = z.number().int().min(1).max(BRIDGE_VERSION)

/**
 * ブリッジの条件木(テーブル BR の BR5): 形は保存条件の条件木と同じで、葉の field は別名か条件の共通項目、選択肢の値はラベル。
 * Worker が宣言で id に直してから検査する
 */
export const bridgeQueryBody = z.strictObject({
  version: viewVersion,
  condition: z.unknown(),
  sortField: z.string().max(64).optional(),
  sortDirection: z.enum(['asc', 'desc']).optional(),
  limit: z.number().int().min(1).max(200).optional(),
  offset: z.number().int().min(0).optional(),
})

const bridgeOption = z.strictObject({ label: z.string(), archived: z.boolean() })
const bridgeField = z.strictObject({ alias, label: z.string(), type: z.string(), multiple: z.boolean(), options: z.array(bridgeOption) })
/** 定義を読む: モジュールのラベルと、宣言した有効なフィールド。archivedAliases = 宣言したが廃止したフィールドの別名(親の枠が作り直しを知らせる) */
export const bridgeDefinition = z.strictObject({ module: z.strictObject({ label: z.string() }), fields: z.array(bridgeField), archivedAliases: z.array(z.string()) })
/** レコード: 共通項目と、宣言した有効なフィールドの値を別名で(選択肢はラベル)。body は 1 件読むときだけ */
const bridgeRecordBase = { id: z.number().int().positive(), title: z.string(), tags: z.array(z.string()), createdAt: z.string(), updatedAt: z.string(), values: z.record(z.string(), z.unknown()) }
export const bridgeRecord = z.strictObject({ ...bridgeRecordBase, body: z.string() })
export const bridgeQueryResponse = z.strictObject({ total: z.number().int(), records: z.array(z.strictObject(bridgeRecordBase)) })

/** 枠の応答の CSP(基盤 §13。試作で WebKit の持ち出しの経路を確かめた)。webrtc はこの WebKit が知らない指示なので、前置きの script でも消す */
export const FRAME_CSP = [
  'sandbox allow-scripts',
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data:',
  "font-src 'none'",
  "connect-src 'none'",
  "media-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "manifest-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
  "webrtc 'block'",
].join('; ')

/**
 * 枠の HTML の頭に足す前置き(ビューより先に走る)。WebRTC の入口を消す(CSP で塞げないため = 基盤 §13 の代償)。
 * 子の iframe から新しい window の入口を取り直せないよう、iframe の contentWindow・contentDocument も読めなくする(frame-src 'none' と重ねる)
 */
export const FRAME_PRELUDE =
  "<script>for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCSessionDescription', 'RTCIceCandidate', 'RTCDataChannel']) { try { Object.defineProperty(window, k, { value: undefined, writable: false, configurable: false }) } catch (e) {} } for (const k of ['contentWindow', 'contentDocument']) { try { Object.defineProperty(HTMLIFrameElement.prototype, k, { get() { return null }, configurable: false }) } catch (e) {} }</script>"

/**
 * 前置きを置く: doctype があればその後(前に置くと doctype が効かず quirks モードで描かれる)。doctype の前の空白と注記(短い <!--> と <!---> を含む)は飛ばす。
 * 正規表現の戻りで時間が掛からないよう、注記は 1 つずつ indexOf で飛ばす
 */
export function withPrelude(html: string): string {
  let i = 0
  for (;;) {
    while (i < html.length && /\s/.test(html.charAt(i))) i += 1
    if (!html.startsWith('<!--', i)) break
    if (html.startsWith('<!-->', i)) i += 5
    else if (html.startsWith('<!--->', i)) i += 6
    else {
      const end = html.indexOf('-->', i + 4)
      if (end < 0) break
      i = end + 3
    }
  }
  const doctype = /<!doctype[^>]*>/iy
  doctype.lastIndex = i
  return doctype.test(html) ? html.slice(0, doctype.lastIndex) + FRAME_PRELUDE + html.slice(doctype.lastIndex) : FRAME_PRELUDE + html
}

/** 親が枠に渡す色の値(画面のトークンの名前。値は親が画面の CSS から読んで渡す = コピーを持たない) */
export const VIEW_TOKEN_NAMES = ['accent', 'accent-fg', 'soft', 'chip', 'fg', 'muted', 'bg', 'line', 'edge'] as const

/**
 * AI に渡すビューの書き方(MCP の create_view の説明の正本。親の画面のブリッジも同じ約束で作る = 基盤 §13)。
 * ブリッジの約束を壊す変更をしたら BRIDGE_VERSION を上げ、ここも直す
 */
export const BRIDGE_GUIDE = [
  `ビューは 1 つの HTML(<!doctype html> から)。inline の <script> と <style> だけを使う(外のファイル・URL の画像・Web フォント・fetch・新しい窓は枠が断る。画像は data: か SVG)。横 390px の iPhone で縦にスクロールして読む形にし、押す所は 44px 以上。`,
  `開くと親が window に message を 1 回送る: event.data = { type: 'chatpinet-bridge', bridgeVersion: ${BRIDGE_VERSION}, tokens: { ${VIEW_TOKEN_NAMES.map((n) => `'${n}'`).join(', ')}: 色の値 } }、event.ports[0] = ポート。色は tokens を CSS の変数(--accent など)にして使う。`,
  `要求は port.postMessage({ id: 番号, op, args })。応答は port の message の event.data = { id, ok: true, result } か { id, ok: false, error }(error = 'version_conflict' はビューが直された(開き直す)・'view_outdated' は作り直しが要る・'invalid_condition' は条件の指す先や値の誤り・'invalid_body' は条件の形の誤り(深さ 10・節 100 まで)・'not_found' はレコードが無いか消された)。`,
  `op = 'definition'(args なし)→ { module: { label }, fields: [{ alias, label, type, multiple, options: [{ label, archived }] }], archivedAliases }。`,
  `op = 'query'(args = { condition?, sortField?, sortDirection?: 'asc'|'desc', limit?: 1〜200(既定 50), offset? })→ { total, records: [{ id, title, tags, createdAt, updatedAt, values: { 別名: 値 } }] }。condition = { op: 'and'|'or', children: [...] }、葉 = { op: 'eq'|'ne'|'gt'|'lt'|'gte'|'lte', field, value }・{ op: 'contains'|'not_contains', field, value }・{ op: 'state', field, states: ['yes'|'no'|'unknown'|'blank'] }・{ op: 'text', value }。field は使う項目の別名か title・body・created_at・updated_at。選択肢の value はラベル。sortField は title・created_at・updated_at か、並べられる型(文字・整数・評価・小数・日付)の項目の別名。`,
  `op = 'record'(args = { id })→ 1 件(本文 body も)。op = 'open'(args = { id })→ 汎用のレコード画面へ移る。`,
  `値の形: 文字・整数・小数・日付('YYYY-MM-DD')・三値('yes'|'no'|'unknown')・評価(1〜5)・選択肢はラベル(複数はラベルの配列)。未記入の項目はキーが無い。読めるのは使う項目(uses)に宣言したフィールドだけ(関連は宣言できない)。選択肢を HTML に直に書かず、definition の options から作る(足した選択肢も出る)。`,
].join('\n')
