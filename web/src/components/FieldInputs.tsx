// レコードのフォームの入力の部品(型ごとの入力欄・補足・タグ・関連)と補足の見出し(NoteSummary)。値の形は src/lib/vals.ts、値の検査はサーバー(テーブル VL)
import { useMemo, useState, type ReactNode } from 'react'
import { MULTI_MAX, RATING_MAX, RATING_MIN, TRISTATE_VALUES } from '../../shared/field-types'
import { useModule, useRecords } from '../lib/queries'
import { archivedLabel, deletedTitle, isListInput, TRISTATE_LABELS, withTag, type Field, type FieldInput } from '../lib/vals'
import { unreachable } from '../../shared/must'

/** 選んである関連の指す先の題(開いたレコードの refs から。消した指す先は deleted = テーブル VS の VS8) */
export type RefTitles = ReadonlyMap<number, { title: string; deleted: boolean }>

type InputProps = {
  field: Field
  value: FieldInput
  /** 開いた時の値(廃止した選択肢は、開いた時に選んであったものだけ出す = テーブル VS の VS6) */
  initial: FieldInput
  onChange: (v: FieldInput) => void
  invalid: boolean
  refTitles: RefTitles
}

/** 1 つのフィールドの入力欄(ラベル・入力・補足) */
export function FieldEditor({ note, onNote, ...props }: InputProps & { note: string; onNote: (v: string) => void }) {
  const { field } = props
  const noteEditor = <NoteEditor label={field.label} fieldId={field.id} value={note} onChange={onNote} />
  const error = props.invalid && (
    <p className="error" id={`f${field.id}-error`}>
      この値は使えません。
    </p>
  )
  if (isListInput(field))
    return (
      <fieldset className="field" aria-invalid={props.invalid || undefined} aria-describedby={props.invalid ? `f${field.id}-error` : undefined}>
        <legend>{field.label}</legend>
        {field.type === 'relation' ? <RelationInput {...props} /> : <MultiEnumInput {...props} />}
        {error}
        {noteEditor}
      </fieldset>
    )
  return (
    <div className="field">
      <label htmlFor={`f${field.id}`}>{field.label}</label>
      <SingleInput {...props} />
      {error}
      {noteEditor}
    </div>
  )
}

/** 1 つの値を持つ型(text・integer・decimal・date・rating・tristate・1 つの enum) */
function SingleInput({ field, value, initial, onChange, invalid }: InputProps) {
  const common = {
    id: `f${field.id}`,
    name: field.name,
    value: typeof value === 'string' ? value : '',
    'aria-invalid': invalid || undefined,
    'aria-describedby': invalid ? `f${field.id}-error` : undefined,
  }
  const select = (options: ReactNode) => (
    <select {...common} onChange={(e) => onChange(e.target.value)}>
      <option value="">未記入</option>
      {options}
    </select>
  )
  switch (field.type) {
    case 'integer':
      // 数字だけのキーボード(inputMode=numeric)は iPhone でマイナスを打てないので、文字のキーボードにする(負の整数も通す = VL3)
      return <input {...common} pattern="-?[0-9]+" title="整数" onChange={(e) => onChange(e.target.value)} />
    case 'decimal':
      // integer と同じく文字のキーボード(マイナスを打てるように)
      return <input {...common} pattern="-?[0-9]+(\.[0-9]+)?" title="数(小数を含む)" onChange={(e) => onChange(e.target.value)} />
    case 'date':
      return <input {...common} type="date" onChange={(e) => onChange(e.target.value)} />
    case 'rating':
      return select(
        Array.from({ length: RATING_MAX - RATING_MIN + 1 }, (_, i) => RATING_MIN + i).map((n) => (
          <option key={n} value={String(n)}>
            {'★'.repeat(n)}
          </option>
        )),
      )
    case 'tristate':
      return select(
        TRISTATE_VALUES.map((v) => (
          <option key={v} value={v}>
            {TRISTATE_LABELS[v]}
          </option>
        )),
      )
    case 'enum':
      return select(
        shownOptions(field, initial).map((o) => (
          <option key={o.id} value={String(o.id)}>
            {archivedLabel(o)}
          </option>
        )),
      )
    case 'text':
    case 'relation': // 一覧で選ぶ(isListInput が先に分ける。ここには来ない)
      return <input {...common} onChange={(e) => onChange(e.target.value)} />
    default:
      return unreachable(field.type)
  }
}

/** 値の無い関連(描画のたびに同じ配列 = useMemo の依存が変わらない) */
const NO_IDS: readonly number[] = []
const initialIds = (initial: FieldInput) => (Array.isArray(initial) ? initial : initial === '' ? [] : [Number(initial)])
/** 候補に出す選択肢: 有効なもの と、開いた時に選んであった廃止したもの(テーブル VS の VS5・VS6) */
const shownOptions = (field: Field, initial: FieldInput) => field.options.filter((o) => !o.archived || initialIds(initial).includes(o.id))

function MultiEnumInput({ field, value, initial, onChange }: InputProps) {
  const ids = Array.isArray(value) ? value : []
  return (
    <div className="choices">
      {shownOptions(field, initial).map((o) => (
        <label key={o.id} className="choice">
          <input
            type="checkbox"
            checked={ids.includes(o.id)}
            onChange={(e) => onChange(e.target.checked ? [...ids, o.id] : ids.filter((x) => x !== o.id))}
          />
          {archivedLabel(o)}
        </label>
      ))}
    </div>
  )
}

