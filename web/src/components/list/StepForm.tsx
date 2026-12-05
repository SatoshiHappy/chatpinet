// 絞り込みのモーダルの段の形(見出し → 中身 → 下の帯)。下の帯の既定は「戻る」と主のボタン。見出しはモーダルの名前(aria-labelledby="filter-title")
import type { ReactNode } from 'react'
import { Button } from '../ui/button'

type Props = {
  title: string
  children: ReactNode
  onSubmit?: () => void
  onBack?: () => void
  /** 主のボタン(無ければ「戻る」だけ) */
  submit?: { label: string; disabled?: boolean }
  /** 下の帯を替える(始めの段) */
  footer?: ReactNode
}

export function StepForm({ title, children, onSubmit, onBack, submit, footer }: Props) {
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit?.()
      }}
    >
      <h2 id="filter-title" className="m-0 text-head font-bold">
        {title}
      </h2>
      {children}
      {footer ?? (
        <div className="flex justify-between gap-2">
          <Button variant="text" type="button" onClick={onBack}>
            戻る
          </Button>
          {submit !== undefined && (
            <Button variant="primary" type="submit" disabled={submit.disabled}>
              {submit.label}
            </Button>
          )}
        </div>
      )}
    </form>
  )
}

/** 名前を付けた選び欄 */
export function SelectField({ label, value, options, onChange, placeholder }: { label: string; value: string; options: readonly { value: string; label: string }[]; onChange: (value: string) => void; placeholder?: string }) {
  return (
    <label className="grid gap-1 text-label font-bold">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

/** 名前を付けた入力欄 */
export function InputField({ label, value, onChange, ...input }: { label: string; value: string; onChange: (value: string) => void; type: 'text' | 'date'; inputMode?: 'numeric'; enterKeyHint?: 'done'; maxLength?: number; required?: boolean }) {
  return (
    <label className="grid gap-1 text-label font-bold">
      {label}
      <input {...input} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
