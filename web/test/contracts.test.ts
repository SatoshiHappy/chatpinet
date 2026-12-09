// 契約(基盤 §10): 全部の鍵の成功の応答が契約の schema に通る(request が通す)。版は契約の形の hash(上げ忘れを落とす)
import { beforeEach, describe, expect, expectTypeOf, it } from 'vitest'
import { z } from 'zod'
import { CONTRACT_VERSION } from '../shared/contract-version'
import type { Body } from '../shared/contracts'
import type { FieldType } from '../shared/field-types'
import { contracts, type ContractKey } from '../shared/contracts'
import { addModule, calledContracts, json, request, serveTestCerts } from './helpers'

beforeEach(() => serveTestCerts())

async function hash12(text: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12)
}

/** 形だけを残す(説明の文を除き、キーの順をそろえる) */
function canonical(value: unknown, names = false): unknown {
  if (Array.isArray(value)) return value.map((v) => canonical(v))
  if (value === null || typeof value !== 'object') return value
  const entries = Object.entries(value).filter(([k, v]) => names || !(k === 'description' && typeof v === 'string'))
  return Object.fromEntries(
    entries
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => [k, names ? canonical(v) : k === 'required' && Array.isArray(v) ? [...v].sort() : canonical(v, k === 'properties')]),
  )
}
const shape = (schema: z.ZodType | undefined, io: 'input' | 'output') => (schema === undefined ? null : canonical(z.toJSONSchema(schema, { io })))

function contractShape() {
  const keys = Object.keys(contracts).sort() as ContractKey[]
  return JSON.stringify(
    keys.map((key) => {
      const c = contracts[key] as { query?: z.ZodType; body?: z.ZodType; response: { kind: string; schema?: z.ZodType; status?: number } }
      return [key, shape(c.query, 'input'), shape(c.body, 'input'), c.response.kind, c.response.status ?? null, shape(c.response.schema, 'output')]
    }),
  )
}

