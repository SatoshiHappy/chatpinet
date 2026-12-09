// MCP(基盤 §5・§10.1・データモデル §2.14): 受け付けの判定(テーブル EN)・ツールの一覧と annotations・名前で受けて名前で返す・
// 見え方(テーブル VS の MCP の列)・要求 R9(知らないフィールドを足さない)・R10(まとめて登録)
import { beforeEach, describe, expect, it } from 'vitest'
import { addField, addModule, deleteRecord, json, moduleDef, request, serveTestCerts } from './helpers'
import { query } from './db'
import { callTool, ok, refused, rpc, where } from './mcp-helpers'

beforeEach(() => serveTestCerts())

const TOOLS = {
  list_modules: 'read',
  add_module: 'add',
  update_module: 'replace',
  add_field: 'add',
  update_field: 'replace',
  add_option: 'add',
  update_option: 'replace',
  create_record: 'add',
  create_records: 'add',
  get_record: 'read',
  update_record: 'replace',
  update_records: 'replace',
  delete_record: 'replace',
  search_records: 'read',
  list_deleted_records: 'read',
  list_revisions: 'read',
  restore_record: 'replace',
  list_saved_searches: 'read',
  create_saved_search: 'add',
  update_saved_search: 'replace',
  delete_saved_search: 'replace',
  rename_tag: 'replace',
  merge_tags: 'replace',
  delete_tag: 'replace',
  list_views: 'read',
  get_view: 'read',
  create_view: 'add',
  update_view: 'replace',
} as const

type Created = { id: number; version: number }
type Record_ = { id: number; module: string; title: string; values: Record<string, unknown>; notes: Record<string, unknown>; tags: string[]; version: number; moduleArchived?: boolean }
type Found = { total: number; records: { id: number; module: string; title: string; values: Record<string, unknown> }[] }

async function setArchived(path: string, archived: boolean) {
  expect((await request(path, json('PATCH', { archived }))).status).toBe(200)
}

describe('MCP の入口', () => {
  it('証明が無ければ 401(テーブル EN の EN1)', async () => {
    expect((await rpc('tools/list', {}, null)).status).toBe(401)
  })
  it('POST のほかは 405', async () => {
    expect((await request('/mcp', { method: 'GET', version: null })).status).toBe(405)
  })
  it('ツールは基盤 §10.1 の 28 個で、annotations は読む・足す・置き換える(create_records・update_records は冪等)', async () => {
    const { result } = await (await rpc('tools/list', {})).json<{ result: { tools: { name: string; annotations?: Record<string, boolean> }[] } }>()
    expect(result.tools.map((t) => t.name).sort()).toEqual(Object.keys(TOOLS).sort())
    for (const t of result.tools) {
      const kind = TOOLS[t.name as keyof typeof TOOLS]
      if (kind === 'read') expect(t.annotations, t.name).toEqual({ readOnlyHint: true })
      else expect(t.annotations, t.name).toMatchObject({ readOnlyHint: false, destructiveHint: kind === 'replace' })
    }
    for (const name of ['create_records', 'update_records']) expect(result.tools.find((t) => t.name === name)?.annotations, name).toMatchObject({ idempotentHint: true })
  })
  it('search_records の比べる値の説明は、比べる演算子のある対象だけを、演算子と値の形を付けて共通の表から出す(tristate・relation・body・enum の配列を言わない)', async () => {
    const { result } = await (await rpc('tools/list', {})).json<{ result: { tools: { name: string; inputSchema: unknown }[] } }>()
    // 説明の文を全部集める(JSON の文字の中の引用符で切れないように、値をたどって読む)
    const descriptions: string[] = []
    const walk = (x: unknown): void => {
      if (Array.isArray(x)) x.forEach(walk)
      else if (typeof x === 'object' && x !== null)
        for (const [k, v] of Object.entries(x)) {
          if (k === 'description' && typeof v === 'string') descriptions.push(v)
          else walk(v)
        }
    }
    walk(result.tools.find((t) => t.name === 'search_records')?.inputSchema)
    const compare = descriptions.find((d) => d.startsWith('title(')) ?? ''
    expect(compare).toContain('title(eq・ne) = 文字')
    expect(compare).toContain('text(eq・ne) = 文字')
    expect(compare).toContain('rating(eq・ne・gt・lt・gte・lte) = 1〜5 の整数')
    expect(compare).toContain('enum(eq・ne) = 選択肢のラベル 1 つ')
    for (const word of ['tristate', 'relation', 'body', '配列']) expect(compare, word).not.toContain(word)
    expect(descriptions.some((d) => d.startsWith('並べるフィールドの name(text・integer・rating・decimal・date)'))).toBe(true)
  })
  it('引数の形が合わなければ SDK が断る(知らない型・負の id)', async () => {
    expect((await callTool('get_record', { id: -1 })).isError).toBe(true)
    expect((await callTool('add_field', { module: 'x', name: 'a', label: 'a', type: 'datetime' })).isError).toBe(true)
  })
})

