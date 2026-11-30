import type { ReactNode } from 'react'
import { Link } from 'react-router'

/** 画面の枠: 上の帯(戻る・題)と中身 */
export function Screen({ title, back, children }: { title: string; back?: string; children: ReactNode }) {
  return (
    <>
      <header className="topbar">
        {back !== undefined && (
          <Link to={back} aria-label="戻る">
            ‹
          </Link>
        )}
        <h1>{title}</h1>
      </header>
      <main>{children}</main>
    </>
  )
}

export function Loading() {
  return <p className="hint">読み込み中…</p>
}
