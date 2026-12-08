// 設定の「画面下部のメニュー」(見た目.md のホーム・データモデル §2 の 17・テーブル TB): 出す順に番号・マーク・名前と、前へ・後ろへ・外すのボタン。
// 足せるモジュールは「足す」で末尾に足す(上限の数まで。左端のホームは数えない)。押すたびにその人の一覧(この順)で置き換える(TB4。保存は lib/user-settings.ts)。
// 選んでいなければメニューの順の先頭(上限の数)を出し、初めて変えたときにその並びを選んだものとして保存する。空の一覧 = 選んでいない なので、
// 最後の 1 つは外せない(既定に戻すのは「選ぶのをやめる」)。廃止・非表示のモジュールは並びに出ないので送り返さない(非表示から戻しても戻らない)。
// 動かした・足した・外した後は、押したボタン(押せなくなれば隣のボタン)に焦点を戻し、結果を 1 回だけ読み上げる(modern-web-guidance の dynamic-sort)
import { ChevronDown, ChevronUp, List, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Res } from '../../../shared/contracts'
import { TAB_MODULES_MAX } from '../../../shared/module-looks'
import { nextAnnouncement } from '../../lib/announce'
import { errorText } from '../../lib/api'
import { moveTo } from '../../lib/home'
import { tabChoices } from '../../lib/tabs'
import { useUserListSave } from '../../lib/user-settings'
import { Button } from '../ui/button'
import { HeadingTile } from './HeadingTile'
import { ModuleMark } from './ModuleMark'

type Module = Res<'GET /api/modules'>['modules'][number]
const LIST = 'm-0 list-none rounded-surface bg-background p-0 shadow-card'

export function BottomMenuPicker({ userId, hiddenIds, tabIds, modules }: { userId: number; hiddenIds: readonly number[]; tabIds: readonly number[]; modules: readonly Module[] }) {
  const save = useUserListSave(userId, 'tabModuleIds')
  const [announce, setAnnounce] = useState('')
  // 保存している間(読み直しを含む)は最後に押した並びを出す
  const stored = save.isPending ? save.variables : tabIds
  const unchosen = stored.length === 0
  const { chosen, rest } = tabChoices(modules, hiddenIds, stored)
  const ids = chosen.map((m) => m.id)
  const full = ids.length >= TAB_MODULES_MAX

  // 焦点を戻す先(data-focus の値。前から順に、あって押せるもの。無ければ見出し)。描いた後に 1 回だけ使う
  const section = useRef<HTMLElement>(null)
  const refocus = useRef<string[] | null>(null)
  useEffect(() => {
    if (refocus.current === null) return
    const keys = refocus.current
    refocus.current = null
    const find = (k: string) => section.current?.querySelector<HTMLElement>(`[data-focus="${k}"]:not(:disabled)`)
    ;(keys.map(find).find((e) => e) ?? section.current?.querySelector<HTMLElement>('h2'))?.focus()
  })
  const send = (moduleIds: number[], focus: string[], message: string) => {
    refocus.current = focus
    setAnnounce((prev) => nextAnnouncement(prev, message))
    save.mutate(moduleIds)
  }
  const move = (m: Module, i: number, to: number) => {
    const [first, second] = to < i ? ['up', 'down'] : ['down', 'up']
    send(moveTo(ids, i, to), [`${first}-${m.id}`, `${second}-${m.id}`], `${m.label}を ${to + 1} 番目にしました`)
  }
  const neighbors = (kind: string, list: readonly { id: number }[], i: number) => [list[i + 1], list[i - 1]].flatMap((n) => (n ? [`${kind}-${n.id}`] : []))
  const restNote = !full ? `(あと ${TAB_MODULES_MAX - ids.length} つ)` : unchosen ? `(今は先頭の ${TAB_MODULES_MAX} つです。外すと足せます)` : `(${TAB_MODULES_MAX} つ選んでいます。外すと足せます)`

  return (
    <section ref={section} aria-labelledby="bottom-menu-title" className="mb-6">
      <h2 id="bottom-menu-title" tabIndex={-1} className="mt-4 mb-0.5 text-head font-bold outline-none">
        <HeadingTile icon={List} color="purple" />
        画面下部のメニュー
      </h2>
      <p className="mt-0 mb-2 text-label text-muted-foreground">
        ホームとモジュールの一覧の下に、ホームに続けて出すモジュール({TAB_MODULES_MAX} つまで・この順)。押すたびに保存します。{unchosen && '今はメニューの順の先頭のモジュールを出しています。'}
      </p>
      {chosen.length === 0 ? (
        <p className="text-label text-muted-foreground">{rest.length === 0 ? '出せるモジュールがありません。' : '選んだモジュールは、どれも非表示か廃止です。下から足してください。'}</p>
      ) : (
        <ul aria-labelledby="bottom-menu-title" className={LIST}>
          {chosen.map((m, i) => (
            <PickerRow key={m.id} module={m} first={i === 0} number={i + 1}>
              <Button variant="icon" data-focus={`up-${m.id}`} aria-label={`${m.label}を前へ`} disabled={i === 0} onClick={() => move(m, i, i - 1)}>
                <ChevronUp className="size-5" />
              </Button>
              <Button variant="icon" data-focus={`down-${m.id}`} aria-label={`${m.label}を後ろへ`} disabled={i === chosen.length - 1} onClick={() => move(m, i, i + 1)}>
                <ChevronDown className="size-5" />
              </Button>
              <Button
                variant="icon"
                data-focus={`remove-${m.id}`}
                aria-label={`${m.label}を画面下部のメニューから外す`}
                disabled={chosen.length === 1}
                onClick={() => send(ids.filter((id) => id !== m.id), neighbors('remove', chosen, i), `${m.label}を外しました`)}
              >
                <X className="size-5" />
              </Button>
            </PickerRow>
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <>
          <h3 className="mt-4 mb-1.5 text-label font-bold text-muted-foreground">足せるモジュール{restNote}</h3>
          <ul aria-label="足せるモジュール" className={LIST}>
            {rest.map((m, j) => (
              <PickerRow key={m.id} module={m} first={j === 0}>
                <Button
                  variant="tonal"
                  data-focus={`add-${m.id}`}
                  aria-label={`${m.label}を足す`}
                  disabled={full}
                  onClick={() => send([...ids, m.id], [...neighbors('add', rest, j), `remove-${m.id}`], `${m.label}を足しました(${ids.length + 1} 番目)`)}
                >
                  <Plus className="size-4" />
                  足す
                </Button>
              </PickerRow>
            ))}
          </ul>
        </>
      )}
      {!unchosen && (
        <Button variant="text" onClick={() => send([], [], `メニューの順の先頭 ${TAB_MODULES_MAX} つに戻しました`)}>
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

/** 1 行: 番号(並びだけ)・マーク・名前と、行の操作 */
function PickerRow({ module, first, number, children }: { module: Module; first: boolean; number?: number; children: ReactNode }) {
  return (
    <li className={`flex min-h-13 items-center gap-2 pr-1.5 pl-3 ${first ? '' : 'dotted-top'}`}>
      {number !== undefined && <span className="grid size-5 place-items-center rounded-full bg-chip text-note font-bold text-primary">{number}</span>}
      <ModuleMark module={module} size="row" />
      <span className="min-w-0 flex-1 truncate text-body">{module.label}</span>
      {children}
    </li>
  )
}
