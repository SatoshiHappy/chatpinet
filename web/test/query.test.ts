// テーブル OT・CD・QS(条件木と条件で探す。データモデル §2.8〜§2.11)
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { STORE_USER_HEADER, VIA_HEADER } from '../worker/http/via'
import { CURRENT_STORE } from '../worker/domain/store'
import { storeStub } from '../worker/store'
import { isDay } from '../shared/field-types'
import { jstDayStart } from '../worker/services/condition'
import { query as sql } from './db'
import { addField, addModule, deleteRecord, json, moduleDef, ORIGIN, request, serveTestCerts } from './helpers'

beforeEach(() => serveTestCerts())

type Hit = { id: number; moduleId: number; title: string; vals: Record<string, unknown>; updatedAt: string }
const post = (body: unknown) => request('/api/records/query', json('POST', body))
const and = (...children: unknown[]) => ({ op: 'and', children })
const or = (...children: unknown[]) => ({ op: 'or', children })
const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b)

/** 当たったレコードの id(並びのまま) */
async function hits(body: object): Promise<number[]> {
  const res = await post(body)
  expect(res.status, await res.clone().text()).toBe(200)
  return (await res.json<{ records: Hit[] }>()).records.map((r) => r.id)
}
/** invalid_condition の issues */
async function issues(body: object) {
  const res = await post(body)
  expect(res.status, await res.clone().text()).toBe(400)
  const b = await res.json<{ error: string; detail: { issues: { path: string; reason: string }[] } }>()
  expect(b.error).toBe('invalid_condition')
  return b.detail.issues
}
const reasonOf = async (body: object) => (await issues(body)).map((i) => i.reason)

async function create(moduleId: number, body: object): Promise<number> {
  const res = await request(`/api/modules/${moduleId}/records`, json('POST', { vals: {}, ...body }))
  if (res.status !== 201) throw new Error(`create: ${res.status} ${await res.text()}`)
  return (await res.json<{ id: number }>()).id
}
const tagIdOf = async (recordId: number, name: string) =>
  (await (await request(`/api/records/${recordId}`)).json<{ tags: { id: number; name: string }[] }>()).tags.find((t) => t.name === name)?.id as number

/** 全部の型のフィールドを持つモジュールと 4 件のレコード */
async function fixture(name: string) {
  const { moduleId, fieldIds } = await addModule(name, ['memo'])
  const memo = fieldIds.memo as number
  const price = await addField(moduleId, { name: 'price', type: 'integer' })
  const star = await addField(moduleId, { name: 'star', type: 'rating' })
  const tri = await addField(moduleId, { name: 'tri', type: 'tristate' })
  const kind = await addField(moduleId, { name: 'kind', type: 'enum', config: { multiple: false }, options: ['a', 'b'] })
  const multi = await addField(moduleId, { name: 'multi', type: 'enum', config: { multiple: true }, options: ['x', 'y'] })
  const { moduleId: other } = await addModule(`${name}_to`)
  const rel = await addField(moduleId, { name: 'rel', type: 'relation', config: { targetModuleId: other, multiple: false } })
  const def = await moduleDef(moduleId)
  const opt = (fieldId: number, label: string) => def.fields.find((f) => f.id === fieldId)?.options.find((o) => o.label === label)?.id as number
  const o = { a: opt(kind, 'a'), b: opt(kind, 'b'), x: opt(multi, 'x'), y: opt(multi, 'y') }
  const r1 = await create(moduleId, {
    title: 'サウナ東京',
    body: '露天風呂あり',
    vals: { [memo]: 'カタカナＡＢＣ', [price]: 9, [star]: 3, [tri]: 'yes', [kind]: o.a, [multi]: [o.x, o.y] },
    tags: [`${name}_t1`],
  })
  const r2 = await create(moduleId, { title: 'ABC', vals: { [memo]: 'abc', [price]: 10, [star]: 5, [tri]: 'no', [kind]: o.b, [multi]: [o.x] } })
  const r3 = await create(moduleId, { title: 'abc', body: 'サウナ 露天', vals: { [price]: 11, [tri]: 'unknown', [multi]: [o.y] }, tags: [`${name}_t2`] })
  const r4 = await create(moduleId, { title: 'その他', vals: {} })
  return { moduleId, other, f: { memo, price, star, tri, kind, multi, rel }, o, r: { r1, r2, r3, r4 }, tag1: await tagIdOf(r1, `${name}_t1`) }
}
type Fx = Awaited<ReturnType<typeof fixture>>
/** そのモジュールで 1 つの葉で探す(当たった id を小さい順で) */
const leaf = async (fx: Fx, l: object) => sorted(await hits({ moduleId: fx.moduleId, condition: and(l) }))