describe('レコードの値(型ごとの JSON・名前で受けて名前で返す)', () => {
  it('全部の型を create_record で入れ、get_record で同じ形で読める(enum = ラベル・relation = id)。履歴の入口は mcp', async () => {
    const { moduleId: target } = await addModule('mcp_target')
    const t1 = (await ok<Created>('create_record', { module: 'mcp_target', title: '指す先1' })).id
    const t2 = (await ok<Created>('create_record', { module: 'mcp_target', title: '指す先2' })).id
    const { moduleId } = await addModule('mcp_types', ['area'])
    await addField(moduleId, { name: 'price', type: 'integer' })
    await addField(moduleId, { name: 'score', type: 'rating' })
    await addField(moduleId, { name: 'ratio', type: 'decimal' })
    await addField(moduleId, { name: 'day', type: 'date' })
    await addField(moduleId, { name: 'sauna', type: 'tristate' })
    await addField(moduleId, { name: 'kind', type: 'enum', config: { multiple: false }, options: ['温泉', '銭湯'] })
    await addField(moduleId, { name: 'feats', type: 'enum', config: { multiple: true }, options: ['水風呂', '外気浴'] })
    await addField(moduleId, { name: 'near', type: 'relation', config: { targetModuleId: target, multiple: false } })
    await addField(moduleId, { name: 'links', type: 'relation', config: { targetModuleId: target, multiple: true } })
    const values = { area: '赤坂', price: 1200, score: 4, ratio: 0.75, day: '2026-12-05', sauna: 'yes', kind: '温泉', feats: ['水風呂', '外気浴'], near: t1, links: [t1, t2] }
    const { id } = await ok<Created>('create_record', { module: 'mcp_types', title: 'サウナ', body: '本文', values, notes: { price: '平日' }, tags: ['mcp_tag'] })
    const got = await ok<Record_ & { refs: unknown[] }>('get_record', { id })
    expect(got).toMatchObject({ id, module: 'mcp_types', title: 'サウナ', body: '本文', values, notes: { price: '平日' }, tags: ['mcp_tag'], version: 1 })
    expect(got.refs).toEqual([
      { field: 'near', id: t1, title: '指す先1' },
      { field: 'links', id: t1, title: '指す先1' },
      { field: 'links', id: t2, title: '指す先2' },
    ])
    expect(await ok('get_record', { id: t1 })).toMatchObject({ referencedBy: [{ module: 'mcp_types', field: 'near', id, title: 'サウナ' }, { module: 'mcp_types', field: 'links', id }] })
    expect(await query('SELECT via, client FROM record_revision WHERE record_id = ?', id)).toEqual([{ via: 'mcp', client: null }])
  })

  it('フィールドの name が Object の持つ名前(constructor)でも、複数の関連を名前で読める', async () => {
    const { moduleId: target } = await addModule('mcp_proto_target')
    const t1 = (await ok<Created>('create_record', { module: 'mcp_proto_target', title: '先1' })).id
    const t2 = (await ok<Created>('create_record', { module: 'mcp_proto_target', title: '先2' })).id
    const { moduleId } = await addModule('mcp_proto')
    await addField(moduleId, { name: 'constructor', type: 'relation', config: { targetModuleId: target, multiple: true } })
    const { id } = await ok<Created>('create_record', { module: 'mcp_proto', title: '指す', values: { constructor: [t1, t2] } })
    expect((await ok<Record_>('get_record', { id })).values).toEqual({ constructor: [t1, t2] })
    expect((await ok<{ revisions: { values: unknown }[] }>('list_revisions', { id })).revisions[0]?.values).toEqual({ constructor: [t1, t2] })
  })

  it('型に合わない値は API の断りを名前で返す(フィールドの id を見せない)', async () => {
    const { moduleId } = await addModule('mcp_badval')
    await addField(moduleId, { name: 'score', type: 'rating' })
    const r = await refused('create_record', { module: 'mcp_badval', title: 't', values: { score: 9 }, tags: ['a,b'] })
    expect(r).toMatchObject({ error: 'invalid_value', detail: { fields: [{ field: 'score', type: 'rating' }], tags: ['a,b'] } })
  })

  it('update_record は差分: 送らない値・補足・タグ・本文は残し、null は消し、title・tags は置き換える', async () => {
    const { moduleId } = await addModule('mcp_upd', ['area', 'memo'])
    await addField(moduleId, { name: 'kind', type: 'enum', config: { multiple: false }, options: ['a', 'b'] })
    const { id } = await ok<Created>('create_record', { module: 'mcp_upd', title: 'はじめ', body: '本文', values: { area: '上野', memo: 'x', kind: 'a' }, notes: { area: '駅前' }, tags: ['t1'] })
    const w = await ok<Created>('update_record', { id, baseVersion: 1, title: 'なおした', values: { memo: null, kind: 'b' }, notes: { area: null } })
    expect(w).toEqual({ id, version: 2 })
    expect(await ok('get_record', { id })).toMatchObject({ title: 'なおした', body: '本文', values: { area: '上野', kind: 'b' }, notes: {}, tags: ['t1'], version: 2 })
    const stale = await refused('update_record', { id, baseVersion: 1, title: 'ふるい' })
    expect(stale).toMatchObject({ error: 'version_conflict' })
    expect(stale.hint).toBeTruthy()
    await ok('update_record', { id, baseVersion: 2, tags: [] })
    expect(await ok('get_record', { id })).toMatchObject({ tags: [], version: 3 })
  })

  it('delete_record → list_deleted_records → list_revisions → restore_record(値と タグは名前で返す。バージョンが違えば断る)', async () => {
    await addModule('mcp_rev', ['area'])
    const { id } = await ok<Created>('create_record', { module: 'mcp_rev', title: 'はじめ', values: { area: '赤坂' }, tags: ['revtag'] })
    expect(await refused('delete_record', { id, baseVersion: 9 })).toMatchObject({ error: 'version_conflict' })
    expect(await ok('delete_record', { id, baseVersion: 1 })).toEqual({ id, version: 2 })
    expect((await refused('get_record', { id })).error).toBe('not_found')
    expect(await ok('list_deleted_records', { module: 'mcp_rev', query: 'はじめ' })).toMatchObject({ total: 1, records: [{ id, module: 'mcp_rev', title: 'はじめ' }] })
    expect(await ok('list_deleted_records', { module: 'mcp_rev', query: ' ' })).toMatchObject({ total: 1 }) // 空白だけは絞らない

    const list = await ok<{ revisions: unknown[] }>('list_revisions', { id })
    expect(list).toMatchObject({ id, module: 'mcp_rev', version: 2, deleted: true })
    expect(list.revisions).toMatchObject([
      { version: 1, action: 'create', via: 'mcp', title: 'はじめ', values: { area: '赤坂' }, tags: ['revtag'] },
      { version: 2, action: 'delete' },
    ])
    expect(await refused('restore_record', { id, version: 1, baseVersion: 1 })).toMatchObject({ error: 'version_conflict' })
    expect(await ok('restore_record', { id, version: 1, baseVersion: 2 })).toEqual({ id, version: 3 })
    expect(await ok('get_record', { id })).toMatchObject({ title: 'はじめ', values: { area: '赤坂' }, version: 3 })
    expect((await refused('list_revisions', { id: 999_999 })).error).toBe('not_found')
  })

  it('list_revisions は履歴の時点の名前で出す(フィールド・選択肢・タグの名前を直した後も = §2 の 10 の labels)', async () => {
    await addModule('mcp_rev_l', ['area'])
    await ok('add_field', { module: 'mcp_rev_l', name: 'kind', label: '種類', type: 'enum', options: ['温泉'] })
    const { id } = await ok<Created>('create_record', { module: 'mcp_rev_l', title: 'はじめ', values: { area: '赤坂', kind: '温泉' } })
    await ok('update_field', { module: 'mcp_rev_l', field: 'area', name: 'place' })
    await ok('update_option', { module: 'mcp_rev_l', field: 'kind', option: '温泉', label: '天然温泉' })
    expect(await ok('get_record', { id })).toMatchObject({ values: { place: '赤坂', kind: '天然温泉' } })
    const list = await ok<{ revisions: unknown[] }>('list_revisions', { id })
    expect(list.revisions).toMatchObject([{ version: 1, values: { area: '赤坂', kind: '温泉' } }])
  })
})

