// 画面下部のメニュー(見た目.md のホーム・データモデル §2 の 17): 自分で選んだモジュール(選んでいなければメニューの順の先頭 5 つ)。
// ホームとモジュールの一覧にだけ出す(2026-12-04 利用者)。今のモジュールは aria-current・太字・マークの札で示す(色だけで示さない)。
// 上の角を丸めた白い板(ふんわりの影)。今のモジュールのマークは開いたときに跳ねる(styles.css の .bottom-tabs)
import { Link } from 'react-router'
import { tabModules } from '../../lib/tabs'
import { useModules, useMyUser } from '../../lib/queries'
import { ModuleMark } from './ModuleMark'

export function BottomTabs({ current, hidden }: { current: number | null; hidden: boolean }) {
  const my = useMyUser()
  const modules = useModules()
  if (my.isPending || my.isError || !modules.data) return null
  const tabs = tabModules(modules.data.modules, my.hiddenIds, my.tabIds)
  if (tabs.length === 0) return null
  return (
    <nav aria-label="画面下部のメニュー" data-hidden={hidden} className="bottom-tabs fixed inset-x-0 bottom-0 z-10 rounded-t-surface bg-background shadow-[0_-4px_18px_rgb(20_80_55/0.08)]">
      <ul className="m-0 mx-auto grid max-w-150 list-none grid-cols-5 p-0">
        {tabs.map((m) => (
          <li key={m.id} className="min-w-0">
            <Link
              to={`/m/${m.id}`}
              aria-current={m.id === current ? 'page' : undefined}
              className="flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 pt-1.5 pb-1 text-note text-muted-foreground no-underline aria-[current=page]:font-bold aria-[current=page]:text-foreground"
            >
              <ModuleMark module={m} size="tab" tile={m.id === current} />
              <span className="w-full truncate text-center">{m.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
