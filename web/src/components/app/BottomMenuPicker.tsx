// 設定の「画面下部のメニュー」(見た目.md のホーム・データモデル §2 の 17・テーブル TB): 出す順に番号・マーク・名前と、前へ・後ろへ・外すのボタン。
// 足せるモジュールは「足す」で末尾に足す(5 つまで)。押すたびにその人の一覧(この順)で置き換える(TB4)。選んでいなければメニューの順の先頭 5 つを出し、
// 初めて変えたときにその並びを選んだものとして保存する。廃止・非表示のモジュールは並びに出ないので送り返さない(非表示から戻しても画面下部のメニューには戻らない)。
// 保存は押した順に 1 つずつ送る(mutation の scope)。送っている間も押せ、最後に押した並びが残る(押せなくすると焦点が外れる)。
// 動かした・足した・外した後は、押したボタン(押せなくなれば隣のボタン)に焦点を戻し、結果を 1 回だけ読み上げる(modern-web-guidance の dynamic-sort)
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronUp, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Res } from '../../../shared/contracts'
import { TAB_MODULES_MAX } from '../../../shared/module-looks'
import { api, errorText } from '../../lib/api'
import { moveTo } from '../../lib/home'
import { tabChoices } from '../../lib/tabs'
import { Button } from '../ui/button'
import { ModuleMark } from './ModuleMark'

type Module = Res<'GET /api/modules'>['modules'][number]
const USERS = ['GET /api/users']
const HEADING = 'heading'

