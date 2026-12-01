// テーブル BK(まとめて作る。データモデル §2.16)。結果の優先順は列の左から(パスの id → 体 → リクエスト ID → モジュール → 各件)
import { beforeEach, describe, expect, it } from 'vitest'
import { addField, addModule, json, request, serveTestCerts } from './helpers'
import { query } from './db'

beforeEach(() => serveTestCerts())

const bulk = (moduleId: number | string, body: unknown, as?: string) => request(`/api/modules/${moduleId}/records/bulk`, { ...json('POST', body), as })
const countOf = async (moduleId: number) => Number((await query('SELECT count(*) AS n FROM record WHERE module_id = ?', moduleId))[0]?.n)

describe('テーブル BK', () => {
  it('BK0 パスの id が正の整数でない → 404', async () => {
    for (const bad of ['abc', '0', '01']) expect((await bulk(bad, { requestId: 'r', records: [{ title: 't', vals: {} }] })).status).toBe(404)
  })

  it('BK1 体が契約に合わない → 400 invalid_body(件数 0・51・リクエスト ID の無い・長すぎる・各件の形)', async () => {
    const { moduleId } = await addModule('bk1')
    const one = { title: 't', vals: {} }
    const bodies = [
      { requestId: 'r', records: [] },
      { requestId: 'r', records: Array.from({ length: 51 }, () => one) },
      { records: [one] },
      { requestId: '', records: [one] },
      { requestId: 'x'.repeat(101), records: [one] },
      { requestId: 'r', records: [{ title: '', vals: {} }] },
      { requestId: 'r', records: [{ ...one, extra: 1 }] },
    ]
    for (const b of bodies) {
      const res = await bulk(moduleId, b)
      expect(res.status).toBe(400)
      expect((await res.json<{ error: string }>()).error).toBe('invalid_body')
    }
    // 50 件と 100 文字は通る(境界)
    expect((await bulk(moduleId, { requestId: 'y'.repeat(100), records: Array.from({ length: 50 }, () => one) })).status).toBe(201)
    // 体が壊れていれば、無いモジュールより先に 400(優先順)
    expect((await bulk(999_999, { requestId: 'r', records: [] })).status).toBe(400)
  })

  it('BK2 同じリクエスト ID・同じ体 → 201・前の結果(書かない)。キーの順が違っても同じ体', async () => {
    const { moduleId, fieldIds } = await addModule('bk2', ['area'])
    const body = { requestId: 'bk2-1', records: [{ title: 'a', vals: { [String(fieldIds.area)]: '赤坂' }, tags: ['x'] }, { title: 'b', vals: {} }] }
    const first = await bulk(moduleId, body)
    expect(first.status).toBe(201)
    const firstBody = await first.json()
    const again = await bulk(moduleId, { records: [{ tags: ['x'], vals: { [String(fieldIds.area)]: '赤坂' }, title: 'a' }, { vals: {}, title: 'b' }], requestId: 'bk2-1' })
    expect(again.status).toBe(201)
    expect(await again.json()).toEqual(firstBody)
    // 省いた値と空の値(body・notes・refs・tags)は同じ依頼
    const filled = { ...body, records: body.records.map((r) => ({ body: '', notes: {}, refs: {}, tags: [], ...r })) }
    const third = await bulk(moduleId, filled)
    expect(third.status).toBe(201)
    expect(await third.json()).toEqual(firstBody)
    expect(await countOf(moduleId)).toBe(2)
  })

  it('BK2 リクエスト ID はユーザーごと(ほかの人の同じ ID は別の依頼)', async () => {
    const { moduleId } = await addModule('bk2_user')
    const body = { requestId: 'same', records: [{ title: 'a', vals: {} }] }
    expect((await bulk(moduleId, body, 'alice@example.com')).status).toBe(201)
    expect((await bulk(moduleId, body, 'bob@example.com')).status).toBe(201)
    expect(await countOf(moduleId)).toBe(2)
  })

  it('BK3 同じリクエスト ID・違う体 → 409 duplicate_request(前の結果の id とタイトル)。違うモジュールも違う体', async () => {
    const { moduleId } = await addModule('bk3')
    const { moduleId: other } = await addModule('bk3_other')
    const first = await (await bulk(moduleId, { requestId: 'bk3-1', records: [{ title: 'はじめ', vals: {} }] })).json<{ records: { id: number }[] }>()
    for (const [m, title] of [
      [moduleId, 'ちがう'],
      [other, 'はじめ'],
    ] as const) {
      const res = await bulk(m, { requestId: 'bk3-1', records: [{ title, vals: {} }] })
      expect(res.status).toBe(409)
      expect(await res.json()).toEqual({ error: 'duplicate_request', detail: { records: [{ id: first.records[0]?.id, title: 'はじめ' }] } })
    }
    expect(await countOf(moduleId)).toBe(1)
    expect(await countOf(other)).toBe(0)
  })

  it('BK4 無いモジュール → 404', async () => {
    const res = await bulk(999_999, { requestId: 'bk4', records: [{ title: 't', vals: {} }] })
    expect(res.status).toBe(404)
  })

  it('BK5 断る件がある → 400 invalid_records(全部の件を見る・何も書かない・リクエスト ID も残さない)', async () => {
    const { moduleId, fieldIds } = await addModule('bk5', ['area'])
    const score = await addField(moduleId, { name: 'score', type: 'rating' })
    const body = {
      requestId: 'bk5-1',
      records: [{ title: 'よい', vals: {}, tags: ['bk5tag'] }, { title: 'わるい1', vals: { 99999999: 'x' } }, { title: 'よい2', vals: { [String(fieldIds.area)]: 'a' } }, { title: 'わるい2', vals: { [score]: 9 } }],
    }
    const res = await bulk(moduleId, body)
    expect(res.status).toBe(400)
    const got = await res.json<{ error: string; detail: { records: { index: number; error: string; detail: unknown }[] } }>()
    expect(got.error).toBe('invalid_records')
    expect(got.detail.records.map((r) => [r.index, r.error])).toEqual([
      [1, 'unknown_field'],
      [3, 'invalid_value'],
    ])
    expect(got.detail.records[1]?.detail).toEqual({ fieldIds: [String(score)], tags: [] })
    expect(await countOf(moduleId)).toBe(0)
    expect(await query("SELECT id FROM tag WHERE name = 'bk5tag'")).toEqual([])
    // 直して同じ ID で送り直せる(断った依頼は残さない)
    const fixed = { ...body, records: body.records.filter((_, i) => i % 2 === 0) }
    expect((await bulk(moduleId, fixed)).status).toBe(201)
    expect(await countOf(moduleId)).toBe(2)
  })

  it('BK6 全部合う → 201・送った順の id・各件 version 1・履歴 create・bulk_request の行', async () => {
    const { moduleId, fieldIds } = await addModule('bk6', ['area'])
    const res = await bulk(moduleId, { requestId: 'bk6-1', records: [{ title: '一', vals: { [String(fieldIds.area)]: '上野' }, body: '本文', tags: ['t1'] }, { title: '二', vals: {} }] })
    expect(res.status).toBe(201)
    const { records } = await res.json<{ records: { id: number; version: number }[] }>()
    expect(records.map((r) => r.version)).toEqual([1, 1])
    const [a, b] = records
    expect((await (await request(`/api/records/${a?.id}`)).json<{ title: string; tags: { name: string }[] }>()).title).toBe('一')
    expect((await (await request(`/api/records/${b?.id}`)).json<{ title: string }>()).title).toBe('二')
    const revs = await query(`SELECT record_id, version, action FROM record_revision WHERE record_id IN (${a?.id}, ${b?.id}) ORDER BY record_id`)
    expect(revs).toEqual([
      { record_id: a?.id, version: 1, action: 'create' },
      { record_id: b?.id, version: 1, action: 'create' },
    ])
    const [row] = await query("SELECT request_id, length(body_hash) AS h, result FROM bulk_request WHERE request_id = 'bk6-1'")
    expect(row).toEqual({ request_id: 'bk6-1', h: 64, result: JSON.stringify({ records }) })
  })
})