describe('契約', () => {
  it('フィールドを作る体の型の一覧は型の表の型の一覧と同じ(型の表に行を足したら作る形も足す。型の検査 = tsc -b で落ちる)', () => {
    expectTypeOf<Body<'POST /api/modules/:moduleId/fields'>['type']>().toEqualTypeOf<FieldType>()
  })
  it('CONTRACT_VERSION は契約の形の hash(違えば、出した値を shared/contract-version.ts に入れる)', async () => {
    expect(CONTRACT_VERSION, '契約の形が変わった。CONTRACT_VERSION をこの値にする').toBe(await hash12(contractShape()))
  })

  it('全部の JSON の鍵の成功の応答が契約に通る', async () => {
    const { moduleId, fieldIds } = await addModule('contract_all', ['memo'])
    const created = await request(`/api/modules/${moduleId}/records`, json('POST', { title: 'あいう', vals: { [String(fieldIds.memo)]: 'x' } }))
    const { id } = await created.json<{ id: number }>()
    await request('/api/me')
    await request('/api/modules')
    await request(`/api/modules/${moduleId}/records`)
    await request(`/api/records/${id}`)
    await request(`/api/records/${id}`, json('PUT', { title: 'かきく', body: '', vals: {}, notes: {}, tags: [], refs: {}, baseVersion: 1 }))
    await request(`/api/search?q=${encodeURIComponent('かきく')}`)
    await request(`/api/records/${id}/revisions`)
    await request(`/api/records/${id}/restore`, json('POST', { version: 1, baseVersion: 2 }))
    // 定義を直す・ブロックと選択肢を足す(テーブル DF)
    await request(`/api/modules/${moduleId}`, json('PATCH', { label: 'ラベル' }))
    const block = await (await request(`/api/modules/${moduleId}/blocks`, json('POST', { name: '基本' }))).json<{ id: number }>()
    await request(`/api/blocks/${block.id}`, json('PATCH', { name: '概要' }))
    await request(`/api/fields/${fieldIds.memo}`, json('PATCH', { blockId: block.id }))
    const color = await (await request(`/api/modules/${moduleId}/fields`, json('POST', { name: 'color', label: 'color', type: 'enum', config: { multiple: false } }))).json<{ id: number }>()
    const option = await (await request(`/api/fields/${color.id}/options`, json('POST', { label: 'a' }))).json<{ id: number }>()
    await request(`/api/options/${option.id}`, json('PATCH', { archived: true }))
    // 条件で探す・保存条件(テーブル QS・SS)
    await request('/api/records/query', json('POST', { moduleId, condition: { op: 'and', children: [] } }))
    const saved = await (await request('/api/saved-searches', json('POST', { name: 'contract_all', moduleId, condition: { op: 'and', children: [] } }))).json<{ id: number }>()
    await request('/api/saved-searches')
    await request('/api/tags')
    await request(`/api/saved-searches/${saved.id}`, json('PATCH', { showOnHome: true }))
    await request(`/api/saved-searches/${saved.id}`, { method: 'DELETE' })
    await request(`/api/records/${id}`, json('DELETE', { baseVersion: 3 }))
    // まとめて作る・消したレコードを探す(線 3A)
    const made = await (await request(`/api/modules/${moduleId}/records/bulk`, json('POST', { requestId: 'contract_all', records: [{ title: 'まとめて', vals: {} }] }))).json<{ records: { id: number }[] }>()
    const one = { id: made.records[0]?.id, baseVersion: 1, title: 'まとめて直す', body: '', vals: {}, notes: {}, tags: [], refs: {} }
    await request('/api/records/bulk-update', json('POST', { requestId: 'contract_all_update', records: [one] }))
    // タグを直す(テーブル TG)
    const tagged = await (await request(`/api/modules/${moduleId}/records`, json('POST', { title: 'タグ', vals: {}, tags: ['contract_t1', 'contract_t2'] }))).json<{ id: number }>()
    const [t1, t2] = (await (await request(`/api/records/${tagged.id}`)).json<{ tags: { id: number }[] }>()).tags
    await request(`/api/tags/${t1?.id}`, json('PATCH', { name: 'contract_t1x' }))
    await request(`/api/tags/${t1?.id}/merge`, json('POST', { intoTagId: t2?.id }))
    await request(`/api/tags/${t2?.id}`, { method: 'DELETE' })
    await request('/api/deleted-records')
    // 非表示(テーブル HD)
    const me = await (await request('/api/me')).json<{ id: number }>()
    await request(`/api/users/${me.id}/hidden-modules`, json('PUT', { moduleIds: [moduleId] }))
    await request(`/api/users/${me.id}/tab-modules`, json('PUT', { moduleIds: [moduleId] }))
    await request('/api/users')
    // ビュー(テーブル VW・BR)
    const view = await (await request(`/api/modules/${moduleId}/views`, json('POST', { name: 'contract_all', intent: '', html: '<p>v</p>', uses: { memo: fieldIds.memo }, bridgeVersion: 1 }))).json<{ id: number }>()
    await request(`/api/views/${view.id}`, json('PUT', { name: 'contract_all', intent: 'x', html: '<p>v</p>', uses: { memo: fieldIds.memo }, bridgeVersion: 1, archived: false, baseVersion: 1 }))
    await request('/api/views')
    await request(`/api/views/${view.id}`)
    await request(`/api/views/${view.id}/revisions`)
    await request(`/api/views/${view.id}/revisions/1`)
    await request(`/api/views/${view.id}/frame?version=2`)
    await request(`/api/views/${view.id}/bridge/definition?version=2`)
    await request(`/api/views/${view.id}/bridge/query`, json('POST', { version: 2, condition: { op: 'and', children: [] } }))
    await request(`/api/views/${view.id}/bridge/records/${made.records[0]?.id}?version=2`)
    const jsonKeys = (Object.keys(contracts) as ContractKey[]).filter((k) => contracts[k].response.kind === 'json')
    expect(jsonKeys.filter((k) => !calledContracts.has(k))).toEqual([])
  })
})
