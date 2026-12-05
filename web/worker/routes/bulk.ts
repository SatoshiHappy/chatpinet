// まとめて作る(テーブル BK。データモデル §2.16。MCP の create_records が呼ぶ)と、まとめて直す(テーブル BU。§2.20。MCP の update_records が呼ぶ)。
// 1 つの tx で全部の件と bulk_request の行を書く(全部か何も書かないか)。リクエスト ID の送り直しの見分けは 2 つで同じ(ID はユーザーごとに 1 つの名前の空間)
import type { DuplicateRequestDetail, InvalidRecordsDetail } from '../../shared/errors'
import { nowIso } from '../../shared/dates'
import { route } from '../http/define'
import { actorOf } from '../http/via'
import { bulkRequestOf, insertBulkRequest } from '../db/bulk'
import { moduleById } from '../db/modules'
import { recordById } from '../db/records'
import { ok, transact, type Tx, type TxResult } from '../db/run'
import { writeRecord, type WriteError } from '../services/records'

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

type Written = { id: number; version: number }

/** 前に同じリクエスト ID があれば、その結果(体が同じ = BK2・BU2)か断り(違う = BK3・BU3)。無ければ null */
function replay(t: Tx, userId: number, requestId: string, bodyHash: string): TxResult<{ records: Written[] }, 'duplicate_request'> | null {
  const prev = t.first(bulkRequestOf(userId, requestId))
  if (!prev) return null
  const result = JSON.parse(prev.result) as { records: Written[] }
  if (prev.body_hash === bodyHash) return ok(result) // 書かない
  const detail: DuplicateRequestDetail = { records: result.records.map((r) => ({ id: r.id, title: t.first(recordById(r.id))?.title ?? '' })) }
  return t.refuse('duplicate_request', detail)
}

/** 全部の件を書く(断った件の後も続ける。断りを返せば書いた件も全部戻る = BK5・BU4)。全部通れば bulk_request の行も足す(BK6・BU5) */
function writeAll(
  t: Tx,
  count: number,
  write: (index: number) => TxResult<Written, WriteError>,
  request: { userId: number; requestId: string; bodyHash: string },
  now: string,
): TxResult<{ records: Written[] }, 'invalid_records'> {
  const refused: InvalidRecordsDetail['records'] = []
  const written: Written[] = []
  for (let index = 0; index < count; index++) {
    const w = write(index)
    if (w.ok) written.push(w.value)
    else refused.push(w.detail === undefined ? { index, error: w.error } : { index, error: w.error, detail: w.detail })
  }
  if (refused.length > 0) return t.refuse('invalid_records', { records: refused } satisfies InvalidRecordsDetail)
  const result = { records: written }
  t.run(insertBulkRequest({ ...request, result: JSON.stringify(result) }, now))
  return ok(result)
}

export const bulkRoutes = [
  route('POST /api/modules/:moduleId/records/bulk', async (c, { params, body }) => {
    // hash は tx の外で作る(tx の callback は同期)。体 = モジュールの id と件の並び(リクエスト ID は含めない)。
    // 省いた値は書くときと同じ既定の値で埋めてから比べる(省くのと空を送るのは同じ依頼 = BK2)
    const records = body.records.map((r) => ({ title: r.title, body: r.body ?? '', vals: r.vals, notes: r.notes ?? {}, tags: r.tags ?? [], refs: r.refs ?? {} }))
    const request = { userId: c.get('user').id, requestId: body.requestId, bodyHash: await sha256Hex(canonicalJson({ moduleId: params.moduleId, records })) }
    const actor = actorOf(c)
    return transact(c.get('db'), (t) => {
      const prev = replay(t, request.userId, request.requestId, request.bodyHash)
      if (prev) return prev
      if (!t.first(moduleById(params.moduleId))) return t.refuse('not_found') // BK4
      const now = nowIso()
      return writeAll(t, records.length, (i) => writeRecord(t, { kind: 'create', moduleId: params.moduleId }, records[i] as (typeof records)[number], actor, now), request, now)
    })
  }),
  route('POST /api/records/bulk-update', async (c, { body }) => {
    // 体 = 直すの印と件の並び(まとめて作るの体と hash が重ならないように印を入れる = BU3)
    const request = { userId: c.get('user').id, requestId: body.requestId, bodyHash: await sha256Hex(canonicalJson({ update: body.records })) }
    const actor = actorOf(c)
    return transact(c.get('db'), (t) => {
      const prev = replay(t, request.userId, request.requestId, request.bodyHash)
      if (prev) return prev
      const now = nowIso()
      return writeAll(
        t,
        body.records.length,
        (i) => {
          const { id, baseVersion, ...input } = body.records[i] as (typeof body.records)[number]
          return writeRecord(t, { kind: 'update', recordId: id, baseVersion }, input, actor, now)
        },
        request,
        now,
      )
    })
  }),
]
