// 設定の画面: ユーザーごとの画面下部のメニュー(データモデル §2 の 17・テーブル TB)と、モジュールの表示・非表示(要求 R4・テーブル HD)。
// 誰でもどのユーザーの分でも変えられる。表示・非表示は切り替えるたびにその人の一覧の全体を送る(廃止したモジュールの非表示はそのまま送り返す)
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { BottomMenuPicker } from '../components/app/BottomMenuPicker'
import { UserSelect } from '../components/app/UserSelect'
import { Loading, Screen } from '../components/Shell'
import type { Res } from '../../shared/contracts'
import { api, errorText } from '../lib/api'
import { useMe, useModules, useUsers } from '../lib/queries'

type Module = Res<'GET /api/modules'>['modules'][number]

const USERS = ['GET /api/users']

export function Settings() {
  return (
    <Screen title="設定" back="/">
      <SettingsBody />
    </Screen>
  )
}

function SettingsBody() {
  const me = useMe()
  const users = useUsers()
  const modules = useModules()
  const [picked, setPicked] = useState<number | null>(null)
  // 保存している間はユーザーを替えさせない(送っている途中の断りを、別のユーザーの画面に出したり、出せずに捨てたりしない)
  const saving = useIsMutating() > 0
  if (me.isPending || users.isPending || modules.isPending) return <Loading />
  if (me.isError || users.isError || modules.isError) return <p className="error">読み込めませんでした。</p>
  const userId = picked ?? me.data.id
  const user = users.data.users.find((u) => u.id === userId)
  return (
    <>
      <UserSelect users={users.data.users} meId={me.data.id} value={userId} onChange={setPicked} disabled={saving} />
      {/* ユーザーを替えたら、前のユーザーの断りを残さない */}
      <BottomMenuPicker key={userId} userId={userId} hiddenIds={user?.hiddenModuleIds ?? []} tabIds={user?.tabModuleIds ?? []} modules={modules.data.modules} />
      <HiddenModules key={userId} userId={userId} savedHidden={user?.hiddenModuleIds ?? []} modules={modules.data.modules} />
    </>
  )
}

function HiddenModules({ userId, savedHidden, modules }: { userId: number; savedHidden: readonly number[]; modules: readonly Module[] }) {
  const users = useUsers()
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: (v: { userId: number; moduleIds: number[] }) => api('PUT /api/users/:userId/hidden-modules', { params: { userId: v.userId }, body: { moduleIds: v.moduleIds } }),
    // 断られても読み直す(ほかの所で消えたモジュール・変わった一覧を出す)
    onSettled: () => client.invalidateQueries({ queryKey: USERS }),
  })
  // 保存している間(読み直しを含む = onSettled の Promise を待つ)は押した値を出す(TanStack Query の画面で出す楽観的な更新)
  const hidden = save.isPending && save.variables.userId === userId ? save.variables.moduleIds : savedHidden
  const shown = modules.filter((m) => !m.archived)
  // 書いて読み直すまで止める(古い一覧から次の切り替えを作ると、前の切り替えを戻してしまう)
  const busy = save.isPending || users.isFetching
  const toggle = (moduleId: number, show: boolean) =>
    save.mutate({ userId, moduleIds: show ? hidden.filter((id) => id !== moduleId) : [...hidden, moduleId] })
  return (
    <section aria-labelledby="hidden-modules-title">
      <h2 id="hidden-modules-title">表示するモジュール</h2>
      <p className="hint">外したモジュールは、その人のメニュー・全体の検索・ホームに出なくなります。モジュールのページを URL で開くことと、AI からの読み書きはできます。</p>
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
