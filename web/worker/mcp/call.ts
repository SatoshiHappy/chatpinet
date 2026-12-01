// MCP のツールの土台: 画面の API を DO の中から同じ人で呼ぶ・ツールの応答と断りの形(データモデル §2.14)
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import type { Context, Hono } from 'hono'
import type { ErrorCode, McpOnlyErrorCode } from '../../shared/errors'
import { STORE_USER_HEADER, VIA_HEADER } from '../http/via'
import type { AppEnv } from '../types'

export type Reply = { status: number; body: unknown }
export type Call = (path: string, init?: { method?: string; json?: unknown }) => Promise<Reply>

/** 画面の API を、受けた要求と同じ人で呼ぶ(入口のヘッダーは mcp) */
export function caller(api: Hono<AppEnv>, c: Context<AppEnv>): Call {
  const origin = new URL(c.req.url).origin
  return async (path, init = {}) => {
    const headers = new Headers({ origin, [VIA_HEADER]: 'mcp', [STORE_USER_HEADER]: c.get('user').email })
    if (init.json !== undefined) headers.set('content-type', 'application/json')
    const res = await api.request(`${origin}${path}`, { method: init.method ?? 'GET', headers, body: init.json === undefined ? undefined : JSON.stringify(init.json) }, c.env)
    const raw = await res.text()
    if (raw === '') return { status: res.status, body: null }
    // 中の API は JSON を返す(誤りの応答も)。読めなければ状態の番号と本文の頭を付けて断る
    let body: unknown
    try {
      body = JSON.parse(raw)
    } catch {
      // 中身(要求の値を含みうる)は AI に返さず、種類だけを記録する(worker/app.ts の onError と同じ)
      console.error('mcp: JSON でない応答', res.status)
      refuse('internal', { status: res.status })
    }
    return { status: res.status, body }
  }
}

/** MCP の断りのコード = API の誤りのコードと、MCP だけのコード(どちらも shared/errors.ts の目録) */
export type McpErrorCode = ErrorCode | McpOnlyErrorCode

const textResult = (payload: unknown, isError: boolean): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(payload) }], isError })

/** ツールの断り。ツールの処理の途中で投げ、tool() の包みが応答に写す(断りの判定を呼び出しの深い所から返すため) */
export class Refused {
  constructor(
    readonly error: McpErrorCode,
    readonly detail?: unknown,
    readonly hint?: string,
  ) {}
}

/** 断る(投げる)。hint = AI が次にすること */
export function refuse(error: McpErrorCode, detail?: unknown, hint?: string): never {
  throw new Refused(error, detail, hint)
}

/** ツールの処理を包む: 返した値を応答に、Refused を断りの応答にする(ほかの例外は SDK がツールの誤りにする) */
export function tool<A>(fn: (args: A) => Promise<unknown>) {
  return async (args: A): Promise<CallToolResult> => {
    try {
      return textResult(await fn(args), false)
    } catch (e) {
      if (e instanceof Refused) return textResult({ error: e.error, ...(e.detail === undefined ? {} : { detail: e.detail }), ...(e.hint === undefined ? {} : { hint: e.hint }) }, true)
      throw e
    }
  }
}

/** API の誤りの応答の体 */
export type ApiError = { error: ErrorCode; detail?: unknown }
export const isOk = (r: Reply) => r.status >= 200 && r.status < 300

/** MCP の annotations(基盤 §10.1)。読む = readOnlyHint。足すだけ = destructiveHint: false。今の内容を置き換える・消す・廃止する = destructiveHint: true */
export const READ = { readOnlyHint: true }
export const ADD = { readOnlyHint: false, destructiveHint: false }
export const REPLACE = { readOnlyHint: false, destructiveHint: true }
