// 設定の画面: ユーザーごとのモジュールの表示・非表示(要求 R4・テーブル HD)。誰でもどのユーザーの分でも切り替えられる。
// 切り替えるたびにその人の一覧の全体を送る(廃止したモジュールの非表示はそのまま送り返す)
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Loading, Screen } from '../components/Shell'
import { api, errorText } from '../lib/api'
import { useMe, useModules, useUsers } from '../lib/queries'

const USERS = ['GET /api/users']

export function Settings() {
  return (
    <Screen title="設定" back="/">
      <HiddenModules />
    </Screen>
  )
}

function HiddenModules() {
  const me = useMe()
  const users = useUsers()
  const modules = useModules()
  const [picked, setPicked] = useState<number | null>(null)
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: (v: { userId: number; moduleIds: number[] }) => api('PUT /api/users/:userId/hidden-modules', { params: { userId: v.userId }, body: { moduleIds: v.moduleIds } }),
    // 断られても読み直す(ほかの所で消えたモジュール・変わった一覧を出す)
    onSettled: () => client.invalidateQueries({ queryKey: USERS }),
  })
  if (me.isPending || users.isPending || modules.isPending) return <Loading />
  if (me.isError || users.isError || modules.isError) return <p className="error">読み込めませんでした。</p>
  const userId = picked ?? me.data.id
  const user = users.data.users.find((u) => u.id === userId)
  // 保存している間(読み直しを含む = onSettled の Promise を待つ)は押した値を出す(TanStack Query の画面で出す楽観的な更新)
  const hidden = save.isPending && save.variables.userId === userId ? save.variables.moduleIds : (user?.hiddenModuleIds ?? [])
  const shown = modules.data.modules.filter((m) => !m.archived)
  // 書いて読み直すまで止める(古い一覧から次の切り替えを作ると、前の切り替えを戻してしまう)
  const busy = save.isPending || users.isFetching
  const toggle = (moduleId: number, show: boolean) =>
    save.mutate({ userId, moduleIds: show ? hidden.filter((id) => id !== moduleId) : [...hidden, moduleId] })
  return (
    <section aria-labelledby="hidden-modules-title">
      <h2 id="hidden-modules-title">表示するモジュール</h2>
      <p className="hint">外したモジュールは、その人のメニュー・全体の検索・ホームに出なくなります。モジュールのページを URL で開くことと、AI からの読み書きはできます。</p>
      <div className="field">
        <label htmlFor="settings-user">誰の設定</label>
        <select id="settings-user" value={userId} onChange={(e) => setPicked(Number(e.target.value))} disabled={busy}>
          {users.data.users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.id === me.data.id ? `${u.name}(自分)` : u.name}
            </option>
          ))}
        </select>
      </div>
      {save.error && (
        <p className="error" role="alert">
          {errorText(save.error)}
        </p>
      )}
      {shown.length === 0 ? (
        <p className="empty">モジュールがまだありません。</p>
      ) : (
        <fieldset className="field choices">
          <legend className="visually-hidden">表示するモジュール</legend>
          {shown.map((m) => (
            <label key={m.id} className="choice">
              <input type="checkbox" checked={!hidden.includes(m.id)} disabled={busy} onChange={(e) => toggle(m.id, e.target.checked)} />
              {m.label}
            </label>
          ))}
        </fieldset>
      )}
    </section>
  )
}
