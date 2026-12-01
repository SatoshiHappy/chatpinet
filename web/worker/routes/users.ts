// ユーザーの一覧と非表示を書く(テーブル HD。データモデル §2.13)。誰でもどのユーザーの分でも書ける(要求 R4)。
// 結果の優先順は表の列の左から: パスの id と体(worker/http/define.ts = HD0・HD1)→ ユーザー(HD2)→ モジュール(HD3)
import { route } from '../http/define'
import { allHidden, allUsers, clearHidden, existingModuleIds, insertHidden, userExists } from '../db/hidden'
import { ok, transact, transactOk } from '../db/run'

export const userRoutes = [
  route('GET /api/users', (c) => {
    const { users, hidden } = transactOk(c.get('db'), (t) => ({ users: t.all(allUsers()), hidden: t.all(allHidden()) }))
    const byUser = new Map<number, number[]>()
    for (const h of hidden) {
      const list = byUser.get(h.userId)
      if (list) list.push(h.moduleId)
      else byUser.set(h.userId, [h.moduleId])
    }
    return ok({ users: users.map((u) => ({ id: u.id, name: u.name, hiddenModuleIds: byUser.get(u.id) ?? [] })) })
  }),

  route('PUT /api/users/:userId/hidden-modules', (c, { params, body }) =>
    transact(c.get('db'), (t) => {
      if (!t.first(userExists(params.userId))) return t.refuse('not_found')
      if (t.all(existingModuleIds(body.moduleIds)).length !== body.moduleIds.length) return t.refuse('invalid_value')
      t.run(clearHidden(params.userId), insertHidden(params.userId, body.moduleIds))
      return ok({ id: params.userId })
    }),
  ),
]