/**
 * 関連: 選んであるもの(外せる)と、足す候補の選び欄。候補は指す先のモジュールの消していないレコード(テーブル VS の VS7・VS8)。
 * 指す先のモジュールが廃止なら選び欄を出さない(親から見る = VS2。選んであるものは残し、外せる)。
 * 1 つを指すフィールドは選ぶと置き換え、複数を指すフィールドは足す(上限 MULTI_MAX)
 */
function RelationInput({ field, value, onChange, refTitles }: InputProps) {
  const ids = Array.isArray(value) ? value : NO_IDS
  // 指す先のモジュールは relation の config に必ずある(契約の newField)
  const candidates = useRecords(field.config.targetModuleId ?? 0)
  const targetArchived = useModule(field.config.targetModuleId).module?.archived === true
  // 候補は数千件ありうるので、題の表と選び欄の候補は候補か選んだものが変わった時だけ作る(ほかの欄の入力のたびに作り直さない)
  const records = candidates.data?.records
  const titles = useMemo(() => new Map(records?.map((r) => [r.id, r.title])), [records])
  const choosable = useMemo(() => records?.filter((r) => !ids.includes(r.id)) ?? [], [records, ids])
  const multiple = field.config.multiple === true
  const titleOf = (id: number) => {
    const known = refTitles.get(id)
    if (known?.deleted) return deletedTitle(known.title)
    return titles.get(id) ?? known?.title ?? `#${id}`
  }
  return (
    <>
      <RemovableChips label={`${field.label}で選んだもの`} items={ids.map((id) => ({ key: id, text: titleOf(id) }))} onRemove={(id) => onChange(ids.filter((x) => x !== id))} />
      {targetArchived ? (
        <p className="hint">指す先のモジュールは廃止しています。</p>
      ) : candidates.isPending ? (
        <p className="hint">候補を読み込み中…</p>
      ) : candidates.isError ? (
        <p className="error">候補を読み込めませんでした。</p>
      ) : (
        <select
          aria-label={`${field.label}を${multiple ? '足す' : '選ぶ'}`}
          value=""
          disabled={multiple && ids.length >= MULTI_MAX}
          onChange={(e) => {
            const id = Number(e.target.value)
            if (id > 0) onChange(multiple ? [...ids, id] : [id])
          }}
        >
          <option value="">{multiple ? '足す…' : '選ぶ…'}</option>
          {choosable.map((r) => (
            <option key={r.id} value={String(r.id)}>
              {r.title}
            </option>
          ))}
        </select>
      )}
    </>
  )
}

/** 補足(フィールドごとの自由な文。v1 と同じく ⓘ で開く。書いてあれば開いておく) */
function NoteEditor({ label, fieldId, value, onChange }: { label: string; fieldId: number; value: string; onChange: (v: string) => void }) {
  const [open] = useState(value !== '')
  return (
    <details className="note" open={open}>
      <NoteSummary label={label} />
      <label htmlFor={`n${fieldId}`} className="visually-hidden">
        {label}の補足
      </label>
      <textarea id={`n${fieldId}`} className="short" value={value} onChange={(e) => onChange(e.target.value)} />
    </details>
  )
}

/** タグ: 付けたもの(外せる)と、1 つずつ足す欄。足す欄に書いたままの名前は保存のときに足す(書いた値を黙って失わない = pendingTag) */
export function TagsEditor({ tags, onChange, pending, onPending }: { tags: string[]; onChange: (t: string[]) => void; pending: string; onPending: (v: string) => void }) {
  const add = () => {
    onChange(withTag(tags, pending))
    onPending('')
  }
  return (
    <fieldset className="field">
      <legend>タグ</legend>
      <RemovableChips label="付けたタグ" items={tags.map((t) => ({ key: t, text: t }))} onRemove={(t) => onChange(tags.filter((x) => x !== t))} />
      <div className="row">
        <label htmlFor="tag" className="visually-hidden">
          足すタグ
        </label>
        <input
          id="tag"
          value={pending}
          onChange={(e) => onPending(e.target.value)}
          onKeyDown={(e) => {
            // 日本語の変換を確定する Enter では足さない(Safari は確定の keydown で isComposing が false のことがあり、keyCode 229 で見分ける)
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault()
              add()
            }
          }}
          enterKeyHint="enter"
        />
        <button type="button" className="secondary" onClick={add}>
          足す
        </button>
      </div>
    </fieldset>
  )
}

/** 外せるチップの並び(選んだ関連・付けたタグ)。無ければ何も出さない */
function RemovableChips<K extends string | number>({ label, items, onRemove }: { label: string; items: { key: K; text: string }[]; onRemove: (key: K) => void }) {
  if (items.length === 0) return null
  return (
    <ul className="chips" aria-label={label}>
      {items.map((x) => (
        <li key={x.key}>
          <span>{x.text}</span>
          <button type="button" className="secondary" aria-label={`${x.text}を外す`} onClick={() => onRemove(x.key)}>
            ×
          </button>
        </li>
      ))}
    </ul>
  )
}

/** 補足の見出し(v1 と同じく ⓘ。読み上げではフィールドの名前を添える)。フォームと詳細で使う */
function NoteSummary({ label }: { label: string }) {
  return (
    <summary>
      ⓘ <span className="visually-hidden">{label}の</span>補足
    </summary>
  )
}