describe('テーブル OT', () => {
  it('OT1 title は eq・ne・contains・not_contains だけ', async () => {
    const fx = await fixture('ot1')
    const { r1, r2, r3, r4 } = fx.r
    // eq は正規化しない完全一致
    expect(await leaf(fx, { op: 'eq', field: 'title', value: 'ABC' })).toEqual([r2])
    expect(await leaf(fx, { op: 'ne', field: 'title', value: 'ABC' })).toEqual([r1, r3, r4])
    // 含むは正規化して語の全部(3 文字以上 = MATCH・3 文字未満 = LIKE)
    expect(await leaf(fx, { op: 'contains', field: 'title', value: 'abc' })).toEqual([r2, r3])
    expect(await leaf(fx, { op: 'contains', field: 'title', value: 'さうな 東' })).toEqual([r1])
    expect(await leaf(fx, { op: 'not_contains', field: 'title', value: 'ｻｳﾅ' })).toEqual([r2, r3, r4])
    for (const op of ['gt', 'lt', 'gte', 'lte']) expect(await reasonOf({ moduleId: fx.moduleId, condition: and({ op, field: 'title', value: 'a' }) })).toEqual(['op_not_allowed'])
    expect(await reasonOf({ moduleId: fx.moduleId, condition: and({ op: 'state', field: 'title', states: ['yes'] }) })).toEqual(['op_not_allowed'])
  })

  it('OT2 body は contains・not_contains だけ(not_contains は空の本文にも当たる)', async () => {
    const fx = await fixture('ot2')
    const { r1, r2, r3, r4 } = fx.r
    expect(await leaf(fx, { op: 'contains', field: 'body', value: '露天' })).toEqual([r1, r3])
    expect(await leaf(fx, { op: 'contains', field: 'body', value: '露天 サウナ' })).toEqual([r3])
    expect(await leaf(fx, { op: 'not_contains', field: 'body', value: '露天' })).toEqual([r2, r4])
    // タイトルにだけある語は本文の含むに当たらない
    expect(await leaf(fx, { op: 'contains', field: 'body', value: '東京' })).toEqual([])
    for (const op of ['eq', 'ne', 'gt']) expect(await reasonOf({ moduleId: fx.moduleId, condition: and({ op, field: 'body', value: 'a' }) })).toEqual(['op_not_allowed'])
  })

  it('OT3 created_at・updated_at は gt・lt・gte・lte だけ(日本時間の日の境目)', async () => {
    const { moduleId } = await addModule('ot3')
    const a = await create(moduleId, { title: 'a' })
    const b = await create(moduleId, { title: 'b' })
    // 作った日時は API で決められないので直に置く(準備は API で = web/CLAUDE.md の例外。日本時間 12-01 23:59:59.999 と 12-02 00:00)
    await sql('UPDATE record SET created_at = ?, updated_at = ? WHERE id = ?', '2026-12-01T14:59:59.999Z', '2026-12-01T14:59:59.999Z', a)
    await sql('UPDATE record SET created_at = ?, updated_at = ? WHERE id = ?', '2026-12-01T15:00:00.000Z', '2026-12-01T15:00:00.000Z', b)
    const day = async (field: string, op: string, value: string) => sorted(await hits({ moduleId, condition: and({ op, field, value }) }))
    for (const field of ['created_at', 'updated_at']) {
      expect(await day(field, 'gte', '2026-12-02')).toEqual([b])
      expect(await day(field, 'gte', '2026-12-01')).toEqual([a, b])
      expect(await day(field, 'lte', '2026-12-01')).toEqual([a])
      expect(await day(field, 'lte', '2026-11-30')).toEqual([])
      expect(await day(field, 'gt', '2026-12-01')).toEqual([b])
      expect(await day(field, 'gt', '2026-12-02')).toEqual([])
      expect(await day(field, 'lt', '2026-12-02')).toEqual([a])
      expect(await day(field, 'lt', '2026-12-01')).toEqual([])
    }
    for (const op of ['eq', 'ne', 'contains', 'not_contains']) expect(await reasonOf({ moduleId, condition: and({ op, field: 'created_at', value: '2026-12-01' }) })).toEqual(['op_not_allowed'])
  })

  it('OT4 text のフィールドは eq・ne・contains・not_contains だけ(否定は未記入にも当たる)', async () => {
    const fx = await fixture('ot4')
    const { r1, r2, r3, r4 } = fx.r
    const memo = fx.f.memo
    expect(await leaf(fx, { op: 'eq', field: memo, value: 'abc' })).toEqual([r2])
    expect(await leaf(fx, { op: 'ne', field: memo, value: 'abc' })).toEqual([r1, r3, r4])
    // 含むは正規化(かな・全角・大文字)してから語の全部
    expect(await leaf(fx, { op: 'contains', field: memo, value: 'かたかな abc' })).toEqual([r1])
    expect(await leaf(fx, { op: 'contains', field: memo, value: 'AB' })).toEqual([r1, r2])
    expect(await leaf(fx, { op: 'not_contains', field: memo, value: 'ab' })).toEqual([r3, r4])
    for (const op of ['gt', 'lte']) expect(await reasonOf({ moduleId: fx.moduleId, condition: and({ op, field: memo, value: 'a' }) })).toEqual(['op_not_allowed'])
    expect(await reasonOf({ moduleId: fx.moduleId, condition: and({ op: 'state', field: memo, states: ['blank'] }) })).toEqual(['op_not_allowed'])
  })

  it('OT5 integer・rating のフィールドは eq・ne・gt・lt・gte・lte だけ(境目の値)', async () => {
    const fx = await fixture('ot5')
    const { r1, r2, r3, r4 } = fx.r
    const price = fx.f.price
    expect(await leaf(fx, { op: 'eq', field: price, value: 10 })).toEqual([r2])
    expect(await leaf(fx, { op: 'ne', field: price, value: 10 })).toEqual([r1, r3, r4])
    expect(await leaf(fx, { op: 'gt', field: price, value: 10 })).toEqual([r3])
    expect(await leaf(fx, { op: 'gte', field: price, value: 10 })).toEqual([r2, r3])
    expect(await leaf(fx, { op: 'lt', field: price, value: 10 })).toEqual([r1])
    expect(await leaf(fx, { op: 'lte', field: price, value: 10 })).toEqual([r1, r2])
    expect(await leaf(fx, { op: 'gte', field: fx.f.star, value: 4 })).toEqual([r2])
    expect(await leaf(fx, { op: 'ne', field: fx.f.star, value: 5 })).toEqual([r1, r3, r4])
    for (const op of ['contains', 'not_contains']) expect(await reasonOf({ moduleId: fx.moduleId, condition: and({ op, field: price, value: '1' }) })).toEqual(['op_not_allowed'])
    expect(await reasonOf({ moduleId: fx.moduleId, condition: and({ op: 'state', field: fx.f.star, states: ['yes'] }) })).toEqual(['op_not_allowed'])
  })

  it('OT6 tristate のフィールドは state だけ(blank = 未記入)', async () => {
    const fx = await fixture('ot6')
    const { r1, r2, r3, r4 } = fx.r
    const tri = fx.f.tri
    expect(await leaf(fx, { op: 'state', field: tri, states: ['yes'] })).toEqual([r1])
    expect(await leaf(fx, { op: 'state', field: tri, states: ['no', 'unknown'] })).toEqual([r2, r3])
    expect(await leaf(fx, { op: 'state', field: tri, states: ['blank'] })).toEqual([r4])
    expect(await leaf(fx, { op: 'state', field: tri, states: ['yes', 'blank'] })).toEqual([r1, r4])
    for (const op of ['eq', 'ne']) expect(await reasonOf({ moduleId: fx.moduleId, condition: and({ op, field: tri, value: 'yes' }) })).toEqual(['op_not_allowed'])
  })

  it('OT7 enum のフィールドは eq・ne だけ(multiple は選んだ中にある)', async () => {
    const fx = await fixture('ot7')
    const { r1, r2, r3, r4 } = fx.r
    expect(await leaf(fx, { op: 'eq', field: fx.f.kind, value: fx.o.a })).toEqual([r1])
    expect(await leaf(fx, { op: 'ne', field: fx.f.kind, value: fx.o.a })).toEqual([r2, r3, r4])
    expect(await leaf(fx, { op: 'eq', field: fx.f.multi, value: fx.o.x })).toEqual([r1, r2])
    expect(await leaf(fx, { op: 'ne', field: fx.f.multi, value: fx.o.x })).toEqual([r3, r4])
    expect(await reasonOf({ moduleId: fx.moduleId, condition: and({ op: 'gt', field: fx.f.kind, value: fx.o.a }) })).toEqual(['op_not_allowed'])
    expect(await reasonOf({ moduleId: fx.moduleId, condition: and({ op: 'contains', field: fx.f.multi, value: 'x' }) })).toEqual(['op_not_allowed'])
  })

  it('OT9 decimal のフィールドは eq・ne・gt・lt・gte・lte だけ(小数の境目・並び) / 値は VL22 の数', async () => {
    const { moduleId } = await addModule('ot9')
    const d = await addField(moduleId, { name: 'd', type: 'decimal' })
    const r1 = await create(moduleId, { title: 'a', vals: { [d]: 1.5 } })
    const r2 = await create(moduleId, { title: 'b', vals: { [d]: 2 } })
    const r3 = await create(moduleId, { title: 'c', vals: { [d]: -0.25 } })
    const r4 = await create(moduleId, { title: 'd', vals: {} })
    const one = async (l: object) => sorted(await hits({ moduleId, condition: and(l) }))
    expect(await one({ op: 'eq', field: d, value: 1.5 })).toEqual([r1])
    expect(await one({ op: 'ne', field: d, value: 1.5 })).toEqual([r2, r3, r4])
    expect(await one({ op: 'gt', field: d, value: 1.5 })).toEqual([r2])
    expect(await one({ op: 'gte', field: d, value: 1.5 })).toEqual([r1, r2])
    expect(await one({ op: 'lt', field: d, value: 1.5 })).toEqual([r3])
    expect(await one({ op: 'lte', field: d, value: 2 })).toEqual([r1, r2, r3])
    expect(await hits({ moduleId, condition: and(), sortField: String(d), sortDirection: 'asc' })).toEqual([r3, r1, r2, r4])
    expect(await reasonOf({ moduleId, condition: and({ op: 'contains', field: d, value: '1' }) })).toEqual(['op_not_allowed'])
    for (const value of ['1.5', 1e15]) expect(await reasonOf({ moduleId, condition: and({ op: 'eq', field: d, value }) }), String(value)).toEqual(['invalid_value'])
  })

  it('OT10 date のフィールドは eq・ne・gt・lt・gte・lte だけ(日の文字のまま比べる・並び) / 値は YYYY-MM-DD', async () => {
    const { moduleId } = await addModule('ot10')
    const day = await addField(moduleId, { name: 'day', type: 'date' })
    const r1 = await create(moduleId, { title: 'a', vals: { [day]: '2026-12-05' } })
    const r2 = await create(moduleId, { title: 'b', vals: { [day]: '2026-12-06' } })
    const r3 = await create(moduleId, { title: 'c', vals: { [day]: '0999-01-01' } })
    const r4 = await create(moduleId, { title: 'd', vals: {} })
    const one = async (l: object) => sorted(await hits({ moduleId, condition: and(l) }))
    expect(await one({ op: 'eq', field: day, value: '2026-12-05' })).toEqual([r1])
    expect(await one({ op: 'ne', field: day, value: '2026-12-05' })).toEqual([r2, r3, r4])
    expect(await one({ op: 'gt', field: day, value: '2026-12-05' })).toEqual([r2])
    expect(await one({ op: 'gte', field: day, value: '2026-12-05' })).toEqual([r1, r2])
    expect(await one({ op: 'lt', field: day, value: '2026-12-05' })).toEqual([r3])
    expect(await one({ op: 'lte', field: day, value: '2026-12-05' })).toEqual([r1, r3])
    expect(await hits({ moduleId, condition: and(), sortField: String(day), sortDirection: 'desc' })).toEqual([r2, r1, r3, r4])
    expect(await reasonOf({ moduleId, condition: and({ op: 'contains', field: day, value: '2026' }) })).toEqual(['op_not_allowed'])
    for (const value of ['2026-02-30', '2026-12-5', 20261205]) expect(await reasonOf({ moduleId, condition: and({ op: 'eq', field: day, value }) }), String(value)).toEqual(['invalid_value'])
  })

  it('OT8 relation のフィールドはどの演算子も断る', async () => {
    const fx = await fixture('ot8')
    const rel = fx.f.rel
    for (const l of [
      { op: 'eq', field: rel, value: 1 },
      { op: 'ne', field: rel, value: 1 },
      { op: 'gt', field: rel, value: 1 },
      { op: 'contains', field: rel, value: 'a' },
      { op: 'state', field: rel, states: ['blank'] },
    ])
      expect(await reasonOf({ moduleId: fx.moduleId, condition: and(l) })).toEqual(['op_not_allowed'])
  })

  it('tag・not_tag・text は対象を持たない(not_tag はタグなしにも当たる・text はタイトル・本文・タグに語の全部)', async () => {
    const fx = await fixture('ot_tag')
    const { r1, r2, r3, r4 } = fx.r
    expect(await leaf(fx, { op: 'tag', tagId: fx.tag1 })).toEqual([r1])
    expect(await leaf(fx, { op: 'not_tag', tagId: fx.tag1 })).toEqual([r2, r3, r4])
    // 列をまたいで語の全部(タイトルの「東京」と本文の「露天」・タグの名前)
    expect(await leaf(fx, { op: 'text', value: '東京 露天' })).toEqual([r1])
    expect(await leaf(fx, { op: 'text', value: 'ot_tag_t2' })).toEqual([r3])
    expect(await leaf(fx, { op: 'text', value: 'さうな' })).toEqual([r1, r3])
  })
})

