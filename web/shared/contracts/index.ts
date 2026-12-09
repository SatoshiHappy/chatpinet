// API と画面の契約の対応表(基盤 §10)。鍵は「メソッド + パス」(パスの中の値は :名前 で、どれも正の整数の id)。
// Worker は鍵からルートを作る(メソッドとパスを 1 回だけ書く = worker/http/define.ts)。画面は型だけを読む(import type。zod を画面の束に入れない)
import { z } from 'zod'
import { COMMON_ITEM_NAMES, FIELD_TYPE_NAMES, MULTI_MAX, tagName } from '../field-types'
import { MODULE_COLORS, MODULE_ICONS, OPTION_COLORS, TAB_MODULES_MAX } from '../module-looks'
import { ROW_ITEMS_MAX, ROW_LINES_MAX } from '../row-layout'
import { splitTerms, TERMS_MAX } from '../normalize'
import { condition, sortDirection, sortField } from './condition'
import { revisionSnapshot } from './snapshot'
import { bridgeDefinition, bridgeQuery, FRAME_CSP, bridgeQueryBody, bridgeQueryResponse, bridgeRecord, bridgeVersionOf, uses, VIEW_HTML_MAX, VIEW_INTENT_MAX, viewName } from './bridge'

const id = z.number().int().positive()
const iso = z.string()
const name = z.string().regex(/^[a-z][a-z0-9_]*$/).max(64)
const fieldName = name.refine((n) => !(COMMON_ITEM_NAMES as readonly string[]).includes(n), '共通項目の名前は使えない')
const label = z.string().trim().min(1).max(200)
const description = z.string().max(2000)
const fieldIdKey = z.string().regex(/^[1-9]\d{0,15}$/)
/** vals: キーはフィールドの id(10 進の文字)。値の検査はテーブル VL(shared/field-types.ts)。null と空の配列はキーを消す */
const vals = z.record(fieldIdKey, z.unknown())
/** 補足: キーはフィールドの id。値の検査はテーブル VL(VL18・VL19) */
const notes = z.record(fieldIdKey, z.unknown())
/** 体の中の生の配列の上限(テーブル RW の RW1。重ねを除いた後の個数はテーブル VL が見る) */
const RAW_LIST_MAX = 1_000
/** タグの名前(VL20・VL21 は書き込みの処理が見る) */
const tags = z.array(z.string()).max(RAW_LIST_MAX)
/** 重ならない id の一覧(max 個まで) */
const uniqueIds = (max: number) =>
  z
    .array(id)
    .max(max)
    .refine((xs) => new Set(xs).size === xs.length, 'id が重なる')
/** 関連: キーは relation のフィールドの id、値は指す先のレコードの id の配列(全部を置き換える。VL14〜VL17) */
const refs = z.record(fieldIdKey, z.array(z.unknown()).max(RAW_LIST_MAX))
const title = z.string().trim().min(1).max(500)
const category = z.string().max(100)
/** 問い合わせの中の id(パスの id と同じく 16 桁までの安全な整数) */
const idParam = z
  .string()
  .regex(/^[1-9]\d{0,15}$/)
  .refine((v) => Number.isSafeInteger(Number(v)), '安全な整数でない')
/** 検索語(§2 の 13。語に分けて 1〜20 語) */
const searchTerms = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine((q) => splitTerms(q).length <= TERMS_MAX, `${TERMS_MAX} 語まで`)
const body = z.string().max(100_000)
/** モジュールのマークを書く値(一式のキー・null = 選んでいない に戻す。データモデル §2 の 16) */
const icon = z.enum(MODULE_ICONS).nullable()
const color = z.enum(MODULE_COLORS).nullable()
/** 選択肢の色(null = モジュールの色。データモデル §2.24) */
const optionColor = z.enum(OPTION_COLORS).nullable()
/** 行の形(データモデル §2.24 のテーブル LY の LY1。フィールドとの突き合わせ = LY3〜LY6 は shared/row-layout.ts の layoutProblem) */
const rowItem = z.union([z.strictObject({ field: id }), z.strictObject({ range: z.tuple([id, id]) })])
export const rowLayout = z.strictObject({ lines: z.array(z.array(rowItem).min(1).max(ROW_ITEMS_MAX)).min(1).max(ROW_LINES_MAX) })
/** 単位・短い名前(null = 無い) */
const shortText = z.string().trim().min(1).max(20).nullable()

