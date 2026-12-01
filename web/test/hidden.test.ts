// テーブル HD・VS9(非表示。データモデル §2.13・§2.7・§2 の 15)
import { assert, beforeEach, describe, expect, it } from 'vitest'
import { addModule, json, request, serveTestCerts } from './helpers'

beforeEach(() => serveTestCerts())

const BOB = 'bob@example.com'
const meOf = async (as?: string) => (await (await request('/api/me', as ? { as } : {})).json<{ id: number }>()).id
const putHidden = (userId: number | string, body: unknown, as?: string) => request(`/api/users/${userId}/hidden-modules`, { ...json('PUT', body), ...(as ? { as } : {}) })
const hiddenOf = async (userId: number) => {
  const { users } = await (await request('/api/users')).json<{ users: { id: number; hiddenModuleIds: number[] }[] }>()
  return users.find((u) => u.id === userId)?.hiddenModuleIds
}
const createRecord = async (moduleId: number, title: string) => (await (await request(`/api/modules/${moduleId}/records`, json('POST', { title, vals: {} }))).json<{ id: number }>()).id
const searchIds = async (q: string, opts: { moduleId?: number; as?: string } = {}) => {
  const params = new URLSearchParams({ q, ...(opts.moduleId === undefined ? {} : { moduleId: String(opts.moduleId) }) })
  const res = await request(`/api/search?${params}`, opts.as ? { as: opts.as } : {})
  expect(res.status).toBe(200)
  return (await res.json<{ records: { id: number }[] }>()).records.map((r) => r.id)
}

/** MCP の search_records(AI のクライアントは契約の版を送らない) */
let rpcId = 0
async function mcpSearch(args: Record<string, unknown>, as: string) {
  const res = await request('/mcp', {
    method: 'POST',
    as,
    version: null,
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name: 'search_records', arguments: args } }),
  })
  expect(res.status).toBe(200)
  const body = await res.json<{ result: { isError?: boolean; content: { text: string }[] } }>()
  const [content] = body.result.content
  assert(content && body.result.isError !== true, 'search_records が断った')
  return (JSON.parse(content.text) as { records: { id: number }[] }).records.map((r) => r.id)
}

describe('テーブル HD', () => {
  it('HD0 パスの id が正の整数でない → 404', async () => {
    for (const bad of ['0', 'abc', '-1', '1.5']) {
      const res = await putHidden(bad, { moduleIds: [] })
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'not_found' })
    }
  })
  it('HD1 体が契約に合わない(id の配列でない・重なり・1,001 個以上)→ 400 invalid_body', async () => {
    const me = await meOf()
    for (const body of [{}, { moduleIds: 'x' }, { moduleIds: [0] }, { moduleIds: [1, 1] }, { moduleIds: Array.from({ length: 1001 }, (_, i) => i + 1) }, { moduleIds: [], extra: 1 }]) {
      const res = await putHidden(me, body)
      expect(res.status, JSON.stringify(body).slice(0, 40)).toBe(400)
      expect((await res.json<{ error: string }>()).error).toBe('invalid_body')
    }
  })
  it('HD1 は HD2 より先(無いユーザーで体も合わない → 400)', async () => {
    expect((await putHidden(999_999, { moduleIds: [1, 1] })).status).toBe(400)
  })
  it('HD2 無いユーザー → 404', async () => {
    const res = await putHidden(999_999, { moduleIds: [] })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
  })
  it('HD2 は HD3 より先(無いユーザーで無いモジュール → 404)', async () => {
    expect((await putHidden(999_999, { moduleIds: [999_999] })).status).toBe(404)
  })
  it('HD3 無いモジュールの id がある → 400 invalid_value(書かない)', async () => {
    const me = await meOf()
    const { moduleId } = await addModule('hd3')
    expect((await putHidden(me, { moduleIds: [moduleId] })).status).toBe(200)
    const res = await putHidden(me, { moduleIds: [999_999] })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_value' })
    // 1 つでも無ければ全部を書かない(在る id と混ぜても)
    expect((await putHidden(me, { moduleIds: [] })).status).toBe(200)
    expect((await putHidden(me, { moduleIds: [moduleId, 999_999] })).status).toBe(400)
    expect(await hiddenOf(me)).toEqual([])
  })
  it('HD4 全部ある(廃止を含む)→ 200・一覧で置き換える・ほかのユーザーの分も書ける', async () => {
    const me = await meOf()
    const bob = await meOf(BOB)
    const a = await addModule('hd4_a')
    const b = await addModule('hd4_b')
    expect((await request(`/api/modules/${b.moduleId}`, json('PATCH', { archived: true }))).status).toBe(200)
    const res = await putHidden(me, { moduleIds: [b.moduleId, a.moduleId] })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id: me })
    expect(await hiddenOf(me)).toEqual([a.moduleId, b.moduleId].sort((x, y) => x - y))
    // 置き換える(足すのでなく)
    expect((await putHidden(me, { moduleIds: [a.moduleId] })).status).toBe(200)
    expect(await hiddenOf(me)).toEqual([a.moduleId])
    // alice が bob の分を書く(要求 R4)。alice の分は変わらない
    expect((await putHidden(bob, { moduleIds: [b.moduleId] })).status).toBe(200)
    expect(await hiddenOf(bob)).toEqual([b.moduleId])
    expect(await hiddenOf(me)).toEqual([a.moduleId])
    // 空で全部を出す
    expect((await putHidden(me, { moduleIds: [] })).status).toBe(200)
    expect(await hiddenOf(me)).toEqual([])
  })
})

