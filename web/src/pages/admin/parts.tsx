// 管理の画面の小さな部品
import { Archive, type LucideIcon } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { HeadingTile } from '../../components/app/HeadingTile'
import { defineErrorText, useDefine } from './define'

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

/** 書き込みの断り(無ければ出さない)。hint = invalid_body の断りに足すフォームごとの理由 */
export function Refusal({ error, hint }: { error: unknown; hint?: string }) {
  if (!error) return null
  return (
    <p className="error" role="alert">
      {defineErrorText(error, hint)}
    </p>
  )
}

/** まとまり。見出しの頭のタイルは見出しの意味で選ぶ(見た目.md の「画面への当て方」。color を省くと緑) */
export function Section({ title, icon, color, children }: { title: string; icon: LucideIcon; color?: Parameters<typeof HeadingTile>[0]['color']; children: ReactNode }) {
  return (
    <section className="admin-section" aria-label={title}>
      <h2>
        <HeadingTile icon={icon} color={color} />
        {title}
      </h2>
      {children}
    </section>
  )
}

/** モジュール・フィールドの名前の欄(形は契約の name と同じ = データモデル §2 の 5) */
export function NameInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="field">
      <label htmlFor={id}>名前(英小文字・数字・_)</label>
      <input id={id} required pattern="[a-z][a-z0-9_]*" maxLength={64} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

/** 廃止と、廃止をやめる(モジュール・フィールド)。note = 今の状態の説明。toggle = archived を送る */
export function ArchiveSection({ archived, note, archiveLabel, toggle }: { archived: boolean; note: string; archiveLabel: string; toggle: (archived: boolean) => Promise<unknown> }) {
  const save = useDefine()
  return (
    <Section title="廃止" icon={Archive} color="red">
      <p className="hint">{note}</p>
      <Refusal error={save.error} />
      <button type="button" className="secondary" disabled={save.isPending} onClick={() => save.mutate(() => toggle(!archived))}>
        {archived ? '廃止をやめる' : archiveLabel}
      </button>
    </Section>
  )
}

/** その場で名前を直す 1 行(ブロック・選択肢)。children = 保存の後ろに並べるボタン */
export function RenameRow({ formName, inputName, current, rename, children }: { formName: string; inputName: string; current: string; rename: (v: string) => Promise<unknown>; children?: ReactNode }) {
  const save = useDefine()
  const [value, setValue] = useState(current)
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate(() => rename(value))
  }
  return (
    <form onSubmit={onSubmit} className="inline" aria-label={formName}>
      <input aria-label={inputName} required maxLength={200} value={value} onChange={(e) => setValue(e.target.value)} />
      <button type="submit" className="secondary" disabled={save.isPending || value === current}>
        保存
      </button>
      {children}
      <Refusal error={save.error} />
    </form>
  )
}

/** 1 つの欄で足す(ブロック・選択肢)。足せたら欄を空にする */
export function AddRow({ formName, placeholder, button, add }: { formName: string; placeholder: string; button: string; add: (v: string) => Promise<unknown> }) {
  const save = useDefine()
  const id = useId()
  const [value, setValue] = useState('')
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate(() => add(value), { onSuccess: () => setValue('') })
  }
  return (
    <>
      <form onSubmit={onSubmit} aria-label={formName} className="row">
        <label htmlFor={id} className="visually-hidden">
          {placeholder}
        </label>
        <input id={id} required maxLength={200} placeholder={placeholder} value={value} onChange={(e) => setValue(e.target.value)} />
        <button type="submit" disabled={save.isPending}>
          {button}
        </button>
      </form>
      <Refusal error={save.error} />
    </>
  )
}

/** フィールドを置くブロックの欄(空 = ブロックの外) */
export function BlockSelect({ blocks, value, onChange }: { blocks: readonly { id: number; name: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="field">
      <label htmlFor="field-block">ブロック</label>
      <select id="field-block" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">(ブロックの外)</option>
        {blocks.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
    </div>
  )
}