it('GET /api/tags は全部のタグを名前の順で返し、消していないレコードに付いているかを used で返す(条件の選び欄・MCP が名前を引く)', async () => {
  const { moduleId } = await addModule('tags_list')
  await create(moduleId, { title: 'a', tags: ['tl_b', 'tl_a'] })
  await deleteRecord(await create(moduleId, { title: 'z', tags: ['tl_c'] }))
  const { tags } = await (await request('/api/tags')).json<{ tags: { id: number; name: string; used: boolean }[] }>()
  const mine = tags.filter((t) => t.name.startsWith('tl_'))
  expect(mine.map((t) => [t.name, t.used])).toEqual([
    ['tl_a', true],
    ['tl_b', true],
    ['tl_c', false],
  ])
})

it('日本時間の日の 0 時(0〜99 年を 1900 年代に読まない・0 年の前の日は負の年)', () => {
  expect(jstDayStart('2026-12-02')).toBe('2026-12-01T15:00:00.000Z')
  expect(jstDayStart('2026-12-31', 1)).toBe('2026-12-31T15:00:00.000Z')
  expect(jstDayStart('0050-01-01')).toBe('0049-12-31T15:00:00.000Z')
  expect(jstDayStart('0000-01-01')).toBe('-000001-12-31T15:00:00.000Z')
  expect(isDay('0050-01-01')).toBe(true)
  expect(isDay('2026-02-29')).toBe(false)
  expect(isDay('2024-02-29')).toBe(true)
})

