// ビュー(基盤 §13・データモデル §2 の 18・テーブル VW・BR)の契約。ビューの JS が使う形はブリッジの読みの応答で、
// API の CONTRACT_VERSION とは別の BRIDGE_VERSION で守る(保存したビューは読み込み直させられない呼び手なので、壊す変更のときだけ上げる)
import { z } from 'zod'
import { COMMON_ITEM_NAMES } from '../field-types'
import { CONDITION_COMMON_ITEMS } from './condition'
import { CP_READY, VIEW_KIT_COLORS, VIEW_KIT_CSS, VIEW_TOKEN_NAMES } from './view-kit'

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
 * 子の iframe から新しい window の入口を取り直せないよう、iframe の contentWindow・contentDocument も読めなくする(frame-src 'none' と重ねる)。
 * 親が最初に送るメッセージのトークン(VIEW_TOKEN_NAMES の名前だけ)を :root の CSS の変数にし、CP_READY を付けて画面を出す(部品の CSS が読む。ポートには触れない)。
 * トークンが無い・形の違うメッセージでも画面は出す(隠したままにすると、ビューが動いていても白い枠だけになる)
 */
export const FRAME_PRELUDE =
  "<script>for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCSessionDescription', 'RTCIceCandidate', 'RTCDataChannel']) { try { Object.defineProperty(window, k, { value: undefined, writable: false, configurable: false }) } catch (e) {} } for (const k of ['contentWindow', 'contentDocument']) { try { Object.defineProperty(HTMLIFrameElement.prototype, k, { get() { return null }, configurable: false }) } catch (e) {} } " +
  `addEventListener('message', function tokens(e) { if (e.source !== parent || !e.data || e.data.type !== 'chatpinet-bridge') return; removeEventListener('message', tokens); const t = e.data.tokens; if (t && typeof t === 'object') { for (const k of ${JSON.stringify(VIEW_TOKEN_NAMES)}) { if (typeof t[k] === 'string') document.documentElement.style.setProperty('--' + k, t[k]) } } document.documentElement.setAttribute('${CP_READY}', '') })</script>`

/** 前置きの後に置く部品の CSS(view-kit.ts。ビューの <style> が後から上書きできる) */
export const FRAME_KIT = `<style>${VIEW_KIT_CSS}</style>`

/**
 * 枠の HTML = doctype + 前置き + 部品の CSS + ビューの HTML。前置きはいつも頭に置く(ビューの HTML を読み解いて差し込む所を探すと、コメントの閉じ方などで前置きより先に
 * ビューの script を動かせる抜け道が残る)。頭の doctype で標準モードになり、ビューの HTML の中の doctype は読み飛ばされる
 */
export const withPrelude = (html: string): string => `<!doctype html>${FRAME_PRELUDE}${FRAME_KIT}${html}`

/**
 * AI に渡すビューの書き方(MCP の create_view の説明の正本。親の画面のブリッジも同じ約束で作る = 基盤 §13)。
 * ブリッジの約束を壊す変更をしたら BRIDGE_VERSION を上げ、ここも直す
 */
