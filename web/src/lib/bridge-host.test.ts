// 親の画面のブリッジ(基盤 §13・BRIDGE_GUIDE): 要求の形の断り・op ごとの API・断りのコードを返す
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from './api'
import { handleBridgeRequest, type BridgeHost } from './bridge-host'

const setup = (impl: (key: string, opts: unknown) => unknown = () => ({ done: true })) => {
  const calls: [string, unknown][] = []
  const open = vi.fn()
  const host: BridgeHost = {
    viewId: 7,
    version: 3,
    open,
    api: (async (key: string, opts: unknown) => {
      calls.push([key, opts])
      return impl(key, opts)
    }) as BridgeHost['api'],
  }
  return { host, calls, open }
}

describe('ブリッジの要求', () => {
  it('id の無い要求・オブジェクトでない要求は読み捨てる(返す先が無い)', async () => {
    const { host, calls } = setup()
    for (const data of [null, 'x', [], { op: 'definition' }, { id: '1', op: 'definition' }, { id: Number.NaN, op: 'definition' }]) expect(await handleBridgeRequest(data, host)).toBeNull()
    expect(calls).toEqual([])
  })
  it('definition は開いた version で読む', async () => {
    const { host, calls } = setup()
    expect(await handleBridgeRequest({ id: 1, op: 'definition' }, host)).toEqual({ id: 1, ok: true, result: { done: true } })
    expect(calls).toEqual([['GET /api/views/:viewId/bridge/definition', { params: { viewId: 7 }, query: { version: '3' } }]])
  })
  it('query は args をそのまま体にし、version は親が決める(枠の送った version は使わない)', async () => {
    const { host, calls } = setup()
    await handleBridgeRequest({ id: 2, op: 'query', args: { limit: 5, version: 99, extra: 1 } }, host)
    expect(calls).toEqual([['POST /api/views/:viewId/bridge/query', { params: { viewId: 7 }, body: { limit: 5, extra: 1, version: 3 } }]])
  })
  it('record と open は正の整数の id だけを受け、ほかは invalid_body', async () => {
    const { host, calls, open } = setup()
    for (const op of ['record', 'open']) for (const args of [{}, { id: 0 }, { id: 1.5 }, { id: '4' }]) expect(await handleBridgeRequest({ id: 3, op, args }, host)).toEqual({ id: 3, ok: false, error: 'invalid_body' })
    expect(calls).toEqual([])
    await handleBridgeRequest({ id: 4, op: 'record', args: { id: 12 } }, host)
    expect(calls).toEqual([['GET /api/views/:viewId/bridge/records/:recordId', { params: { viewId: 7, recordId: 12 }, query: { version: '3' } }]])
    expect(await handleBridgeRequest({ id: 5, op: 'open', args: { id: 12 } }, host)).toEqual({ id: 5, ok: true, result: null })
    expect(open).toHaveBeenCalledWith(12)
  })
  it('args がオブジェクトでなければ invalid_body・知らない op は unknown_op', async () => {
    const { host } = setup()
    expect(await handleBridgeRequest({ id: 6, op: 'query', args: [1] }, host)).toEqual({ id: 6, ok: false, error: 'invalid_body' })
    expect(await handleBridgeRequest({ id: 7, op: 'write' }, host)).toEqual({ id: 7, ok: false, error: 'unknown_op' })
  })
  it('API の断りはコードを返し、通信の失敗は network_error', async () => {
    const refused = setup(() => {
      throw new ApiError(409, { error: 'version_conflict' })
    })
    expect(await handleBridgeRequest({ id: 8, op: 'definition' }, refused.host)).toEqual({ id: 8, ok: false, error: 'version_conflict' })
    const broken = setup(() => {
      throw new TypeError('Failed to fetch')
    })
    expect(await handleBridgeRequest({ id: 9, op: 'definition' }, broken.host)).toEqual({ id: 9, ok: false, error: 'network_error' })
  })
})
