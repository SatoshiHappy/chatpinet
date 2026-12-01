// テーブル DF(定義を書く。データモデル §2.6)。作るのうちモジュールとフィールドは modules.test.ts・values.test.ts。準備は全部 API で行う
import { beforeEach, describe, expect, it } from 'vitest'
import { must } from '../shared/must'
import { query } from './db'
import { addField, addModule, json, request, serveTestCerts } from './helpers'

beforeEach(() => serveTestCerts())

type Def = {
  id: number
  name: string
  label: string
  description: string
  category: string
  sortOrder: number
  archived: boolean
  blocks: { id: number; name: string; sortOrder: number }[]
  fields: { id: number; name: string; label: string; description: string; blockId: number | null; sortOrder: number; listOrder: number | null; archived: boolean; options: { id: number; label: string; sortOrder: number; archived: boolean }[] }[]
}
const modules = async () => (await (await request('/api/modules')).json<{ modules: Def[] }>()).modules
const def = async (moduleId: number) => must((await modules()).find((m) => m.id === moduleId), 'モジュールがある')
const patch = (path: string, body: unknown) => request(path, json('PATCH', body))
const post = (path: string, body: unknown) => request(path, json('POST', body))
const errorOf = async (res: Response) => ({ status: res.status, error: (await res.json<{ error: string }>()).error })

/** enum のフィールドと選択肢 a・b を足す */
async function enumField(moduleId: number, name = 'color') {
  const fieldId = await addField(moduleId, { name, type: 'enum', config: { multiple: false }, options: ['a', 'b'] })
  const options = must((await def(moduleId)).fields.find((f) => f.id === fieldId), 'フィールドがある').options
  return { fieldId, a: must(options[0], 'a').id, b: must(options[1], 'b').id }
}

/** 6 本の API を、パスの id を変えて呼ぶ(体は合う形) */
const writes = (id: string) => [
  () => patch(`/api/modules/${id}`, { label: 'x' }),
  () => post(`/api/modules/${id}/blocks`, { name: 'x' }),
  () => patch(`/api/blocks/${id}`, { name: 'x' }),
  () => patch(`/api/fields/${id}`, { label: 'x' }),
  () => post(`/api/fields/${id}/options`, { label: 'x' }),
  () => patch(`/api/options/${id}`, { label: 'x' }),
]

