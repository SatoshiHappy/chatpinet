// ビューのツール(基盤 §10.1・§13: list_views・get_view・create_view・update_view)と、テーブル MN のビューの行(MN2・MN4・MN12)
import { beforeEach, describe, expect, it } from 'vitest'
import { BRIDGE_VERSION } from '../shared/contracts/bridge'
import { addModule, json, request, serveTestCerts } from './helpers'
import { query as dbAll } from './db'
import { ok, refused } from './mcp-helpers'
import { bridgeVersionAfter } from '../worker/mcp/views'

beforeEach(() => serveTestCerts())

const HTML = '<!doctype html><p>v</p>'
type View = { name: string; version: number; bridgeVersion: number; archived: boolean; html: string; uses: Record<string, string>; outdated?: boolean }

describe('テーブル MN のビューの行', () => {
  it('MN2 ビューのツールは廃止したモジュールも受ける(無いモジュールは unknown_module)', async () => {
    const { moduleId } = await addModule('mn2v', ['memo'])
    await request(`/api/modules/${moduleId}`, json('PATCH', { archived: true }))
    expect(await ok('create_view', { module: 'mn2v', name: 'v', intent: '', html: HTML, uses: { memo: 'memo' } })).toEqual({ view: 'v', version: 1 })
    expect((await refused('list_views', { module: 'mn2v_nothing' })).error).toBe('unknown_module')
  })
  it('MN4 使う項目は廃止したフィールドも受ける(無いフィールドは unknown_field)', async () => {
    const { fieldIds } = await addModule('mn4v', ['memo', 'old'])
    await request(`/api/fields/${fieldIds.old}`, json('PATCH', { archived: true }))
    expect((await ok('create_view', { module: 'mn4v', name: 'v', intent: '', html: HTML, uses: { o: 'old' } })).version).toBe(1)
    expect((await refused('create_view', { module: 'mn4v', name: 'w', intent: '', html: HTML, uses: { n: 'nothing' } })).error).toBe('unknown_field')
  })
  it('MN12 そのモジュールに無いビューの名前 → unknown_view(そのモジュールのビューの名前の一覧)', async () => {
    await addModule('mn12v')
    await ok('create_view', { module: 'mn12v', name: 'board', intent: '', html: HTML, uses: {} })
    for (const [tool, args] of [
      ['get_view', { module: 'mn12v', view: 'nothing' }],
      ['update_view', { module: 'mn12v', view: 'nothing', baseVersion: 1, name: 'x' }],
    ] as const) {
      const r = await refused(tool, args)
      expect(r.error, tool).toBe('unknown_view')
      expect((r.detail as { views: string[] }).views).toEqual(['board'])
    }
  })
})

