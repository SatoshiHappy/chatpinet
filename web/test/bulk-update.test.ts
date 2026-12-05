// テーブル BU(まとめて直す。データモデル §2.20)。結果の優先順は列の左から(体 → リクエスト ID → 各件)
import { beforeEach, describe, expect, it } from 'vitest'
import { addField, addModule, deleteRecord, json, request, serveTestCerts } from './helpers'
import { query } from './db'

beforeEach(() => serveTestCerts())

type Item = { id: number; baseVersion: number; title: string; body?: string; vals?: object; notes?: object; tags?: string[]; refs?: object }
const full = (x: Item) => ({ body: '', vals: {}, notes: {}, tags: [], refs: {}, ...x })
const bulkUpdate = (body: unknown, as?: string) => request('/api/records/bulk-update', { ...json('POST', body), as })
const create = async (moduleId: number, title: string, vals: object = {}) => {
  const res = await request(`/api/modules/${moduleId}/records`, json('POST', { title, vals }))
  return (await res.json<{ id: number }>()).id
}
const titleOf = async (id: number) => (await (await request(`/api/records/${id}`)).json<{ title: string; version: number }>()).title
const versionOf = async (id: number) => (await (await request(`/api/records/${id}`)).json<{ version: number }>()).version
const revisionsOf = async (id: number) => (await query('SELECT version, action FROM record_revision WHERE record_id = ? ORDER BY version', id)) as { version: number; action: string }[]

