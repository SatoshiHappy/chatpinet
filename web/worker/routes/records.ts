import { nowIso } from '../../shared/dates'
import { route } from '../http/define'
import { actorOf } from '../http/via'
import { allFields, allModules, moduleById } from '../db/modules'
import { recordById, recordsOfModule, referrersOf, refTargetsOf, tagsOf } from '../db/records'
import { ok, transact, transactOk } from '../db/run'
import { searchQuery } from '../db/search'
import { deleteRecord, writeRecord } from '../services/records'
import { rowLayoutOf } from '../services/fields'
import { rowFieldsOf } from '../../shared/row-layout'
import type { Tx } from '../db/run'

const listItem = (r: { id: number; module_id: number; title: string; vals: string; updated_at: string }) => ({
  id: r.id,
  moduleId: r.module_id,
  title: r.title,
  vals: JSON.parse(r.vals) as Record<string, unknown>,
  updatedAt: r.updated_at,
})

/** つながったレコードの値を、そのモジュールの行に出すフィールドだけに絞る(テーブル RD の RD5・データモデル §2.24。フィールドはモジュールごとにまとめておく) */
const rowValsOf = (t: Tx) => {
  const fieldsOf = new Map<number, { id: number; type: string; listOrder: number | null; archived: boolean }[]>()
  for (const f of t.all(allFields())) {
    const list = fieldsOf.get(f.module_id) ?? []
    list.push({ id: f.id, type: f.type, listOrder: f.list_order, archived: f.archived_at !== null })
    fieldsOf.set(f.module_id, list)
  }
  const byModule = new Map(t.all(allModules()).map((m) => [m.id, rowFieldsOf(rowLayoutOf(m), fieldsOf.get(m.id) ?? []).map((f) => f.id)]))
  return (x: { module_id: number; vals: string }) => {
    const vals = JSON.parse(x.vals) as Record<string, unknown>
    return Object.fromEntries((byModule.get(x.module_id) ?? []).filter((id) => String(id) in vals).map((id) => [String(id), vals[String(id)]]))
  }
}

export const recordRoutes = [
  route('GET /api/modules/:moduleId/records', (c, { params }) =>
    transact(c.get('db'), (t) => {
      if (!t.first(moduleById(params.moduleId))) return t.refuse('not_found')
      return ok({ records: t.all(recordsOfModule(params.moduleId)).map(listItem) })
    }),
  ),

  route('POST /api/modules/:moduleId/records', (c, { params, body }) =>
    transact(c.get('db'), (t) =>
      writeRecord(
        t,
        { kind: 'create', moduleId: params.moduleId },
        { title: body.title, body: body.body ?? '', vals: body.vals, notes: body.notes ?? {}, tags: body.tags ?? [], refs: body.refs ?? {} },
        actorOf(c),
        nowIso(),
      ),
    ),
  ),

  route('GET /api/records/:recordId', (c, { params }) =>
    transact(c.get('db'), (t) => {
      const r = t.first(recordById(params.recordId))
      if (!r || r.deleted_at !== null) return t.refuse('not_found')
      const targets = t.all(refTargetsOf(r.id))
      const referrers = t.all(referrersOf(r.id))
      // つながりが無ければ定義を読まない(つながりのあるレコードを読む tx で 1 回だけ読む)
      const columns = targets.length + referrers.length === 0 ? () => ({}) : rowValsOf(t)
      return ok({
        id: r.id,
        moduleId: r.module_id,
        title: r.title,
        body: r.body,
        vals: JSON.parse(r.vals) as Record<string, unknown>,
        notes: JSON.parse(r.notes) as Record<string, string>,
        tags: t.all(tagsOf(r.id)),
        refs: targets.map((x) => ({
          fieldId: x.field_id,
          recordId: x.id,
          moduleId: x.module_id,
          title: x.title,
          deleted: x.deleted_at !== null,
          vals: x.deleted_at === null ? columns(x) : {},
        })),
        referencedBy: referrers.map((x) => ({ fieldId: x.field_id, recordId: x.id, moduleId: x.module_id, title: x.title, vals: columns(x) })),
        version: r.version,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })
    }),
  ),

  route('PUT /api/records/:recordId', (c, { params, body }) =>
    transact(c.get('db'), (t) =>
      writeRecord(
        t,
        { kind: 'update', recordId: params.recordId, baseVersion: body.baseVersion },
        { title: body.title, body: body.body, vals: body.vals, notes: body.notes, tags: body.tags, refs: body.refs },
        actorOf(c),
        nowIso(),
      ),
    ),
  ),

  route('DELETE /api/records/:recordId', (c, { params, body }) => transact(c.get('db'), (t) => deleteRecord(t, params.recordId, body.baseVersion, actorOf(c), nowIso()))),

  route('GET /api/search', (c, { query }) => {
    const moduleId = query.moduleId === undefined ? null : Number(query.moduleId)
    // 横断で入口が画面なら、そのユーザーが非表示にしたモジュールを除く(テーブル VS の VS9。MCP は除かない = §2 の 15)
    const hiddenFor = moduleId === null && c.get('via') === 'screen' ? c.get('user').id : null
    return ok({ records: transactOk(c.get('db'), (t) => t.all(searchQuery(query.q, { moduleId, hiddenFor }))).map(listItem) })
  }),
]
