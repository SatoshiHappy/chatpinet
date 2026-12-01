// MCP のテストの部品(AI のクライアントと同じく JSON-RPC で /mcp を呼ぶ。契約の版は送らない)
import { assert, expect } from 'vitest'
import { request } from './helpers'

let rpcId = 0

export function rpc(method: string, params: unknown, as: string | null = 'alice@example.com') {
  return request('/mcp', {
    method: 'POST',
    as,
    version: null,
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
  })
}

export type ToolReply = { isError: boolean; payload: Record<string, unknown>; text: string }

/** ツールを呼ぶ。payload = 応答の JSON(SDK の引数の検査の断りは文字なので { message } にする) */
export async function callTool(name: string, args: Record<string, unknown>, as?: string): Promise<ToolReply> {
  const res = await rpc('tools/call', { name, arguments: args }, as)
  expect(res.status).toBe(200)
  const body = await res.json<{ result?: { isError?: boolean; content: { type: string; text: string }[] }; error?: unknown }>()
  assert(body.result, `MCP の応答が誤り: ${JSON.stringify(body.error)}`)
  const [content] = body.result.content
  assert(content, 'MCP の応答に中身が無い')
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(content.text) as Record<string, unknown>
  } catch {
    payload = { message: content.text }
  }
  return { isError: body.result.isError === true, payload, text: content.text }
}

/** 成功を確かめて応答を返す */
export async function ok<T = Record<string, unknown>>(name: string, args: Record<string, unknown>, as?: string): Promise<T> {
  const r = await callTool(name, args, as)
  assert(!r.isError, `${name} が断った: ${r.text}`)
  return r.payload as T
}

/** 断りを確かめて応答を返す */
export async function refused(name: string, args: Record<string, unknown>, as?: string) {
  const r = await callTool(name, args, as)
  assert(r.isError, `${name} が通った: ${r.text}`)
  return r.payload as { error: string; detail?: unknown; hint?: string; message?: string }
}

/** 条件木の葉を 1 つ持つ and */
export const where = (...children: unknown[]) => ({ op: 'and', children })