/** フィールドを作る体(テーブル DF)。型と config は作った後に変えない(データモデル §2 の 6・8)。blockId = 置くブロック(無ければブロックの外) */
const fieldCommon = { name: fieldName, label, description: description.optional(), blockId: id.optional() }
const noConfig = z.strictObject({}).optional()
const newField = z.discriminatedUnion('type', [
  z.strictObject({ ...fieldCommon, type: z.literal('text'), config: noConfig }),
  z.strictObject({ ...fieldCommon, type: z.literal('integer'), config: noConfig }),
  z.strictObject({ ...fieldCommon, type: z.literal('rating'), config: noConfig }),
  z.strictObject({ ...fieldCommon, type: z.literal('decimal'), config: noConfig }),
  z.strictObject({ ...fieldCommon, type: z.literal('date'), config: noConfig }),
  z.strictObject({ ...fieldCommon, type: z.literal('tristate'), config: noConfig }),
  // options = 作るときの選択肢(並べた順。足す・直す・廃止は選択肢の API)
  z.strictObject({ ...fieldCommon, type: z.literal('enum'), config: z.strictObject({ multiple: z.boolean() }), options: z.array(label).max(MULTI_MAX).optional() }),
  z.strictObject({ ...fieldCommon, type: z.literal('relation'), config: z.strictObject({ targetModuleId: id, multiple: z.boolean() }) }),
])

