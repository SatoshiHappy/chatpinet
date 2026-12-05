// ユーザーの一覧と、非表示・画面下部のメニューを書く(テーブル HD・TB。データモデル §2.13・§2.18)。誰でもどのユーザーの分でも書ける(要求 R4)。
// 結果の優先順は表の列の左から: パスの id と体(worker/http/define.ts = HD0・HD1・TB0・TB1)→ ユーザー(HD2・TB2)→ モジュール(HD3・TB3)
import { route } from '../http/define'
import { allHidden, allTabs, allUsers, clearHidden, clearTabs, existingModuleIds, insertHidden, insertTabs, userExists } from '../db/user-modules'
import { ok, transact, transactOk, type Write } from '../db/run'

export const userRoutes = [
  route('GET /api/users', (c) => {
    const { users, hidden, tabs } = transactOk(c.get('db'), (t) => ({ users: t.all(allUsers()), hidden: t.all(allHidden()), tabs: t.all(allTabs()) }))
    const hiddenOf = groupByUser(hidden)
    const tabsOf = groupByUser(tabs)
    return ok({ users: users.map((u) => ({ id: u.id, name: u.name, hiddenModuleIds: hiddenOf.get(u.id) ?? [], tabModuleIds: tabsOf.get(u.id) ?? [] })) })
  }),

  route('PUT /api/users/:userId/hidden-modules', (c, { params, body }) => replaceModuleList(c.get('db'), params.userId, body.moduleIds, clearHidden, insertHidden)),
  // 廃止・非表示のモジュールも書ける(出すかは画面がデータモデル §2 の 17 で決める = TB4)
  route('PUT /api/users/:userId/tab-modules', (c, { params, body }) => replaceModuleList(c.get('db'), params.userId, body.moduleIds, clearTabs, insertTabs)),
]

/** ユーザーごとのモジュールの一覧を置き換える(HD・TB は同じ順で断る: ユーザー → モジュール) */
function replaceModuleList(
  db: Parameters<typeof transact>[0],
  userId: number,
  moduleIds: readonly number[],
  clear: (userId: number) => Write,
  insert: (userId: number, moduleIds: readonly number[]) => Write,
) {
  return transact(db, (t) => {
    if (!t.first(userExists(userId))) return t.refuse('not_found')
    if (t.all(existingModuleIds(moduleIds)).length !== moduleIds.length) return t.refuse('invalid_value')
    t.run(clear(userId), insert(userId, moduleIds))
    return ok({ id: userId })
  })
}

/** ユーザーの id ごとのモジュールの id(行の順のまま) */
function groupByUser(rows: readonly { userId: number; moduleId: number }[]) {
  const byUser = new Map<number, number[]>()
  for (const r of rows) {
    const list = byUser.get(r.userId)
    if (list) list.push(r.moduleId)
    else byUser.set(r.userId, [r.moduleId])
  }
  return byUser
}
