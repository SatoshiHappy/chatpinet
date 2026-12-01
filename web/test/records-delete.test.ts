// テーブル DL(レコードを消す。データモデル §2.4)
import { beforeEach, describe, expect, it } from 'vitest'
import { addField, addModule, json, request, serveTestCerts } from './helpers'
import { query } from './db'

beforeEach(() => serveTestCerts())

type Written = { id: number; version: number }
const create = (moduleId: number, body: object) => request(`/api/modules/${moduleId}/records`, json('POST', { vals: {}, ...body }))
const del = (id: number | string, body: unknown) => request(`/api/records/${id}`, json('DELETE', body))

describe('テーブル DL', () => {
  it('DL0 パスの id が正の整数でない → 404', async () => {
    for (const id of ['abc', '0', '01', '-1']) {
      const res = await del(id, { baseVersion: 1 })
      expect(res.status, id).toBe(404)
      expect(await res.json()).toEqual({ error: 'not_found' })
    }
  })
  it('DL1 ボディが契約に合わない → 400 invalid_body(対象が無くても形を先に見る)', async () => {
    const { moduleId } = await addModule('dl1')
    const { id } = await (await create(moduleId, { title: 'a' })).json<Written>()
    for (const body of [{}, { baseVersion: 0 }, { baseVersion: '1' }, { baseVersion: 1, x: 1 }]) {
      const res = await del(id, body)
      expect(res.status, JSON.stringify(body)).toBe(400)
      expect((await res.json<{ error: string }>()).error).toBe('invalid_body')
    }
    expect((await del(999_999, {})).status).toBe(400)
    // 消していない
    expect((await request(`/api/records/${id}`)).status).toBe(200)
  })
  it('DL2 無い・もう消した → 404', async () => {
    expect((await del(999_999, { baseVersion: 1 })).status).toBe(404)
    const { moduleId } = await addModule('dl2')
    const { id } = await (await create(moduleId, { title: 'a' })).json<Written>()
    expect((await del(id, { baseVersion: 1 })).status).toBe(200)
    const res = await del(id, { baseVersion: 2 })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
  })
  it('DL3 版が違う → 409(消さない)', async () => {
    const { moduleId } = await addModule('dl3')
    const { id } = await (await create(moduleId, { title: 'a' })).json<Written>()
    const res = await del(id, { baseVersion: 2 })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'version_conflict' })
    expect((await request(`/api/records/${id}`)).status).toBe(200)
  })
  it('DL4 消す → 200・version + 1・履歴 delete・一覧と検索と詳細から消え、タグと関連の行は残る', async () => {
    const { moduleId: targetModule } = await addModule('dl4_t')
    const { moduleId, fieldIds } = await addModule('dl4', ['memo'])
    const rel = await addField(moduleId, { name: 'to', type: 'relation', config: { targetModuleId: targetModule, multiple: false } })
    const target = await (await create(targetModule, { title: '指す先' })).json<Written>()
    const { id } = await (
      await create(moduleId, { title: 'きえるれこーど', vals: { [String(fieldIds.memo)]: 'x' }, notes: { [String(fieldIds.memo)]: '出所' }, tags: ['dl4tag'], refs: { [rel]: [target.id] } })
    ).json<Written>()
    // 指される側の一覧に出ている
    expect((await (await request(`/api/records/${target.id}`)).json<{ referencedBy: unknown[] }>()).referencedBy).toHaveLength(1)

    const res = await del(id, { baseVersion: 1 })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id, version: 2 })

    expect((await request(`/api/records/${id}`)).status).toBe(404)
    expect((await (await request(`/api/modules/${moduleId}/records`)).json<{ records: unknown[] }>()).records).toEqual([])
    expect((await (await request(`/api/search?q=${encodeURIComponent('きえるれこーど')}`)).json<{ records: unknown[] }>()).records).toEqual([])
    // 指される側の一覧から消える(VS8)
    expect((await (await request(`/api/records/${target.id}`)).json<{ referencedBy: unknown[] }>()).referencedBy).toEqual([])

    // 行は残す(§2 の 3)・タグ・関連・検索用の行も残す
    const [row] = await query('SELECT version, deleted_at FROM record WHERE id = ?', id)
    expect(row?.version).toBe(2)
    expect(row?.deleted_at).not.toBeNull()
    expect(await query('SELECT tag_id FROM record_tag WHERE record_id = ?', id)).toHaveLength(1)
    expect(await query('SELECT target_record_id FROM record_ref WHERE record_id = ?', id)).toEqual([{ target_record_id: target.id }])
    expect(await query('SELECT rowid FROM record_search WHERE rowid = ?', id)).toHaveLength(1)

    // 履歴 delete(消す前の内容の全体)
    const revs = await query('SELECT version, action, via, snapshot FROM record_revision WHERE record_id = ? ORDER BY version', id)
    expect(revs.map((r) => [r.version, r.action, r.via])).toEqual([
      [1, 'create', 'screen'],
      [2, 'delete', 'screen'],
    ])
    const snapshot = JSON.parse(String(revs[1]?.snapshot)) as { title: string; vals: object; notes: object; tagIds: number[]; refs: object[] }
    expect(snapshot.title).toBe('きえるれこーど')
    expect(snapshot.vals).toEqual({ [String(fieldIds.memo)]: 'x' })
    expect(snapshot.notes).toEqual({ [String(fieldIds.memo)]: '出所' })
    expect(snapshot.tagIds).toHaveLength(1)
    expect(snapshot.refs).toEqual([{ fieldId: rel, targetRecordId: target.id }])
  })
})
