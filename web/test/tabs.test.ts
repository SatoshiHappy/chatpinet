// テーブル TB(画面下部のメニュー。データモデル §2.18・§2 の 17)と、モジュールのマーク(§2 の 16。テーブル DF の DF1・DF5)
import { beforeEach, describe, expect, it } from 'vitest'
import { MODULE_COLORS, MODULE_ICONS, TAB_MODULES_MAX } from '../shared/module-looks'
import { addModule, BOB, json, meOf, moduleDef, request, serveTestCerts, userModuleIds } from './helpers'

beforeEach(() => serveTestCerts())

const putTabs = (userId: number | string, body: unknown) => request(`/api/users/${userId}/tab-modules`, json('PUT', body))
const tabsOf = (userId: number) => userModuleIds(userId, 'tabModuleIds')
const lookOf = moduleDef

describe('テーブル TB', () => {
  it('TB0 パスの id が正の整数でない → 404', async () => {
    for (const bad of ['0', 'abc', '-1', '1.5']) {
      const res = await putTabs(bad, { moduleIds: [] })
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'not_found' })
    }
  })
  it('TB1 体が契約に合わない(id の配列でない・重なり・上限より多い)→ 400 invalid_body', async () => {
    const me = await meOf()
    for (const body of [{}, { moduleIds: 'x' }, { moduleIds: [0] }, { moduleIds: [1, 1] }, { moduleIds: Array.from({ length: TAB_MODULES_MAX + 1 }, (_, i) => i + 1) }, { moduleIds: [], extra: 1 }]) {
      const res = await putTabs(me, body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect((await res.json<{ error: string }>()).error).toBe('invalid_body')
    }
  })
  it('TB1 は TB2 より先(無いユーザーで体も合わない → 400)', async () => {
    expect((await putTabs(999_999, { moduleIds: [1, 1] })).status).toBe(400)
  })
  it('TB2 無いユーザー → 404(TB3 より先)', async () => {
    for (const moduleIds of [[], [999_999]]) {
      const res = await putTabs(999_999, { moduleIds })
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: 'not_found' })
    }
  })
  it('TB3 無いモジュールの id がある → 400 invalid_value(1 つでも無ければ全部を書かない)', async () => {
    const me = await meOf()
    const { moduleId } = await addModule('tb3')
    expect((await putTabs(me, { moduleIds: [moduleId] })).status).toBe(200)
    const res = await putTabs(me, { moduleIds: [999_999] })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_value' })
    expect((await putTabs(me, { moduleIds: [moduleId, 999_999] })).status).toBe(400)
    expect(await tabsOf(me)).toEqual([moduleId])
  })
  it('TB4 全部ある(廃止・非表示を含む)→ 200・この順の一覧で置き換える・ほかのユーザーの分も書ける・空 = 選んでいない', async () => {
    const me = await meOf()
    const bob = await meOf(BOB)
    const ids = await Promise.all(Array.from({ length: TAB_MODULES_MAX }, async (_, i) => (await addModule(`tb4_${i}`)).moduleId))
    const [a, b, c, d] = ids as [number, number, number, number]
    expect((await request(`/api/modules/${b}`, json('PATCH', { archived: true }))).status).toBe(200)
    expect((await request(`/api/users/${me}/hidden-modules`, json('PUT', { moduleIds: [c] }))).status).toBe(200)
    // 上限の数まで・並べた順のまま(id の順でなく)
    const res = await putTabs(me, { moduleIds: [d, b, c, a] })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id: me })
    expect(await tabsOf(me)).toEqual([d, b, c, a])
    // 置き換える(足すのでなく)
    expect((await putTabs(me, { moduleIds: [d, a] })).status).toBe(200)
    expect(await tabsOf(me)).toEqual([d, a])
    // alice が bob の分を書く(要求 R4)。alice の分は変わらない
    expect(await tabsOf(bob)).toEqual([])
    expect((await putTabs(bob, { moduleIds: [a] })).status).toBe(200)
    expect(await tabsOf(bob)).toEqual([a])
    expect(await tabsOf(me)).toEqual([d, a])
    // 空 = 選んでいない(画面はメニューの順の先頭 4 つを出す)
    expect((await putTabs(me, { moduleIds: [] })).status).toBe(200)
    expect(await tabsOf(me)).toEqual([])
  })
})

describe('モジュールのマーク(データモデル §2 の 16)', () => {
  it('DF5 作るときに付けられ・直すで替えられ・null で選んでいない に戻せる・省けば変えない', async () => {
    const res = await request('/api/modules', json('POST', { name: 'look_a', label: 'マーク', icon: 'flame', color: 'orange' }))
    expect(res.status).toBe(201)
    const { id } = await res.json<{ id: number }>()
    expect(await lookOf(id)).toMatchObject({ icon: 'flame', color: 'orange' })
    expect((await request(`/api/modules/${id}`, json('PATCH', { color: 'teal' }))).status).toBe(200)
    expect(await lookOf(id)).toMatchObject({ icon: 'flame', color: 'teal' })
    expect((await request(`/api/modules/${id}`, json('PATCH', { icon: null, label: 'マーク2' }))).status).toBe(200)
    expect(await lookOf(id)).toMatchObject({ icon: null, color: 'teal' })
    // 付けずに作れば null
    const { moduleId } = await addModule('look_none')
    expect(await lookOf(moduleId)).toMatchObject({ icon: null, color: null })
    // 一式のキーは全部書ける
    const statuses = await Promise.all([...MODULE_ICONS.map((icon) => ({ icon })), ...MODULE_COLORS.map((color) => ({ color }))].map(async (b) => (await request(`/api/modules/${id}`, json('PATCH', b))).status))
    expect(new Set(statuses)).toEqual(new Set([200]))
  })
  it('DF1 一式に無いキー・空の文字 → 400 invalid_body(書かない)', async () => {
    const { moduleId } = await addModule('look_bad')
    for (const body of [{ icon: 'nope' }, { color: '#ff0000' }, { icon: '' }, { color: 1 }]) {
      const res = await request(`/api/modules/${moduleId}`, json('PATCH', body))
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect((await res.json<{ error: string }>()).error).toBe('invalid_body')
    }
    expect((await request('/api/modules', json('POST', { name: 'look_bad2', label: 'x', icon: 'nope' }))).status).toBe(400)
    expect(await lookOf(moduleId)).toMatchObject({ icon: null, color: null })
  })
})