/** color は文字のまま読む(一式からキーを消しても読める) */
const optionRow = z.strictObject({ id, label: z.string(), color: z.string().nullable(), sortOrder: z.number().int(), archived: z.boolean() })
const fieldRow = z.strictObject({
  id,
  name: z.string(),
  label: z.string(),
  description: z.string(),
  type: z.enum(FIELD_TYPE_NAMES),
  config: z.strictObject({ multiple: z.boolean().optional(), targetModuleId: id.optional() }),
  blockId: id.nullable(),
  sortOrder: z.number().int(),
  /** 一覧の列に出す並び(null = 出さない) */
  listOrder: z.number().int().nullable(),
  /** 数に添える単位・バッジの中の短い名前(null = 無い。データモデル §2.24) */
  unit: z.string().nullable(),
  shortLabel: z.string().nullable(),
  archived: z.boolean(),
  /** enum の選択肢(廃止を含む。ほかの型は空) */
  options: z.array(optionRow),
})
const blockRow = z.strictObject({ id, name: z.string(), sortOrder: z.number().int() })
const moduleRow = z.strictObject({
  id,
  name: z.string(),
  label: z.string(),
  description: z.string(),
  category: z.string(),
  /** モジュールのマーク(null = 選んでいない。データモデル §2 の 16)。読むときは文字のまま(一式からキーを消しても読める) */
  icon: z.string().nullable(),
  color: z.string().nullable(),
  /** レコードの行の形(null = 既定 = 一覧の列。データモデル §2.24) */
  rowLayout: rowLayout.nullable(),
  sortOrder: z.number().int(),
  archived: z.boolean(),
  blocks: z.array(blockRow),
  fields: z.array(fieldRow),
})
/** タグ(レコードの詳細のタグと、条件の選び欄のタグの一覧) */
const tagRef = z.strictObject({ id, name: z.string() })
const recordSummary = z.strictObject({ id, moduleId: id, title: z.string(), updatedAt: iso })
/** モジュールのレコードの一覧の 1 行(一覧の列 = list_order のあるフィールドの値を出すため vals を含む = テーブル VS の VS3) */
const recordListItem = recordSummary.extend({ vals: z.record(z.string(), z.unknown()) })
const recordDetail = z.strictObject({
  id,
  moduleId: id,
  title: z.string(),
  body: z.string(),
  vals: z.record(z.string(), z.unknown()),
  notes: z.record(z.string(), z.string()),
  tags: z.array(tagRef),
  /** このレコードが指す先(フィールドごと。消した指す先も出す = テーブル VS の VS8)。vals = つながったレコードの一覧の列の値(関連の箱の短い説明 = テーブル RD。消した指す先は空) */
  refs: z.array(z.strictObject({ fieldId: id, recordId: id, moduleId: id, title: z.string(), deleted: z.boolean(), vals: z.record(z.string(), z.unknown()) })),
  /** このレコードを指すレコード(消したものを除く) */
  referencedBy: z.array(z.strictObject({ fieldId: id, recordId: id, moduleId: id, title: z.string(), vals: z.record(z.string(), z.unknown()) })),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
})
const written = z.strictObject({ id, version: z.number().int() })
const version = z.number().int().positive()
/** 直すの体(PUT /api/records/:recordId。まとめて直すの各件は id を足す)。baseVersion = 呼び手が読んだバージョン(データモデル §2 の 12)。vals・notes・tags・refs は全部を置き換える */
const replaceRecord = z.strictObject({ title, body, vals, notes, tags, refs, baseVersion: version })
/** 作るの体(POST /api/modules/:moduleId/records とまとめて作るの各件)。notes・tags・refs は省ける(空)。テーブル RW・VL */
const newRecord = z.strictObject({ title, body: body.optional(), vals, notes: notes.optional(), tags: tags.optional(), refs: refs.optional() })
const savedSearchName = z.string().trim().min(1).max(100)
const homeCount = z.number().int().min(1).max(50)
const savedSearchRow = z.strictObject({
  id,
  name: z.string(),
  /** null = 横断(すべてのモジュール) */
  moduleId: id.nullable(),
  condition,
  /** null = updated_at(向きは sortDirection)。DB の列が null を許すので応答も許す(データモデル §2.12) */
  sortField: sortField.nullable(),
  sortDirection,
  showOnHome: z.boolean(),
  /** DB の制約と同じ範囲(書くときは homeCount = 1〜50) */
  homeCount: z.number().int().min(1),
  sortOrder: z.number().int(),
})
/** まとめて作るの件数の上限(テーブル BK の BK1) */
export const BULK_MAX = 50

/**
 * 下の contracts が使う、鍵ごとの体と応答の形(全部の鍵を呼ぶ契約のテストがあるので、実装の無い鍵は先に置かない)。
 * 直すは省いたキーを変えない。null は「無し」にする
 */