describe('まとめて登録(要求 R10・テーブル BK)', () => {
  it('create_records は名前で受けて 1 回で入れ、同じ requestId・同じ内容の送り直しは前の結果を返す', async () => {
    await addModule('mcp_bulk', ['area'])
    const args = { module: 'mcp_bulk', requestId: 'mcp-bulk-1', records: [{ title: '一', values: { area: '上野' } }, { title: ' 二 ', tags: ['b'] }] }
    const first = await ok<{ records: { id: number; version: number; title: string }[] }>('create_records', args)
    // 題は保存した形(前後の空白を除く)で返す
    expect(first.records.map((r) => [r.title, r.version])).toEqual([
      ['一', 1],
      ['二', 1],
    ])
    expect(await ok('create_records', args)).toEqual(first)
    const changed = await refused('create_records', { ...args, records: [{ title: '三' }] })
    expect(changed).toMatchObject({ error: 'duplicate_request', detail: { records: [{ title: '一' }, { title: '二' }] } })
    expect((await ok<Found>('search_records', { module: 'mcp_bulk' })).total).toBe(2)
  })

  it('断る件があれば何件目かと名前の断りを全部返し、何も入れない', async () => {
    const { moduleId } = await addModule('mcp_bulk_bad', ['area'])
    await addField(moduleId, { name: 'score', type: 'rating' })
    const names = await refused('create_records', { module: 'mcp_bulk_bad', requestId: 'mcp-bulk-2', records: [{ title: 'よい' }, { title: 'x', values: { price: 1 } }] })
    expect(names).toMatchObject({ error: 'invalid_records', detail: { records: [{ index: 1, error: 'unknown_field', detail: { unknown: ['price'] } }] } })
    const api = await refused('create_records', { module: 'mcp_bulk_bad', requestId: 'mcp-bulk-2', records: [{ title: 'よい' }, { title: 'x', values: { score: 0 } }] })
    expect(api).toMatchObject({ error: 'invalid_records', detail: { records: [{ index: 1, error: 'invalid_value', detail: { fields: [{ field: 'score' }] } }] } })
    expect((await ok<Found>('search_records', { module: 'mcp_bulk_bad' })).total).toBe(0)
  })
})

