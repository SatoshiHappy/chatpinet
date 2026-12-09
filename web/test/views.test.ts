// ビュー(データモデル §2 の 18・テーブル VW・BR と、テーブル VS のビューの列。基盤 §13)
import { beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { BRIDGE_SHAPE, BRIDGE_VERSION, FRAME_CSP, FRAME_KIT, FRAME_PRELUDE, withPrelude } from '../shared/contracts/bridge'
import { contracts } from '../shared/contracts'
import { addModule, json, request, serveTestCerts } from './helpers'
import { query as dbAll } from './db'

beforeEach(() => serveTestCerts())

const HTML = '<!doctype html><p>view</p>'
const newView = (moduleId: number, body: Record<string, unknown>) =>
  request(`/api/modules/${moduleId}/views`, json('POST', { name: 'v', intent: '見渡す', html: HTML, uses: {}, bridgeVersion: BRIDGE_VERSION, ...body }))
const putView = (viewId: number, body: Record<string, unknown>) =>
  request(`/api/views/${viewId}`, json('PUT', { name: 'v', intent: '見渡す', html: HTML, uses: {}, bridgeVersion: BRIDGE_VERSION, archived: false, baseVersion: 1, ...body }))
const errorOf = async (res: Response) => ((await res.json()) as { error: string }).error

/** モジュール(text の memo・enum の stage(選択肢 a・b)・relation の link)と、レコード 1 件 */
async function setup(name: string) {
  const { moduleId, fieldIds } = await addModule(name, ['memo'])
  const stage = (await (await request(`/api/modules/${moduleId}/fields`, json('POST', { name: 'stage', label: '段階', type: 'enum', config: { multiple: false } }))).json()) as { id: number }
  const a = (await (await request(`/api/fields/${stage.id}/options`, json('POST', { label: 'a' }))).json()) as { id: number }
  const b = (await (await request(`/api/fields/${stage.id}/options`, json('POST', { label: 'b' }))).json()) as { id: number }
  const link = (await (await request(`/api/modules/${moduleId}/fields`, json('POST', { name: 'link', label: '関連', type: 'relation', config: { targetModuleId: moduleId, multiple: false } }))).json()) as { id: number }
  const rec = (await (
    await request(`/api/modules/${moduleId}/records`, json('POST', { title: 'レコード', body: '本文', vals: { [String(fieldIds.memo)]: 'メモ', [String(stage.id)]: a.id }, tags: ['t2', 't1'] }))
  ).json()) as { id: number }
  return { moduleId, memo: fieldIds.memo as number, stage: stage.id, optionA: a.id, optionB: b.id, link: link.id, recordId: rec.id }
}

describe('テーブル VW ビューを書く', () => {
  it('VW0 パスの id が正の整数でなければ 404', async () => {
    expect((await request('/api/modules/0/views', json('POST', { name: 'v', intent: '', html: HTML, uses: {} }))).status).toBe(404)
    expect((await request('/api/views/abc', json('PUT', {}))).status).toBe(404)
  })
  it('VW1 契約に合わなければ 400 invalid_body(空の HTML・別名の形・共通項目と __ の別名・同じフィールドを 2 つの別名・知らないキー・bridgeVersion の範囲・モジュールを替える)', async () => {
    const s = await setup('vw1')
    for (const body of [
      { html: '' },
      { uses: { '1bad': s.memo } },
      { uses: { title: s.memo } },
      { uses: { __proto__x: s.memo } },
      { bridgeVersion: 0 },
      { bridgeVersion: BRIDGE_VERSION + 1 },
      { uses: { a: s.memo, b: s.memo } },
      { extra: 1 },
      { html: 'x'.repeat(300_001) },
    ]) {
      const res = await newView(s.moduleId, body)
      expect(res.status, JSON.stringify(body).slice(0, 40)).toBe(400)
      expect(await errorOf(res)).toBe('invalid_body')
    }
    const made = (await (await newView(s.moduleId, {})).json()) as { id: number }
    expect(await errorOf(await putView(made.id, { moduleId: s.moduleId }))).toBe('invalid_body')
  })
  it('VW2 対象が無ければ 404(作る = モジュール・直す = ビュー)', async () => {
    expect((await newView(999_999, {})).status).toBe(404)
    expect((await putView(999_999, {})).status).toBe(404)
  })
  it('VW3 直すのバージョンが違えば 409 version_conflict', async () => {
    const s = await setup('vw3')
    const made = (await (await newView(s.moduleId, {})).json()) as { id: number }
    const res = await putView(made.id, { baseVersion: 2, html: '<p>x</p>' })
    expect(res.status).toBe(409)
    expect(await errorOf(res)).toBe('version_conflict')
  })
  it('VW4 同じモジュールのほかのビュー(廃止を含む)と名前が重なれば 409 duplicate_name', async () => {
    const s = await setup('vw4')
    const first = (await (await newView(s.moduleId, { name: 'x' })).json()) as { id: number }
    expect((await putView(first.id, { name: 'x', archived: true })).status).toBe(200)
    expect(await errorOf(await newView(s.moduleId, { name: 'x' }))).toBe('duplicate_name')
    const second = (await (await newView(s.moduleId, { name: 'y' })).json()) as { id: number }
    expect(await errorOf(await putView(second.id, { name: 'x' }))).toBe('duplicate_name')
    // ほかのモジュールなら同じ名前でよい
    const other = await addModule('vw4_other')
    expect((await newView(other.moduleId, { name: 'x' })).status).toBe(201)
  })
  it('VW5 そのモジュールに無いフィールドの id があれば 400 unknown_field(detail にフィールドの一覧)', async () => {
    const s = await setup('vw5')
    const other = await addModule('vw5_other', ['memo'])
    const res = await newView(s.moduleId, { uses: { m: other.fieldIds.memo } })
    expect(res.status).toBe(400)
    const body = (await res.json()) as { error: string; detail: { unknown: string[]; fields: unknown[] } }
    expect(body.error).toBe('unknown_field')
    expect(body.detail.unknown).toEqual([String(other.fieldIds.memo)])
    expect(body.detail.fields.length).toBe(3)
  })
  it('VW6 relation のフィールドがあれば 400 invalid_value', async () => {
    const s = await setup('vw6')
    const res = await newView(s.moduleId, { uses: { link: s.link } })
    expect(res.status).toBe(400)
    expect(await errorOf(res)).toBe('invalid_value')
  })
  it('VW7 作る: 201・version 1・履歴の行(廃止したモジュール・廃止したフィールドにも作れる)', async () => {
    const s = await setup('vw7')
    await request(`/api/fields/${s.memo}`, json('PATCH', { archived: true }))
    await request(`/api/modules/${s.moduleId}`, json('PATCH', { archived: true }))
    const res = await newView(s.moduleId, { uses: { memo: s.memo, stage: s.stage } })
    expect(res.status).toBe(201)
    const made = (await res.json()) as { id: number; version: number }
    expect(made.version).toBe(1)
    const revs = await dbAll('SELECT version, via, bridge_version FROM saved_view_revision WHERE view_id = ?', made.id)
    expect(revs).toEqual([{ version: 1, via: 'screen', bridge_version: BRIDGE_VERSION }])
  })
  // DO は制約に反した tx を巻き戻し、その旨を記録に出す(uncaught exception の行が出るのは、この行の期待どおりの動き)。
  // 起きない状態は API で作れないので、表を直に書いて制約が断ることを確かめる
  it('VW7 起きない: 今の version の履歴の行が無いビュー(複合の外部キーが tx の終わりに断る)', async () => {
    const s = await setup('vw7fk')
    const made = (await (await newView(s.moduleId, {})).json()) as { id: number }
    const e = await dbAll('UPDATE saved_view SET version = 2 WHERE id = ?', made.id).then(
      () => null,
      (x: unknown) => x,
    )
    expect(String(e)).toMatch(/FOREIGN KEY/)
  })
  it('VW8 直す: 内容(廃止・bridgeVersion を含む)が違えば version + 1・履歴の行(廃止したビューも直せる。廃止は一覧の archived に出る。履歴に名前と廃止が残る)', async () => {
    const s = await setup('vw8')
    const made = (await (await newView(s.moduleId, {})).json()) as { id: number }
    const archived = (await (await putView(made.id, { archived: true })).json()) as { version: number }
    expect(archived.version).toBe(2)
    const again = (await (await putView(made.id, { archived: true, baseVersion: 2, html: '<p>2</p>' })).json()) as { version: number }
    expect(again.version).toBe(3)
    const list = (await (await request('/api/views')).json()) as { views: { id: number; archived: boolean }[] }
    expect(list.views.find((v) => v.id === made.id)?.archived).toBe(true)
    const revs = (await (await request(`/api/views/${made.id}/revisions`)).json()) as { revisions: { version: number; archived: boolean }[] }
    expect(revs.revisions.map((r) => [r.version, r.archived])).toEqual([
      [1, false],
      [2, true],
      [3, true],
    ])
    // 戻す = 履歴の 1 つの内容(bridgeVersion を含む)で直す
    const first = (await (await request(`/api/views/${made.id}/revisions/1`)).json()) as { html: string; bridgeVersion: number }
    expect((await request(`/api/views/${made.id}/revisions/9`)).status).toBe(404)
    const restored = (await (await putView(made.id, { html: first.html, bridgeVersion: first.bridgeVersion, archived: false, baseVersion: 3 })).json()) as { version: number }
    expect(restored.version).toBe(4)
  })
  it('VW9 直す: 内容が同じなら今の version のまま・履歴を足さない', async () => {
    const s = await setup('vw9')
    const made = (await (await newView(s.moduleId, { uses: { a: s.memo, b: s.stage } })).json()) as { id: number }
    const res = (await (await putView(made.id, { uses: { b: s.stage, a: s.memo } })).json()) as { version: number }
    expect(res.version).toBe(1)
    expect(await dbAll('SELECT version FROM saved_view_revision WHERE view_id = ?', made.id)).toHaveLength(1)
  })
})

describe('テーブル BR ビューの枠とブリッジの読み', () => {
  const paths = (viewId: number | string, recordId: number | string = 1, version = 1) => [
    `/api/views/${viewId}/frame?version=${version}`,
    `/api/views/${viewId}/bridge/definition?version=${version}`,
    `/api/views/${viewId}/bridge/records/${recordId}?version=${version}`,
  ]
  const query = (viewId: number, body: Record<string, unknown>) =>
    request(`/api/views/${viewId}/bridge/query`, json('POST', { version: 1, condition: { op: 'and', children: [] }, ...body }))

  it('BR0 パスの id が正の整数でなければ 404', async () => {
    for (const p of paths('0')) expect((await request(p)).status, p).toBe(404)
    expect((await request('/api/views/1/bridge/records/x?version=1')).status).toBe(404)
  })
  it('BR1 問い合わせ・体が契約に合わなければ 400(version が無い = invalid_query・条件木の形が崩れている = invalid_body)', async () => {
    const s = await setup('br1')
    const v = (await (await newView(s.moduleId, { uses: { memo: s.memo } })).json()) as { id: number }
    let deep: unknown = { op: 'and', children: [] }
    for (let i = 0; i < 20; i += 1) deep = { op: 'and', children: [deep] }
    // 配列の中の配列の深い入れ子(深さの上限の検査が節として数えない形。たどらずに形の検査で断る)
    let arrays: unknown = []
    for (let i = 0; i < 50_000; i += 1) arrays = [arrays]
    for (const body of [
      { condition: { op: 'xor', children: [] } },
      { condition: { op: 'and', children: [{ op: 'eq', field: 'memo' }] } },
      { limit: 0 },
      { version: undefined },
      { condition: deep },
      { condition: { op: 'and', children: [arrays] } },
    ]) {
      const res = await query(v.id, body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect(await errorOf(res)).toBe('invalid_body')
    }
    for (const p of paths(v.id, s.recordId)) {
      const res = await request(p.replace(/\?version=1$/, ''))
      expect(res.status, p).toBe(400)
      expect(await errorOf(res)).toBe('invalid_query')
    }
  })
  it('BR2 ビューが無ければ 404', async () => {
    for (const p of paths(999_999)) expect((await request(p)).status, p).toBe(404)
    expect((await query(999_999, {})).status).toBe(404)
  })
  it('BR3 開いたときの version が今と違えば 409 version_conflict(開いた後に直された)', async () => {
    const s = await setup('br3')
    const v = (await (await newView(s.moduleId, {})).json()) as { id: number }
    await putView(v.id, { html: '<p>2</p>' })
    for (const p of paths(v.id, s.recordId, 1)) {
      const res = await request(p)
      expect(res.status, p).toBe(409)
      expect(await errorOf(res)).toBe('version_conflict')
    }
    expect(await errorOf(await query(v.id, {}))).toBe('version_conflict')
    expect((await query(v.id, { version: 2 })).status).toBe(200)
  })
  it('BR4 ビューの bridge_version が今と違えば 409 view_outdated(廃止したビューでも同じ。一覧は outdated。管理の読みは読める)', async () => {
    const s = await setup('br4')
    const v = (await (await newView(s.moduleId, {})).json()) as { id: number }
    // 今と違う bridge_version は API で作れない(VW1 が今より新しい値を断り、今は 1 より古い値が無い)ので、表を直に書いて今より新しいバージョンのビューを作る
    await dbAll('UPDATE saved_view_revision SET bridge_version = ? WHERE view_id = ?', BRIDGE_VERSION + 1, v.id)
    for (const p of paths(v.id, s.recordId)) {
      const res = await request(p)
      expect(res.status, p).toBe(409)
      expect(await errorOf(res)).toBe('view_outdated')
    }
    expect((await query(v.id, {})).status).toBe(409)
    const list = (await (await request('/api/views')).json()) as { views: { id: number; outdated: boolean }[] }
    expect(list.views.find((x) => x.id === v.id)?.outdated).toBe(true)
    expect((await request(`/api/views/${v.id}`)).status).toBe(200)
    expect((await request(`/api/views/${v.id}/revisions`)).status).toBe(200)
  })
  it('BR5 条件木と並びが宣言に無い別名・廃止したフィールドの別名・無いか廃止した選択肢のラベルを使う・テーブル CD に合わなければ 400 invalid_condition', async () => {
    const s = await setup('br5')
    const v = (await (await newView(s.moduleId, { uses: { memo: s.memo, stage: s.stage } })).json()) as { id: number }
    const leaf = (field: string, value: unknown = 'x') => ({ condition: { op: 'and', children: [{ op: 'eq', field, value }] } })
    expect(await errorOf(await query(v.id, leaf('nope')))).toBe('invalid_condition')
    expect(await errorOf(await query(v.id, { sortField: 'nope' }))).toBe('invalid_condition')
    expect(await errorOf(await query(v.id, leaf('stage', 'nope')))).toBe('invalid_condition')
    // 別名でなくフィールドの id を直に送る・選択肢の id を直に送る(宣言と廃止の断りを抜けない)
    expect(await errorOf(await query(v.id, { condition: { op: 'and', children: [{ op: 'eq', field: s.link, value: 1 }] } }))).toBe('invalid_condition')
    expect(await errorOf(await query(v.id, leaf('stage', s.optionA)))).toBe('invalid_condition')
    expect(await errorOf(await query(v.id, { condition: { op: 'and', children: [{ op: 'gt', field: 'stage', value: 'a' }] } }))).toBe('invalid_condition')
    await request(`/api/options/${s.optionB}`, json('PATCH', { archived: true }))
    expect(await errorOf(await query(v.id, leaf('stage', 'b')))).toBe('invalid_condition')
    await request(`/api/fields/${s.memo}`, json('PATCH', { archived: true }))
    expect(await errorOf(await query(v.id, leaf('memo')))).toBe('invalid_condition')
  })
  it('BR6 1 件読む: レコードが無い・消した・ほかのモジュールなら 404', async () => {
    const s = await setup('br6')
    const v = (await (await newView(s.moduleId, {})).json()) as { id: number }
    expect((await request(`/api/views/${v.id}/bridge/records/999999?version=1`)).status).toBe(404)
    const other = await addModule('br6_other')
    const elsewhere = (await (await request(`/api/modules/${other.moduleId}/records`, json('POST', { title: 'よそ', vals: {} }))).json()) as { id: number }
    expect((await request(`/api/views/${v.id}/bridge/records/${elsewhere.id}?version=1`)).status).toBe(404)
    await request(`/api/records/${s.recordId}`, json('DELETE', { baseVersion: 1 }))
    expect((await request(`/api/views/${v.id}/bridge/records/${s.recordId}?version=1`)).status).toBe(404)
  })
  it('BR7 枠は HTML に前置きを足し、枠の CSP を付ける。定義・条件で探す・1 件読むは宣言したフィールドだけを別名で返す(選択肢はラベルで往復する)', async () => {
    const s = await setup('br7')
    const v = (await (await newView(s.moduleId, { uses: { stage: s.stage } })).json()) as { id: number }
    const frame = await request(`/api/views/${v.id}/frame?version=1`)
    expect(frame.status).toBe(200)
    expect(frame.headers.get('content-type')).toContain('text/html')
    expect(frame.headers.get('content-security-policy')).toBe(FRAME_CSP)
    const html = await frame.text()
    // doctype と前置きと部品の CSS をいつも頭に置く(ビューの HTML の中の doctype やコメントの閉じ方に依らず、前置きが先に動く)
    expect(html).toBe(`<!doctype html>${FRAME_PRELUDE}${FRAME_KIT}${HTML}`)
    // 部品の CSS はトークン(画面と同じ値)と一緒に入る
    expect(FRAME_KIT).toMatch(/--accent: #[0-9a-f]{6};[\s\S]*\.cp-box \{/)
    expect(withPrelude('<!--a--!><script>x()</script>--><p>a</p>')).toBe(`<!doctype html>${FRAME_PRELUDE}${FRAME_KIT}<!--a--!><script>x()</script>--><p>a</p>`)
    const def = (await (await request(`/api/views/${v.id}/bridge/definition?version=1`)).json()) as { fields: { alias: string; multiple: boolean; options: { label: string }[] }[] }
    expect(def.fields.map((f) => [f.alias, f.multiple])).toEqual([['stage', false]])
    expect(def.fields[0]?.options.map((o) => o.label)).toEqual(['a', 'b'])
    const found = (await (await query(v.id, { condition: { op: 'and', children: [{ op: 'eq', field: 'stage', value: 'a' }] }, sortField: 'title' })).json()) as {
      total: number
      records: { values: Record<string, unknown>; tags: string[] }[]
    }
    expect(found.total).toBe(1)
    expect(found.records[0]?.values).toEqual({ stage: 'a' })
    expect(found.records[0]?.tags).toEqual(['t1', 't2'])
    // 条件を送らなければ全部(案内の condition? = 省ける)
    const all = await request(`/api/views/${v.id}/bridge/query`, json('POST', { version: 1 }))
    expect(all.status).toBe(200)
    expect(((await all.json()) as { total: number }).total).toBe(1)
    const one = (await (await request(`/api/views/${v.id}/bridge/records/${s.recordId}?version=1`)).json()) as { body: string; values: Record<string, unknown> }
    expect(one).toMatchObject({ body: '本文', values: { stage: 'a' } })
    // 宣言に無い memo は返さない
    expect(JSON.stringify(one)).not.toContain('メモ')
  })
})

describe('テーブル VS のビューの列', () => {
  it('VS2・VS9 モジュールの廃止・非表示はブリッジの読みを止めない', async () => {
    const s = await setup('vs2v')
    const v = (await (await newView(s.moduleId, { uses: { memo: s.memo } })).json()) as { id: number }
    const me = (await (await request('/api/me')).json()) as { id: number }
    await request(`/api/users/${me.id}/hidden-modules`, json('PUT', { moduleIds: [s.moduleId] }))
    await request(`/api/modules/${s.moduleId}`, json('PATCH', { archived: true }))
    expect((await request(`/api/views/${v.id}/bridge/records/${s.recordId}?version=1`)).status).toBe(200)
    await request(`/api/users/${me.id}/hidden-modules`, json('PUT', { moduleIds: [] }))
  })
  it('VS4 廃止したフィールドの値は返さず、定義と一覧の archivedAliases に挙げる。一覧の undeclaredFieldCount は宣言に無い有効なフィールドの数', async () => {
    const s = await setup('vs4v')
    const v = (await (await newView(s.moduleId, { uses: { memo: s.memo, stage: s.stage } })).json()) as { id: number }
    let list = (await (await request('/api/views')).json()) as { views: { id: number; undeclaredFieldCount: number; archivedAliases: string[] }[] }
    expect(list.views.find((x) => x.id === v.id)).toMatchObject({ undeclaredFieldCount: 1, archivedAliases: [] })
    await request(`/api/fields/${s.memo}`, json('PATCH', { archived: true }))
    const one = (await (await request(`/api/views/${v.id}/bridge/records/${s.recordId}?version=1`)).json()) as { values: Record<string, unknown> }
    expect(one.values).toEqual({ stage: 'a' })
    const def = (await (await request(`/api/views/${v.id}/bridge/definition?version=1`)).json()) as { archivedAliases: string[] }
    expect(def.archivedAliases).toEqual(['memo'])
    list = (await (await request('/api/views')).json()) as typeof list
    expect(list.views.find((x) => x.id === v.id)).toMatchObject({ undeclaredFieldCount: 1, archivedAliases: ['memo'] })
  })
  it('VS6 廃止した選択肢は、選んであればラベルを返す(定義の選択肢に廃止と出る)', async () => {
    const s = await setup('vs6v')
    const v = (await (await newView(s.moduleId, { uses: { stage: s.stage } })).json()) as { id: number }
    await request(`/api/options/${s.optionA}`, json('PATCH', { archived: true }))
    const one = (await (await request(`/api/views/${v.id}/bridge/records/${s.recordId}?version=1`)).json()) as { values: Record<string, unknown> }
    expect(one.values).toEqual({ stage: 'a' })
    const def = (await (await request(`/api/views/${v.id}/bridge/definition?version=1`)).json()) as { fields: { options: { label: string; archived: boolean }[] }[] }
    expect(def.fields[0]?.options.find((o) => o.label === 'a')?.archived).toBe(true)
  })
  it('VS8 消したレコードは条件で探すに出さない', async () => {
    const s = await setup('vs8v')
    const v = (await (await newView(s.moduleId, {})).json()) as { id: number }
    await request(`/api/records/${s.recordId}`, json('DELETE', { baseVersion: 1 }))
    const found = (await (await request(`/api/views/${v.id}/bridge/query`, json('POST', { version: 1, condition: { op: 'and', children: [] } }))).json()) as { total: number }
    expect(found.total).toBe(0)
  })
})

describe('ブリッジの契約', () => {
  it('BRIDGE_SHAPE はブリッジの読みの応答の形の hash(違えば、壊す変更なら BRIDGE_VERSION を上げてから、出した値を shared/contracts/bridge.ts に入れる)', async () => {
    const keys = ['GET /api/views/:viewId/bridge/definition', 'POST /api/views/:viewId/bridge/query', 'GET /api/views/:viewId/bridge/records/:recordId'] as const
    const shape = JSON.stringify(
      keys.map((k) => {
        const c = contracts[k] as { body?: z.ZodType; response: { schema: z.ZodType } }
        return [k, c.body ? z.toJSONSchema(c.body, { io: 'input' }) : null, z.toJSONSchema(c.response.schema, { io: 'output' })]
      }),
    )
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(shape)))
    const hash = [...digest].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12)
    expect(BRIDGE_SHAPE, 'ブリッジの形が変わった').toBe(hash)
  })
})