export const shapes = {
  /** テーブル DF。PATCH /api/modules/:moduleId → 200 { id } */
  updateModule: z.strictObject({
    name: name.optional(),
    label: label.optional(),
    description: description.optional(),
    category: category.optional(),
    icon: icon.optional(),
    color: color.optional(),
    rowLayout: rowLayout.nullable().optional(),
    sortOrder: z.number().int().optional(),
    archived: z.boolean().optional(),
  }),
  /** POST /api/modules/:moduleId/blocks → 201 { id } */
  newBlock: z.strictObject({ name: label }),
  /** PATCH /api/blocks/:blockId → 200 { id } */
  updateBlock: z.strictObject({ name: label.optional(), sortOrder: z.number().int().optional() }),
  /** PATCH /api/fields/:fieldId → 200 { id }。blockId: null = ブロックの外へ。listOrder: null = 一覧の列から外す。型と config は変えない(§2 の 8) */
  updateField: z.strictObject({
    name: fieldName.optional(),
    label: label.optional(),
    description: description.optional(),
    blockId: id.nullable().optional(),
    sortOrder: z.number().int().optional(),
    listOrder: z.number().int().nullable().optional(),
    unit: shortText.optional(),
    shortLabel: shortText.optional(),
    archived: z.boolean().optional(),
  }),
  /** POST /api/fields/:fieldId/options → 201 { id }(enum のフィールドだけ = DF4) */
  newOption: z.strictObject({ label }),
  /** PATCH /api/options/:optionId → 200 { id } */
  updateOption: z.strictObject({ label: label.optional(), color: optionColor.optional(), sortOrder: z.number().int().optional(), archived: z.boolean().optional() }),
  /** テーブル DL。DELETE /api/records/:recordId → 200 written */
  deleteRecord: z.strictObject({ baseVersion: version }),
  /** テーブル RS。GET /api/records/:recordId/revisions の応答(消したレコードでも読める。version = 今のバージョン = 戻すときの baseVersion) */
  revisions: z.strictObject({
    recordId: id,
    moduleId: id,
    version,
    deleted: z.boolean(),
    revisions: z.array(
      z.strictObject({
        version,
        action: z.enum(['create', 'update', 'delete', 'restore', 'import']),
        snapshot: revisionSnapshot,
        userId: id.nullable(),
        via: z.enum(['screen', 'mcp', 'import']),
        client: z.string().nullable(),
        createdAt: iso,
      }),
    ),
  }),
  /** POST /api/records/:recordId/restore → 200 written(version = 戻す先の履歴のバージョン) */
  restoreRecord: z.strictObject({ version, baseVersion: version }),
  /** 書き込みの成功の応答(作る・直す・消す・戻す) */
  written,
  /** テーブル QS。POST /api/records/query → 200。moduleId を省くと横断。limit 1〜200(既定 50)・offset で続き */
  query: {
    body: z.strictObject({
      moduleId: id.optional(),
      condition,
      sortField: sortField.optional(),
      sortDirection: sortDirection.optional(),
      limit: z.number().int().min(1).max(200).optional(),
      offset: z.number().int().min(0).optional(),
    }),
    response: z.strictObject({ total: z.number().int(), records: z.array(recordListItem) }),
  },
  /** テーブル SS。GET /api/saved-searches → 200(自分のものを sort_order の順) */
  savedSearches: z.strictObject({ savedSearches: z.array(savedSearchRow) }),
  /** POST /api/saved-searches → 201 defined。sortField の既定 = updated_at・sortDirection の既定 = desc */
  newSavedSearch: z.strictObject({
    name: savedSearchName,
    moduleId: id.nullable().optional(),
    condition,
    sortField: sortField.optional(),
    sortDirection: sortDirection.optional(),
    showOnHome: z.boolean().optional(),
    homeCount: homeCount.optional(),
    sortOrder: z.number().int().optional(),
  }),
  /** PATCH /api/saved-searches/:savedSearchId → 200 defined。DELETE(体なし)→ 200 defined */
  updateSavedSearch: z.strictObject({
    name: savedSearchName.optional(),
    moduleId: id.nullable().optional(),
    condition: condition.optional(),
    sortField: sortField.optional(),
    sortDirection: sortDirection.optional(),
    showOnHome: z.boolean().optional(),
    homeCount: homeCount.optional(),
    sortOrder: z.number().int().optional(),
  }),
  /** テーブル HD。GET /api/users → 200(全員。画面は自分の分を GET /api/me の id で選ぶ) */
  users: z.strictObject({ users: z.array(z.strictObject({ id, name: z.string(), hiddenModuleIds: z.array(id), tabModuleIds: z.array(id) })) }),
  /** PUT /api/users/:userId/hidden-modules → 200 defined(id = ユーザーの id)。一覧で置き換える */
  hiddenModules: z.strictObject({ moduleIds: uniqueIds(RAW_LIST_MAX) }),
  /** ホームの共通の段(テーブル TB)。PUT /api/users/:userId/tab-modules → 200 defined(id = ユーザーの id)。一覧(この順)で置き換える。空 = 選んでいない */
  tabModules: z.strictObject({ moduleIds: uniqueIds(TAB_MODULES_MAX) }),
  /** テーブル BK。POST /api/modules/:moduleId/records/bulk → 201(送り直しの BK2 も前の結果を 201 で返す) */
  bulk: {
    body: z.strictObject({ requestId: z.string().min(1).max(100), records: z.array(newRecord).min(1).max(BULK_MAX) }),
    response: z.strictObject({ records: z.array(written) }),
  },
  /** テーブル BU。POST /api/records/bulk-update → 200(送り直しの BU2 も前の結果を 200 で返す)。同じ id は 2 件にしない(BU1) */
  bulkUpdate: {
    body: z.strictObject({
      requestId: z.string().min(1).max(100),
      records: z
        .array(replaceRecord.extend({ id }))
        .min(1)
        .max(BULK_MAX)
        .refine((rs) => new Set(rs.map((r) => r.id)).size === rs.length, '同じ id が 2 件'),
    }),
    response: z.strictObject({ records: z.array(written) }),
  },
  /** GET /api/deleted-records?moduleId&q&limit&offset → 200(全部のモジュール・消した日時の降順・id の降順。q = タイトルに語の全部が当たる。limit 1〜50・既定 50) */
  deletedRecords: {
    query: z.strictObject({ moduleId: idParam.optional(), q: searchTerms.optional(), limit: z.string().regex(/^(?:[1-9]|[1-4]\d|50)$/).optional(), offset: z.string().regex(/^\d{1,15}$/).optional() }),
    response: z.strictObject({ total: z.number().int(), records: z.array(z.strictObject({ id, moduleId: id, title: z.string(), deletedAt: iso })) }),
  },
  /** テーブル TG。PATCH /api/tags/:tagId → 200 defined(名前は前後の空白を除く = VL20) */
  renameTag: z.strictObject({ name: z.string().refine((s) => tagName(s) !== null, 'タグの名前に使えない').transform((s) => tagName(s) as string) }),
  /** テーブル TG。POST /api/tags/:tagId/merge → 200 defined(id = 行き先) */
  mergeTags: z.strictObject({ intoTagId: id }),
  /** 定義を作る・直すの成功の応答 */
  defined: z.strictObject({ id }),
  /** テーブル VW。ビューを作る体(モジュールはパス)・直す体(全部を置き換える) */
  newView: z.strictObject({ name: viewName, intent: z.string().max(VIEW_INTENT_MAX), html: z.string().min(1).max(VIEW_HTML_MAX), uses, bridgeVersion: bridgeVersionOf }),
  replaceView: z.strictObject({
    name: viewName,
    intent: z.string().max(VIEW_INTENT_MAX),
    html: z.string().min(1).max(VIEW_HTML_MAX),
    uses,
    bridgeVersion: bridgeVersionOf,
    archived: z.boolean(),
    baseVersion: version,
  }),
  /**
   * ビューの一覧の 1 件。outdated = 保存したときのブリッジのバージョンが今と違う(描かない = BR3)。archivedAliases = 宣言したが廃止したフィールドの別名。
   * undeclaredFieldCount = そのモジュールの有効なフィールドのうち宣言に無いもの(親の枠が「このビューに渡していない項目」を出す。ビューが実際に描いた項目ではない)
   */
  viewSummary: z.strictObject({
    id,
    moduleId: id,
    name: z.string(),
    archived: z.boolean(),
    version: z.number().int(),
    bridgeVersion: z.number().int(),
    outdated: z.boolean(),
    archivedAliases: z.array(z.string()),
    undeclaredFieldCount: z.number().int(),
    updatedAt: iso,
  }),
}

