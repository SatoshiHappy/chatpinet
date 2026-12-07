// 親の画面のブリッジ(基盤 §13): 枠のビューがポートで送る要求を、開いたビューの version に結び付けて API に渡す。
// 要求の形の検査は手で書く(画面は zod を値で読まない)。args の中身は API の契約が確かめる(親は id と op と、パスに入れる id だけを見る)
import type { Body } from '../../shared/contracts'
import { ApiError, api as callApi } from './api'

/** 枠に返す応答(BRIDGE_GUIDE の形) */
export type BridgeReply = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string }

export type BridgeHost = {
  viewId: number
  /** 親が開いたときのビューの version(直されたら API が version_conflict を返す) */
  version: number
  /** 汎用のレコード画面へ移る(op = 'open') */
  open: (recordId: number) => void
  /** テストが差し替える */
  api?: typeof callApi
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isId = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x > 0

/** 要求 1 つを処理する。id の無い要求は応答を返す先が無いので null(読み捨てる) */
export async function handleBridgeRequest(data: unknown, host: BridgeHost): Promise<BridgeReply | null> {
  if (!isObject(data) || typeof data.id !== 'number' || !Number.isFinite(data.id)) return null
  const id = data.id
  const fail = (error: string): BridgeReply => ({ id, ok: false, error })
  const args = data.args === undefined ? {} : data.args
  if (!isObject(args)) return fail('invalid_body')
  const api = host.api ?? callApi
  const params = { viewId: host.viewId }
  const query = { version: String(host.version) }
  try {
    switch (data.op) {
      case 'definition':
        return { id, ok: true, result: await api('GET /api/views/:viewId/bridge/definition', { params, query }) }
      case 'query': {
        // 形は API が確かめる(余分なキー・誤った型は invalid_body)。version は親が決める
        const body = { ...args, version: host.version } as Body<'POST /api/views/:viewId/bridge/query'>
        return { id, ok: true, result: await api('POST /api/views/:viewId/bridge/query', { params, body }) }
      }
      case 'record':
        if (!isId(args.id)) return fail('invalid_body')
        return { id, ok: true, result: await api('GET /api/views/:viewId/bridge/records/:recordId', { params: { ...params, recordId: args.id }, query }) }
      case 'open':
        if (!isId(args.id)) return fail('invalid_body')
        host.open(args.id)
        return { id, ok: true, result: null }
      default:
        return fail('unknown_op')
    }
  } catch (e) {
    if (e instanceof ApiError) return fail(e.body?.error ?? 'network_error')
    return fail('network_error')
  }
}
