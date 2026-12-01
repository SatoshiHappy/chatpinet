// 管理の画面の小さな部品
import type { ReactNode } from 'react'
import { defineErrorText } from './define'

/** 上へ・下へ(name = 読み上げで何を動かすか) */
export function MoveButtons({ name, first, last, disabled, onMove }: { name: string; first: boolean; last: boolean; disabled: boolean; onMove: (delta: -1 | 1) => void }) {
  return (
    <span className="move">
      <button type="button" className="secondary" aria-label={`${name}を上へ`} disabled={disabled || first} onClick={() => onMove(-1)}>
        ↑
      </button>
      <button type="button" className="secondary" aria-label={`${name}を下へ`} disabled={disabled || last} onClick={() => onMove(1)}>
        ↓
      </button>
    </span>
  )
}

export function ArchivedBadge() {
  return <span className="badge">廃止</span>
}

/** 書き込みの結果(断りは alert、保存できたら status)。hint = invalid_body の断りに足すフォームごとの理由 */
export function Outcome({ error, saved, hint }: { error: unknown; saved: ReactNode; hint?: string }) {
  if (error)
    return (
      <p className="error" role="alert">
        {defineErrorText(error, hint)}
      </p>
    )
  return (
    <p className="hint" role="status">
      {saved}
    </p>
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="admin-section" aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  )
}
