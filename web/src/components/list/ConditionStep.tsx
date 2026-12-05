// 絞り込みの次の段: 条件を足す・直す(項目 → 比べ方 → 値)。比べ方は対象の種類ごとにテーブル OT の ○ の所だけ。
// 値の欄は種類で替える(文字・日付・数・評価・選択肢・三値の状態・タグ)。値がそろうまで「足す」は押せない
import { useState } from 'react'
import { RATING_MAX } from '../../../shared/field-types'
import { OPS, STATE_LABELS, targetKeyOf, TITLE_TARGET, type Leaf, type Target } from '../../lib/filter'
import { useTags } from '../../lib/queries'
import { archivedLabel } from '../../lib/vals'
import { InputField, SelectField, StepForm } from './StepForm'

type Draft = { key: string; op: Leaf['op']; text: string; states: (keyof typeof STATE_LABELS)[] }

/** 対象を選んだばかりの下書き(比べ方は先頭・値は空) */
const freshDraft = (t: Target): Draft => ({ key: t.key, op: OPS[t.kind][0].op, text: '', states: [] })

function draftOf(leaf: Leaf | undefined, targets: readonly Target[]): Draft {
  if (leaf === undefined) return freshDraft(targets[0] ?? TITLE_TARGET)
  const text = 'value' in leaf ? String(leaf.value) : 'tagId' in leaf ? String(leaf.tagId) : ''
  return { key: targetKeyOf(leaf), op: leaf.op, text, states: leaf.op === 'state' ? [...leaf.states] : [] }
}

/** 下書きを葉にする(値が足りなければ undefined) */
function leafOf(d: Draft, target: Target): Leaf | undefined {
  const text = d.text.trim()
  // 一致(eq・ne)は正規化しない完全一致なので、文字は前後の空白も残して送る(空白だけは送らない)
  const exact = d.op === 'eq' || d.op === 'ne' ? d.text : text
  switch (target.kind) {
    case 'tristate':
      return d.states.length === 0 ? undefined : { op: 'state', field: Number(target.key), states: d.states }
    case 'tag':
      return text === '' ? undefined : { op: d.op as 'tag' | 'not_tag', tagId: Number(text) }
    case 'words':
      return text === '' ? undefined : { op: 'text', value: text }
    case 'number':
    case 'enum':
      return /^-?\d+$/.test(text) ? ({ op: d.op, field: Number(target.key), value: Number(text) } as Leaf) : undefined
    case 'date':
      return /^\d{4}-\d{2}-\d{2}$/.test(text) ? ({ op: d.op, field: target.key, value: text } as Leaf) : undefined
    default: {
      const field = target.field === undefined ? target.key : target.field.id
      return text === '' ? undefined : ({ op: d.op, field, value: exact } as Leaf)
    }
  }
}

type Props = { targets: readonly Target[]; editing: Leaf | undefined; onDone: (leaf: Leaf) => void; onBack: () => void }

export function ConditionStep(props: Props) {
  const { targets, editing, onBack } = props
  // 直す条件の項目が今は選べない(廃止したフィールドなど)ときは、題に替えて直さない(外すことだけできる)
  if (editing !== undefined && !targets.some((t) => t.key === targetKeyOf(editing)))
    return (
      <StepForm title="条件を直す" onBack={onBack}>
        <p className="m-0">この条件の項目は今は選べないため、直せません。要らなければ条件の一覧の × で外してください。</p>
      </StepForm>
    )
  return <ConditionForm {...props} />
}

function ConditionForm({ targets, editing, onDone, onBack }: Props) {
  const [d, setD] = useState(() => draftOf(editing, targets))
  const target = targets.find((t) => t.key === d.key) ?? TITLE_TARGET
  const tags = useTags(target.kind === 'tag')
  const leaf = leafOf(d, target)
  const ops = OPS[target.kind]
  return (
    <StepForm
      title={editing === undefined ? '条件を足す' : '条件を直す'}
      onSubmit={() => leaf !== undefined && onDone(leaf)}
      onBack={onBack}
      submit={{ label: editing === undefined ? '足す' : '直す', disabled: leaf === undefined }}
    >
      <SelectField label="項目" value={d.key} options={targets.map((t) => ({ value: t.key, label: t.label }))} onChange={(key) => setD(freshDraft(targets.find((t) => t.key === key) ?? TITLE_TARGET))} />
      {ops.length > 1 && <SelectField label="比べ方" value={d.op} options={ops.map((o) => ({ value: o.op, label: o.label }))} onChange={(op) => setD({ ...d, op: op as Leaf['op'] })} />}
      <Value target={target} d={d} setD={setD} tags={tags.data?.tags ?? []} tagsLoading={tags.isPending} />
      <p className="m-0 text-note text-muted-foreground">今の条件と「かつ」でつながる(全部に当てはまるもの)。</p>
    </StepForm>
  )
}

function Value({ target, d, setD, tags, tagsLoading }: { target: Target; d: Draft; setD: (d: Draft) => void; tags: { id: number; name: string }[]; tagsLoading: boolean }) {
  const set = (text: string) => setD({ ...d, text })
  const select = (options: { value: string; label: string }[]) => <SelectField label="値" value={d.text} options={options} onChange={set} placeholder="選んでください" />
  switch (target.kind) {
    case 'tristate':
      return (
        <fieldset className="field choices m-0">
          <legend className="text-label font-bold">値(どれか)</legend>
          {(Object.keys(STATE_LABELS) as (keyof typeof STATE_LABELS)[]).map((s) => (
            <label key={s} className="choice">
              <input type="checkbox" checked={d.states.includes(s)} onChange={(e) => setD({ ...d, states: e.target.checked ? [...d.states, s] : d.states.filter((x) => x !== s) })} />
              {STATE_LABELS[s]}
            </label>
          ))}
        </fieldset>
      )
    case 'enum':
      return select((target.field?.options ?? []).map((o) => ({ value: String(o.id), label: archivedLabel(o) })))
    case 'tag':
      return tagsLoading ? <p className="hint m-0">読み込み中…</p> : select(tags.map((t) => ({ value: String(t.id), label: t.name })))
    case 'number':
      if (target.field?.type === 'rating') return select(Array.from({ length: RATING_MAX }, (_, i) => ({ value: String(i + 1), label: '★'.repeat(i + 1) })))
      return <InputField label="値" type="text" inputMode="numeric" value={d.text} onChange={set} />
    case 'date':
      return <InputField label="日付" type="date" value={d.text} onChange={set} />
    default:
      return <InputField label={target.kind === 'words' ? '語' : '値'} type="text" enterKeyHint="done" value={d.text} onChange={set} />
  }
}
