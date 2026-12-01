// テーブル SS(保存条件を書く。データモデル §2.12)
import { beforeEach, describe, expect, it } from 'vitest'
import { addField, addModule, json, request, serveTestCerts } from './helpers'

beforeEach(() => serveTestCerts())

type Saved = {
  id: number
  name: string
  moduleId: number | null
  condition: unknown
  sortField: string | null
  sortDirection: string
  showOnHome: boolean
  homeCount: number
  sortOrder: number
}
const and = (...children: unknown[]) => ({ op: 'and', children })
const create = (body: object, as?: string) => request('/api/saved-searches', { ...json('POST', body), ...(as ? { as } : {}) })
const patch = (id: number | string, body: object, as?: string) => request(`/api/saved-searches/${id}`, { ...json('PATCH', body), ...(as ? { as } : {}) })
const del = (id: number | string, as?: string) => request(`/api/saved-searches/${id}`, { method: 'DELETE', ...(as ? { as } : {}) })
const list = async (as?: string) => (await (await request('/api/saved-searches', as ? { as } : {})).json<{ savedSearches: Saved[] }>()).savedSearches
const errorOf = async (res: Response) => (await res.json<{ error: string }>()).error

async function created(body: object, as?: string): Promise<number> {
  const res = await create(body, as)
  expect(res.status, await res.clone().text()).toBe(201)
  return (await res.json<{ id: number }>()).id
}