describe('テーブル CD', () => {
  it('CD1 形が合わない → 400 invalid_body', async () => {
    const { moduleId } = await addModule('cd1')
    let deep: unknown = { op: 'text', value: 'x' }
    for (let i = 0; i < 11; i++) deep = and(deep)
    const bad = [
      and({ op: 'like', field: 'title', value: 'a' }),
      and({ op: 'eq', field: 'title' }),
      and({ op: 'eq', field: 'title', value: 'a', x: 1 }),
      deep,
      and(...Array.from({ length: 100 }, () => ({ op: 'text', value: 'x' }))),
      or(),
      and({ op: 'state', field: 1, states: [] }),
      and({ op: 'state', field: 1, states: ['yes', 'yes'] }),
      and({ op: 'eq', field: 'title', value: { a: 1 } }),
      and({ op: 'eq', field: 'title', value: '　 ' }),
      and({ op: 'text', value: Array.from({ length: 21 }, (_, i) => `w${i}`).join(' ') }),
      and({ op: 'eq', field: '1', value: 'a' }),
      { op: 'text', value: 'x' },
    ]
    for (const condition of bad) {
      const res = await post({ moduleId, condition })
      expect(res.status, JSON.stringify(condition).slice(0, 80)).toBe(400)
      expect((await res.json<{ error: string }>()).error).toBe('invalid_body')
    }
  })

  it('CD2 無いフィールド・ほかのモジュールのフィールド・横断のフィールド・無いタグ → 400 invalid_condition(全部の葉を見る)', async () => {
    const fx = await fixture('cd2')
    const { fieldIds } = await addModule('cd2_other', ['x'])
    const got = await issues({
      moduleId: fx.moduleId,
      condition: and({ op: 'eq', field: 999_999, value: 'a' }, or({ op: 'eq', field: fieldIds.x, value: 'a' }, { op: 'tag', tagId: 999_999 })),
      sortField: '999999',
    })
    expect(got).toEqual([
      { path: 'condition.children.0.field', reason: 'unknown_field' },
      { path: 'condition.children.1.children.0.field', reason: 'unknown_field' },
      { path: 'condition.children.1.children.1.tagId', reason: 'unknown_tag' },
      { path: 'sortField', reason: 'unknown_field' },
    ])
    // 横断はどのフィールドの id も(並びも)
    expect(await issues({ condition: and({ op: 'eq', field: fx.f.memo, value: 'a' }), sortField: String(fx.f.price) })).toEqual([
      { path: 'condition.children.0.field', reason: 'unknown_field' },
      { path: 'sortField', reason: 'unknown_field' },
    ])
  })

  it('CD3 演算子と型が合わない・並べられない対象の sortField → 400 invalid_condition(廃止したフィールドは指す先として通す)', async () => {
    const fx = await fixture('cd3')
    expect(await issues({ moduleId: fx.moduleId, condition: and({ op: 'gt', field: fx.f.memo, value: 'a' }) })).toEqual([{ path: 'condition.children.0.op', reason: 'op_not_allowed' }])
    for (const f of [fx.f.tri, fx.f.kind, fx.f.multi, fx.f.rel])
      expect(await issues({ moduleId: fx.moduleId, condition: and(), sortField: String(f) })).toEqual([{ path: 'sortField', reason: 'op_not_allowed' }])
    // 廃止したフィールドも指す先としてある(CD2 にならず、型で見る)
    expect((await request(`/api/fields/${fx.f.tri}`, json('PATCH', { archived: true }))).status).toBe(200)
    expect(await reasonOf({ moduleId: fx.moduleId, condition: and({ op: 'eq', field: fx.f.tri, value: 'yes' }) })).toEqual(['op_not_allowed'])
  })

  it('CD4 値が合わない(ほかのフィールドの選択肢・無い選択肢・日付の形・文字と数の取り違え・評価の範囲の外) → 400 invalid_condition', async () => {
    const fx = await fixture('cd4')
    const bad = [
      { op: 'eq', field: fx.f.kind, value: fx.o.x },
      { op: 'eq', field: fx.f.kind, value: 999_999 },
      { op: 'eq', field: fx.f.kind, value: 'a' },
      { op: 'gte', field: 'created_at', value: '2026-1-01' },
      { op: 'gte', field: 'created_at', value: '2026-02-30' },
      { op: 'gte', field: 'created_at', value: 20260101 },
      { op: 'eq', field: fx.f.price, value: '10' },
      { op: 'eq', field: fx.f.price, value: 1.5 }, // integer の対象に小数・安全な整数の外(形は通り、値で断る = §2.8)
      { op: 'eq', field: fx.f.price, value: 2 ** 53 },
      { op: 'eq', field: 'title', value: 1.5 },
      { op: 'eq', field: fx.f.memo, value: 10 },
      { op: 'eq', field: 'title', value: 10 },
      // 評価は VL5 の 1〜5(レコードの値の検査と同じ = テーブル OT の OT5)。境界の外側
      { op: 'gte', field: fx.f.star, value: 0 },
      { op: 'lte', field: fx.f.star, value: 6 },
      { op: 'eq', field: fx.f.star, value: 2.5 },
    ]
    for (const l of bad) expect(await issues({ moduleId: fx.moduleId, condition: and(l) }), JSON.stringify(l)).toEqual([{ path: 'condition.children.0.value', reason: 'invalid_value' }])
  })

  it('CD5 合う → 通す(廃止したフィールドと選択肢を含む・並べられる sortField)', async () => {
    const fx = await fixture('cd5')
    expect((await request(`/api/options/${fx.o.a}`, json('PATCH', { archived: true }))).status).toBe(200)
    expect((await request(`/api/fields/${fx.f.memo}`, json('PATCH', { archived: true }))).status).toBe(200)
    expect(sorted(await hits({ moduleId: fx.moduleId, condition: and({ op: 'eq', field: fx.f.kind, value: fx.o.a }) }))).toEqual([fx.r.r1])
    // 評価の境界(1・5)は通す(VL5 = OT5)
    expect(sorted(await hits({ moduleId: fx.moduleId, condition: and({ op: 'gte', field: fx.f.star, value: 1 }) }))).toEqual(sorted([fx.r.r1, fx.r.r2]))
    expect(sorted(await hits({ moduleId: fx.moduleId, condition: and({ op: 'eq', field: fx.f.star, value: 5 }) }))).toEqual([fx.r.r2])
    expect(sorted(await hits({ moduleId: fx.moduleId, condition: and({ op: 'eq', field: fx.f.memo, value: 'abc' }) }))).toEqual([fx.r.r2])
    // 書ける日の両端(9999-12-31 の次の日の 0 時は日本時間なので 9999-12-31T15:00Z = 4 桁の年の文字のまま比べられる)
    expect(await hits({ moduleId: fx.moduleId, condition: and({ op: 'gt', field: 'created_at', value: '9999-12-31' }) })).toEqual([])
    expect(await hits({ moduleId: fx.moduleId, condition: and({ op: 'lte', field: 'updated_at', value: '9999-12-31' }) })).toHaveLength(4)
    expect(await hits({ moduleId: fx.moduleId, condition: and({ op: 'gte', field: 'created_at', value: '0000-01-01' }) })).toHaveLength(4)
    expect(await hits({ moduleId: fx.moduleId, condition: and({ op: 'lt', field: 'created_at', value: '0000-01-01' }) })).toEqual([])
    expect(await hits({ moduleId: fx.moduleId, condition: and({ op: 'lte', field: 'created_at', value: '0050-01-01' }) })).toEqual([])
    for (const sortField of ['title', 'created_at', 'updated_at', String(fx.f.memo), String(fx.f.price), String(fx.f.star)])
      expect((await post({ moduleId: fx.moduleId, condition: and(), sortField })).status).toBe(200)
  })
})

