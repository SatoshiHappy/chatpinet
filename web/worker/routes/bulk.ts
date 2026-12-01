// まとめて作る(テーブル BK。データモデル §2.16。MCP の create_records が呼ぶ)。1 つの tx で全部の件と bulk_request の行を書く(全部入るか何も入らないか)
import type { DuplicateRequestDetail, InvalidRecordsDetail } from '../../shared/errors'
import { nowIso } from '../../shared/dates'
import { route } from '../http/define'
import { actorOf } from '../http/via'
import { bulkRequestOf, insertBulkRequest } from '../db/bulk'
import { moduleById } from '../db/modules'
import { recordById } from '../db/records'
import { ok, transact } from '../db/run'
import { writeRecord } from '../services/records'

/** キーの順をそろえた JSON(同じ体かを hash で比べる = BK2・BK3) */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

async function sha256Hex(text: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const bulkRoutes = [
  route('POST /api/modules/:moduleId/records/bulk', async (c, { params, body }) => {
    // hash は tx の外で作る(tx の callback は同期)。体 = モジュールの id と件の並び(リクエスト ID は含めない)。
    // 省いた値は書くときと同じ既定の値で埋めてから比べる(省くのと空を送るのは同じ依頼 = BK2)
    const records = body.records.map((r) => ({ title: r.title, body: r.body ?? '', vals: r.vals, notes: r.notes ?? {}, tags: r.tags ?? [], refs: r.refs ?? {} }))
    const bodyHash = await sha256Hex(canonicalJson({ moduleId: params.moduleId, records }))
    const userId = c.get('user').id
    const actor = actorOf(c)
    return transact(c.get('db'), (t) => {
      const prev = t.first(bulkRequestOf(userId, body.requestId))
      if (prev) {
        const result = JSON.parse(prev.result) as { records: { id: number; version: number }[] }
        if (prev.body_hash === bodyHash) return ok(result) // BK2(書かない)
        const detail: DuplicateRequestDetail = { records: result.records.map((r) => ({ id: r.id, title: t.first(recordById(r.id))?.title ?? '' })) }
        return t.refuse('duplicate_request', detail) // BK3
      }
      if (!t.first(moduleById(params.moduleId))) return t.refuse('not_found') // BK4
      const now = nowIso()
      // 全部の件を見る(断った件の後も続ける。断りを返せば書いた件も全部戻る = BK5)
      const refused: InvalidRecordsDetail['records'] = []
      const written: { id: number; version: number }[] = []
      records.forEach((r, index) => {
        const w = writeRecord(t, { kind: 'create', moduleId: params.moduleId }, r, actor, now)
        if (w.ok) written.push(w.value)
        else refused.push(w.detail === undefined ? { index, error: w.error } : { index, error: w.error, detail: w.detail })
      })
      if (refused.length > 0) return t.refuse('invalid_records', { records: refused } satisfies InvalidRecordsDetail) // BK5
      const result = { records: written }
      t.run(insertBulkRequest({ userId, requestId: body.requestId, bodyHash, result: JSON.stringify(result) }, now))
      return ok(result) // BK6
    })
  }),
]
