// 消したレコードを探す(GET /api/deleted-records。データモデル §2.14)
import { beforeEach, describe, expect, it } from 'vitest'
import { addModule, deleteRecord, json, request, serveTestCerts } from './helpers'

beforeEach(() => serveTestCerts())

async function make(moduleId: number, title: string) {
  const res = await request(`/api/modules/${moduleId}/records`, json('POST', { title, vals: {} }))
  return (await res.json<{ id: number }>()).id
}
type List = { total: number; records: { id: number; moduleId: number; title: string; deletedAt: string }[] }
const list = async (qs: string) => (await request(`/api/deleted-records?${qs}`)).json<List>()

describe('消したレコードを探す', () => {
  it('消したものだけを、モジュールで絞り、消した新しい順で返す(廃止したモジュールも)', async () => {
    const { moduleId } = await addModule('del_a')
    const { moduleId: other } = await addModule('del_b')
    const alive = await make(moduleId, '残る')
    const first = await make(moduleId, '先に消す')
    const second = await make(moduleId, '後に消す')
    const elsewhere = await make(other, 'ほか')
    for (const id of [first, second, elsewhere]) await deleteRecord(id)
    expect((await request(`/api/modules/${moduleId}`, json('PATCH', { archived: true }))).status).toBe(200)

    const got = await list(`moduleId=${moduleId}`)
    expect(got).toMatchObject({ total: 2, records: [{ id: second, moduleId, title: '後に消す' }, { id: first }] })
    expect(got.records.map((r) => r.id)).not.toContain(alive)
    const all = await list('')
    expect(all.records.map((r) => r.id)).toEqual(expect.arrayContaining([first, second, elsewhere]))
  })

  it('q = タイトルに語の全部が当たる(正規化する・3 文字未満の語も)', async () => {
    const { moduleId } = await addModule('del_q')
    const hit = await make(moduleId, 'サウナ 東京 赤坂')
    const miss = await make(moduleId, 'サウナ 大阪')
    for (const id of [hit, miss]) await deleteRecord(id)
    const got = await list(`moduleId=${moduleId}&q=${encodeURIComponent('さうな　赤坂')}`)
    expect(got).toMatchObject({ total: 1, records: [{ id: hit }] })
    expect((await list(`moduleId=${moduleId}&q=${encodeURIComponent('ｻｳﾅ')}`)).total).toBe(2)
  })

  it('limit・offset で続きを読む(total は全部の数)', async () => {
    const { moduleId } = await addModule('del_page')
    const ids: number[] = []
    for (const t of ['一', '二', '三']) ids.push(await make(moduleId, t))
    for (const id of ids) await deleteRecord(id)
    const page = await list(`moduleId=${moduleId}&limit=2&offset=1`)
    expect(page.total).toBe(3)
    expect(page.records.map((r) => r.id)).toEqual([ids[1], ids[0]])
  })

  it('問い合わせの形が合わなければ 400 invalid_query(limit 0・51・空白だけの q)', async () => {
    for (const qs of ['limit=0', 'limit=51', 'q=%20', 'moduleId=abc', 'other=1']) {
      const res = await request(`/api/deleted-records?${qs}`)
      expect(res.status).toBe(400)
      expect((await res.json<{ error: string }>()).error).toBe('invalid_query')
    }
  })
})