describe('update_records(テーブル BU を名前で)', () => {
  it('各件は update_record と同じ差分で、1 回でまとめて直す。別のモジュールの件も・同じ requestId・同じ内容の送り直しは前の結果', async () => {
    await addModule('mcp_bu', ['area', 'memo'])
    await addModule('mcp_bu_other', ['area'])
    const a = (await ok<Created>('create_record', { module: 'mcp_bu', title: 'a', values: { area: '上野', memo: 'm' }, tags: ['t'] })).id
    const o = (await ok<Created>('create_record', { module: 'mcp_bu_other', title: 'o' })).id
    const args = { requestId: 'mcp-bu-1', records: [{ id: a, baseVersion: 1, values: { area: '浅草', memo: null } }, { id: o, baseVersion: 1, title: ' o2 ', values: { area: '神田' } }] }
    const first = await ok<{ records: { id: number; version: number; title: string }[] }>('update_records', args)
    expect(first.records).toEqual([
      { id: a, version: 2, title: 'a' },
      // 題は保存した形(前後の空白を除く)で返す
      { id: o, version: 2, title: 'o2' },
    ])
    expect(await ok('update_records', args)).toEqual(first)
    expect(await ok<Record_>('get_record', { id: a })).toMatchObject({ title: 'a', values: { area: '浅草' }, tags: ['t'], version: 2 })
    expect((await ok<Record_>('get_record', { id: o })).values).toEqual({ area: '神田' })
  })

  it('読めない件・名前の断り・API の断り(バージョンの違い)を何件目かで全部返し、何も直さない', async () => {
    const { moduleId } = await addModule('mcp_bu_bad', ['area'])
    await addField(moduleId, { name: 'score', type: 'rating' })
    const a = (await ok<Created>('create_record', { module: 'mcp_bu_bad', title: 'a' })).id
    const b = (await ok<Created>('create_record', { module: 'mcp_bu_bad', title: 'b' })).id
    const names = await refused('update_records', {
      requestId: 'mcp-bu-2',
      records: [{ id: a, baseVersion: 1, title: 'よい' }, { id: 999_999, baseVersion: 1, title: 'x' }, { id: b, baseVersion: 1, values: { price: 1 } }],
    })
    expect(names).toMatchObject({
      error: 'invalid_records',
      detail: { records: [{ index: 1, error: 'not_found' }, { index: 2, error: 'unknown_field', detail: { unknown: ['price'] } }] },
    })
    const stale = await refused('update_records', { requestId: 'mcp-bu-2', records: [{ id: a, baseVersion: 5, values: { score: 0 } }] })
    expect(stale).toMatchObject({ error: 'invalid_records', detail: { records: [{ index: 0, error: 'version_conflict' }] } })
    expect((await ok<Record_>('get_record', { id: a })).version).toBe(1)
  })
})

describe('タグを直すツール(テーブル TG を名前で)', () => {
  it('rename_tag・merge_tags・delete_tag は名前で受け、無いタグは使っているタグの名前の一覧を付けて断る(MN9)', async () => {
    await addModule('mcp_tg')
    const r = (await ok<Created>('create_record', { module: 'mcp_tg', title: 'a', tags: ['mcp_tg_a', 'mcp_tg_b', 'mcp_tg_c'] })).id
    expect(await ok('rename_tag', { tag: 'mcp_tg_a', name: 'mcp_tg_x' })).toMatchObject({ tag: 'mcp_tg_x' })
    expect(await ok('merge_tags', { tag: 'mcp_tg_x', into: 'mcp_tg_b' })).toMatchObject({ tag: 'mcp_tg_b' })
    expect(await ok('delete_tag', { tag: 'mcp_tg_c' })).toMatchObject({ tag: 'mcp_tg_c' })
    expect((await ok<Record_>('get_record', { id: r })).tags).toEqual(['mcp_tg_b'])
    const missing = await refused('rename_tag', { tag: 'mcp_tg_none', name: 'y' })
    expect(missing).toMatchObject({ error: 'unknown_tag' })
    expect((missing.detail as { tags: string[] }).tags).toContain('mcp_tg_b')
    expect((missing.detail as { tags: string[] }).tags).not.toContain('mcp_tg_c')
    const dup = await refused('rename_tag', { tag: 'mcp_tg_b', name: 'mcp_tg_c' })
    expect(dup).toMatchObject({ error: 'duplicate_name' })
    // 重なった名前(削除して使っていないタグ)は一覧に出ないので、まとめ方を手がかりに書く
    expect(dup.hint).toContain('merge_tags')
    // 前後の空白を除いて引き、使っていないタグ(削除した名前)にもまとめられる
    expect(await ok('rename_tag', { tag: ' mcp_tg_b ', name: 'mcp_tg_d' })).toMatchObject({ tag: 'mcp_tg_d' })
    // 応答の名前は保存したタグの名前(前後の空白を除いた形)
    expect(await ok('merge_tags', { tag: 'mcp_tg_d', into: ' mcp_tg_c ' })).toMatchObject({ tag: 'mcp_tg_c' })
    expect((await ok<Record_>('get_record', { id: r })).tags).toEqual(['mcp_tg_c'])
  })

  it('update_records は同じ id を 2 件にすると、何をすればよいかを添えて断る', async () => {
    await addModule('mcp_bu_dup')
    const a = (await ok<Created>('create_record', { module: 'mcp_bu_dup', title: 'a' })).id
    const r = await callTool('update_records', { requestId: 'mcp-bu-dup', records: [{ id: a, baseVersion: 1, title: 'x' }, { id: a, baseVersion: 1, body: 'y' }] })
    expect(r.isError).toBe(true)
    expect(JSON.stringify(r)).toContain('1 件にまとめる')
  })
})