export function BottomMenuPicker({ userId, hiddenIds, tabIds, modules }: { userId: number; hiddenIds: readonly number[]; tabIds: readonly number[]; modules: readonly Module[] }) {
  const client = useQueryClient()
  const save = useMutation({
    scope: { id: 'tab-modules' },
    mutationFn: (moduleIds: number[]) => api('PUT /api/users/:userId/tab-modules', { params: { userId }, body: { moduleIds } }),
    // 保存できた並びは手元の読みにも書く(読み直しが落ちても、保存した並びを出す)
    onSuccess: (_res, moduleIds) =>
      client.setQueryData<Res<'GET /api/users'>>(USERS, (d) => d && { users: d.users.map((u) => (u.id === userId ? { ...u, tabModuleIds: moduleIds } : u)) }),
    // 断られても読み直す(ほかの所で消えたモジュールを外した並びを出す)
    onSettled: () => client.invalidateQueries({ queryKey: USERS }),
  })
  const [announce, setAnnounce] = useState('')
  // 保存している間(読み直しを含む)は最後に押した並びを出す
  const stored = save.isPending ? save.variables : tabIds
  const { chosen, rest } = tabChoices(modules, hiddenIds, stored)
  const ids = chosen.map((m) => m.id)
  const full = ids.length >= TAB_MODULES_MAX

  // 焦点を戻す先(前から順に、あって押せるもの)。描いた後に 1 回だけ使う
  const targets = useRef(new Map<string, HTMLElement>())
  const refocus = useRef<string[] | null>(null)
  useEffect(() => {
    if (refocus.current === null) return
    const keys = refocus.current
    refocus.current = null
    const el = keys.map((k) => targets.current.get(k)).find((e) => e && !(e as HTMLButtonElement).disabled)
    ;(el ?? targets.current.get(HEADING))?.focus()
  })
  const keep = (key: string) => (el: HTMLElement | null) => {
    if (el) targets.current.set(key, el)
    else targets.current.delete(key)
  }
  const send = (moduleIds: number[], focus: string[], message: string) => {
    refocus.current = focus
    // 同じ文が続いても読み上げるよう、前と同じなら末尾を変える
    setAnnounce((prev) => (prev === message ? `${message}\u00a0` : message))
    save.mutate(moduleIds)
  }
  const move = (m: Module, i: number, to: number) => {
    const [first, second] = to < i ? ['up', 'down'] : ['down', 'up']
    send(moveTo(ids, i, to), [`${first}-${m.id}`, `${second}-${m.id}`], `${m.label}を ${to + 1} 番目にしました`)
  }
  // 最後の 1 つを外すと空の一覧 = 選んでいない(§2 の 17)なので、メニューの順の先頭に戻る
  const remove = (m: Module, i: number) =>
    send(
      ids.filter((id) => id !== m.id),
      [`remove-${ids[i + 1]}`, `remove-${ids[i - 1]}`],
      ids.length === 1 ? `${m.label}を外しました。選んでいるものが無いので、メニューの順の先頭 ${TAB_MODULES_MAX} つに戻しました` : `${m.label}を外しました`,
    )
  const add = (m: Module, j: number) =>
    send([...ids, m.id], [`add-${rest[j + 1]?.id}`, `add-${rest[j - 1]?.id}`, `remove-${m.id}`], `${m.label}を足しました(${ids.length + 1} 番目)`)

  return (
    <section aria-labelledby="bottom-menu-title" className="mb-6">
      <h2 id="bottom-menu-title" tabIndex={-1} ref={keep(HEADING)} className="mt-4 mb-0.5 text-head font-bold outline-none">
        画面下部のメニュー
      </h2>
      <p className="mt-0 mb-2 text-label text-muted-foreground">
        ホームとモジュールの一覧の下に出すモジュール({TAB_MODULES_MAX} つまで・この順)。押すたびに保存します。{stored.length === 0 && '今はメニューの順の先頭のモジュールを出しています。'}
      </p>
      {chosen.length === 0 ? (
        <p className="text-label text-muted-foreground">{rest.length === 0 ? '出せるモジュールがありません。' : '選んだモジュールは、どれも非表示か廃止です。下から足してください。'}</p>
      ) : (
        <ul aria-labelledby="bottom-menu-title" className="m-0 list-none rounded-control border-2 border-border p-0 shadow-puffy">
          {chosen.map((m, i) => (
            <li key={m.id} className={`flex min-h-13 items-center gap-2 pr-1 pl-3 ${i > 0 ? 'dotted-top' : ''}`}>
              <span className="w-5 text-note text-muted-foreground">{i + 1}</span>
              <ModuleMark module={m} size="tab" />
              <span className="min-w-0 flex-1 truncate text-body">{m.label}</span>
              <Button variant="icon" ref={keep(`up-${m.id}`)} aria-label={`${m.label}を前へ`} disabled={i === 0} onClick={() => move(m, i, i - 1)}>
                <ChevronUp className="size-5" />
              </Button>
              <Button variant="icon" ref={keep(`down-${m.id}`)} aria-label={`${m.label}を後ろへ`} disabled={i === chosen.length - 1} onClick={() => move(m, i, i + 1)}>
                <ChevronDown className="size-5" />
              </Button>
              <Button variant="icon" ref={keep(`remove-${m.id}`)} aria-label={`${m.label}を画面下部のメニューから外す`} onClick={() => remove(m, i)}>
                <X className="size-5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <>
          <h3 className="mt-4 mb-1.5 text-label font-bold text-muted-foreground">
            足せるモジュール{!full ? `(あと ${TAB_MODULES_MAX - ids.length} つ)` : stored.length === 0 ? `(今は先頭の ${TAB_MODULES_MAX} つです。外すと足せます)` : `(${TAB_MODULES_MAX} つ選んでいます。外すと足せます)`}
          </h3>
          <ul aria-label="足せるモジュール" className="m-0 list-none rounded-control border-2 border-border p-0 shadow-puffy">
            {rest.map((m, j) => (
              <li key={m.id} className={`flex min-h-13 items-center gap-2 pr-2 pl-3 ${j > 0 ? 'dotted-top' : ''}`}>
                <ModuleMark module={m} size="tab" />
                <span className="min-w-0 flex-1 truncate text-body">{m.label}</span>
                <Button variant="tonal" ref={keep(`add-${m.id}`)} aria-label={`${m.label}を足す`} disabled={full} onClick={() => add(m, j)}>
                  <Plus className="size-4" />
                  足す
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {stored.length > 0 && (
        <Button variant="text" onClick={() => send([], [HEADING], `メニューの順の先頭 ${TAB_MODULES_MAX} つに戻しました`)}>
          選ぶのをやめる(メニューの順の先頭 {TAB_MODULES_MAX} つに戻す)
        </Button>
      )}
      <p role="status" className="visually-hidden">
        {announce}
      </p>
      {save.error && (
        <p className="error" role="alert">
          {errorText(save.error)}
        </p>
      )}
    </section>
  )
}