/** 成功の応答の種類。json = 体を schema に通す / jsonRpc = 形は MCP の SDK が決める */
type ResponseSpec = { kind: 'json'; schema: z.ZodType; status: 200 | 201 } | { kind: 'html'; headers: Record<string, string> } | { kind: 'jsonRpc' }
type Contract = { query?: z.ZodType; body?: z.ZodType; response: ResponseSpec }

const json = <S extends z.ZodType>(schema: S, status: 200 | 201 = 200) => ({ kind: 'json', schema, status }) as const
const viewDetail = shapes.viewSummary.extend({ intent: z.string(), html: z.string(), uses })
/** ビューの履歴の一覧の 1 行(HTML を含めない) */
const viewRevisionSummary = z.strictObject({ version: z.number().int(), name: z.string(), archived: z.boolean(), bridgeVersion: z.number().int(), via: z.enum(['screen', 'mcp']), createdAt: iso })
/** ビューの履歴の 1 つ(その時点の全体。戻すはこの内容で PUT する = データモデル §2 の 18) */
const viewRevision = viewRevisionSummary.extend({ intent: z.string(), html: z.string(), uses })

export const contracts = {
  'GET /api/me': {
    // backupStale = 最後の書き出しから 2 日を過ぎた(基盤 §8。ホームに知らせを出す)
    response: json(z.strictObject({ id, email: z.string(), name: z.string(), backupStale: z.boolean() })),
  },
  'GET /api/modules': { response: json(z.strictObject({ modules: z.array(moduleRow) })) },
  'POST /api/modules': {
    body: z.strictObject({ name, label, description: description.optional(), category: category.optional(), icon: icon.optional(), color: color.optional() }),
    response: json(z.strictObject({ id }), 201),
  },
  'POST /api/modules/:moduleId/fields': {
    body: newField,
    response: json(z.strictObject({ id }), 201),
  },
  // 定義を直す・ブロックと選択肢を足す(テーブル DF。形は shapes)
  'PATCH /api/modules/:moduleId': { body: shapes.updateModule, response: json(shapes.defined) },
  'POST /api/modules/:moduleId/blocks': { body: shapes.newBlock, response: json(shapes.defined, 201) },
  'PATCH /api/blocks/:blockId': { body: shapes.updateBlock, response: json(shapes.defined) },
  'PATCH /api/fields/:fieldId': { body: shapes.updateField, response: json(shapes.defined) },
  'POST /api/fields/:fieldId/options': { body: shapes.newOption, response: json(shapes.defined, 201) },
  'PATCH /api/options/:optionId': { body: shapes.updateOption, response: json(shapes.defined) },
  'GET /api/modules/:moduleId/records': { response: json(z.strictObject({ records: z.array(recordListItem) })) },
  'POST /api/modules/:moduleId/records': { body: newRecord, response: json(written, 201) },
  'GET /api/records/:recordId': { response: json(recordDetail) },
  'PUT /api/records/:recordId': { body: replaceRecord, response: json(written) },
  // テーブル RS。消したレコードでも読める
  'GET /api/records/:recordId/revisions': { response: json(shapes.revisions) },
  'POST /api/records/:recordId/restore': { body: shapes.restoreRecord, response: json(written) },
  // テーブル DL。baseVersion = 呼び手が読んだバージョン
  'DELETE /api/records/:recordId': { body: shapes.deleteRecord, response: json(shapes.written) },
  'GET /api/search': {
    query: z.strictObject({ q: searchTerms, moduleId: idParam.optional() }),
    // 行は一覧と同じ形で出す(見た目.md の「レコードの行の形」)ので vals を返す
    response: json(z.strictObject({ records: z.array(recordListItem) })),
  },
  // テーブル QS。moduleId を省くと横断
  'POST /api/records/query': { body: shapes.query.body, response: json(shapes.query.response) },
  // 全部のタグを名前の順で(条件の選び欄と、MCP が名前を引く)。used = 消していないレコードに付いている(選び欄に出す = テーブル TG)
  'GET /api/tags': { response: json(z.strictObject({ tags: z.array(tagRef.extend({ used: z.boolean() })) })) },
  // テーブル TG。タグを直す(改名・統合・削除。MCP の rename_tag・merge_tags・delete_tag が呼ぶ)
  'PATCH /api/tags/:tagId': { body: shapes.renameTag, response: json(shapes.defined) },
  'POST /api/tags/:tagId/merge': { body: shapes.mergeTags, response: json(shapes.defined) },
  'DELETE /api/tags/:tagId': { response: json(shapes.defined) },
  // テーブル SS。自分の保存条件だけ
  'GET /api/saved-searches': { response: json(shapes.savedSearches) },
  'POST /api/saved-searches': { body: shapes.newSavedSearch, response: json(shapes.defined, 201) },
  'PATCH /api/saved-searches/:savedSearchId': { body: shapes.updateSavedSearch, response: json(shapes.defined) },
  'DELETE /api/saved-searches/:savedSearchId': { response: json(shapes.defined) },
  // テーブル HD。誰でもどのユーザーの分でも書ける(要求 R4)
  'GET /api/users': { response: json(shapes.users) },
  'PUT /api/users/:userId/hidden-modules': { body: shapes.hiddenModules, response: json(shapes.defined) },
  'PUT /api/users/:userId/tab-modules': { body: shapes.tabModules, response: json(shapes.defined) },
  // テーブル BK。MCP の create_records が呼ぶ
  'POST /api/modules/:moduleId/records/bulk': { body: shapes.bulk.body, response: json(shapes.bulk.response, 201) },
  // テーブル BU。MCP の update_records が呼ぶ
  'POST /api/records/bulk-update': { body: shapes.bulkUpdate.body, response: json(shapes.bulkUpdate.response) },
  // 消したレコードを探す(データモデル §2.14)。MCP の list_deleted_records が呼ぶ
  'GET /api/deleted-records': { query: shapes.deletedRecords.query, response: json(shapes.deletedRecords.response) },
  // テーブル VW・BR(ビュー = 基盤 §13)。枠は HTML を枠の CSP つきで返す(shared/contracts/bridge.ts の FRAME_CSP)
  'GET /api/views': { response: json(z.strictObject({ views: z.array(shapes.viewSummary) })) },
  'GET /api/views/:viewId': { response: json(viewDetail) },
  'POST /api/modules/:moduleId/views': { body: shapes.newView, response: json(written, 201) },
  'PUT /api/views/:viewId': { body: shapes.replaceView, response: json(written) },
  'GET /api/views/:viewId/revisions': { response: json(z.strictObject({ revisions: z.array(viewRevisionSummary) })) },
  'GET /api/views/:viewId/revisions/:version': { response: json(viewRevision) },
  'GET /api/views/:viewId/frame': { query: bridgeQuery, response: { kind: 'html', headers: { 'content-security-policy': FRAME_CSP } } },
  'GET /api/views/:viewId/bridge/definition': { query: bridgeQuery, response: json(bridgeDefinition) },
  'POST /api/views/:viewId/bridge/query': { body: bridgeQueryBody, response: json(bridgeQueryResponse) },
  'GET /api/views/:viewId/bridge/records/:recordId': { query: bridgeQuery, response: json(bridgeRecord) },
  'POST /mcp': { response: { kind: 'jsonRpc' } },
} as const satisfies Record<string, Contract>

export type ContractKey = keyof typeof contracts
type C = typeof contracts

type JsonResponse<K extends ContractKey> = C[K]['response'] extends { kind: 'json'; schema: infer S extends z.ZodType } ? S : never
/** 成功の応答の型(画面の呼び出しとルーターの戻り値が使う) */
export type Res<K extends ContractKey> = z.output<JsonResponse<K>>
/** 体の型(画面が送る形) */
export type Body<K extends ContractKey> = C[K] extends { body: infer S extends z.ZodType } ? z.input<S> : never