describe('要求 R9(既にあるフィールドを使い、勝手に足さない)', () => {
  it('知らないフィールドの名前は足さずに断り、有効なフィールドの一覧と次にすることを返す', async () => {
    await addModule('mcp_r9', ['area'])
    const r = await refused('create_record', { module: 'mcp_r9', title: 't', values: { area: 'x', price: '100' } })
    expect(r).toMatchObject({ error: 'unknown_field', detail: { unknown: ['price'], fields: [{ name: 'area', type: 'text' }] } })
    expect(r.hint).toContain('add_field')
    const { modules } = await ok<{ modules: { name: string; fields: unknown[] }[] }>('list_modules', {})
    expect(modules.find((m) => m.name === 'mcp_r9')?.fields).toHaveLength(1)
  })

  it('add_field は足した後のフィールドの一覧と、名前か表示名が似たフィールドを返す', async () => {
    await ok('add_module', { name: 'mcp_similar', label: '似た' })
    await ok('add_field', { module: 'mcp_similar', name: 'price', label: '料金', type: 'integer' })
    const r = await ok<{ field: unknown; fields: { name: string }[]; similar?: { name: string }[]; hint?: string }>('add_field', { module: 'mcp_similar', name: 'price_yen', label: '料金(円)', type: 'integer' })
    expect(r.field).toMatchObject({ name: 'price_yen', label: '料金(円)', type: 'integer' })
    expect(r.fields.map((f) => f.name)).toEqual(['price', 'price_yen'])
    expect(r.similar?.map((f) => f.name)).toEqual(['price'])
    expect(r.hint).toBeTruthy()
    const plain = await ok<{ similar?: unknown }>('add_field', { module: 'mcp_similar', name: 'area', label: 'エリア', type: 'text' })
    expect(plain.similar).toBeUndefined()
  })

  it('サーバーの説明に、既にあるフィールドを使い勝手に足さないことを書く', async () => {
    const res = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
    const { result } = await res.json<{ result: { instructions?: string } }>()
    expect(result.instructions).toContain('list_modules')
    expect(result.instructions).toContain('add_field')
  })
})

describe('定義のツール', () => {
  it('add_module → add_field(全部の型・ブロック)→ add_option → update_option → update_field → update_module', async () => {
    expect(await ok('add_module', { name: 'mcp_def', label: '定義', description: '説明', category: 'しごと' })).toMatchObject({
      module: { name: 'mcp_def', label: '定義', description: '説明', category: 'しごと', fields: [] },
    })
    await ok('add_module', { name: 'mcp_def_to', label: '指す先' })
    await ok('add_field', { module: 'mcp_def', name: 'kind', label: '種類', type: 'enum', multiple: true, options: ['a', 'b'], block: '基本' })
    await ok('add_field', { module: 'mcp_def', name: 'rel', label: '関連', type: 'relation', targetModule: 'mcp_def_to' })
    for (const type of ['integer', 'rating', 'tristate']) await ok('add_field', { module: 'mcp_def', name: `f_${type}`, label: type, type, block: '基本' })
    expect(await ok('add_option', { module: 'mcp_def', field: 'kind', label: 'c' })).toMatchObject({ field: { name: 'kind', options: ['a', 'b', 'c'] } })
    expect(await ok('update_option', { module: 'mcp_def', field: 'kind', option: 'a', label: 'A' })).toMatchObject({ field: { options: ['A', 'b', 'c'] } })
    expect(await ok('update_field', { module: 'mcp_def', field: 'f_rating', name: 'stars', label: '星', block: '評価', listOrder: 1 })).toMatchObject({ field: { name: 'stars', label: '星', block: '評価' } })
    expect(await ok('update_module', { module: 'mcp_def', name: 'mcp_def2', label: '定義2' })).toMatchObject({ module: { name: 'mcp_def2', label: '定義2' } })
    const { modules } = await ok<{ modules: { name: string; fields: unknown[] }[] }>('list_modules', {})
    expect(modules.find((m) => m.name === 'mcp_def2')?.fields).toEqual([
      { name: 'kind', label: '種類', description: '', type: 'enum', multiple: true, options: ['A', 'b', 'c'], block: '基本' },
      { name: 'rel', label: '関連', description: '', type: 'relation', multiple: false, targetModule: 'mcp_def_to' },
      { name: 'f_integer', label: 'integer', description: '', type: 'integer', block: '基本' },
      { name: 'stars', label: '星', description: '', type: 'rating', block: '評価' },
      { name: 'f_tristate', label: 'tristate', description: '', type: 'tristate', block: '基本' },
    ])
  })

  it('モジュールのマーク(icon・color)を add_module で付け、update_module で替え・null で外す(データモデル §2 の 16)', async () => {
    expect(await ok('add_module', { name: 'mcp_look', label: 'マーク', icon: 'book-open', color: 'purple' })).toMatchObject({ module: { name: 'mcp_look', icon: 'book-open', color: 'purple' } })
    // 選んでいないマークは出さない(list_modules の量を増やさない)
    const updated = await ok<{ module: Record<string, unknown> }>('update_module', { module: 'mcp_look', color: 'blue', icon: null })
    expect(updated.module).toMatchObject({ color: 'blue' })
    expect(updated.module).not.toHaveProperty('icon')
    const none = await ok<{ module: Record<string, unknown> }>('add_module', { name: 'mcp_look_none', label: 'マークなし', icon: null, color: null })
    expect(none.module).not.toHaveProperty('icon')
    expect(none.module).not.toHaveProperty('color')
    const { modules } = await ok<{ modules: { name: string; icon?: string; color?: string }[] }>('list_modules', {})
    expect(modules.find((m) => m.name === 'mcp_look')).toEqual(expect.objectContaining({ color: 'blue' }))
  })

  it('型に合わない引数(text の multiple・text の options・relation の targetModule 抜け)は API の契約が断る(invalid_body)・同じ名前は duplicate_name', async () => {
    await ok('add_module', { name: 'mcp_def_bad', label: 'x' })
    for (const extra of [{ type: 'text', multiple: true }, { type: 'text', options: ['a'] }, { type: 'relation' }, { type: 'enum', targetModule: 'mcp_def_bad' }])
      expect((await refused('add_field', { module: 'mcp_def_bad', name: 'a', label: 'a', ...extra })).error, JSON.stringify(extra)).toBe('invalid_body')
    await ok('add_field', { module: 'mcp_def_bad', name: 'a', label: 'a', type: 'text' })
    const dup = await refused('add_field', { module: 'mcp_def_bad', name: 'a', label: 'a', type: 'text' })
    expect(dup.error).toBe('duplicate_name')
    expect(dup.hint).toContain('archived: false')
    expect((await refused('add_module', { name: 'mcp_def_bad', label: 'x' })).error).toBe('duplicate_name')
  })
})

