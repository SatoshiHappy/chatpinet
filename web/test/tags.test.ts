// テーブル TG(タグを直す = 改名・統合・削除。データモデル §2.21)。結果の優先順は列の左から(パスの id → 体 → タグ)
import { beforeEach, describe, expect, it } from 'vitest'
import { query } from './db'
import { addModule, deleteRecord, json, request, serveTestCerts } from './helpers'

beforeEach(() => serveTestCerts())

type Tag = { id: number; name: string }
const create = async (moduleId: number, title: string, tags: string[]) => {
  const res = await request(`/api/modules/${moduleId}/records`, json('POST', { title, vals: {}, tags }))
  return (await res.json<{ id: number }>()).id
}
const detail = async (id: number) => (await request(`/api/records/${id}`)).json<{ tags: Tag[]; version: number; updatedAt: string }>()
const tagsOf = async (id: number) => (await detail(id)).tags.map((t) => t.name)
const tagId = async (recordId: number, name: string) => (await detail(recordId)).tags.find((t) => t.name === name)?.id as number
/** 条件の選び欄に出るタグ(used = 消していないレコードに付いている) */
const allTags = async () => (await (await request('/api/tags')).json<{ tags: (Tag & { used: boolean })[] }>()).tags.filter((t) => t.used)
const revisions = async (id: number) =>
  (await (await request(`/api/records/${id}/revisions`)).json<{ revisions: { version: number; action: string; snapshot: { tagIds: number[]; labels?: { tags: Record<string, string> } } }[] }>()).revisions
const searchIds = async (q: string) => (await (await request(`/api/search?q=${encodeURIComponent(q)}`)).json<{ records: { id: number }[] }>()).records.map((r) => r.id)
const rename = (id: number | string, body: unknown) => request(`/api/tags/${id}`, json('PATCH', body))
const merge = (id: number | string, body: unknown) => request(`/api/tags/${id}/merge`, json('POST', body))
const remove = (id: number | string) => request(`/api/tags/${id}`, { method: 'DELETE' })
const errorOf = async (res: Response) => [res.status, (await res.json<{ error: string }>()).error]