describe('テーブル QS', () => {
  it('QS1 体が契約に合わない → 400 invalid_body(無いモジュールより先)', async () => {
    for (const body of [
      {},
      { condition: and(), limit: 0 },
      { condition: and(), limit: 201 },
      { condition: and(), offset: -1 },
      { condition: and(), sortDirection: 'up' },
      { condition: and(), sortField: 'body' },
      { condition: and(), sortField: '01' },
      { condition: and(), x: 1 },
      { moduleId: 999_999, condition: and(), limit: 0 },
    ]) {
      const res = await post(body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect((await res.json<{ error: string }>()).error).toBe('invalid_body')
    }
  })

  it('QS2 無いモジュール → 404(条件の検査より先)', async () => {
    const res = await post({ moduleId: 999_999, condition: and({ op: 'eq', field: 999_999, value: 'a' }) })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
  })

  it('QS3 条件と並びが CD で断る → 400 invalid_condition(廃止したモジュール・横断)', async () => {
    const fx = await fixture('qs3')
    expect((await request(`/api/modules/${fx.moduleId}`, json('PATCH', { archived: true }))).status).toBe(200)
    expect(await reasonOf({ moduleId: fx.moduleId, condition: and({ op: 'gt', field: fx.f.memo, value: 'a' }) })).toEqual(['op_not_allowed'])
    expect(await reasonOf({ condition: and({ op: 'tag', tagId: 999_999 }) })).toEqual(['unknown_tag'])
  })

  it('QS4 モジュールを指定 → 200・そのモジュールの消していないレコード(廃止したモジュールも)・並び・続き', async () => {
    const fx = await fixture('qs4')
    const { r1, r2, r3, r4 } = fx.r
    await create(fx.other, { title: 'ほかのモジュール' })
    const gone = await create(fx.moduleId, { title: '消す' })
    await deleteRecord(gone)
    // 既定の並び = updated_at の降順(同じ値は id の降順)
    expect(await hits({ moduleId: fx.moduleId, condition: and() })).toEqual([r4, r3, r2, r1])
    // 未記入は向きによらず後ろ
    expect(await hits({ moduleId: fx.moduleId, condition: and(), sortField: String(fx.f.price), sortDirection: 'asc' })).toEqual([r1, r2, r3, r4])
    expect(await hits({ moduleId: fx.moduleId, condition: and(), sortField: String(fx.f.price), sortDirection: 'desc' })).toEqual([r3, r2, r1, r4])
    expect(await hits({ moduleId: fx.moduleId, condition: and(), sortField: String(fx.f.memo), sortDirection: 'asc' })).toEqual([r2, r1, r4, r3])
    expect(await hits({ moduleId: fx.moduleId, condition: and(), sortField: 'title', sortDirection: 'asc' })).toEqual([r2, r3, r4, r1])
    // 同じ値は id の降順(作った日時を全部同じにして見る。日時は API で決められないので直に置く = web/CLAUDE.md の例外)
    await sql('UPDATE record SET created_at = ? WHERE module_id = ?', '2026-01-01T00:00:00.000Z', fx.moduleId)
    expect(await hits({ moduleId: fx.moduleId, condition: and(), sortField: 'created_at', sortDirection: 'asc' })).toEqual([r4, r3, r2, r1])
    // 続き(limit・offset)と total
    const page = async (offset: number) => (await (await post({ moduleId: fx.moduleId, condition: and(), limit: 3, offset })).json<{ total: number; records: Hit[] }>())
    const p1 = await page(0)
    const p2 = await page(3)
    expect(p1.total).toBe(4)
    expect(p1.records.map((r) => r.id)).toEqual([r4, r3, r2])
    expect(p2.records.map((r) => r.id)).toEqual([r1])
    // limit の両端(1・200)と offset 0
    expect(await hits({ moduleId: fx.moduleId, condition: and(), limit: 1, offset: 0 })).toEqual([r4])
    expect(await hits({ moduleId: fx.moduleId, condition: and(), limit: 200 })).toEqual([r4, r3, r2, r1])
    // 応答の 1 行(一覧の列の値 vals を含む)
    expect(p2.records[0]).toMatchObject({ id: r1, moduleId: fx.moduleId, title: 'サウナ東京', vals: { [fx.f.price]: 9 } })
    // OR と否定の組み合わせ(母集団 = このモジュール)
    expect(sorted(await hits({ moduleId: fx.moduleId, condition: or(and({ op: 'eq', field: fx.f.price, value: 9 }), { op: 'not_tag', tagId: fx.tag1 }) }))).toEqual([r1, r2, r3, r4])
    expect(sorted(await hits({ moduleId: fx.moduleId, condition: and({ op: 'ne', field: fx.f.price, value: 9 }, { op: 'contains', field: 'title', value: 'abc' }) }))).toEqual([r2, r3])
    // 廃止したモジュールでも返す
    expect((await request(`/api/modules/${fx.moduleId}`, json('PATCH', { archived: true }))).status).toBe(200)
    expect(await hits({ moduleId: fx.moduleId, condition: and() })).toHaveLength(4)
  })

  it('QS5 横断 → 200・廃止していないモジュールの消していないレコード・画面は非表示のモジュールを除く', async () => {
    const live = await addModule('qs5_live')
    const archived = await addModule('qs5_archived')
    const hidden = await addModule('qs5_hidden')
    const a = await create(live.moduleId, { title: 'qs5 横断の語', tags: ['qs5tag'] })
    const gone = await create(live.moduleId, { title: 'qs5 横断の語 消す' })
    await deleteRecord(gone)
    await create(archived.moduleId, { title: 'qs5 横断の語 廃止' })
    const h = await create(hidden.moduleId, { title: 'qs5 横断の語 非表示' })
    expect((await request(`/api/modules/${archived.moduleId}`, json('PATCH', { archived: true }))).status).toBe(200)
    const word = and({ op: 'text', value: 'qs5 横断の語' })
    expect(sorted(await hits({ condition: word }))).toEqual([a, h])
    // 非表示を書く API(線 2B)がまだ無いので、行を直に置く(準備は API で = web/CLAUDE.md の例外。2B が入ったら API に替える)
    const me = await (await request('/api/me')).json<{ id: number }>()
    await sql('INSERT INTO user_hidden_module (user_id, module_id) VALUES (?, ?)', me.id, hidden.moduleId)
    expect(await hits({ condition: word })).toEqual([a])
    // 入口が MCP(中から API を呼ぶ = via ヘッダー。Worker は外からのものを消すので、DO に直に送る)なら非表示を除かない。
    // ここは API の via による分かれだけを見る(MCP のツールが via を付けて呼ぶことは、search_records のテスト = 線 3A が見る)
    const viaMcp = await storeStub(env, CURRENT_STORE).fetch(
      new Request(`${ORIGIN}/api/records/query`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, [STORE_USER_HEADER]: 'alice@example.com', [VIA_HEADER]: 'mcp' },
        body: JSON.stringify({ condition: word }),
      }),
    )
    expect(viaMcp.status).toBe(200)
    expect(sorted((await viaMcp.json<{ records: Hit[] }>()).records.map((r) => r.id))).toEqual([a, h])
    // ほかのユーザーの非表示は効かない
    const bob = await request('/api/records/query', { ...json('POST', { condition: word }), as: 'bob@example.com' })
    expect(sorted((await bob.json<{ records: Hit[] }>()).records.map((r) => r.id))).toEqual([a, h])
    // モジュールを指定すれば非表示でも返す(URL を直に開く = §2 の 15)
    expect(await hits({ moduleId: hidden.moduleId, condition: and() })).toEqual([h])
    // 否定の母集団も横断の母集団(非表示・廃止・消したものを含まない)
    const neg = await hits({ condition: and({ op: 'not_tag', tagId: await tagIdOf(a, 'qs5tag') }, { op: 'contains', field: 'title', value: 'qs5' }) })
    expect(neg).toEqual([])
  })
})