describe('ビューのツール', () => {
  it('作る → 読む(使う項目は名前で返す)→ 一覧', async () => {
    await addModule('mcpv_read', ['memo'])
    await ok('create_view', { module: 'mcpv_read', name: 'board', intent: '見渡す', html: HTML, uses: { m: 'memo' } })
    const v = await ok<View>('get_view', { module: 'mcpv_read', view: 'board' })
    expect(v).toMatchObject({ name: 'board', version: 1, bridgeVersion: BRIDGE_VERSION, html: HTML, uses: { m: 'memo' } })
    const list = await ok<{ views: { module: string; name: string }[] }>('list_views', { module: 'mcpv_read' })
    expect(list.views.map((x) => [x.module, x.name])).toEqual([['mcpv_read', 'board']])
  })
  it('直した後のブリッジのバージョン: HTML を書き直すと今の BRIDGE_VERSION、送らなければ今のビューのまま(古いビューを名前の変更で今のブリッジに合うと扱わない)', () => {
    // 今と違うバージョンのビューは BRIDGE_VERSION が 2 になるまで API で作れない(VW1)ので、決め方の関数を直に確かめる
    const other = BRIDGE_VERSION + 1
    expect(bridgeVersionAfter(undefined, other)).toBe(other)
    expect(bridgeVersionAfter('<p>x</p>', other)).toBe(BRIDGE_VERSION)
  })
  it('使う項目に無いフィールドの名前が複数あれば、全部まとめて unknown_field', async () => {
    await addModule('mcpv_unknown', ['memo'])
    const r = await refused('create_view', { module: 'mcpv_unknown', name: 'v', intent: '', html: HTML, uses: { a: 'nothing1', b: 'nothing2' } })
    expect((r.detail as { unknown: string[] }).unknown).toEqual(['nothing1', 'nothing2'])
  })
  it('名前の前後の空白を除いて保存し、除いた名前を返す', async () => {
    await addModule('mcpv_trim')
    expect(await ok('create_view', { module: 'mcpv_trim', name: ' board ', intent: '', html: HTML, uses: {} })).toEqual({ view: 'board', version: 1 })
    expect((await ok<View>('get_view', { module: 'mcpv_trim', view: 'board' })).name).toBe('board')
  })
  it('直す: 名前だけを変えると今のビューのブリッジのバージョンを保ち、HTML を書き直すと今のブリッジにする。今と違うブリッジのビューは outdated', async () => {
    await addModule('mcpv_bridge')
    await ok('create_view', { module: 'mcpv_bridge', name: 'board', intent: '', html: HTML, uses: {} })
    await ok('update_view', { module: 'mcpv_bridge', view: 'board', baseVersion: 1, name: 'board2' })
    expect(await ok<View>('get_view', { module: 'mcpv_bridge', view: 'board2' })).toMatchObject({ version: 2, bridgeVersion: BRIDGE_VERSION, outdated: false })
    await ok('update_view', { module: 'mcpv_bridge', view: 'board2', baseVersion: 2, html: '<p>new</p>' })
    expect(await ok<View>('get_view', { module: 'mcpv_bridge', view: 'board2' })).toMatchObject({ version: 3, bridgeVersion: BRIDGE_VERSION })
    // 今と違うブリッジのバージョンは API で作れない(VW1)ので、表を直に書いて古いビューを作る
    const id = ((await (await request('/api/views')).json()) as { views: { id: number; name: string }[] }).views.find((x) => x.name === 'board2')?.id
    await dbAll('UPDATE saved_view_revision SET bridge_version = ? WHERE view_id = ?', BRIDGE_VERSION + 1, id ?? 0)
    expect((await ok<{ views: { outdated: boolean }[] }>('list_views', { module: 'mcpv_bridge' })).views[0]?.outdated).toBe(true)
  })
  it('戻す: restoreVersion はその履歴の全体で書き直す(新しい version)。ほかの引数と一緒は invalid_arguments・違う baseVersion は version_conflict', async () => {
    await addModule('mcpv_restore')
    await ok('create_view', { module: 'mcpv_restore', name: 'board', intent: '1', html: '<p>1</p>', uses: {} })
    await ok('update_view', { module: 'mcpv_restore', view: 'board', baseVersion: 1, html: '<p>2</p>', archived: true })
    expect((await refused('update_view', { module: 'mcpv_restore', view: 'board', baseVersion: 2, restoreVersion: 1, name: 'x' })).error).toBe('invalid_arguments')
    expect((await refused('update_view', { module: 'mcpv_restore', view: 'board', baseVersion: 1, html: '<p>3</p>' })).error).toBe('version_conflict')
    expect(await ok('update_view', { module: 'mcpv_restore', view: 'board', baseVersion: 2, restoreVersion: 1 })).toEqual({ view: 'board', version: 3 })
    expect(await ok<View>('get_view', { module: 'mcpv_restore', view: 'board' })).toMatchObject({ version: 3, html: '<p>1</p>', archived: false })
    expect(await ok<View>('get_view', { module: 'mcpv_restore', view: 'board', version: 2 })).toMatchObject({ html: '<p>2</p>', archived: true })
    // 無い履歴のバージョンは、ある version の一覧を付けて not_found
    for (const [tool, args] of [
      ['get_view', { module: 'mcpv_restore', view: 'board', version: 9 }],
      ['update_view', { module: 'mcpv_restore', view: 'board', baseVersion: 3, restoreVersion: 9 }],
    ] as const) {
      const r = await refused(tool, args)
      expect(r.error, tool).toBe('not_found')
      expect((r.detail as { versions: number[] }).versions, tool).toEqual([1, 2, 3])
    }
  })
})
