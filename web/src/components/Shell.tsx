import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router'
import { menuGroups } from '../lib/menu'
import { useHideOnScroll } from '../lib/hide-on-scroll'
import { useMe, useModules, useUsers } from '../lib/queries'
import { BottomTabs } from './app/BottomTabs'
import { Brand } from './app/Brand'

/**
 * 画面の枠: 上のバー(メニュー・戻る・題・設定のメニュー)と中身。v1 のヘッダーと同じ並び:
 * ハンバーガー = モジュールのドロワー(設定の類を入れない)・歯車 = 管理と設定とログアウト。
 * brand = ホーム: 題の代わりにロゴと「ChatPinet」(押すとホーム)を出し、上のバーを検索の面と同じ薄緑にする。
 * tabs を渡した画面(ホーム = null・モジュールの一覧 = そのモジュールの id)は下のタブを出し、下へ読み進める間は上のバーと下のタブを隠す
 */
export function Screen({ title, back, tabs, brand = false, children }: { title: string; back?: string; tabs?: number | null; brand?: boolean; children: ReactNode }) {
  const withTabs = tabs !== undefined
  const hidden = useHideOnScroll(44) && withTabs
  const drawer = useRef<HTMLDialogElement>(null)
  // 開いている間だけ中身を出す(閉じたままなら、メニューの読み込みを画面ごとにしない)
  const [menuOpen, setMenuOpen] = useState(false)
  return (
    <>
      <header className="topbar" data-hidden={hidden} data-brand={brand || undefined}>
        <button type="button" className="icon" aria-label="メニュー" aria-haspopup="dialog" aria-controls="module-menu" onClick={() => {
            setMenuOpen(true)
            drawer.current?.showModal()
          }}
        >
          ☰
        </button>
        {back !== undefined && (
          <Link to={back} aria-label="戻る">
            ‹
          </Link>
        )}
        <h1>{brand ? <Brand title={title} /> : title}</h1>
        <button type="button" className="icon" aria-label="管理と設定" popoverTarget="settings-menu">
          ⚙
        </button>
      </header>
      {/* ドロワーとポップオーバーは上のバーの外に置く(上のバーの字の大きさを受けない) */}
      <ModuleMenu ref={drawer} open={menuOpen} onClose={() => setMenuOpen(false)} />
      <SettingsMenu />
      <main data-tabs={withTabs || undefined}>{children}</main>
      {withTabs && <BottomTabs current={tabs} hidden={hidden} />}
    </>
  )
}

/** モジュールのドロワー(モーダルの dialog。開くのは上のバーのボタン。Esc・外を押す・閉じるボタン・リンクを押すで閉じる) */
function ModuleMenu({ ref, open, onClose }: { ref: RefObject<HTMLDialogElement | null>; open: boolean; onClose: () => void }) {
  const close = () => ref.current?.close()
  return (
    <dialog
      ref={ref}
      id="module-menu"
      className="drawer"
      aria-label="モジュール"
      onClose={onClose}
      onClick={(e) => {
        // dialog の外(::backdrop)を押すと、要素そのものが押されたことになる
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="drawer-sheet">
        <div className="drawer-head">
          <span>ChatPinet</span>
          <button type="button" className="icon" aria-label="閉じる" autoFocus onClick={close}>
            ×
          </button>
        </div>
        {open && <ModuleList onLink={close} />}
      </div>
    </dialog>
  )
}

/** メニューのモジュール。読み込みの間は aria-busy */
function ModuleList({ onLink }: { onLink: () => void }) {
  const me = useMe()
  const users = useUsers()
  const modules = useModules()
  const loading = modules.isPending || me.isPending || users.isPending
  // 開くたびに読み直すので、読み直しの間も busy(古い一覧を読み終えた形で見せない)
  const busy = loading || modules.isFetching || me.isFetching || users.isFetching
  return (
    <nav aria-label="モジュール" aria-busy={busy} onClick={(e) => (e.target as Element).closest('a') && onLink()}>
      {loading ? <p className="hint">読み込み中…</p> : modules.isError || me.isError || users.isError ? <p className="error">読み込めませんでした。</p> : <Groups modules={modules.data.modules} hidden={users.data.users.find((u) => u.id === me.data.id)?.hiddenModuleIds ?? []} />}
    </nav>
  )
}

function Groups({ modules, hidden }: { modules: Parameters<typeof menuGroups>[0]; hidden: readonly number[] }) {
  const groups = menuGroups(modules, hidden)
  if (groups.length === 0) return <p className="empty">出すモジュールがありません(管理の画面か AI から作れます。設定で表示を選べます)。</p>
  return groups.map((g) => (
    <section key={g.category} aria-label={g.category || 'カテゴリなし'}>
      {g.category !== '' && <h2>{g.category}</h2>}
      <ul className="list">
        {g.modules.map((m) => (
          <li key={m.id}>
            <Link to={`/m/${m.id}`}>{m.label}</Link>
          </li>
        ))}
      </ul>
    </section>
  ))
}

/** 歯車のメニュー(管理・設定・ログアウト = v1 と同じ。開くのは上のバーのボタン。ポップオーバーなので Esc と外を押すで閉じる) */
function SettingsMenu() {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div ref={ref} id="settings-menu" className="popover-menu" popover="auto">
      <nav aria-label="管理と設定" onClick={(e) => (e.target as Element).closest('a') && ref.current?.hidePopover()}>
        <ul className="list">
          <li>
            <Link to="/admin">モジュールとフィールドの管理</Link>
          </li>
          <li>
            <Link to="/settings">設定</Link>
          </li>
          <li>
            {/* Cloudflare Access のログアウト(アプリのドメインの /cdn-cgi/access/logout。Access の全部のアプリのセッションを終える。開発用のログインには無い) */}
            <a href="/cdn-cgi/access/logout">ログアウト</a>
          </li>
        </ul>
      </nav>
    </div>
  )
}

export function Loading() {
  return <p className="hint">読み込み中…</p>
}