export const BRIDGE_GUIDE = [
  `ビューは 1 つの HTML(doctype は枠が頭に足すので書かなくてよい。<head> と <body> から書く)。inline の <script> と <style> だけを使う(外のファイル・URL の画像・Web フォント・fetch・新しいウィンドウは枠が断る。画像は data: か SVG)。横 390px の iPhone で縦にスクロールして読む形にし、押す所は 44px 以上。`,
  `開くと親が window に message を 1 回送る: event.data = { type: 'chatpinet-bridge', bridgeVersion: ${BRIDGE_VERSION}, tokens }、event.ports[0] = ポート。tokens は枠が :root の CSS の変数にする(ビューで書かなくてよい): ${VIEW_TOKEN_NAMES.map((n) => `--${n}`).join('・')}。`,
  `見た目: 枠は ChatPinet の部品の CSS(cp- のクラス)を頭に置く。色・影・角・字の大きさを自分で決めず、部品のクラスを組む。足りない所だけ <style> を書き、色は上の変数だけを使う(色の値を直に書かない)。面は白い箱(cp-box)を縦に並べ、1 画面に主役の数は 1 つまで。円・ドーナツ・ゲージのグラフは使わない(内訳は積み上げの棒、時間の流れは線、7 つを超える比べは表)。`,
  `部品: <div class="cp-box"> 面 / <h2 class="cp-sec"><span class="cp-tile" data-color="blue" aria-hidden="true"><svg viewBox="0 0 24 24">線のアイコン</svg></span>見出し</h2> / <h1 class="cp-title"> 題 / <div class="cp-label"> 項目名 + <div class="cp-value"> 値 / <div class="cp-grid"> 2 列(<div class="cp-wide"> で 1 行全部)/ <hr class="cp-divider">(cp-box の直下では箱の端まで)/ <ul class="cp-list"><li><button class="cp-row" type="button"><span class="cp-grow">…</span>…</button></li></ul> 押すとレコードを開く行 / <dl class="cp-kv"> / <span class="cp-empty"> 空 / <span class="cp-sub"> 補足 / <button class="cp-button">(控えめは cp-button secondary)/ <div class="cp-chips"><button class="cp-chip" aria-pressed="true|false"> 絞り込み。data-color = ${VIEW_KIT_COLORS.join('・')}(選択肢に色は無いので、ビューの中で選択肢の並びに色を割り当てる)。`,
  `項目の表し方(データの型と意味から選ぶ): 選択肢で順のある段階 = <ol class="cp-steps"><li class="done"><em>✓</em>応募済</li><li class="cur"><em>2</em>選考中</li><li><em>3</em>内定</li></ol>(段階の外の値 = 終了などはバッジ)/ 段階の無い状態 = <span class="cp-badge" data-color="…"><i></i>語</span> / 分類 = 点の無い cp-badge / 複数の値・タグ = <ul class="cp-tags"><li class="cp-tag">…</li></ul>(入りきらなければ +n)/ 三値の条件 = <ul class="cp-tri"><li class="yes"><em>✓</em>名前</li><li class="no"><em>✕</em>…</li><li class="unknown"><em>?</em>…</li></ul> / 三値の注意(要確認など)= yes のときだけ <div class="cp-alert"><span class="cp-ico">!</span>…</div> / 金額・量 = <span class="cp-money">1,200<small>万円</small></span>(桁区切り)/ 下限と上限 = 数 + <div class="cp-range"><i style="left:20%;right:30%"></i></div><div class="cp-axis"><span>最小</span><span>最大</span></div> / 目安と比べる量 = <div class="cp-meter"><i style="width:60%"></i></div>(超えたら cp-meter warn)/ 順位 = <span class="cp-rank">3<small>位</small></span> / 画面の主役の数 = <div class="cp-hero">12<small>社</small></div><span class="cp-delta">先週より +2</span>(減りは cp-delta down)/ 評価 = <span class="cp-stars">★★★★☆<small>4 / 5</small></span>(値を必ず出す)/ 日付 = 1 週間以内は相対(3日前)、古いものは YYYY/MM/DD、期限は <span class="cp-due">あと 12 日</span>(近いと soon・過ぎると over)/ URL = ドメインを字で出す(枠は外へ移れないので、開くのは op 'open' の汎用のレコード画面)/ 長い文 = <p class="cp-more">(3 行で切る。「続きを読む」の cp-button secondary で open のクラスを付ける)/ 空の項目 = 項目ごと出さない / 内訳 = <div class="cp-stack"><i data-color="…" style="flex:3"></i>…</div><ul class="cp-legend"><li data-color="…">語 3</li></ul> / 時間の流れ = <svg class="cp-spark" viewBox="0 0 100 36" preserveAspectRatio="none"><polyline points="0,30 25,22 …"/></svg>(点は x = 0〜100・y = 2〜34。小さい y が上。外は切れる) / レコードを並べて比べる = <table class="cp-cmp">(行 = 項目・列 = レコード。行ごとに良い値の td に class="best")。`,
  `要求は port.postMessage({ id: 番号, op, args })。応答は port の message の event.data = { id, ok: true, result } か { id, ok: false, error }(error = 'version_conflict' はビューが直された(開き直す)・'view_outdated' は作り直しが要る・'invalid_condition' は条件の指す先や値の誤り・'invalid_body' は条件の形の誤り(深さ 10・節 100 まで)・'not_found' はレコードが無いか消された)。`,
  `op = 'definition'(args なし)→ { module: { label }, fields: [{ alias, label, type, multiple, options: [{ label, archived }] }], archivedAliases }。`,
  `op = 'query'(args = { condition?, sortField?, sortDirection?: 'asc'|'desc', limit?: 1〜200(既定 50), offset? })→ { total, records: [{ id, title, tags, createdAt, updatedAt, values: { 別名: 値 } }] }。condition = { op: 'and'|'or', children: [...] }、葉 = { op: 'eq'|'ne'|'gt'|'lt'|'gte'|'lte', field, value }・{ op: 'contains'|'not_contains', field, value }・{ op: 'state', field, states: ['yes'|'no'|'unknown'|'blank'] }・{ op: 'text', value }。field は使う項目の別名か title・body・created_at・updated_at。選択肢の value はラベル。sortField は title・created_at・updated_at か、並べられる型(文字・整数・評価・小数・日付)の項目の別名。`,
  `op = 'record'(args = { id })→ 1 件(本文 body も)。op = 'open'(args = { id })→ 汎用のレコード画面へ移る。`,
  `値の形: 文字・整数・小数・日付('YYYY-MM-DD')・三値('yes'|'no'|'unknown')・評価(1〜5)・選択肢はラベル(複数はラベルの配列)。未記入の項目はキーが無い。読めるのは使う項目(uses)に宣言したフィールドだけ(関連は宣言できない)。選択肢を HTML に直に書かず、definition の options から作る(足した選択肢も出る)。`,
].join('\n')