describe('テーブル VS の MCP の列', () => {
  it('VS1 有効なモジュールは list_modules に出す', async () => {
    await addModule('vs1_mcp')
    const { modules } = await ok<{ modules: { name: string }[] }>('list_modules', {})
    expect(modules.map((m) => m.name)).toContain('vs1_mcp')
  })

  it('VS2 廃止したモジュール: list_modules は includeArchived のときだけ・名前で書くのは断る・横断の search_records に出さない・id で指すツールと保存条件は使える', async () => {
    const { moduleId } = await addModule('vs2_mcp', ['area'])
    const { id } = await ok<Created>('create_record', { module: 'vs2_mcp', title: 'はいしvs2' })
    await ok('create_saved_search', { name: 'vs2_saved', module: 'vs2_mcp', condition: where() })
    await setArchived(`/api/modules/${moduleId}`, true)

    expect((await ok<{ modules: { name: string }[] }>('list_modules', {})).modules.map((m) => m.name)).not.toContain('vs2_mcp')
    expect((await ok<{ modules: { name: string; archived?: boolean }[] }>('list_modules', { includeArchived: true })).modules.find((m) => m.name === 'vs2_mcp')).toMatchObject({ archived: true })
    expect((await refused('create_record', { module: 'vs2_mcp', title: 'x' })).error).toBe('unknown_module')
    expect((await ok<Found>('search_records', { condition: where({ op: 'text', value: 'はいしvs2' }) })).total).toBe(0)

    expect(await ok('get_record', { id })).toMatchObject({ module: 'vs2_mcp', moduleArchived: true })
    expect(await ok('update_record', { id, baseVersion: 1, values: { area: '上野' } })).toEqual({ id, version: 2 })
    expect(await ok('delete_record', { id, baseVersion: 2 })).toEqual({ id, version: 3 })
    expect(await ok('list_revisions', { id })).toMatchObject({ moduleArchived: true, version: 3 })
    expect(await ok('restore_record', { id, version: 2, baseVersion: 3 })).toEqual({ id, version: 4 })

    expect((await ok<{ savedSearches: { name: string }[] }>('list_saved_searches', {})).savedSearches.find((s) => s.name === 'vs2_saved')).toMatchObject({ module: 'vs2_mcp', moduleArchived: true })
    expect(await ok('search_records', { savedSearch: 'vs2_saved' })).toMatchObject({ savedSearch: { name: 'vs2_saved', module: 'vs2_mcp', moduleArchived: true }, total: 1 })
    expect(await ok('update_module', { module: 'vs2_mcp', archived: false })).toMatchObject({ module: { name: 'vs2_mcp' } })
  })

  it('VS3 有効なフィールドは list_modules と get_record に出す', async () => {
    await addModule('vs3_mcp', ['area'])
    const { id } = await ok<Created>('create_record', { module: 'vs3_mcp', title: 't', values: { area: 'a' } })
    expect((await ok<Record_>('get_record', { id })).values).toEqual({ area: 'a' })
  })

  it('VS4 廃止したフィールド: list_modules と get_record に出さない・書くツールと条件木は断る・update_record は送らなかった値を残す・定義を直すツールは受ける', async () => {
    const { moduleId, fieldIds } = await addModule('vs4_mcp', ['keep', 'old'])
    const { id } = await ok<Created>('create_record', { module: 'vs4_mcp', title: 't', values: { keep: 'a', old: 'b' }, notes: { old: 'メモ' } })
    await setArchived(`/api/fields/${fieldIds.old}`, true)

    const listed = (await ok<{ modules: { name: string; fields: { name: string }[] }[] }>('list_modules', {})).modules.find((m) => m.name === 'vs4_mcp')
    expect(listed?.fields.map((f) => f.name)).toEqual(['keep'])
    expect(await ok('get_record', { id })).toMatchObject({ values: { keep: 'a' }, notes: {} })
    expect(await refused('create_record', { module: 'vs4_mcp', title: 'x', values: { old: 'z' } })).toMatchObject({ error: 'unknown_field', detail: { unknown: ['old'] } })
    expect(await refused('search_records', { module: 'vs4_mcp', condition: where({ op: 'eq', field: 'old', value: 'b' }) })).toMatchObject({ error: 'unknown_field' })
    await ok('update_record', { id, baseVersion: 1, values: { keep: 'c' } })
    const [row] = await query('SELECT vals, notes FROM record WHERE id = ?', id)
    expect(JSON.parse(String(row?.vals))).toEqual({ [fieldIds.keep as number]: 'c', [fieldIds.old as number]: 'b' })
    expect(JSON.parse(String(row?.notes))).toEqual({ [fieldIds.old as number]: 'メモ' })
    expect(await ok('update_field', { module: 'vs4_mcp', field: 'old', archived: false })).toMatchObject({ field: { name: 'old' } })
    expect(moduleId).toBeGreaterThan(0)
  })

  it('VS5 有効な選択肢は list_modules に出す', async () => {
    const { moduleId } = await addModule('vs5_mcp')
    await addField(moduleId, { name: 'kind', type: 'enum', config: { multiple: false }, options: ['a'] })
    const m = (await ok<{ modules: { name: string; fields: { options?: string[] }[] }[] }>('list_modules', {})).modules.find((x) => x.name === 'vs5_mcp')
    expect(m?.fields[0]?.options).toEqual(['a'])
  })

  it('VS6 廃止した選択肢: list_modules に出さない・書くツールと条件木は断る・get_record は選んであればラベルを出す・update_option は受ける', async () => {
    const { moduleId } = await addModule('vs6_mcp')
    await addField(moduleId, { name: 'kind', type: 'enum', config: { multiple: false }, options: ['a', 'b'] })
    const { id } = await ok<Created>('create_record', { module: 'vs6_mcp', title: 't', values: { kind: 'a' } })
    const optionA = (await moduleDef(moduleId)).fields[0]?.options.find((o) => o.label === 'a')
    await setArchived(`/api/options/${optionA?.id}`, true)

    const m = (await ok<{ modules: { name: string; fields: { options?: string[] }[] }[] }>('list_modules', {})).modules.find((x) => x.name === 'vs6_mcp')
    expect(m?.fields[0]?.options).toEqual(['b'])
    expect(await refused('create_record', { module: 'vs6_mcp', title: 'x', values: { kind: 'a' } })).toMatchObject({ error: 'invalid_value', detail: { fields: [{ field: 'kind', options: ['b'] }] } })
    expect(await refused('search_records', { module: 'vs6_mcp', condition: where({ op: 'eq', field: 'kind', value: 'a' }) })).toMatchObject({ error: 'invalid_value' })
    expect((await ok<Record_>('get_record', { id })).values).toEqual({ kind: 'a' })
    expect(await ok('update_option', { module: 'vs6_mcp', field: 'kind', option: 'a', archived: false })).toMatchObject({ field: { options: ['a', 'b'] } })
  })

  it('VS7 有効なレコードは search_records と get_record に出す', async () => {
    await addModule('vs7_mcp')
    const { id } = await ok<Created>('create_record', { module: 'vs7_mcp', title: 'ゆうこう' })
    expect((await ok<Found>('search_records', { module: 'vs7_mcp' })).records.map((r) => r.id)).toEqual([id])
  })

  it('VS8 消したレコード: search_records と get_record に出さない(not_found)・list_deleted_records に出す', async () => {
    await addModule('vs8_mcp')
    const { id } = await ok<Created>('create_record', { module: 'vs8_mcp', title: 'けした' })
    await deleteRecord(id)
    expect((await ok<Found>('search_records', { module: 'vs8_mcp' })).total).toBe(0)
    expect((await refused('get_record', { id })).error).toBe('not_found')
    expect((await ok<Found>('list_deleted_records', { module: 'vs8_mcp' })).records.map((r) => r.id)).toEqual([id])
  })

  it('VS9 QS5 非表示にしたモジュールも、MCP の横断の search_records は返す(§2 の 15)', async () => {
    const { moduleId } = await addModule('vs9_mcp')
    const { id } = await ok<Created>('create_record', { module: 'vs9_mcp', title: 'ひひょうじmcp' })
    const me = await (await request('/api/me')).json<{ id: number }>()
    expect((await request(`/api/users/${me.id}/hidden-modules`, json('PUT', { moduleIds: [moduleId] }))).status).toBe(200)
    const found = await ok<Found>('search_records', { condition: where({ op: 'text', value: 'ひひょうじmcp' }) })
    expect(found.records.map((r) => r.id)).toEqual([id])
    expect((await request(`/api/users/${me.id}/hidden-modules`, json('PUT', { moduleIds: [] }))).status).toBe(200)
  })
})

