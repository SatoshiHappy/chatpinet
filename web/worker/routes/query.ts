// 条件で探す(テーブル QS。データモデル §2.11)と、条件のタグの選び欄
import { route } from '../http/define'
import { moduleById } from '../db/modules'
import { allTags, listRowsByIds } from '../db/query'
import { ok, transact, transactOk } from '../db/run'
import { conditionIssues, loadContext, runQuery } from '../services/condition'

export const queryRoutes = [
  route('GET /api/tags', (c) => ok({ tags: transactOk(c.get('db'), (t) => t.all(allTags())) })),

  route('POST /api/records/query', (c, { body }) =>
    transact(c.get('db'), (t) => {
      const moduleId = body.moduleId ?? null
      if (moduleId !== null && !t.first(moduleById(moduleId))) return t.refuse('not_found') // QS2
      const issues = conditionIssues(body.condition, body.sortField, loadContext(t, moduleId, body.condition))
      if (issues.length > 0) return t.refuse('invalid_condition', { issues }) // QS3
      const matched = runQuery(t, {
        moduleId,
        // 横断で非表示を除くのは入口が画面のときだけ(QS5・§2 の 15)
        hiddenFor: moduleId === null && c.get('via') === 'screen' ? c.get('user').id : null,
        condition: body.condition,
        sortField: body.sortField ?? null,
        sortDirection: body.sortDirection ?? 'desc',
      })
      const offset = body.offset ?? 0
      const page = matched.slice(offset, offset + (body.limit ?? 50))
      const rows = new Map(t.all(listRowsByIds(page)).map((r) => [r.id, r]))
      return ok({
        total: matched.length,
        records: page.map((id) => {
          const r = rows.get(id)
          if (!r) throw new Error('query: 起きない(同じ tx で読んだ id)')
          return { id: r.id, moduleId: r.module_id, title: r.title, vals: JSON.parse(r.vals) as Record<string, unknown>, version: r.version, updatedAt: r.updated_at }
        }),
      })
    }),
  ),
]
