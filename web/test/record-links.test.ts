// データモデルのテーブル RD(GET /api/records/:recordId のつながり)。関連の箱の短い説明に、つながったレコードの一覧の列の値を返す
import { beforeEach, describe, expect, it } from 'vitest'
import { addField, addModule, deleteRecord, json, request, serveTestCerts } from './helpers'

beforeEach(() => serveTestCerts())

type Link = {
  fieldId: number
  recordId: number
  moduleId: number
  title: string
  deleted?: boolean
  vals: Record<string, unknown>
}
type Detail = { refs: Link[]; referencedBy: Link[] }

const create = async (moduleId: number, body: object) => {
  const res = await request(`/api/modules/${moduleId}/records`, json('POST', { vals: {}, ...body }))
  if (res.status !== 201) throw new Error(`create: ${res.status} ${await res.text()}`)
  return (await res.json<{ id: number }>()).id
}
const detail = async (id: number) => (await request(`/api/records/${id}`)).json<Detail>()
const listOrder = async (fieldId: number, n: number) => expect((await request(`/api/fields/${fieldId}`, json('PATCH', { listOrder: n }))).status).toBe(200)

/** 指す側のモジュール(関連のフィールド)と、指される側のモジュール(一覧の列 2 つ・列でないもの 1 つ・廃止した列 1 つ・関連の列 1 つ) */
async function setup(name: string) {
  const target = await addModule(`${name}_t`, ['area', 'memo', 'hidden', 'gone'])
  const { moduleId } = await addModule(`${name}_s`)
  const link = await addField(moduleId, {
    name: 'to',
    type: 'relation',
    config: { targetModuleId: target.moduleId, multiple: true },
  })
  const back = await addField(target.moduleId, {
    name: 'back',
    type: 'relation',
    config: { targetModuleId: moduleId, multiple: true },
  })
  await listOrder(target.fieldIds.area!, 1)
  await listOrder(target.fieldIds.memo!, 2)
  await listOrder(target.fieldIds.gone!, 3)
  await listOrder(back, 4)
  expect((await request(`/api/fields/${target.fieldIds.gone}`, json('PATCH', { archived: true }))).status).toBe(200)
  const f = target.fieldIds
  const vals = {
    [String(f.area)]: '静岡',
    [String(f.memo)]: '16℃',
    [String(f.hidden)]: '出さない',
    [String(f.gone)]: '廃止した列',
  }
  return {
    target,
    moduleId,
    link,
    back,
    vals,
    columns: { [String(f.area)]: '静岡', [String(f.memo)]: '16℃' },
  }
}

describe('テーブル RD レコードのつながりを読む', () => {
  it('RD1 RD5 指す先(refs)が有効: moduleId・題・deleted = false と、一覧の列(有効・関連でない)の値だけ', async () => {
    const s = await setup('rd1')
    const to = await create(s.target.moduleId, {
      title: '指す先',
      vals: s.vals,
    })
    const from = await create(s.moduleId, {
      title: '指す側',
      refs: { [String(s.link)]: [to] },
    })
    expect((await detail(from)).refs).toEqual([
      {
        fieldId: s.link,
        recordId: to,
        moduleId: s.target.moduleId,
        title: '指す先',
        deleted: false,
        vals: s.columns,
      },
    ])
  })
  it('RD5 行の形のあるモジュールは、行の形のフィールド(廃止を除く)の値だけ。一覧の列は効かない(データモデル §2.24)', async () => {
    const s = await setup('rd5l')
    const f = s.target.fieldIds
    const layout = { lines: [[{ field: f.hidden }, { field: f.gone }]] }
    expect((await request(`/api/modules/${s.target.moduleId}`, json('PATCH', { rowLayout: layout }))).status).toBe(200)
    const to = await create(s.target.moduleId, { title: '指す先', vals: s.vals })
    const from = await create(s.moduleId, { title: '指す側', refs: { [String(s.link)]: [to] } })
    expect((await detail(from)).refs[0]?.vals).toEqual({ [String(f.hidden)]: '出さない' })
  })
  it('RD2 指す先(refs)が消された: 同じ形で deleted = true・vals は空', async () => {
    const s = await setup('rd2')
    const to = await create(s.target.moduleId, {
      title: '消す先',
      vals: s.vals,
    })
    const from = await create(s.moduleId, {
      title: '指す側',
      refs: { [String(s.link)]: [to] },
    })
    await deleteRecord(to)
    expect((await detail(from)).refs).toEqual([
      {
        fieldId: s.link,
        recordId: to,
        moduleId: s.target.moduleId,
        title: '消す先',
        deleted: true,
        vals: {},
      },
    ])
  })
  it('RD3 RD5 指す側(referencedBy)が有効: moduleId・題と、そのモジュールの一覧の列の値だけ(列の無いモジュールは空)', async () => {
    const s = await setup('rd3')
    const to = await create(s.target.moduleId, {
      title: '指される',
      vals: s.vals,
    })
    const from = await create(s.moduleId, {
      title: '指す側',
      refs: { [String(s.link)]: [to] },
    })
    expect((await detail(to)).referencedBy).toEqual([
      {
        fieldId: s.link,
        recordId: from,
        moduleId: s.moduleId,
        title: '指す側',
        vals: {},
      },
    ])
    // 指される側も指し返す: 一覧の列の関連(back)は vals に入らない
    const again = await create(s.target.moduleId, {
      title: '指し返す',
      vals: s.vals,
      refs: { [String(s.back)]: [from] },
    })
    expect((await detail(from)).referencedBy).toEqual([
      {
        fieldId: s.back,
        recordId: again,
        moduleId: s.target.moduleId,
        title: '指し返す',
        vals: s.columns,
      },
    ])
  })
  it('RD4 指す側(referencedBy)が消された: 返さない', async () => {
    const s = await setup('rd4')
    const to = await create(s.target.moduleId, {
      title: '指される',
      vals: s.vals,
    })
    const from = await create(s.moduleId, {
      title: '消す側',
      refs: { [String(s.link)]: [to] },
    })
    await deleteRecord(from)
    expect((await detail(to)).referencedBy).toEqual([])
  })
  it('RD5 つながったモジュールが廃止でも返す(画面が VS2 で添える)', async () => {
    const s = await setup('rd5')
    const to = await create(s.target.moduleId, {
      title: '廃止の先',
      vals: s.vals,
    })
    const from = await create(s.moduleId, {
      title: '指す側',
      refs: { [String(s.link)]: [to] },
    })
    expect((await request(`/api/modules/${s.target.moduleId}`, json('PATCH', { archived: true }))).status).toBe(200)
    expect((await detail(from)).refs.map((r) => [r.recordId, r.vals])).toEqual([[to, s.columns]])
  })
})
