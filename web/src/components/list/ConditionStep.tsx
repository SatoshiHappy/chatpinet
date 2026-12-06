// 絞り込みの次の段: 条件を足す・直す(項目 → 比べ方 → 値)。比べ方は対象の種類ごとにテーブル OT の ○ の所だけ。
// 値の欄は種類で替える(文字・日付・数・評価・選択肢・三値の状態・タグ)。値がそろうまで「足す」は押せない
import { useState } from 'react'
import { RATING_MAX } from '../../../shared/field-types'
import { canEditLeaf, draftOf, freshDraft, leafOf, OPS, pickableTags, STATE_LABELS, TITLE_TARGET, type Draft, type Leaf, type Tag, type Target } from '../../lib/filter'
import { useTags } from '../../lib/queries'
import { archivedLabel } from '../../lib/vals'
import { InputField, SelectField, StepForm } from './StepForm'
import { unreachable } from '../../../shared/must'

type Props = { targets: readonly Target[]; editing: Leaf | undefined; onDone: (leaf: Leaf) => void; onBack: () => void }

export function ConditionStep(props: Props) {
  const { targets, editing, onBack } = props
  // 直す条件の項目が今は選べない(廃止したフィールドなど)ときは、題に替えて直さない(外すことだけできる)
  if (editing !== undefined && !canEditLeaf(editing, targets))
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
      <SelectField
        label="項目"
        value={d.key}
        options={targets.map((t) => ({ value: t.key, label: t.label }))}
        onChange={(key) => setD(freshDraft(targets.find((t) => t.key === key) ?? TITLE_TARGET))}
      />
      {ops.length > 1 && <SelectField label="比べ方" value={d.op} options={ops.map((o) => ({ value: o.op, label: o.label }))} onChange={(op) => setD({ ...d, op: op as Leaf['op'] })} />}
      <Value target={target} d={d} setD={setD} tags={tags.data?.tags ?? []} tagsLoading={tags.isPending} />
      <p className="m-0 text-note text-muted-foreground">今の条件と「かつ」でつながる(全部に当てはまるもの)。</p>
    </StepForm>
  )
}

function Value({ target, d, setD, tags, tagsLoading }: { target: Target; d: Draft; setD: (d: Draft) => void; tags: Tag[]; tagsLoading: boolean }) {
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
      return tagsLoading ? <p className="hint m-0">読み込み中…</p> : select(pickableTags(tags, d.text).map((t) => ({ value: String(t.id), label: t.name })))
    case 'number':
      if (target.field?.type === 'rating') return select(Array.from({ length: RATING_MAX }, (_, i) => ({ value: String(i + 1), label: '★'.repeat(i + 1) })))
      // 数字だけのキーボード(inputMode=numeric)は iPhone でマイナスを打てないので、文字のキーボードにする(レコードの入力欄 = FieldInputs と同じ)
      return <InputField label="値" type="text" value={d.text} onChange={set} />
    case 'date':
    case 'day':
      return <InputField label="日付" type="date" value={d.text} onChange={set} />
    case 'words':
      return <InputField label="語" type="text" enterKeyHint="done" value={d.text} onChange={set} />
    case 'text':
    case 'body':
    case 'decimal':
      return <InputField label="値" type="text" enterKeyHint="done" value={d.text} onChange={set} />
    default:
      return unreachable(target.kind)
  }
}