describe('search_records の条件木', () => {
  it('名前の条件木(フィールド・enum のラベル・タグの名前・並び)を id に直して探し、値を名前で返す', async () => {
    const { moduleId } = await addModule('mcp_q', ['area'])
    await addField(moduleId, { name: 'price', type: 'integer' })
    await addField(moduleId, { name: 'kind', type: 'enum', config: { multiple: false }, options: ['温泉', '銭湯'] })
    const a = (await ok<Created>('create_record', { module: 'mcp_q', title: 'A', values: { area: '上野', price: 500, kind: '銭湯' }, tags: ['mcpq'] })).id
    const b = (await ok<Created>('create_record', { module: 'mcp_q', title: 'B', values: { area: '上野', price: 300, kind: '銭湯' } })).id
    await ok('create_record', { module: 'mcp_q', title: 'C', values: { area: '赤坂', price: 100, kind: '温泉' } })
    const cond = where({ op: 'eq', field: 'kind', value: '銭湯' }, { op: 'contains', field: 'area', value: '上野' })
    const found = await ok<Found>('search_records', { module: 'mcp_q', condition: cond, sortField: 'price', sortDirection: 'asc' })
    expect(found.records.map((r) => r.id)).toEqual([b, a])
    expect(found.records[0]).toMatchObject({ module: 'mcp_q', title: 'B', values: { area: '上野', price: 300, kind: '銭湯' } })
    expect((await ok<Found>('search_records', { module: 'mcp_q', condition: where({ op: 'tag', value: 'mcpq' }) })).records.map((r) => r.id)).toEqual([a])
    const page = await ok<Found>('search_records', { module: 'mcp_q', sortField: 'price', limit: 1, offset: 1 })
    expect(page.total).toBe(3)
    expect(page.records.map((r) => r.id)).toEqual([b])
    // API の断り(演算子と型)は detail の path で返す
    expect(await refused('search_records', { module: 'mcp_q', condition: where({ op: 'gt', field: 'area', value: 'x' }) })).toMatchObject({
      error: 'invalid_condition',
      detail: { issues: [{ path: 'condition.children.0.op', reason: 'op_not_allowed' }] },
    })
  })

  it('深さ 20,000 の条件木は名前を直す前に断る(stack を溢れさせない)', async () => {
    let tree: unknown = { op: 'text', value: 'x' }
    for (let i = 0; i < 20_000; i++) tree = { op: 'and', children: [tree] }
    const r = await callTool('search_records', { condition: tree })
    expect(r.isError).toBe(true)
    expect(r.text).toContain('深さ')
  })

  it('保存条件のツール: 名前の条件木で作り、名前で一覧に出し、直して消す', async () => {
    const { moduleId } = await addModule('mcp_ss', ['area'])
    await addField(moduleId, { name: 'kind', type: 'enum', config: { multiple: false }, options: ['a', 'b'] })
    await ok('create_record', { module: 'mcp_ss', title: 'x', values: { kind: 'a' }, tags: ['sstag'] })
    const cond = where({ op: 'eq', field: 'kind', value: 'a' }, { op: 'or', children: [{ op: 'tag', value: 'sstag' }, { op: 'text', value: 'x' }] })
    expect(await ok('create_saved_search', { name: 'mcp_ss1', module: 'mcp_ss', condition: cond, sortField: 'area', showOnHome: true, homeCount: 3 })).toEqual({ savedSearch: 'mcp_ss1' })
    const listed = (await ok<{ savedSearches: { name: string }[] }>('list_saved_searches', {})).savedSearches.find((s) => s.name === 'mcp_ss1')
    expect(listed).toEqual({ name: 'mcp_ss1', module: 'mcp_ss', condition: cond, sortField: 'area', sortDirection: 'desc', showOnHome: true, homeCount: 3 })
    expect((await ok<Found>('search_records', { savedSearch: 'mcp_ss1' })).total).toBe(1)
    // モジュールだけを替えると、前のモジュールのフィールドを指す条件と並びが残るので、API が直した後の全体を検査して断る(テーブル SS の SS5)
    const stale = await refused('update_saved_search', { savedSearch: 'mcp_ss1', module: null })
    expect(stale).toMatchObject({ error: 'invalid_condition', detail: { issues: [{ path: 'condition.children.0.field', reason: 'unknown_field' }, { path: 'sortField', reason: 'unknown_field' }] } })
    expect(stale.hint).toContain('sortField')
    expect(await ok('update_saved_search', { savedSearch: 'mcp_ss1', name: 'mcp_ss2', module: null, condition: where({ op: 'text', value: 'x' }), sortField: 'updated_at' })).toEqual({ savedSearch: 'mcp_ss2' })
    expect((await ok<{ savedSearches: { name: string }[] }>('list_saved_searches', {})).savedSearches.find((s) => s.name === 'mcp_ss2')).toMatchObject({ module: null })
    expect(await ok('delete_saved_search', { savedSearch: 'mcp_ss2' })).toEqual({ deleted: 'mcp_ss2' })
    expect((await refused('delete_saved_search', { savedSearch: 'mcp_ss2' })).error).toBe('unknown_saved_search')
  })
})
