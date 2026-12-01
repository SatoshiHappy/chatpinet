// 保存条件を書く・読む(テーブル SS。データモデル §2.12)。自分のものだけ(保存条件はユーザーごと = 要求 §5)
import type { ConditionGroup } from '../../shared/contracts/condition'
import { nowIso } from '../../shared/dates'
import { route } from '../http/define'
import { moduleById } from '../db/modules'
import { ok, transact, transactOk, type Tx } from '../db/run'
import { deleteSavedSearch, insertSavedSearch, savedSearchById, savedSearchByName, savedSearchesOfUser, updateSavedSearch } from '../db/saved-searches'
import { conditionIssues, loadContext } from '../services/condition'

/** 名前の重なりの後の検査(SS4 モジュール → SS5 条件と並び)。null = 通す */
function checkTarget(t: Tx, moduleId: number | null, condition: ConditionGroup, sortField: string | null) {
  if (moduleId !== null && !t.first(moduleById(moduleId))) return t.refuse('invalid_value') // SS4
  const issues = conditionIssues(condition, sortField, loadContext(t, moduleId, condition))
  return issues.length > 0 ? t.refuse('invalid_condition', { issues }) : null // SS5
}

export const savedSearchRoutes = [
  route('GET /api/saved-searches', (c) =>
    ok({
      savedSearches: transactOk(c.get('db'), (t) => t.all(savedSearchesOfUser(c.get('user').id))).map((r) => ({
        id: r.id,
        name: r.name,
        moduleId: r.module_id,
        condition: JSON.parse(r.condition) as ConditionGroup,
        sortField: r.sort_field,
        sortDirection: r.sort_direction,
        showOnHome: r.show_on_home === 1,
        homeCount: r.home_count,
        sortOrder: r.sort_order,
      })),
    }),
  ),

  route('POST /api/saved-searches', (c, { body }) =>
    transact(c.get('db'), (t) => {
      const userId = c.get('user').id
      if (t.first(savedSearchByName(userId, body.name))) return t.refuse('duplicate_name') // SS3
      const v = {
        name: body.name,
        moduleId: body.moduleId ?? null,
        condition: body.condition,
        sortField: body.sortField ?? 'updated_at',
        sortDirection: body.sortDirection ?? 'desc',
        showOnHome: body.showOnHome ?? false,
        homeCount: body.homeCount ?? 5,
        sortOrder: body.sortOrder ?? null,
      }
      const refused = checkTarget(t, v.moduleId, v.condition, v.sortField)
      if (refused) return refused
      const [w] = t.run(insertSavedSearch(userId, { ...v, condition: JSON.stringify(v.condition) }, nowIso()))
      return ok({ id: w.lastRowId }) // SS6
    }),
  ),

  route('PATCH /api/saved-searches/:savedSearchId', (c, { params, body }) =>
    transact(c.get('db'), (t) => {
      const userId = c.get('user').id
      const row = t.first(savedSearchById(params.savedSearchId))
      if (!row || row.user_id !== userId) return t.refuse('not_found') // SS2
      const name = body.name ?? row.name
      const same = t.first(savedSearchByName(userId, name))
      if (same && same.id !== row.id) return t.refuse('duplicate_name') // SS3
      // 直した後の全体を検査する(モジュールを替えたら条件も見直す = §2.12)
      const v = {
        name,
        moduleId: body.moduleId === undefined ? row.module_id : body.moduleId,
        condition: body.condition ?? (JSON.parse(row.condition) as ConditionGroup),
        sortField: body.sortField ?? row.sort_field,
        sortDirection: body.sortDirection ?? row.sort_direction,
        showOnHome: body.showOnHome ?? row.show_on_home === 1,
        homeCount: body.homeCount ?? row.home_count,
        sortOrder: body.sortOrder ?? row.sort_order,
      }
      const refused = checkTarget(t, v.moduleId, v.condition, v.sortField)
      if (refused) return refused
      t.run(updateSavedSearch(row.id, { ...v, condition: JSON.stringify(v.condition) }, nowIso()))
      return ok({ id: row.id }) // SS6
    }),
  ),

  route('DELETE /api/saved-searches/:savedSearchId', (c, { params }) =>
    transact(c.get('db'), (t) => {
      const row = t.first(savedSearchById(params.savedSearchId))
      if (!row || row.user_id !== c.get('user').id) return t.refuse('not_found') // SS2
      t.run(deleteSavedSearch(row.id))
      return ok({ id: row.id }) // SS7
    }),
  ),
]