describe('テーブル TG', () => {
  it('TG0 パスの id が正の整数でない → 404', async () => {
    for (const bad of ['abc', '0', '01']) {
      expect((await rename(bad, { name: 'x' })).status).toBe(404)
      expect((await merge(bad, { intoTagId: 1 })).status).toBe(404)
      expect((await remove(bad)).status).toBe(404)
    }
  })

  it('TG1 体が契約に合わない → 400 invalid_body(無いタグより先)', async () => {
    for (const body of [{}, { name: '' }, { name: '  ' }, { name: 'a,b' }, { name: 'x'.repeat(101) }, { name: 'x', extra: 1 }]) expect(await errorOf(await rename(999_999, body)), JSON.stringify(body)).toEqual([400, 'invalid_body'])
    for (const body of [{}, { intoTagId: 0 }, { intoTagId: '1' }]) expect(await errorOf(await merge(999_999, body)), JSON.stringify(body)).toEqual([400, 'invalid_body'])
  })

  it('TG2 タグが無い(統合は行き先も) → 404', async () => {
    const { moduleId } = await addModule('tg2')
    const r = await create(moduleId, 'a', ['tg2_a'])
    const a = await tagId(r, 'tg2_a')
    expect(await errorOf(await rename(999_999, { name: 'x' }))).toEqual([404, 'not_found'])
    expect(await errorOf(await merge(999_999, { intoTagId: a }))).toEqual([404, 'not_found'])
    expect(await errorOf(await merge(a, { intoTagId: 999_999 }))).toEqual([404, 'not_found'])
    expect(await errorOf(await remove(999_999))).toEqual([404, 'not_found'])
  })

  it('TG3 改名でほかのタグと同じ名前(使っていないタグを含む) → 409 duplicate_name', async () => {
    const { moduleId } = await addModule('tg3')
    const r = await create(moduleId, 'a', ['tg3_a', 'tg3_b'])
    const unused = await create(moduleId, 'u', ['tg3_unused'])
    const u = await tagId(unused, 'tg3_unused')
    expect((await remove(u)).status).toBe(200)
    const a = await tagId(r, 'tg3_a')
    expect(await errorOf(await rename(a, { name: 'tg3_b' }))).toEqual([409, 'duplicate_name'])
    expect(await errorOf(await rename(a, { name: 'tg3_unused' }))).toEqual([409, 'duplicate_name'])
  })

  it('TG4 改名 → 200。バージョンと履歴はそのまま(履歴は書いた時の名前)・検索は新しい名前で当たる・前後の空白を除く・同じ名前は何もしない', async () => {
    const { moduleId } = await addModule('tg4')
    const r = await create(moduleId, 'a', ['tg4_old'])
    const gone = await create(moduleId, 'g', ['tg4_old'])
    await deleteRecord(gone)
    const a = await tagId(r, 'tg4_old')
    const before = await detail(r)
    const res = await rename(a, { name: ' tg4_new ' })
    expect([res.status, await res.json()]).toEqual([200, { id: a }])
    expect(await tagsOf(r)).toEqual(['tg4_new'])
    expect((await detail(r)).version).toBe(before.version)
    expect((await detail(r)).updatedAt).toBe(before.updatedAt)
    const revs = await revisions(r)
    expect(revs).toHaveLength(1)
    expect(revs[0]?.snapshot.labels?.tags).toEqual({ [a]: 'tg4_old' })
    expect(await searchIds('tg4_new')).toEqual([r])
    expect(await searchIds('tg4_old')).toEqual([])
    expect((await rename(a, { name: 'tg4_new' })).status).toBe(200)
  })

  it('TG5 統合の行き先が自分 → 400 invalid_value', async () => {
    const { moduleId } = await addModule('tg5')
    const a = await tagId(await create(moduleId, 'a', ['tg5_a']), 'tg5_a')
    expect(await errorOf(await merge(a, { intoTagId: a }))).toEqual([400, 'invalid_value'])
  })

  it('TG6 統合 → 200。元が付いた消していないレコードを書き直し(バージョン・履歴・更新日時)、保存条件のタグを行き先に直す。元はタグの一覧に出ない', async () => {
    const { moduleId } = await addModule('tg6')
    const r1 = await create(moduleId, 'r1', ['tg6_a'])
    const r2 = await create(moduleId, 'r2', ['tg6_a', 'tg6_b'])
    const r3 = await create(moduleId, 'r3', ['tg6_b'])
    const r4 = await create(moduleId, 'r4', ['tg6_a'])
    await deleteRecord(r4)
    const a = await tagId(r1, 'tg6_a')
    const b = await tagId(r3, 'tg6_b')
    const saved = await (
      await request('/api/saved-searches', json('POST', { name: 'tg6 の条件', moduleId, condition: { op: 'or', children: [{ op: 'tag', tagId: a }, { op: 'and', children: [{ op: 'not_tag', tagId: a }] }] } }))
    ).json<{ id: number }>()
    const res = await merge(a, { intoTagId: b })
    expect([res.status, await res.json()]).toEqual([200, { id: b }])
    expect(await tagsOf(r1)).toEqual(['tg6_b'])
    expect(await tagsOf(r2)).toEqual(['tg6_b'])
    expect((await revisions(r1)).map((x) => [x.version, x.action, x.snapshot.tagIds])).toEqual([
      [1, 'create', [a]],
      [2, 'update', [b]],
    ])
    expect((await detail(r2)).version).toBe(2)
    expect((await detail(r3)).version).toBe(1)
    // 消したレコードは直さない(戻すと元のタグが付く = 代償)
    expect(await query('SELECT tag_id FROM record_tag WHERE record_id = ?', r4)).toEqual([{ tag_id: a }])
    const got = await (await request('/api/saved-searches')).json<{ savedSearches: { id: number; condition: unknown }[] }>()
    expect(got.savedSearches.find((s) => s.id === saved.id)?.condition).toEqual({ op: 'or', children: [{ op: 'tag', tagId: b }, { op: 'and', children: [{ op: 'not_tag', tagId: b }] }] })
    expect((await allTags()).map((t) => t.name).filter((n) => n.startsWith('tg6_'))).toEqual(['tg6_b'])
    expect(await searchIds('tg6_b')).toEqual(expect.arrayContaining([r1, r2, r3]))
  })

  it('TG7 削除 → 200。消していないレコードから外して書き直す(バージョン・履歴)。行は残り、同じ名前を書けばまた使う', async () => {
    const { moduleId } = await addModule('tg7')
    const r1 = await create(moduleId, 'r1', ['tg7_a'])
    const r2 = await create(moduleId, 'r2', ['tg7_a', 'tg7_b'])
    const a = await tagId(r1, 'tg7_a')
    const res = await remove(a)
    expect([res.status, await res.json()]).toEqual([200, { id: a }])
    expect(await tagsOf(r1)).toEqual([])
    expect(await tagsOf(r2)).toEqual(['tg7_b'])
    expect((await revisions(r2)).map((x) => [x.version, x.action])).toEqual([
      [1, 'create'],
      [2, 'update'],
    ])
    expect((await allTags()).map((t) => t.name).filter((n) => n.startsWith('tg7_'))).toEqual(['tg7_b'])
    expect(await searchIds('tg7_a')).toEqual([])
    // 保存条件は直さない: 付いている(tag)は何にも当たらず、付いていない(not_tag)は母集団の全部に当たる(§2.8 の補集合)
    const ids = async (op: 'tag' | 'not_tag') =>
      (await (await request('/api/records/query', json('POST', { moduleId, condition: { op: 'and', children: [{ op, tagId: a }] } }))).json<{ records: { id: number }[] }>()).records.map((x) => x.id).sort((x, y) => x - y)
    expect(await ids('tag')).toEqual([])
    expect(await ids('not_tag')).toEqual([r1, r2].sort((x, y) => x - y))
    const r3 = await create(moduleId, 'r3', ['tg7_a'])
    expect(await tagId(r3, 'tg7_a')).toBe(a)
  })
})
