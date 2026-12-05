// 設定の画面の保存(ユーザーごとの一覧で置き換える = テーブル HD・TB)。押した順に 1 つずつ送り(scope)、送っている間も押せる
// (画面は送っている途中の最後の一覧を出す)。保存できた一覧は手元の読みにも書き(読み直しが落ちても戻らない)、
// 続けて押した保存が無くなったら 1 回だけ読み直す(ほかの所の変更・断られたときの今の一覧を出す)
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { Res } from '../../shared/contracts'
import { api } from './api'
import { USERS_KEY } from './queries'

/** 設定の保存の鍵の頭(保存している間はユーザーを替えさせない) */
export const USER_SETTINGS_KEY = ['user-settings']

type Field = 'hiddenModuleIds' | 'tabModuleIds'

export function useUserListSave(userId: number, field: Field) {
  const client = useQueryClient()
  const mutationKey = [...USER_SETTINGS_KEY, field]
  return useMutation({
    mutationKey,
    scope: { id: field },
    mutationFn: (moduleIds: number[]) =>
      field === 'tabModuleIds'
        ? api('PUT /api/users/:userId/tab-modules', { params: { userId }, body: { moduleIds } })
        : api('PUT /api/users/:userId/hidden-modules', { params: { userId }, body: { moduleIds } }),
    onSuccess: (_res, moduleIds) =>
      client.setQueryData<Res<'GET /api/users'>>(USERS_KEY, (d) => d && { users: d.users.map((u) => (u.id === userId ? { ...u, [field]: moduleIds } : u)) }),
    // 終える保存もまだ数に入っている(1 = これが最後)
    onSettled: () => (client.isMutating({ mutationKey }) > 1 ? undefined : client.invalidateQueries({ queryKey: USERS_KEY })),
  })
}
