// 画面下部のメニュー(見た目.md のホーム・データモデル §2 の 17): 左端にいつもホーム、続けて自分で選んだモジュール(上限 4 つ。選んでいなければメニューの順の先頭)。
// どのモジュールの画面からもホームへ戻れるようにホームを置く(2026-12-05 利用者)。
// ホーム・モジュールの一覧・レコードの画面に出す。今のモジュールは aria-current・太字・マークの札で示す(色だけで示さない)。
// aria-current は、そのモジュールの一覧を開いていれば page、そのモジュールのレコードを開いていれば true(今の画面はその一覧ではないため)。
// 上の角を丸めた白い板(ふんわりの影)。今のモジュールのマークは開いたときに跳ねる(styles.css の .bottom-tabs)
import { House } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { tabModules } from '../../lib/tabs'
import { useModules, useMyUser } from '../../lib/queries'
import { ModuleMark } from './ModuleMark'

const ITEM =
  'flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 pt-1.5 pb-1 text-note text-muted-foreground no-underline aria-[current=page]:font-bold aria-[current=page]:text-foreground aria-[current=true]:font-bold aria-[current=true]:text-foreground'

export function BottomTabs({ current, hidden }: { current: number | null; hidden: boolean }) {
  const my = useMyUser()
  const modules = useModules()
  const { pathname } = useLocation()
  if (my.isPending || my.isError || !modules.data) return null
  const tabs = tabModules(modules.data.modules, my.hiddenIds, my.tabIds)
  return (
    <nav aria-label="画面下部のメニュー" data-hidden={hidden} className="bottom-tabs fixed inset-x-0 bottom-0 z-10 rounded-t-surface bg-background shadow-tabs">
      <ul className="m-0 mx-auto grid max-w-150 list-none grid-cols-5 p-0">
        <li className="min-w-0">
          <Link to="/" aria-current={current === null ? 'page' : undefined} className={ITEM}>
            <span aria-hidden="true" data-module-color="unset" className={`module-mark grid h-7.5 w-8.5 shrink-0 place-items-center rounded-control ${current === null ? 'bg-(--mc-bg)' : ''}`}>
              <House className="size-5" strokeWidth={1.8} />
            </span>
            <span className="w-full truncate text-center">ホーム</span>
          </Link>
        </li>
        {tabs.map((m) => (
          <li key={m.id} className="min-w-0">
            <Link to={`/m/${m.id}`} aria-current={m.id !== current ? undefined : pathname === `/m/${m.id}` ? 'page' : 'true'} className={ITEM}>
              <ModuleMark module={m} size="tab" tile={m.id === current} />
              <span className="w-full truncate text-center">{m.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
