// レコードを書く(データモデル テーブル RW)・履歴(§2 の 10)・検索用の文字列(§2 の 13)
import { beforeEach, describe, expect, it } from 'vitest'
import { addModule, json, request, serveTestCerts } from './helpers'
import { query } from './db'

beforeEach(() => serveTestCerts())

type Written = { id: number; version: number }
const create = (moduleId: number, body: unknown, as?: string) => request(`/api/modules/${moduleId}/records`, { ...json('POST', body), ...(as ? { as } : {}) })
/** 直す(notes・tags・refs は省けば空 = PUT は全部を置き換える) */
const update = (id: number, body: object) => request(`/api/records/${id}`, json('PUT', { notes: {}, tags: [], refs: {}, ...body }))

describe('テーブル RW', () => {
  it('RW2 作る: モジュールが無い → 404', async () => {
    const res = await create(999_999, { title: 't', vals: {} })
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
  })
  it('RW2 直す: レコードが無い → 404', async () => {
    const res = await update(999_999, { title: 't', body: '', vals: {}, baseVersion: 1 })
    expect(res.status).toBe(404)
  })
  it('RW3 直す: バージョンが違う → 409(書かない)', async () => {
    const { moduleId } = await addModule('rw2')
    const { id } = await (await create(moduleId, { title: 'a', vals: {} })).json<Written>()
    expect((await update(id, { title: 'b', body: '', vals: {}, baseVersion: 1 })).status).toBe(200)
    const res = await update(id, { title: 'c', body: '', vals: {}, baseVersion: 1 })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'version_conflict' })
    expect((await (await request(`/api/records/${id}`)).json<{ title: string }>()).title).toBe('b')
  })
  it('RW3 は RW4 より先(バージョンが違い、知らないフィールドもある → 409)', async () => {
    const { moduleId } = await addModule('rw2b')
    const { id } = await (await create(moduleId, { title: 'a', vals: {} })).json<Written>()
    const res = await update(id, { title: 'b', body: '', vals: { '999999': 'x' }, baseVersion: 2 })
    expect(res.status).toBe(409)
  })
  it('RW4 知らないフィールド → 400 とフィールドの一覧(ほかのモジュールのフィールドも知らない扱い)', async () => {
    const { moduleId, fieldIds } = await addModule('rw3', ['memo'])
    const other = await addModule('rw3_other', ['memo'])
    const res = await create(moduleId, { title: 't', vals: { [String(other.fieldIds.memo)]: 'x' } })
    expect(res.status).toBe(400)
    const body = await res.json<{ error: string; detail: { unknown: string[]; fields: { id: number; name: string }[] } }>()
    expect(body.error).toBe('unknown_field')
    expect(body.detail.unknown).toEqual([String(other.fieldIds.memo)])
    expect(body.detail.fields.map((f) => [f.id, f.name])).toEqual([[fieldIds.memo, 'memo']])
  })
  it('RW4 は RW5 より先(知らないフィールドと型に合わない値 → unknown_field)', async () => {
    const { moduleId, fieldIds } = await addModule('rw3b', ['memo'])
    const res = await create(moduleId, { title: 't', vals: { [String(fieldIds.memo)]: 1, '999999': 'x' } })
    expect((await res.json<{ error: string }>()).error).toBe('unknown_field')
  })
  it('RW5 型に合わない値 → 400', async () => {
    const { moduleId, fieldIds } = await addModule('rw4', ['memo'])
    const res = await create(moduleId, { title: 't', vals: { [String(fieldIds.memo)]: 123 } })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid_value', detail: { fieldIds: [String(fieldIds.memo)], tags: [] } })
  })
  it('RW5 長すぎる文字(10,000 字を超える)→ 400、ちょうど 10,000 字は通る', async () => {
    const { moduleId, fieldIds } = await addModule('rw4b', ['memo'])
    const k = String(fieldIds.memo)
    expect((await create(moduleId, { title: 't', vals: { [k]: 'a'.repeat(10_001) } })).status).toBe(400)
    expect((await create(moduleId, { title: 't', vals: { [k]: 'a'.repeat(10_000) } })).status).toBe(201)
  })
  it('RW6 作る → 201・version 1・履歴 create(画面の入口と人)・null のキーは消す', async () => {
    const { moduleId, fieldIds } = await addModule('rw5', ['memo', 'note'])
    const res = await create(moduleId, { title: 'サウナ', body: '本文', vals: { [String(fieldIds.memo)]: 'あ', [String(fieldIds.note)]: null } })
    expect(res.status).toBe(201)
    const { id, version } = await res.json<Written>()
    expect(version).toBe(1)
    const rec = await (await request(`/api/records/${id}`)).json<{ vals: Record<string, unknown>; version: number }>()
    expect(rec.vals).toEqual({ [String(fieldIds.memo)]: 'あ' })
    const [rev] = await query('SELECT r.version, r.action, r.via, r.client, u.email, r.snapshot FROM record_revision r JOIN user u ON u.id = r.user_id WHERE r.record_id = ?', id)
    expect(rev).toMatchObject({ version: 1, action: 'create', via: 'screen', client: null, email: 'alice@example.com' })
    expect(JSON.parse(String(rev?.snapshot))).toEqual({
      title: 'サウナ',
      body: '本文',
      vals: { [String(fieldIds.memo)]: 'あ' },
      notes: {},
      tagIds: [],
      refs: [],
      // その時点の名前(使ったフィールドだけ = §2 の 10)
      labels: { fields: { [String(fieldIds.memo)]: { name: 'memo', label: 'memo', type: 'text' } }, options: {}, tags: {} },
    })
  })
  it('RW7 直す → 200・version + 1・履歴 update・vals は全部置き換える', async () => {
    const { moduleId, fieldIds } = await addModule('rw6', ['memo', 'note'])
    const [m, n] = [String(fieldIds.memo), String(fieldIds.note)]
    const { id } = await (await create(moduleId, { title: 'a', vals: { [m]: 'x', [n]: 'y' } })).json<Written>()
    const res = await update(id, { title: 'b', body: 'B', vals: { [m]: 'z' }, baseVersion: 1 })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ id, version: 2 })
    const rec = await (await request(`/api/records/${id}`)).json<{ title: string; body: string; vals: Record<string, unknown>; version: number }>()
    expect(rec).toMatchObject({ title: 'b', body: 'B', vals: { [m]: 'z' }, version: 2 })
    const revs = await query('SELECT version, action FROM record_revision WHERE record_id = ? ORDER BY version', id)
    expect(revs).toEqual([
      { version: 1, action: 'create' },
      { version: 2, action: 'update' },
    ])
  })
  it('RW8 書いた後の内容が今と同じ直す → 200・今の version のまま・履歴を足さず更新日時も変えない(vals のキーの順・タグの順は問わない)', async () => {
    const { moduleId, fieldIds } = await addModule('rw8', ['memo', 'note'])
    const [m, n] = [String(fieldIds.memo), String(fieldIds.note)]
    const { id } = await (await create(moduleId, { title: 'a', body: 'B', vals: { [m]: 'x', [n]: 'y' }, tags: ['t1', 't2'] })).json<Written>()
    const before = await (await request(`/api/records/${id}`)).json<{ updatedAt: string }>()
    // キーの順・タグの順が違っても、書いた後の内容は同じ
    const same = await update(id, { title: 'a', body: 'B', vals: { [n]: 'y', [m]: 'x' }, tags: ['t2', 't1'], baseVersion: 1 })
    expect([same.status, await same.json()]).toEqual([200, { id, version: 1 }])
    const after = await (await request(`/api/records/${id}`)).json<{ updatedAt: string; version: number }>()
    expect(after).toMatchObject({ version: 1, updatedAt: before.updatedAt })
    expect(await query('SELECT version FROM record_revision WHERE record_id = ?', id)).toEqual([{ version: 1 }])
    // 1 つでも違えば RW7
    const changed = await update(id, { title: 'a', body: 'B', vals: { [m]: 'x', [n]: 'y' }, tags: ['t1'], baseVersion: 1 })
    expect(await changed.json()).toEqual({ id, version: 2 })
  })
})

