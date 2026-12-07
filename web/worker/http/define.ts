// API の定義の助け手(基盤 §10)。契約の鍵からメソッドとパスを作り(鍵を 1 回だけ書く)、
// パスの値・問い合わせ・体を契約の schema で読み、ハンドラーの結果を応答に写す(誤りの状態の番号は shared/errors.ts の目録だけが決める)
import type { Context, Hono } from 'hono'
import type { z } from 'zod'
import { contracts, type ContractKey, type Res } from '../../shared/contracts'
import { FRAME_CSP } from '../../shared/contracts/bridge'
import { splitKey, type Params } from '../../shared/contracts/paths'
import { ERROR_STATUS, type ErrorCode } from '../../shared/errors'
import type { AppEnv } from '../types'

type C = typeof contracts
type JsonKey = { [K in ContractKey]: C[K]['response'] extends { kind: 'json' } ? K : never }[ContractKey]
/** HTML を返す鍵(ビューの枠だけ。応答に枠の CSP を付ける = 基盤 §13) */
type HtmlKey = { [K in ContractKey]: C[K]['response'] extends { kind: 'html' } ? K : never }[ContractKey]
type BodyOut<K extends ContractKey> = C[K] extends { body: infer S extends z.ZodType } ? z.output<S> : undefined
type QueryOut<K extends ContractKey> = C[K] extends { query: infer S extends z.ZodType } ? z.output<S> : undefined

export type Input<K extends ContractKey> = { params: Params<K>; query: QueryOut<K>; body: BodyOut<K> }
export type Refusal = { ok: false; error: ErrorCode; detail?: unknown }
export type Out<K extends ContractKey> = { ok: true; value: K extends HtmlKey ? string : Res<K> } | Refusal
type Handler<K extends ContractKey> = (c: Context<AppEnv>, input: Input<K>) => Out<K> | Promise<Out<K>>

export type RouteDef = { key: JsonKey | HtmlKey; handler: (c: Context<AppEnv>, input: never) => Out<never> | Promise<Out<never>> }

/** 1 つの API を定義する(ルーターのファイルは、これの並びを export する。束ねるのは worker/app.ts だけ) */
export const route = <K extends JsonKey | HtmlKey>(key: K, handler: Handler<K>): RouteDef => ({ key, handler: handler as RouteDef['handler'] })

export const refuse = (error: ErrorCode, detail?: unknown): Refusal => ({ ok: false, error, detail })

/** 誤りの応答(受け付け・束ねの中の断りもこれで返す)。detail が undefined なら JSON に出ない */
export const errorResponse = (c: Context, error: ErrorCode, detail?: unknown) => c.json({ error, detail }, ERROR_STATUS[error] as 400)

const isJson = (contentType: string | undefined) => contentType !== undefined && /^application\/json\s*(;|$)/i.test(contentType)
const issuesOf = (e: z.ZodError) => e.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))

async function readInput(c: Context<AppEnv>, key: JsonKey | HtmlKey): Promise<{ ok: true; input: Input<ContractKey> } | Refusal> {
  const spec = contracts[key] as { query?: z.ZodType; body?: z.ZodType }
  const params: Record<string, number> = {}
  for (const [name, raw] of Object.entries(c.req.param() as Record<string, string>)) {
    if (!/^[1-9]\d{0,15}$/.test(raw) || !Number.isSafeInteger(Number(raw))) return refuse('not_found')
    params[name] = Number(raw)
  }
  let query: unknown
  if (spec.query) {
    const q = spec.query.safeParse(c.req.query())
    if (!q.success) return refuse('invalid_query', issuesOf(q.error))
    query = q.data
  }
  let body: unknown
  if (spec.body) {
    if (!isJson(c.req.header('content-type'))) return refuse('invalid_body', [{ path: '', message: 'content-type は application/json' }])
    let json: unknown
    try {
      json = JSON.parse(await c.req.text())
    } catch {
      return refuse('invalid_body', [{ path: '', message: '壊れた JSON' }])
    }
    const b = spec.body.safeParse(json)
    if (!b.success) return refuse('invalid_body', issuesOf(b.error))
    body = b.data
  }
  return { ok: true, input: { params, query, body } as Input<ContractKey> }
}

/** 定義の並びをアプリに付ける(パスは鍵のパスそのまま = 束ねる側に basePath を置かない) */
export function mount(app: Hono<AppEnv>, defs: readonly RouteDef[]) {
  for (const def of defs) {
    const { method, path } = splitKey(def.key)
    const spec = contracts[def.key].response
    app.on(method, path, async (c) => {
      const read = await readInput(c, def.key)
      if (!read.ok) return errorResponse(c, read.error, read.detail)
      const out = await def.handler(c, read.input as never)
      if (!out.ok) return errorResponse(c, out.error, out.detail)
      if (spec.kind === 'html') return c.body(out.value as string, 200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': FRAME_CSP })
      return c.json(out.value, spec.status)
    })
  }
}