describe('テーブル DF', () => {
  it('DF0 パスの id が正の整数でない → 404(直す・ブロックと選択肢を足す)', async () => {
    for (const id of ['abc', '0', '01', '-1', '1.5', '12345678901234567'])
      for (const call of writes(id)) expect(await errorOf(await call())).toEqual({ status: 404, error: 'not_found' })
  })

  it('DF1 ボディが契約に合わない(型と config を直す要求を含む)→ 400 invalid_body。対象が無くても体を先に見る', async () => {
    const { moduleId, fieldIds } = await addModule('df1', ['memo'])
    const memo = must(fieldIds.memo, '足した')
    const { a } = await enumField(moduleId)
    const bad: [string, string, unknown][] = [
      ['PATCH', `/api/modules/${moduleId}`, { name: 'Bad' }],
      ['PATCH', `/api/modules/${moduleId}`, { label: '  ' }],
      ['PATCH', `/api/modules/${moduleId}`, { archived: 'yes' }],
      ['PATCH', `/api/modules/${moduleId}`, { unknown: 1 }],
      ['POST', `/api/modules/${moduleId}/blocks`, {}],
      ['PATCH', `/api/fields/${memo}`, { type: 'integer' }],
      ['PATCH', `/api/fields/${memo}`, { config: { multiple: true } }],
      ['PATCH', `/api/fields/${memo}`, { name: 'title' }],
      ['PATCH', `/api/fields/${memo}`, { listOrder: 1.5 }],
      ['PATCH', `/api/options/${a}`, { label: '' }],
      ['POST', `/api/fields/${memo}/options`, { label: 'x', sortOrder: 1 }],
      ['PATCH', '/api/blocks/999999', { name: '' }],
      ['PATCH', '/api/fields/999999', { type: 'text' }],
    ]
    for (const [method, path, body] of bad) expect(await errorOf(await request(path, json(method, body))), `${method} ${path} ${JSON.stringify(body)}`).toEqual({ status: 400, error: 'invalid_body' })
    expect((await request(`/api/modules/${moduleId}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{' })).status).toBe(400)
  })

  it('DF2 対象が無い → 404', async () => {
    for (const call of writes('999999')) expect(await errorOf(await call())).toEqual({ status: 404, error: 'not_found' })
  })

  it('DF3 名前・ラベルが同じ親の中で重なる(廃止したものを含む)→ 409 duplicate_name', async () => {
    const one = await addModule('df3_one', ['x', 'y'])
    await addModule('df3_two')
    const archived = await addModule('df3_old')
    expect((await patch(`/api/modules/${archived.moduleId}`, { archived: true })).status).toBe(200)
    const x = must(one.fieldIds.x, '足した')
    const y = must(one.fieldIds.y, '足した')
    // モジュールの名前は全体で(廃止したものを含む)
    expect(await errorOf(await patch(`/api/modules/${one.moduleId}`, { name: 'df3_two' }))).toEqual({ status: 409, error: 'duplicate_name' })
    expect(await errorOf(await patch(`/api/modules/${one.moduleId}`, { name: 'df3_old' }))).toEqual({ status: 409, error: 'duplicate_name' })
    // フィールドの名前はモジュールの中で(廃止したものを含む)
    expect((await patch(`/api/fields/${y}`, { archived: true })).status).toBe(200)
    expect(await errorOf(await patch(`/api/fields/${x}`, { name: 'y' }))).toEqual({ status: 409, error: 'duplicate_name' })
    // ブロックの名前はモジュールの中で
    const b1 = (await (await post(`/api/modules/${one.moduleId}/blocks`, { name: '基本' })).json<{ id: number }>()).id
    const b2 = (await (await post(`/api/modules/${one.moduleId}/blocks`, { name: '詳細' })).json<{ id: number }>()).id
    expect(await errorOf(await post(`/api/modules/${one.moduleId}/blocks`, { name: '基本' }))).toEqual({ status: 409, error: 'duplicate_name' })
    expect(await errorOf(await patch(`/api/blocks/${b2}`, { name: '基本' }))).toEqual({ status: 409, error: 'duplicate_name' })
    // 選択肢のラベルはフィールドの中で(廃止したものを含む。足す・直すの両方)
    const { fieldId, a, b } = await enumField(one.moduleId)
    expect((await patch(`/api/options/${b}`, { archived: true })).status).toBe(200)
    expect(await errorOf(await post(`/api/fields/${fieldId}/options`, { label: 'b' }))).toEqual({ status: 409, error: 'duplicate_name' })
    expect(await errorOf(await patch(`/api/options/${a}`, { label: 'b' }))).toEqual({ status: 409, error: 'duplicate_name' })
    // 名前が先(DF3 は DF4 より先): 重なる名前とほかのモジュールのブロックを一緒に送る
    const other = await addModule('df3_three')
    const otherBlock = (await (await post(`/api/modules/${other.moduleId}/blocks`, { name: 'b' })).json<{ id: number }>()).id
    expect(await errorOf(await patch(`/api/fields/${x}`, { name: 'y', blockId: otherBlock }))).toEqual({ status: 409, error: 'duplicate_name' })
    // 自分と同じ名前のままは重なりでない
    expect((await patch(`/api/modules/${one.moduleId}`, { name: 'df3_one' })).status).toBe(200)
    expect((await patch(`/api/blocks/${b1}`, { name: '基本' })).status).toBe(200)
    expect((await patch(`/api/fields/${x}`, { name: 'x' })).status).toBe(200)
    expect((await patch(`/api/options/${a}`, { label: 'a' })).status).toBe(200)
    // 別の親なら同じ名前を通す
    expect((await post(`/api/modules/${other.moduleId}/blocks`, { name: '基本' })).status).toBe(201)
  })

  it('DF4 指す先が無い・ほかのモジュールのブロック・enum でないフィールドに選択肢 → 400 invalid_value', async () => {
    const one = await addModule('df4_one', ['memo'])
    const other = await addModule('df4_two')
    const memo = must(one.fieldIds.memo, '足した')
    const otherBlock = (await (await post(`/api/modules/${other.moduleId}/blocks`, { name: 'b' })).json<{ id: number }>()).id
    expect(await errorOf(await patch(`/api/fields/${memo}`, { blockId: otherBlock }))).toEqual({ status: 400, error: 'invalid_value' })
    expect(await errorOf(await patch(`/api/fields/${memo}`, { blockId: 999999 }))).toEqual({ status: 400, error: 'invalid_value' })
    expect(await errorOf(await post(`/api/fields/${memo}/options`, { label: 'x' }))).toEqual({ status: 400, error: 'invalid_value' })
    // 断ったら何も変えない
    expect(must((await def(one.moduleId)).fields[0], 'memo')).toMatchObject({ blockId: null, options: [] })
  })

  it('DF5 作る → 201・直す → 200(名前の変更・廃止と、廃止をやめる・並び・ブロック・一覧の列)', async () => {
    const { moduleId, fieldIds } = await addModule('df5', ['memo', 'note'])
    const memo = must(fieldIds.memo, '足した')
    const note = must(fieldIds.note, '足した')
    const { fieldId: color, a, b } = await enumField(moduleId)
    const created = await post(`/api/modules/${moduleId}/records`, { title: 't', vals: { [memo]: '残る', [color]: b } })
    const recordId = (await created.json<{ id: number }>()).id

    // モジュールを直す(名前・ラベル・説明・分類・並び)
    expect((await patch(`/api/modules/${moduleId}`, { name: 'df5_renamed', label: 'ラベル', description: '説明', category: '分類', sortOrder: -5 })).status).toBe(200)
    const m = await def(moduleId)
    expect(m).toMatchObject({ name: 'df5_renamed', label: 'ラベル', description: '説明', category: '分類', sortOrder: -5, archived: false })
    expect((await modules())[0]?.id).toBe(moduleId) // 並びがいちばん前

    // ブロックを足す・直す・並べる。フィールドをブロックに置き、外へ戻す
    const blockRes = await post(`/api/modules/${moduleId}/blocks`, { name: '基本' })
    expect(blockRes.status).toBe(201)
    const block1 = (await blockRes.json<{ id: number }>()).id
    const block2 = (await (await post(`/api/modules/${moduleId}/blocks`, { name: '詳細' })).json<{ id: number }>()).id
    expect((await patch(`/api/blocks/${block1}`, { name: '概要', sortOrder: 10 })).status).toBe(200)
    expect((await def(moduleId)).blocks.map((x) => [x.id, x.name])).toEqual([
      [block2, '詳細'],
      [block1, '概要'],
    ])
    expect((await patch(`/api/fields/${memo}`, { blockId: block1 })).status).toBe(200)
    expect((await def(moduleId)).fields.find((f) => f.id === memo)?.blockId).toBe(block1)
    expect((await patch(`/api/fields/${memo}`, { blockId: null })).status).toBe(200)
    expect((await def(moduleId)).fields.find((f) => f.id === memo)?.blockId).toBe(null)

    // フィールドを直す(名前・ラベル・説明・並び・一覧の列)。省いたキーは変えない
    expect((await patch(`/api/fields/${memo}`, { name: 'memo2', label: 'メモ', description: '何でも', sortOrder: 100, listOrder: 1 })).status).toBe(200)
    expect((await patch(`/api/fields/${memo}`, {})).status).toBe(200)
    const f = must((await def(moduleId)).fields.at(-1), '並びの最後')
    expect(f).toMatchObject({ id: memo, name: 'memo2', label: 'メモ', description: '何でも', sortOrder: 100, listOrder: 1, archived: false })
    expect((await patch(`/api/fields/${memo}`, { listOrder: null })).status).toBe(200)
    expect((await def(moduleId)).fields.find((x) => x.id === memo)?.listOrder).toBe(null)

    // 廃止と、廃止をやめる: 値とレコードはそのまま。廃止を重ねても時刻を変えない
    expect((await patch(`/api/fields/${note}`, { archived: true })).status).toBe(200)
    const [first] = await query('SELECT archived_at FROM field WHERE id = ?', note)
    expect((await patch(`/api/fields/${note}`, { archived: true })).status).toBe(200)
    expect(await query('SELECT archived_at FROM field WHERE id = ?', note)).toEqual([first])
    expect((await patch(`/api/fields/${memo}`, { archived: true })).status).toBe(200)
    expect((await def(moduleId)).fields.find((x) => x.id === memo)?.archived).toBe(true)
    expect((await patch(`/api/fields/${memo}`, { archived: false })).status).toBe(200)
    expect((await def(moduleId)).fields.find((x) => x.id === memo)?.archived).toBe(false)
    expect((await patch(`/api/modules/${moduleId}`, { archived: true })).status).toBe(200)
    expect((await def(moduleId)).archived).toBe(true)
    expect((await patch(`/api/modules/${moduleId}`, { archived: false })).status).toBe(200)
    expect((await def(moduleId)).archived).toBe(false)

    // 選択肢を足す・直す・廃止と、廃止をやめる・並べる
    const added = await post(`/api/fields/${color}/options`, { label: 'c' })
    expect(added.status).toBe(201)
    const c = (await added.json<{ id: number }>()).id
    expect((await patch(`/api/options/${a}`, { label: 'あ', sortOrder: 50 })).status).toBe(200)
    expect((await patch(`/api/options/${b}`, { archived: true })).status).toBe(200)
    expect(must((await def(moduleId)).fields.find((x) => x.id === color), 'color').options.map((o) => [o.id, o.label, o.archived])).toEqual([
      [b, 'b', true],
      [c, 'c', false],
      [a, 'あ', false],
    ])
    expect((await patch(`/api/options/${b}`, { archived: false })).status).toBe(200)
    expect(must((await def(moduleId)).fields.find((x) => x.id === color), 'color').options.find((o) => o.id === b)?.archived).toBe(false)

    // 名前の変更・廃止と、廃止をやめるの後も、レコードの値は id のまま残る
    const rec = await (await request(`/api/records/${recordId}`)).json<{ vals: Record<string, unknown> }>()
    expect(rec.vals).toEqual({ [memo]: '残る', [color]: b })
  })
})