describe('テーブル BU', () => {
  it('BU1 体が契約に合わない → 400 invalid_body(件数 0・51・リクエスト ID・各件の形・同じ id が 2 件)', async () => {
    const { moduleId } = await addModule('bu1')
    const id = await create(moduleId, 'a')
    const one = full({ id, baseVersion: 1, title: 'b' })
    const bodies = [
      { requestId: 'r', records: [] },
      { requestId: 'r', records: Array.from({ length: 51 }, () => one) },
      { records: [one] },
      { requestId: '', records: [one] },
      { requestId: 'x'.repeat(101), records: [one] },
      { requestId: 'r', records: [{ ...one, baseVersion: undefined }] },
      { requestId: 'r', records: [{ ...one, id: 0 }] },
      { requestId: 'r', records: [{ ...one, title: '' }] },
      { requestId: 'r', records: [{ ...one, tags: undefined }] },
      { requestId: 'r', records: [{ ...one, extra: 1 }] },
      { requestId: 'r', records: [one, { ...one, title: 'c' }] },
    ]
    for (const b of bodies) {
      const res = await bulkUpdate(b)
      expect(res.status, JSON.stringify(b).slice(0, 80)).toBe(400)
      expect((await res.json<{ error: string }>()).error).toBe('invalid_body')
    }
    expect(await titleOf(id)).toBe('a')
  })

  it('BU2 同じリクエスト ID・同じ体 → 200・前の結果(書かない)。キーの順が違っても同じ体', async () => {
    const { moduleId } = await addModule('bu2')
    const a = await create(moduleId, 'a')
    const b = await create(moduleId, 'b')
    const body = { requestId: 'bu2-1', records: [full({ id: a, baseVersion: 1, title: 'a2' }), full({ id: b, baseVersion: 1, title: 'b2', tags: ['x'] })] }
    const first = await bulkUpdate(body)
    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({ records: [{ id: a, version: 2 }, { id: b, version: 2 }] })
    const again = await bulkUpdate({ records: body.records.map((r) => Object.fromEntries(Object.entries(r).reverse())), requestId: 'bu2-1' })
    expect(again.status).toBe(200)
    expect(await again.json()).toEqual({ records: [{ id: a, version: 2 }, { id: b, version: 2 }] })
    expect(await revisionsOf(a)).toHaveLength(2)
  })

  it('BU3 同じリクエスト ID・違う体 → 409 duplicate_request(前の結果の id とタイトル)。まとめて作るの ID も同じ扱い', async () => {
    const { moduleId } = await addModule('bu3')
    const a = await create(moduleId, 'a')
    expect((await bulkUpdate({ requestId: 'bu3-1', records: [full({ id: a, baseVersion: 1, title: 'a2' })] })).status).toBe(200)
    const res = await bulkUpdate({ requestId: 'bu3-1', records: [full({ id: a, baseVersion: 2, title: 'a3' })] })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'duplicate_request', detail: { records: [{ id: a, title: 'a2' }] } })
    // まとめて作るで使った ID
    const made = await (await request(`/api/modules/${moduleId}/records/bulk`, json('POST', { requestId: 'bu3-2', records: [{ title: 'n', vals: {} }] }))).json<{ records: { id: number }[] }>()
    const dup = await bulkUpdate({ requestId: 'bu3-2', records: [full({ id: a, baseVersion: 2, title: 'a3' })] })
    expect(dup.status).toBe(409)
    expect(await dup.json()).toEqual({ error: 'duplicate_request', detail: { records: [{ id: made.records[0]?.id, title: 'n' }] } })
    expect(await titleOf(a)).toBe('a2')
  })

  it('BU4 断る件がある → 400 invalid_records(全部の件を見る・何も直さない・リクエスト ID も残さない)', async () => {
    const { moduleId, fieldIds } = await addModule('bu4', ['area'])
    const score = await addField(moduleId, { name: 'score', type: 'rating' })
    const ok1 = await create(moduleId, 'ok1')
    const old = await create(moduleId, 'old')
    const gone = await create(moduleId, 'gone')
    await deleteRecord(gone)
    const bad = await create(moduleId, 'bad')
    const ok2 = await create(moduleId, 'ok2')
    const body = {
      requestId: 'bu4-1',
      records: [
        full({ id: ok1, baseVersion: 1, title: 'ok1 直した', tags: ['bu4tag'] }),
        full({ id: old, baseVersion: 9, title: 'x' }),
        full({ id: gone, baseVersion: 2, title: 'x' }),
        full({ id: 999_999, baseVersion: 1, title: 'x' }),
        full({ id: bad, baseVersion: 1, title: 'x', vals: { 99999999: 'x' } }),
        full({ id: ok2, baseVersion: 1, title: 'x', vals: { [score]: 9, [String(fieldIds.area)]: 'a' } }),
      ],
    }
    const res = await bulkUpdate(body)
    expect(res.status).toBe(400)
    const got = await res.json<{ error: string; detail: { records: { index: number; error: string; detail?: unknown }[] } }>()
    expect(got.error).toBe('invalid_records')
    expect(got.detail.records.map((r) => [r.index, r.error])).toEqual([
      [1, 'version_conflict'],
      [2, 'not_found'],
      [3, 'not_found'],
      [4, 'unknown_field'],
      [5, 'invalid_value'],
    ])
    expect(got.detail.records[4]?.detail).toEqual({ fieldIds: [String(score)], tags: [] })
    expect(await titleOf(ok1)).toBe('ok1')
    expect(await revisionsOf(ok1)).toHaveLength(1)
    expect(await query("SELECT id FROM tag WHERE name = 'bu4tag'")).toEqual([])
    // 直して同じ ID で送り直せる(断った依頼は残さない)
    expect((await bulkUpdate({ ...body, records: [body.records[0]] })).status).toBe(200)
    expect(await titleOf(ok1)).toBe('ok1 直した')
  })

  it('BU5 全部合う → 200・送った順・各件 RW7(version + 1・履歴 update)か RW8(同じ内容は今の version のまま)・ほかのモジュールの件も・bulk_request の行', async () => {
    const { moduleId, fieldIds } = await addModule('bu5', ['area'])
    const { moduleId: other } = await addModule('bu5_other')
    const area = String(fieldIds.area)
    const a = await create(moduleId, 'a', { [area]: '上野' })
    const same = await create(moduleId, 's', { [area]: '神田' })
    const o = await create(other, 'o')
    const res = await bulkUpdate({
      requestId: 'bu5-1',
      records: [full({ id: o, baseVersion: 1, title: 'o2' }), full({ id: a, baseVersion: 1, title: 'a', vals: { [area]: '浅草' } }), full({ id: same, baseVersion: 1, title: 's', vals: { [area]: '神田' } })],
    })
    expect(res.status).toBe(200)
    const out = await res.json<{ records: { id: number; version: number }[] }>()
    expect(out).toEqual({ records: [{ id: o, version: 2 }, { id: a, version: 2 }, { id: same, version: 1 }] })
    expect(await titleOf(o)).toBe('o2')
    expect(await revisionsOf(a)).toEqual([
      { version: 1, action: 'create' },
      { version: 2, action: 'update' },
    ])
    expect(await revisionsOf(same)).toEqual([{ version: 1, action: 'create' }])
    expect(await versionOf(same)).toBe(1)
    const [row] = await query("SELECT request_id, length(body_hash) AS h, result FROM bulk_request WHERE request_id = 'bu5-1'")
    expect(row).toEqual({ request_id: 'bu5-1', h: 64, result: JSON.stringify(out) })
  })
})