describe('テーブル SS', () => {
  it('SS0 パスの id が正の整数でない → 404', async () => {
    for (const id of ['abc', '0', '01', '-1']) {
      expect((await patch(id, { name: 'x' })).status, id).toBe(404)
      expect((await del(id)).status, id).toBe(404)
    }
  })

  it('SS1 体が契約に合わない → 400 invalid_body(対象が無くても形を先に見る)', async () => {
    for (const body of [
      {},
      { name: '', condition: and() },
      { name: '  ', condition: and() },
      { name: 'x'.repeat(101), condition: and() },
      { name: 'a', condition: { op: 'or', children: [] } },
      { name: 'a', condition: and(), homeCount: 0 },
      { name: 'a', condition: and(), homeCount: 51 },
      { name: 'a', condition: and(), sortField: 'body' },
      { name: 'a', condition: and(), x: 1 },
    ]) {
      const res = await create(body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect(await errorOf(res)).toBe('invalid_body')
    }
    const res = await patch(999_999, { homeCount: 51 })
    expect(res.status).toBe(400)
    expect(await errorOf(res)).toBe('invalid_body')
  })

  it('SS2 無い・ほかのユーザーのもの → 404(直さない・消さない)', async () => {
    const id = await created({ name: 'ss2', condition: and() }, 'bob@example.com')
    for (const res of [await patch(999_999, { name: 'x' }), await del(999_999), await patch(id, { name: 'x' }), await del(id)]) {
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'not_found' })
    }
    expect((await list('bob@example.com')).find((s) => s.id === id)?.name).toBe('ss2')
    // 一覧は自分のものだけ
    expect((await list()).some((s) => s.id === id)).toBe(false)
  })

  it('SS3 名前が自分の保存条件と重なる → 409 duplicate_name(ほかのユーザーとは重なってよい)', async () => {
    await created({ name: 'ss3', condition: and() })
    const res = await create({ name: ' ss3 ', condition: and() })
    expect(res.status).toBe(409)
    expect(await errorOf(res)).toBe('duplicate_name')
    await created({ name: 'ss3', condition: and() }, 'bob@example.com')
    const other = await created({ name: 'ss3_b', condition: and() })
    expect(await errorOf(await patch(other, { name: 'ss3' }))).toBe('duplicate_name')
    // 自分自身の名前のままは重ならない
    expect((await patch(other, { name: 'ss3_b', homeCount: 3 })).status).toBe(200)
  })

  it('SS4 無いモジュール → 400 invalid_value', async () => {
    const res = await create({ name: 'ss4', moduleId: 999_999, condition: and() })
    expect(res.status).toBe(400)
    expect(await errorOf(res)).toBe('invalid_value')
    const id = await created({ name: 'ss4_ok', condition: and() })
    expect(await errorOf(await patch(id, { moduleId: 999_999 }))).toBe('invalid_value')
  })

  it('SS5 条件と並びが CD で断る → 400 invalid_condition(直すは直した後の全体を見る)', async () => {
    const { moduleId, fieldIds } = await addModule('ss5', ['memo'])
    const tri = await addField(moduleId, { name: 'tri', type: 'tristate' })
    const memoLeaf = and({ op: 'contains', field: fieldIds.memo, value: 'x' })
    // 横断にフィールドの id
    const res = await create({ name: 'ss5_a', condition: memoLeaf })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_condition', detail: { issues: [{ path: 'condition.children.0.field', reason: 'unknown_field' }] } })
    // 並べられない対象
    expect(await errorOf(await create({ name: 'ss5_b', moduleId, condition: and(), sortField: String(tri) }))).toBe('invalid_condition')
    // モジュールを替えると今の条件が合わなくなる
    const id = await created({ name: 'ss5_c', moduleId, condition: memoLeaf })
    const moved = await patch(id, { moduleId: null })
    expect(moved.status).toBe(400)
    expect(await errorOf(moved)).toBe('invalid_condition')
    expect((await list()).find((s) => s.id === id)?.moduleId).toBe(moduleId)
  })

  it('SS6 作る 201・直す 200(既定の値・省いたキーは変えない・廃止したモジュールも)', async () => {
    const { moduleId, fieldIds } = await addModule('ss6', ['memo'])
    const condition = and({ op: 'eq', field: fieldIds.memo, value: 'x' }, { op: 'or', children: [{ op: 'text', value: '露天' }] })
    const a = await created({ name: ' ss6 ', moduleId, condition })
    const b = await created({ name: 'ss6_b', condition: and(), sortField: 'title', sortDirection: 'asc', showOnHome: true, homeCount: 10, sortOrder: -1 })
    const mine = await list()
    const sa = mine.find((s) => s.id === a)
    expect(sa).toEqual({ id: a, name: 'ss6', moduleId, condition, sortField: 'updated_at', sortDirection: 'desc', showOnHome: false, homeCount: 5, sortOrder: expect.any(Number) })
    // 並びは sort_order の順(省くと末尾)
    expect(mine.map((s) => s.id).indexOf(b)).toBeLessThan(mine.map((s) => s.id).indexOf(a))
    expect(mine.at(-1)?.id).toBe(a)

    const res = await patch(a, { name: 'ss6_a', showOnHome: true })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id: a })
    expect((await list()).find((s) => s.id === a)).toEqual({ ...sa, name: 'ss6_a', showOnHome: true })
    // 並びの対象のフィールドと横断への付け替え
    expect((await patch(a, { sortField: String(fieldIds.memo), sortDirection: 'asc' })).status).toBe(200)
    expect((await patch(a, { moduleId: null, condition: and(), sortField: 'title' })).status).toBe(200)
    expect((await list()).find((s) => s.id === a)).toMatchObject({ moduleId: null, condition: and(), sortField: 'title', sortDirection: 'asc' })
    // homeCount の両端(1・50)
    await created({ name: 'ss6_home1', condition: and(), homeCount: 1 })
    expect((await patch(b, { homeCount: 50 })).status).toBe(200)
    expect((await list()).find((s) => s.id === b)?.homeCount).toBe(50)
    // 廃止したモジュールの保存条件も作れる
    expect((await request(`/api/modules/${moduleId}`, json('PATCH', { archived: true }))).status).toBe(200)
    await created({ name: 'ss6_archived', moduleId, condition })
  })

  it('SS7 消す → 200・行を消す', async () => {
    const id = await created({ name: 'ss7', condition: and() })
    const res = await del(id)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id })
    expect((await list()).some((s) => s.id === id)).toBe(false)
    expect((await del(id)).status).toBe(404)
    // 同じ名前でまた作れる
    await created({ name: 'ss7', condition: and() })
  })
})