describe('テーブル VS', () => {
  it('VS9 非表示のモジュールは画面の横断の検索に出さない(そのユーザーだけ)・モジュールを指定すれば出す・MCP は変わらない', async () => {
    const bob = await meOf(BOB)
    const hidden = await addModule('vs9_hidden')
    const shown = await addModule('vs9_shown')
    const h = await createRecord(hidden.moduleId, 'ひょうじしない きろく')
    const s = await createRecord(shown.moduleId, 'ひょうじする きろく')
    expect((await putHidden(bob, { moduleIds: [hidden.moduleId] })).status).toBe(200)
    // bob の横断の検索: 非表示のモジュールのレコードを除く
    expect(await searchIds('きろく', { as: BOB })).toEqual([s])
    // bob がモジュールを指定すれば出す(モジュールのページの検索の箱 = VS9 の「URL で開ける」)
    expect(await searchIds('きろく', { as: BOB, moduleId: hidden.moduleId })).toEqual([h])
    // alice は非表示にしていないので出る
    expect(await searchIds('きろく')).toEqual([s, h])
    // MCP は非表示を見ない(§2 の 15)
    expect(await mcpSearch({ condition: { op: 'and', children: [{ op: 'text', value: 'きろく' }] } }, BOB)).toEqual([s, h])
    // 画面のメニューは GET /api/users の hiddenModuleIds から決める(E2E が見る)
    expect(await hiddenOf(bob)).toEqual([hidden.moduleId])
  })
})

describe('テーブル VS のホームの列(線 2B のウィジェットで替える)', () => {
  it.todo('VS9 ホーム: 非表示のモジュールのウィジェットを出さず、横断のウィジェットにそのレコードを出さない')
})

describe('全体の検索(§2 の 13)', () => {
  it('語の間は AND・列の間は OR(タイトル・本文・タグのどれか)・3 文字未満の語と 3 文字以上の語を混ぜられる', async () => {
    const { moduleId } = await addModule('terms')
    const both = (await (await request(`/api/modules/${moduleId}/records`, json('POST', { title: 'さうな しきじ', body: '岩盤浴あり', vals: {}, tags: ['静岡'] }))).json<{ id: number }>()).id
    const one = await createRecord(moduleId, 'さうな ほかの店')
    const hits = (q: string) => searchIds(q, { moduleId })
    expect(await hits('さうな')).toEqual([one, both])
    // 3 文字以上 2 語(タイトルと本文に分かれて当たる)
    expect(await hits('さうな 岩盤浴')).toEqual([both])
    // 3 文字以上と 3 文字未満(タグに当たる)
    expect(await hits('さうな 静岡')).toEqual([both])
    // 3 文字未満だけ 2 語
    expect(await hits('静岡 盤浴')).toEqual([both])
    // 片方の語が当たらなければ出さない
    expect(await hits('さうな 北海道')).toEqual([])
    expect(await hits('静岡 北海')).toEqual([])
    // 全角の空白でも分ける
    expect(await hits('さうな　岩盤浴')).toEqual([both])
  })
  it('空白だけ・21 語以上 → 400', async () => {
    expect((await request(`/api/search?${new URLSearchParams({ q: '   ' })}`)).status).toBe(400)
    expect((await request(`/api/search?${new URLSearchParams({ q: Array.from({ length: 21 }, (_, i) => `w${i}`).join(' ') })}`)).status).toBe(400)
    expect((await request(`/api/search?${new URLSearchParams({ q: Array.from({ length: 20 }, (_, i) => `w${i}`).join(' ') })}`)).status).toBe(200)
  })
})
