// モジュールとフィールドを足す(データモデル §2 の 5)
import { beforeEach, describe, expect, it } from 'vitest'
import { addModule, json, request, serveTestCerts } from './helpers'

beforeEach(() => serveTestCerts())

describe('モジュールとフィールド', () => {
  it('足すと一覧に出る(フィールドは足した順)', async () => {
    const { moduleId, fieldIds } = await addModule('sauna', ['area', 'price'])
    const { modules } = await (await request('/api/modules')).json<{ modules: { id: number; name: string; fields: { id: number; name: string; type: string }[] }[] }>()
    const m = modules.find((x) => x.id === moduleId)
    expect(m?.fields.map((f) => [f.id, f.name, f.type])).toEqual([
      [fieldIds.area, 'area', 'text'],
      [fieldIds.price, 'price', 'text'],
    ])
  })
  it('作るときに分類(category)を入れられる(省けば空)', async () => {
    const withCategory = await (await request('/api/modules', json('POST', { name: 'cat_given', label: 'x', category: '娯楽' }))).json<{ id: number }>()
    const { moduleId } = await addModule('cat_omitted')
    const { modules } = await (await request('/api/modules')).json<{ modules: { id: number; category: string }[] }>()
    expect(modules.find((m) => m.id === withCategory.id)?.category).toBe('娯楽')
    expect(modules.find((m) => m.id === moduleId)?.category).toBe('')
  })
  it('同じ名前のモジュールは 409', async () => {
    await addModule('dup')
    const res = await request('/api/modules', json('POST', { name: 'dup', label: 'x' }))
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'duplicate_name' })
  })
  it('同じモジュールに同じ名前のフィールドは 409、別のモジュールなら通る', async () => {
    const a = await addModule('dupf', ['x'])
    const b = await addModule('dupf2')
    expect((await request(`/api/modules/${a.moduleId}/fields`, json('POST', { name: 'x', label: 'x', type: 'text' }))).status).toBe(409)
    expect((await request(`/api/modules/${b.moduleId}/fields`, json('POST', { name: 'x', label: 'x', type: 'text' }))).status).toBe(201)
  })
  it('名前の形(^[a-z][a-z0-9_]*$)に合わなければ 400', async () => {
    for (const name of ['Sauna', '1a', 'a-b', '']) expect((await request('/api/modules', json('POST', { name, label: 'x' }))).status).toBe(400)
  })
  it('共通項目の名前はフィールドに使えない(400。DB の CHECK は最後の守り)', async () => {
    const { moduleId } = await addModule('reserved')
    const res = await request(`/api/modules/${moduleId}/fields`, json('POST', { name: 'title', label: 'x', type: 'text' }))
    expect(res.status).toBe(400)
  })
  it('知らない型は 400', async () => {
    const { moduleId } = await addModule('badtype')
    expect((await request(`/api/modules/${moduleId}/fields`, json('POST', { name: 'x', label: 'x', type: 'number' }))).status).toBe(400)
  })
  it('無いモジュールにフィールドを足すと 404', async () => {
    expect((await request('/api/modules/999999/fields', json('POST', { name: 'x', label: 'x', type: 'text' }))).status).toBe(404)
  })
})
