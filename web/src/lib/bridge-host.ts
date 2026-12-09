// 親の画面のブリッジ(基盤 §13・見た目.md の表 VB): 枠のビューがポートで送る要求を、開いたビューの version に結び付けて API に渡す。
// 要求の形の検査は手で書く(画面は zod を値で読まない)。args の中身は API の契約が確かめる(親は id と op と、パスに入れる id だけを見る)
import type { Body } from '../../shared/contracts'
import { ApiError, api as callApi } from './api'

/** 枠に返す応答(BRIDGE_GUIDE の形) */
export type BridgeReply = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string }

export type BridgeHost = {
  viewId: number
  /** 親が開いたときのビューの version(直されたら API が version_conflict を返す) */
  version: number
  /** 汎用のレコード画面へ移る(op = 'open'。ブリッジの 1 件読みが通ったときだけ呼ぶ) */
  open: (recordId: number) => void
  /** API が version_conflict を返した(親が開き直しを促す) */
  onConflict?: () => void
  /** テストが差し替える */
  api?: typeof callApi
}

/** 同時に処理する要求の上限(超えた要求は busy で断る。ビューが要求を撃ち続けて API を詰まらせない) */
export const BRIDGE_IN_FLIGHT_MAX = 8

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const isId = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x > 0

/**
 * 開いた枠 1 つのブリッジ。connect = 枠を読み込むたびに作るポートの受け手(handle = 要求 1 つを処理して応答を返す。返す先の無い要求と、
 * close の後の応答は null = 捨てる。close = 枠を閉じた・読み込み直した = 処理中の応答を捨て、「開く」で移らない)。
 * 処理中の要求の数は枠ごとに数える(読み込み直しても前の API の呼び出しは走り続けるので、ビューが読み込み直して上限を逃れない)
 */
export function createBridge(host: BridgeHost) {
  let inFlight = 0
  const api = host.api ?? callApi
  const params = { viewId: host.viewId }
  const query = { version: String(host.version) }
  // 同じモジュールの消していないレコードだけを読める(ブリッジの 1 件読みが確かめる = 基盤 §13 のポートが貸すもの)
  const readRecord = (recordId: number) => api('GET /api/views/:viewId/bridge/records/:recordId', { params: { ...params, recordId }, query })

  const connect = () => {
    let closed = false
    const run = async (op: unknown, args: Record<string, unknown>): Promise<{ ok: true; result: unknown } | { ok: false; error: string }> => {
      switch (op) {
        case 'definition':
          return { ok: true, result: await api('GET /api/views/:viewId/bridge/definition', { params, query }) }
        case 'query': {
          // 形は API が確かめる(余分なキー・誤った型は invalid_body)。version は親が決める
          const body = { ...args, version: host.version } as Body<'POST /api/views/:viewId/bridge/query'>
          return { ok: true, result: await api('POST /api/views/:viewId/bridge/query', { params, body }) }
        }
        case 'record':
          if (!isId(args.id)) return { ok: false, error: 'invalid_body' }
          return { ok: true, result: await readRecord(args.id) }
        case 'open':
          if (!isId(args.id)) return { ok: false, error: 'invalid_body' }
          await readRecord(args.id)
          if (!closed) host.open(args.id)
          return { ok: true, result: null }
        default:
          return { ok: false, error: 'unknown_op' }
      }
    }

    const handle = async (data: unknown): Promise<BridgeReply | null> => {
      if (closed || !isObject(data) || typeof data.id !== 'number' || !Number.isFinite(data.id)) return null
      const id = data.id
      const args = data.args === undefined ? {} : data.args
      if (!isObject(args)) return { id, ok: false, error: 'invalid_body' }
      if (inFlight >= BRIDGE_IN_FLIGHT_MAX) return { id, ok: false, error: 'busy' }
      inFlight += 1
      try {
        const reply = await run(data.op, args)
        return closed ? null : { id, ...reply }
      } catch (e) {
        if (closed) return null
        const error = e instanceof ApiError ? (e.body?.error ?? 'network_error') : 'network_error'
        if (error === 'version_conflict') host.onConflict?.()
        return { id, ok: false, error }
      } finally {
        inFlight -= 1
      }
    }

    return {
      handle,
      close: () => {
        closed = true
      },
    }
  }

  return { connect }
}
