// 親の画面のブリッジ(基盤 §13・見た目.md の表 VB): 要求の形の断り・op ごとの API・断りのコード・処理中の数・閉じた後
import { describe, expect, it, vi } from 'vitest'
import type { ErrorBody } from '../../shared/errors'
import { ApiError } from './api'
import { BRIDGE_IN_FLIGHT_MAX, createBridge, type BridgeHost } from './bridge-host'

const setup = (impl: (key: string, opts: unknown) => unknown = () => ({ done: true })) => {
  const calls: [string, unknown][] = []
  const open = vi.fn()
  const onConflict = vi.fn()
  const host: BridgeHost = {
    viewId: 7,
    version: 3,
    open,
    onConflict,
    api: (async (key: string, opts: unknown) => {
      calls.push([key, opts])
      return impl(key, opts)
    }) as BridgeHost['api'],
  }
  return { bridge: createBridge(host).connect(), calls, open, onConflict }
}

const refuse = (error: ErrorBody['error']) => () => {
  throw new ApiError(error === 'not_found' ? 404 : 409, { error })
}

describe('表 VB 親のブリッジ', () => {
  it('VB1 閉じた後は何も返さず、処理中の応答も捨て、「開く」で移らない', async () => {
    let release = () => {}
    const gate = new Promise<void>((r) => (release = r))
    const { bridge, open } = setup(async () => {
      await gate
      return { done: true }
    })
    const pendingRead = bridge.handle({ id: 1, op: 'definition' })
    const pendingOpen = bridge.handle({ id: 2, op: 'open', args: { id: 12 } })
    bridge.close()
    release()
    expect(await pendingRead).toBeNull()
    expect(await pendingOpen).toBeNull()
    expect(open).not.toHaveBeenCalled()
    expect(await bridge.handle({ id: 3, op: 'definition' })).toBeNull()
  })
  it('VB2 オブジェクトでない要求・id が有限の数でない要求は読み捨てる(返す先が無い)', async () => {
    const { bridge, calls } = setup()
    for (const data of [null, 'x', [], { op: 'definition' }, { id: '1', op: 'definition' }, { id: Number.NaN, op: 'definition' }]) expect(await bridge.handle(data)).toBeNull()
    expect(calls).toEqual([])
  })
  it('VB3 args がオブジェクトでなければ invalid_body', async () => {
    const { bridge, calls } = setup()
    expect(await bridge.handle({ id: 6, op: 'query', args: [1] })).toEqual({ id: 6, ok: false, error: 'invalid_body' })
    expect(calls).toEqual([])
  })
  it('VB4 処理中の要求が 8 つあれば busy(応答が返れば、また受ける)', async () => {
    let release = () => {}
    const gate = new Promise<void>((r) => (release = r))
    const { bridge } = setup(async () => {
      await gate
      return { done: true }
    })
    const pending = Array.from({ length: BRIDGE_IN_FLIGHT_MAX }, (_, i) => bridge.handle({ id: i, op: 'definition' }))
    expect(await bridge.handle({ id: 99, op: 'definition' })).toEqual({ id: 99, ok: false, error: 'busy' })
    release()
    expect(await Promise.all(pending)).toHaveLength(BRIDGE_IN_FLIGHT_MAX)
    expect(await bridge.handle({ id: 100, op: 'definition' })).toEqual({ id: 100, ok: true, result: { done: true } })
  })
  it('VB4 枠が読み込み直してつなぎ直しても、前のポートの処理中の数を数える(読み込み直して上限を逃れない)', async () => {
    let release = () => {}
    const gate = new Promise<void>((r) => (release = r))
    const host: BridgeHost = { viewId: 7, version: 3, open: vi.fn(), api: (async () => gate) as unknown as BridgeHost['api'] }
    const bridge = createBridge(host)
    const first = bridge.connect()
    const pending = Array.from({ length: BRIDGE_IN_FLIGHT_MAX }, (_, i) => first.handle({ id: i, op: 'definition' }))
    first.close()
    const second = bridge.connect()
    expect(await second.handle({ id: 99, op: 'definition' })).toEqual({ id: 99, ok: false, error: 'busy' })
    release()
    expect(await Promise.all(pending)).toEqual(Array(BRIDGE_IN_FLIGHT_MAX).fill(null))
    expect(await second.handle({ id: 100, op: 'definition' })).toEqual({ id: 100, ok: true, result: undefined })
  })
  it('VB5 知らない op は unknown_op', async () => {
    const { bridge } = setup()
    expect(await bridge.handle({ id: 7, op: 'write' })).toEqual({ id: 7, ok: false, error: 'unknown_op' })
  })
  it('VB6 definition・query・record は開いた version で読む(query の version は親が決める・record の id は正の整数だけ)', async () => {
    const { bridge, calls } = setup()
    expect(await bridge.handle({ id: 1, op: 'definition' })).toEqual({ id: 1, ok: true, result: { done: true } })
    await bridge.handle({ id: 2, op: 'query', args: { limit: 5, version: 99, extra: 1 } })
    for (const args of [{}, { id: 0 }, { id: 1.5 }, { id: '4' }]) expect(await bridge.handle({ id: 3, op: 'record', args })).toEqual({ id: 3, ok: false, error: 'invalid_body' })
    await bridge.handle({ id: 4, op: 'record', args: { id: 12 } })
    expect(calls).toEqual([
      ['GET /api/views/:viewId/bridge/definition', { params: { viewId: 7 }, query: { version: '3' } }],
      ['POST /api/views/:viewId/bridge/query', { params: { viewId: 7 }, body: { limit: 5, extra: 1, version: 3 } }],
      ['GET /api/views/:viewId/bridge/records/:recordId', { params: { viewId: 7, recordId: 12 }, query: { version: '3' } }],
    ])
  })
  it('VB7 open の id が正の整数でなければ invalid_body(読まず、移らない)', async () => {
    const { bridge, calls, open } = setup()
    for (const args of [{}, { id: 0 }, { id: -1 }, { id: 1.5 }, { id: '4' }]) expect(await bridge.handle({ id: 3, op: 'open', args })).toEqual({ id: 3, ok: false, error: 'invalid_body' })
    expect(calls).toEqual([])
    expect(open).not.toHaveBeenCalled()
  })
  it('VB8 open でブリッジの 1 件読みが断られたら、そのコードを返して移らない', async () => {
    const { bridge, open } = setup(refuse('not_found'))
    expect(await bridge.handle({ id: 5, op: 'open', args: { id: 12 } })).toEqual({ id: 5, ok: false, error: 'not_found' })
    expect(open).not.toHaveBeenCalled()
  })
  it('VB9 open でブリッジの 1 件読みが通ったら、そのレコードの画面へ移る', async () => {
    const { bridge, calls, open } = setup()
    expect(await bridge.handle({ id: 5, op: 'open', args: { id: 12 } })).toEqual({ id: 5, ok: true, result: null })
    expect(calls).toEqual([['GET /api/views/:viewId/bridge/records/:recordId', { params: { viewId: 7, recordId: 12 }, query: { version: '3' } }]])
    expect(open).toHaveBeenCalledWith(12)
  })
  it('VB10 API の断りはコードを返し(version_conflict は親に知らせる)、通信の失敗は network_error', async () => {
    const conflict = setup(refuse('version_conflict'))
    expect(await conflict.bridge.handle({ id: 8, op: 'definition' })).toEqual({ id: 8, ok: false, error: 'version_conflict' })
    expect(conflict.onConflict).toHaveBeenCalledOnce()
    const outdated = setup(refuse('view_outdated'))
    expect(await outdated.bridge.handle({ id: 8, op: 'definition' })).toEqual({ id: 8, ok: false, error: 'view_outdated' })
    expect(outdated.onConflict).not.toHaveBeenCalled()
    const broken = setup(() => {
      throw new TypeError('Failed to fetch')
    })
    expect(await broken.bridge.handle({ id: 9, op: 'definition' })).toEqual({ id: 9, ok: false, error: 'network_error' })
  })
})
