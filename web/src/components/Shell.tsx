import { useRef, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router'
import { menuGroups } from '../lib/menu'
import { useMe, useModules, useUsers } from '../lib/queries'

/**
 * 画面の枠: 上のバー(メニュー・戻る・題・設定のメニュー)と中身。v1 のヘッダーと同じ並び:
 * ハンバーガー = モジュールのドロワー(設定の類を入れない)・歯車 = 管理と設定
 */
export function Screen({ title, back, children }: { title: string; back?: string; children: ReactNode }) {
  const drawer = useRef<HTMLDialogElement>(null)
  return (
    <>
      <header className="topbar">
        <button type="button" className="icon" aria-label="メニュー" aria-haspopup="dialog" aria-controls="module-menu" onClick={() => drawer.current?.showModal()}>
          ☰
        </button>
        {back !== undefined && (
          <Link to={back} aria-label="戻る">
            ‹
          </Link>
        )}
        <h1>{title}</h1>
        <button type="button" className="icon" aria-label="管理と設定" popoverTarget="settings-menu">
          ⚙
        </button>
      </header>
      {/* ドロワーとポップオーバーは上のバーの外に置く(上のバーの字の大きさを受けない) */}
      <ModuleMenu ref={drawer} />
      <SettingsMenu />
      <main>{children}</main>
    </>
  )
}

/** モジュールのドロワー(モーダルの dialog。開くのは上のバーのボタン。Esc・外を押す・閉じるボタン・リンクを押すで閉じる) */
function ModuleMenu({ ref }: { ref: RefObject<HTMLDialogElement | null> }) {
  const close = () => ref.current?.close()
  return (
    <dialog
      ref={ref}
      id="module-menu"
      className="drawer"
      aria-label="モジュール"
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
        <nav aria-label="モジュール" onClick={(e) => (e.target as Element).closest('a') && close()}>
          <ModuleList />
        </nav>
      </div>
    </dialog>
  )
}

function ModuleList() {
  const me = useMe()
  const users = useUsers()
  const modules = useModules()
  if (modules.isPending || me.isPending || users.isPending) return <p className="hint">読み込み中…</p>
  if (modules.isError || me.isError || users.isError) return <p className="error">読み込めませんでした。</p>
  const hidden = users.data.users.find((u) => u.id === me.data.id)?.hiddenModuleIds ?? []
  const groups = menuGroups(modules.data.modules, hidden)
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

/** 歯車のメニュー(管理・設定。開くのは上のバーのボタン。ポップオーバーなので Esc と外を押すで閉じる) */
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
        </ul>
      </nav>
    </div>
  )
}

export function Loading() {
  return <p className="hint">読み込み中…</p>
}
