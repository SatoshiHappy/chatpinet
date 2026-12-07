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

/** 前置きを置く: doctype があればその後(前に置くと doctype が効かず quirks モードで描かれる) */
export function withPrelude(html: string): string {
  const doctype = /^\s*<!doctype[^>]*>/i.exec(html)
  return doctype ? doctype[0] + FRAME_PRELUDE + html.slice(doctype[0].length) : FRAME_PRELUDE + html
}