describe('入力の検査(基盤 §10)', () => {
  it('RW1 知らないキーを断る', async () => {
    const { moduleId } = await addModule('strict')
    const res = await create(moduleId, { title: 't', vals: {}, extra: 1 })
    expect(res.status).toBe(400)
    expect((await res.json<{ error: string }>()).error).toBe('invalid_body')
  })
  it('RW1 壊れた JSON は invalid_body', async () => {
    const { moduleId } = await addModule('broken')
    const res = await request(`/api/modules/${moduleId}/records`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' })
    expect(res.status).toBe(400)
    expect((await res.json<{ error: string }>()).error).toBe('invalid_body')
  })
  it('RW1 は RW2 より先(モジュールが無く、体のタイトルが空 → 400)', async () => {
    const res = await create(999_999, { title: '', vals: {} })
    expect(res.status).toBe(400)
    expect((await res.json<{ error: string }>()).error).toBe('invalid_body')
  })
  it('RW0 パスの id が正の整数でなければ、ボディの形より先に 404(作る・直す)', async () => {
    for (const id of ['abc', '0', '01', '12345678901234567']) {
      expect((await request(`/api/records/${id}`, json('PUT', { title: '' }))).status, id).toBe(404)
      expect((await request(`/api/modules/${id}/records`, json('POST', { title: '' }))).status, id).toBe(404)
    }
  })
  it('GET でもパスの id が数でなければ 404', async () => {
    expect((await request('/api/records/abc')).status).toBe(404)
  })
  it('対応表に無いパスは 404', async () => {
    expect((await request('/api/nothing')).status).toBe(404)
  })
})

describe('一覧と検索(データモデル §2 の 13)', () => {
  it('一覧は更新の新しい順', async () => {
    const { moduleId } = await addModule('list')
    const a = await (await create(moduleId, { title: 'a', vals: {} })).json<Written>()
    const b = await (await create(moduleId, { title: 'b', vals: {} })).json<Written>()
    await update(a.id, { title: 'a2', body: '', vals: {}, baseVersion: 1 })
    const list = await (await request(`/api/modules/${moduleId}/records`)).json<{ records: { id: number }[] }>()
    expect(list.records.map((r) => r.id)).toEqual([a.id, b.id])
  })
  it('3 文字以上は全文検索・カタカナとひらがな・全角と半角をそろえる・直した後は新しい内容で当たる', async () => {
    const { moduleId } = await addModule('search')
    const { id } = await (await create(moduleId, { title: 'サウナしきじ', body: 'ＡＢＣ温泉', vals: {} })).json<Written>()
    const hits = async (q: string) => (await (await request(`/api/search?${new URLSearchParams({ q, moduleId: String(moduleId) })}`)).json<{ records: { id: number }[] }>()).records.map((r) => r.id)
    expect(await hits('さうな')).toEqual([id])
    expect(await hits('abc温泉')).toEqual([id])
    await update(id, { title: '別の名前', body: '', vals: {}, baseVersion: 1 })
    expect(await hits('さうな')).toEqual([])
    expect(await hits('別の名前')).toEqual([id])
  })
  it('2 文字以下は LIKE で探す(% や _ はそのままの文字)', async () => {
    const { moduleId } = await addModule('short')
    const { id } = await (await create(moduleId, { title: '岩盤浴', vals: {} })).json<Written>()
    await create(moduleId, { title: '100%', vals: {} })
    const hits = async (q: string) => (await (await request(`/api/search?${new URLSearchParams({ q, moduleId: String(moduleId) })}`)).json<{ records: { id: number }[] }>()).records
    expect((await hits('盤浴')).map((r) => r.id)).toEqual([id])
    expect((await hits('%')).length).toBe(1)
  })
  it('検索語の OR・* は構文にしない', async () => {
    const res = await request(`/api/search?${new URLSearchParams({ q: 'a OR b*' })}`)
    expect(res.status).toBe(200)
  })
  it('問い合わせの値が無ければ 400', async () => {
    expect((await request('/api/search')).status).toBe(400)
  })
})
