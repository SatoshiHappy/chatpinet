// API と画面の契約の対応表(基盤 §10)。鍵は「メソッド + パス」(パスの中の値は :名前 で、どれも正の整数の id)。
// Worker は鍵からルートを作る(メソッドとパスを 1 回だけ書く = worker/http/define.ts)。画面は型だけを読む(import type。zod を画面の束に入れない)
import { z } from 'zod'
import { COMMON_ITEM_NAMES, FIELD_TYPE_NAMES } from '../field-types'

const id = z.number().int().positive()
const iso = z.string()
const name = z.string().regex(/^[a-z][a-z0-9_]*$/).max(64)
const fieldName = name.refine((n) => !(COMMON_ITEM_NAMES as readonly string[]).includes(n), '共通項目の名前は使えない')
const label = z.string().trim().min(1).max(200)
const description = z.string().max(2000)
/** vals: キーはフィールドの id(10 進の文字)。値の型の検査はフィールドの型の表(shared/field-types.ts)。null はキーを消す */
const vals = z.record(z.string().regex(/^[1-9]\d*$/), z.unknown())
const title = z.string().trim().min(1).max(500)
const body = z.string().max(100_000)

const fieldRow = z.strictObject({
  id,
  name: z.string(),
  label: z.string(),
  description: z.string(),
  type: z.string(),
  archived: z.boolean(),
})
const moduleRow = z.strictObject({
  id,
  name: z.string(),
  label: z.string(),
  description: z.string(),
  archived: z.boolean(),
  fields: z.array(fieldRow),
})
const recordSummary = z.strictObject({ id, moduleId: id, title: z.string(), updatedAt: iso })
const recordDetail = z.strictObject({
  id,
  moduleId: id,
  title: z.string(),
  body: z.string(),
  vals: z.record(z.string(), z.unknown()),
  version: z.number().int(),
  createdAt: iso,
  updatedAt: iso,
})
const written = z.strictObject({ id, version: z.number().int() })

/** 成功の応答の種類。json = 体を schema に通す / jsonRpc = 形は MCP の SDK が決める */
type ResponseSpec = { kind: 'json'; schema: z.ZodType; status: 200 | 201 } | { kind: 'jsonRpc' }
type Contract = { query?: z.ZodType; body?: z.ZodType; response: ResponseSpec }

const json = <S extends z.ZodType>(schema: S, status: 200 | 201 = 200) => ({ kind: 'json', schema, status }) as const

export const contracts = {
  'GET /api/me': {
    // backupStale = 最後の書き出しから 2 日を過ぎた(基盤 §8。ホームに知らせを出す)
    response: json(z.strictObject({ id, email: z.string(), name: z.string(), backupStale: z.boolean() })),
  },
  'GET /api/modules': { response: json(z.strictObject({ modules: z.array(moduleRow) })) },
  'POST /api/modules': {
    body: z.strictObject({ name, label, description: description.optional() }),
    response: json(z.strictObject({ id }), 201),
  },
  'POST /api/modules/:moduleId/fields': {
    body: z.strictObject({ name: fieldName, label, description: description.optional(), type: z.enum(FIELD_TYPE_NAMES) }),
    response: json(z.strictObject({ id }), 201),
  },
  'GET /api/modules/:moduleId/records': { response: json(z.strictObject({ records: z.array(recordSummary) })) },
  'POST /api/modules/:moduleId/records': {
    body: z.strictObject({ title, body: body.optional(), vals }),
    response: json(written, 201),
  },
  'GET /api/records/:recordId': { response: json(recordDetail) },
  'PUT /api/records/:recordId': {
    // baseVersion = 呼び手が読んだ版(データモデル §2 の 12)。vals は全部を置き換える
    body: z.strictObject({ title, body, vals, baseVersion: z.number().int().positive() }),
    response: json(written),
  },
  'GET /api/search': {
    query: z.strictObject({ q: z.string().trim().min(1).max(200), moduleId: z.string().regex(/^[1-9]\d*$/).optional() }),
    response: json(z.strictObject({ records: z.array(recordSummary) })),
  },
  'POST /mcp': { response: { kind: 'jsonRpc' } },
} as const satisfies Record<string, Contract>

export type ContractKey = keyof typeof contracts
type C = typeof contracts

type JsonResponse<K extends ContractKey> = C[K]['response'] extends { kind: 'json'; schema: infer S extends z.ZodType } ? S : never
/** 成功の応答の型(画面の呼び出しとルーターの戻り値が使う) */
export type Res<K extends ContractKey> = z.output<JsonResponse<K>>
/** 体の型(画面が送る形) */
export type Body<K extends ContractKey> = C[K] extends { body: infer S extends z.ZodType } ? z.input<S> : never
/** 問い合わせの型 */
export type Query<K extends ContractKey> = C[K] extends { query: infer S extends z.ZodType } ? z.input<S> : never
