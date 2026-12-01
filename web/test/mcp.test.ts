// MCP(基盤 §5): 受け付けの判定(テーブル EN)が掛かる・画面と同じ API の規則が掛かる・名前を id に直す・知らないフィールドを断る(要求 R9)
import { assert, beforeEach, describe, expect, it } from 'vitest'
import { addModule, deleteRecord, json, request, serveTestCerts } from './helpers'
import { query } from './db'

let rpcId = 0
beforeEach(() => serveTestCerts())

/** MCP の要求(AI のクライアントは契約の版を送らない) */
function rpc(method: string, params: unknown, as: string | null = 'alice@example.com') {
  return request('/mcp', {
    method: 'POST',
    as,
    version: null,
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
  })
}

async function callTool(name: string, args: Record<string, unknown>) {
  const res = await rpc('tools/call', { name, arguments: args })
  expect(res.status).toBe(200)
  const json = await res.json<{ result: { isError?: boolean; content: { type: string; text: string }[] } }>()
  const [content] = json.result.content
  assert(content, 'MCP の応答に中身が無い')
  return { isError: json.result.isError === true, payload: JSON.parse(content.text) as Record<string, unknown> }
}

describe('MCP', () => {
  it('証明が無ければ 401(テーブル EN の EN1)', async () => {
    expect((await rpc('tools/list', {}, null)).status).toBe(401)
  })
  it('POST のほかは 405', async () => {
    expect((await request('/mcp', { method: 'GET', version: null })).status).toBe(405)
  })
  it('ツールの一覧', async () => {
    const res = await rpc('tools/list', {})
    const { result } = await res.json<{ result: { tools: { name: string }[] } }>()
    expect(result.tools.map((t) => t.name).sort()).toEqual(['add_field', 'create_module', 'create_record', 'get_record', 'list_modules', 'list_revisions', 'restore_record', 'search_records'])
  })
  it('list_modules は名前で定義を返す', async () => {
    await addModule('mcp_list', ['area'])
    const { payload } = await callTool('list_modules', {})
    const m = (payload.modules as { name: string; fields: { name: string; type: string }[] }[]).find((x) => x.name === 'mcp_list')
    expect(m?.fields).toEqual([{ name: 'area', label: 'area', description: '', type: 'text' }])
  })
  it('create_record → get_record・search_records(名前で受けて id に直す。履歴の入口は mcp)', async () => {
    await addModule('mcp_sauna', ['area'])
    const created = await callTool('create_record', { module: 'mcp_sauna', title: 'サウナ東京', values: { area: '赤坂' } })
    expect(created.isError).toBe(false)
    const { id } = (created.payload as { body: { id: number } }).body
    const got = await callTool('get_record', { id })
    expect(got.payload).toMatchObject({ id, module: 'mcp_sauna', title: 'サウナ東京', values: { area: '赤坂' }, version: 1 })
    const found = await callTool('search_records', { query: 'さうな東京', module: 'mcp_sauna' })
    expect(((found.payload as { body: { records: { id: number }[] } }).body.records).map((r) => r.id)).toEqual([id])
    const [rev] = await query('SELECT via, client FROM record_revision WHERE record_id = ?', id)
    expect(rev).toEqual({ via: 'mcp', client: null })
  })
  it('廃止したモジュールとフィールドは候補に出さず、名前で受けても断り、get_record に値を出さない(§2 の 9・VS2・VS4)', async () => {
    const { moduleId, fieldIds } = await addModule('mcp_arch', ['keep', 'old'])
    const { moduleId: gone } = await addModule('mcp_gone')
    const created = await request(`/api/modules/${moduleId}/records`, json('POST', { title: 't', vals: { [`${fieldIds.keep}`]: 'a', [`${fieldIds.old}`]: 'b' } }))
    const { id } = await created.json<{ id: number }>()
    expect((await request(`/api/fields/${fieldIds.old}`, json('PATCH', { archived: true }))).status).toBe(200)
    expect((await request(`/api/modules/${gone}`, json('PATCH', { archived: true }))).status).toBe(200)
    const listed = (await callTool('list_modules', {})).payload as { modules: { name: string; fields: { name: string }[] }[] }
    expect(listed.modules.map((m) => m.name)).not.toContain('mcp_gone')
    expect(listed.modules.find((m) => m.name === 'mcp_arch')?.fields.map((f) => f.name)).toEqual(['keep'])
    expect((await callTool('create_record', { module: 'mcp_arch', title: 'x', values: { old: 'z' } })).isError).toBe(true)
    expect((await callTool('create_record', { module: 'mcp_gone', title: 'x' })).isError).toBe(true)
    expect(((await callTool('get_record', { id })).payload as { values: object }).values).toEqual({ keep: 'a' })
  })
  it('知らないフィールドの名前は足さずに断り、フィールドの一覧を返す(要求 R9)', async () => {
    await addModule('mcp_r9', ['area'])
    const r = await callTool('create_record', { module: 'mcp_r9', title: 't', values: { area: 'x', price: '100' } })
    expect(r.isError).toBe(true)
    expect(r.payload).toMatchObject({ error: 'unknown_field', unknown: ['price'], fields: [{ name: 'area' }] })
    const { modules } = (await callTool('list_modules', {})).payload as { modules: { name: string; fields: unknown[] }[] }
    expect(modules.find((m) => m.name === 'mcp_r9')?.fields).toHaveLength(1)
  })
  it('create_module → add_field → create_record(定義も AI から足せる。同じ名前は 409)', async () => {
    expect((await callTool('create_module', { name: 'mcp_new', label: '新しい' })).isError).toBe(false)
    expect((await callTool('add_field', { module: 'mcp_new', name: 'area', label: 'エリア' })).isError).toBe(false)
    const dup = await callTool('add_field', { module: 'mcp_new', name: 'area', label: 'エリア' })
    expect(dup.isError).toBe(true)
    expect(dup.payload).toMatchObject({ status: 409, body: { error: 'duplicate_name' } })
    const r = await callTool('create_record', { module: 'mcp_new', title: 't', values: { area: '上野' } })
    expect(r.isError).toBe(false)
  })
  it('list_revisions → restore_record(消したレコードも読めて戻せる。値は名前で返す。履歴の入口は mcp。版が違えば断る)', async () => {
    await addModule('mcp_rev', ['area'])
    const created = await callTool('create_record', { module: 'mcp_rev', title: 'はじめ', values: { area: '赤坂' } })
    const { id } = (created.payload as { body: { id: number } }).body
    await deleteRecord(id)
    expect((await callTool('get_record', { id })).isError).toBe(true)

    const list = await callTool('list_revisions', { id })
    expect(list.isError).toBe(false)
    expect(list.payload).toMatchObject({ id, module: 'mcp_rev', version: 2, deleted: true })
    expect(list.payload.revisions).toMatchObject([
      { version: 1, action: 'create', via: 'mcp', title: 'はじめ', values: { area: '赤坂' } },
      { version: 2, action: 'delete', title: 'はじめ' },
    ])

    const stale = await callTool('restore_record', { id, version: 1, baseVersion: 1 })
    expect(stale.isError).toBe(true)
    expect(stale.payload).toMatchObject({ status: 409, body: { error: 'version_conflict' } })
    const restored = await callTool('restore_record', { id, version: 1, baseVersion: 2 })
    expect(restored.isError).toBe(false)
    expect(restored.payload).toMatchObject({ status: 200, body: { id, version: 3 } })
    expect((await callTool('get_record', { id })).payload).toMatchObject({ title: 'はじめ', values: { area: '赤坂' }, version: 3 })
    const after = await callTool('list_revisions', { id })
    expect(after.payload).toMatchObject({ deleted: false })
    expect((after.payload.revisions as { action: string; via: string }[]).at(-1)).toMatchObject({ action: 'restore', via: 'mcp' })
  })
  it('list_revisions は無いレコードで断る', async () => {
    const r = await callTool('list_revisions', { id: 999_999 })
    expect(r.isError).toBe(true)
    expect(r.payload).toMatchObject({ status: 404 })
  })
  it('知らないモジュールはモジュールの一覧を返して断る', async () => {
    const r = await callTool('create_record', { module: 'nothing', title: 't' })
    expect(r.isError).toBe(true)
    expect(r.payload.error).toBe('unknown_module')
  })
})
