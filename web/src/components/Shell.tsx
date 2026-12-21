import { ChevronLeft, Menu, Settings } from 'lucide-react'
import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router'
import type { BackState } from '../lib/back'
import { lightDismiss } from '../lib/dialog'
import { menuGroups } from '../lib/menu'
import { useHideOnScroll } from '../lib/hide-on-scroll'
import { useModules, useMyUser } from '../lib/queries'
import type { TabScreen } from '../lib/tabs'
import type { Res } from '../../shared/contracts'
import { BottomTabs } from './app/BottomTabs'
import { BrandMark } from './app/Brand'
import { ModuleMark } from './app/ModuleMark'

/**
 * 画面の枠: 上のバー(メニュー・戻る・題・設定のメニュー)と中身。v1 のヘッダーと同じ並び:
 * ハンバーガー = モジュールのドロワー(設定の類を入れない)・歯車 = 管理と設定とログアウト。
 * 上のバーは薄い緑の面で下の縁が波(見た目.md の崩しの 1)。固定せず中身と一緒に流れる。題は左寄せ・ボタンは地の無いアイコン(見た目.md の「画面: 一覧とレコード」)。
 * tone = 'soft'(ホーム): 上のバーを上に固定して中身の一番上の薄緑の面(検索の面。こちらが波)とつなげ、下へ読み進める間は上のバーと画面下部のメニューを隠す。
 * tabs を渡した画面(ホーム・モジュールの一覧・レコード = lib/tabs.ts の TabScreen)は画面下部のメニューを出す
 */
export function Screen({ title, back, tabs, tone, children }: { title: ReactNode; back?: string | BackState; tabs?: TabScreen; tone?: 'soft'; children: ReactNode }) {
  const backLink = typeof back === 'string' ? { back } : back
  const bar = useRef<HTMLElement>(null)
  const hidden = useHideOnScroll(bar) && tabs !== undefined && tone === 'soft'
  const drawer = useRef<HTMLDialogElement>(null)
  // 開いている間だけ中身を出す(閉じたままなら、メニューの読み込みを画面ごとにしない)
  const [menuOpen, setMenuOpen] = useState(false)
  return (
    <>
      <header ref={bar} className="topbar" data-hidden={hidden} data-tone={tone}>
        <button type="button" className="icon" data-variant="icon" aria-label="メニュー" aria-haspopup="dialog" aria-controls="module-menu" onClick={() => {
            setMenuOpen(true)
            drawer.current?.showModal()
          }}
        >
          <Menu className="size-5.5" strokeWidth={2.2} aria-hidden />
        </button>
        {backLink !== undefined && (
          <Link to={backLink.back} state={backLink.state} className="icon" aria-label="戻る">
            <ChevronLeft className="size-5.5" strokeWidth={2.4} aria-hidden />
          </Link>
        )}
        <h1>{title}</h1>
        <button type="button" className="icon" data-variant="icon" aria-label="管理と設定" popoverTarget="settings-menu">
          <Settings className="size-5.5" strokeWidth={2} aria-hidden />
        </button>
      </header>
      {/* ドロワーとポップオーバーは上のバーの外に置く(上のバーの字の大きさを受けない) */}
      <ModuleMenu ref={drawer} open={menuOpen} onClose={() => setMenuOpen(false)} />
      <SettingsMenu />
      <main data-tabs={tabs !== undefined || undefined}>{children}</main>
      {tabs !== undefined && <BottomTabs screen={tabs} hidden={hidden} />}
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
      onClick={lightDismiss}
    >
      <div className="drawer-sheet">
        {/* 頭は上のバーと同じ薄い緑の波・ロゴと題はホームの上のバーと同じ形(2026-12-12 利用者がモックの案 B・幅 272 を選んだ) */}
        <div className="drawer-head">
          <BrandMark title="ChatPinet" />
          <button type="button" className="icon" data-variant="icon" aria-label="閉じる" autoFocus onClick={close}>
            ×
          </button>
        </div>
        {open && <ModuleList />}
      </div>
    </dialog>
  )
}

/** メニューのモジュール。読み込みの間は aria-busy */
function ModuleList() {
  const my = useMyUser()
  const modules = useModules()
  const loading = modules.isPending || my.isPending
  // 開くたびに読み直すので、読み直しの間も busy(古い一覧を読み終えた形で見せない)
  const busy = loading || modules.isFetching || my.reading
  return (
    <nav aria-label="モジュール" aria-busy={busy}>
      {loading ? <p className="hint">読み込み中…</p> : modules.isError || my.isError ? <p className="error">読み込めませんでした。</p> : <Groups modules={modules.data.modules} hidden={my.hiddenIds} />}
    </nav>
  )
}

type Module = Res<'GET /api/modules'>['modules'][number]

function Groups({ modules, hidden }: { modules: readonly Module[]; hidden: readonly number[] }) {
  const groups = menuGroups(modules, hidden)
  if (groups.length === 0) return <p className="empty">出すモジュールがありません(管理の画面か AI から作れます。設定で表示を選べます)。</p>
  return groups.map((g) => (
    <section key={g.category} aria-label={g.category || 'カテゴリなし'}>
      {g.category !== '' && <h2>{g.category}</h2>}
      <ul className="list">
        {g.modules.map((m) => (
          <li key={m.id}>
            <Link to={`/m/${m.id}`}>
              <ModuleMark module={m} size="row" />
              {m.label}
            </Link>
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
