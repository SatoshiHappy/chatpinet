// 絞り込み(見た目.md の「画面: 一覧とレコード」): 検索の横のボタンで開く真ん中のモーダル。モジュール・条件(全部に当てはまるもの)・並び、
// 下に 全部外す / 保存 / 当てる。条件を足す・モジュールを選ぶ・保存は同じモーダルの次の段で、「戻る」で戻る。当てると URL の ?f= に置き、保存すると ?ss= の一覧へ移る
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Bookmark, ChevronDown, Plus, SlidersHorizontal, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { api, errorText } from '../../lib/api'
import { lightDismiss } from '../../lib/dialog'
import { emptyFilter, filterPath, leafText, savedOfFilter, sortTargetsOf, targetsOf, withModule, type Filter, type Leaf, type Module } from '../../lib/filter'
import { isShownModule } from '../../lib/menu'
import { useModules, useMyUser, useTags } from '../../lib/queries'
import { queryOf, savedListPath } from '../../lib/saved-search'
import { ModuleMark } from '../app/ModuleMark'
import { Button } from '../ui/button'
import { ConditionStep } from './ConditionStep'
import { InputField, SelectField, StepForm } from './StepForm'

type Step = { kind: 'main' } | { kind: 'cond'; index: number | null } | { kind: 'mod' } | { kind: 'save' }
const ALL = { label: '全', icon: null, color: null }
const DIRECTIONS = [
  { value: 'desc', label: '新しい・大きい順' },
  { value: 'asc', label: '古い・小さい順' },
]

/** 絞り込みのボタン(当てた条件の数の札)とモーダル。initial = 今当てている絞り込み */
export function FilterButton({ initial }: { initial: Filter }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(0)
  const count = initial.leaves.length
  return (
    <>
      <button
        type="button"
        className="filter-button secondary"
        data-variant="icon"
        aria-haspopup="dialog"
        aria-label={count === 0 ? '絞り込み' : `絞り込み(${count} 件の条件)`}
        onClick={() => {
          setOpen((n) => n + 1)
          ref.current?.showModal()
        }}
      >
        <SlidersHorizontal aria-hidden="true" className="size-5" strokeWidth={2.2} />
        {count > 0 && (
          <span aria-hidden="true" className="filter-badge">
            {count}
          </span>
        )}
      </button>
      <dialog ref={ref} className="filter-dialog" aria-labelledby="filter-title" onClick={lightDismiss}>
        {/* 開くたびに今の絞り込みから始める */}
        {/* 余白は中の入れ物に持たせる(dialog の余白を押すと外を押したことになって閉じるため) */}
        <div className="filter-sheet">{open > 0 && <FilterBody key={open} initial={initial} close={() => ref.current?.close()} />}</div>
      </dialog>
    </>
  )
}

function FilterBody({ initial, close }: { initial: Filter; close: () => void }) {
  const navigate = useNavigate()
  const [f, setF] = useState(initial)
  const [step, setStep] = useState<Step>({ kind: 'main' })
  const modules = useModules()
  const my = useMyUser()
  const mod = modules.data?.modules.find((m) => m.id === f.moduleId)
  const targets = targetsOf(mod)
  const tags = useTags(f.leaves.some((l) => l.op === 'tag' || l.op === 'not_tag'))
  const apply = (next: Filter) => {
    close()
    void navigate(filterPath(next))
  }
  if (step.kind === 'cond')
    return (
      <ConditionStep
        targets={targets}
        editing={step.index === null ? undefined : f.leaves[step.index]}
        onBack={() => setStep({ kind: 'main' })}
        onDone={(leaf: Leaf) => {
          setF({ ...f, leaves: step.index === null ? [...f.leaves, leaf] : f.leaves.map((l, i) => (i === step.index ? leaf : l)) })
          setStep({ kind: 'main' })
        }}
      />
    )
  if (step.kind === 'mod') {
    const hidden = new Set(my.hiddenIds)
    const shown = (modules.data?.modules ?? []).filter((m) => isShownModule(m, hidden))
    return <ModuleStep modules={shown} current={f.moduleId} onBack={() => setStep({ kind: 'main' })} onDone={(id) => (setF(withModule(f, id)), setStep({ kind: 'main' }))} />
  }
  if (step.kind === 'save') return <SaveStep filter={f} onBack={() => setStep({ kind: 'main' })} onSaved={(path) => (close(), void navigate(path))} />
  const known = sortTargetsOf(mod)
  // 今は並べられない対象(廃止したフィールドなど)で並べていたら、そうと分かるように選び欄に出す
  const sorts = f.sortField === null || known.some((s) => s.key === f.sortField) ? known : [...known, { key: f.sortField, label: '(今は選べない項目)' }]
  return (
    <StepForm
      title="絞り込み"
      onSubmit={() => apply(f)}
      footer={
        <div className="flex items-center gap-2">
          <Button variant="text" type="button" onClick={() => apply(emptyFilter(f.moduleId))}>
            全部外す
          </Button>
          <span className="flex-1" />
          <Button variant="tonal" type="button" onClick={() => setStep({ kind: 'save' })}>
            <Bookmark aria-hidden="true" className="size-4" />
            保存
          </Button>
          <Button variant="primary" type="submit">
            当てる
          </Button>
        </div>
      }
    >
      <div className="grid gap-1">
        <span className="text-label font-bold">モジュール</span>
        <button type="button" className="pick-button" data-variant="pick" onClick={() => setStep({ kind: 'mod' })}>
          <span className="size-6">
            <ModuleMark module={mod ?? ALL} size="head" />
          </span>
          <span className="flex-1 truncate text-left">{mod?.label ?? 'すべてのモジュール'}</span>
          <ChevronDown aria-hidden="true" className="size-4" />
        </button>
      </div>
      <div className="grid gap-1">
        <span id="filter-conds" className="text-label font-bold">
          条件(全部に当てはまるもの)
        </span>
        {f.leaves.length > 0 && (
          <ul aria-labelledby="filter-conds" className="m-0 grid list-none gap-1.5 p-0">
            {f.leaves.map((l, i) => {
              const text = leafText(l, targets, tags.data?.tags ?? [])
              return (
                <li key={i} className="flex items-center gap-1 rounded-control bg-chip pl-3">
                  <button type="button" className="cond-text" data-variant="row" onClick={() => setStep({ kind: 'cond', index: i })}>
                    {text}
                  </button>
                  <Button variant="icon" type="button" aria-label={`${text}を外す`} onClick={() => setF({ ...f, leaves: f.leaves.filter((_, j) => j !== i) })}>
                    <X aria-hidden="true" className="size-4" />
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
        <span className="flex">
          <Button variant="text" type="button" onClick={() => setStep({ kind: 'cond', index: null })}>
            <Plus aria-hidden="true" className="size-4" strokeWidth={2.6} />
            条件を足す
          </Button>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <SelectField label="並び" value={f.sortField ?? ''} options={sorts.map((s) => ({ value: s.key ?? '', label: s.label }))} onChange={(v) => setF({ ...f, sortField: v === '' ? null : v })} />
        <SelectField label="向き" value={f.sortDirection} options={DIRECTIONS} onChange={(v) => setF({ ...f, sortDirection: v as Filter['sortDirection'] })} />
      </div>
    </StepForm>
  )
}

function ModuleStep({ modules, current, onBack, onDone }: { modules: readonly Module[]; current: number | null; onBack: () => void; onDone: (id: number | null) => void }) {
  const [picked, setPicked] = useState(current)
  const options: { id: number | null; label: string; look: { label: string; icon: string | null; color: string | null } }[] = [
    { id: null, label: 'すべてのモジュール', look: ALL },
    ...modules.map((m) => ({ id: m.id, label: m.label, look: m })),
  ]
  return (
    <StepForm title="どのモジュールで絞る" onSubmit={() => onDone(picked)} onBack={onBack} submit={{ label: '決める' }}>
      <fieldset className="field choices m-0 max-h-[50dvh] overflow-y-auto">
        <legend className="visually-hidden">モジュール</legend>
        {options.map((o) => (
          <label key={o.id ?? 'all'} className="choice">
            <input type="radio" name="filter-module" checked={picked === o.id} onChange={() => setPicked(o.id)} />
            <span className="size-6">
              <ModuleMark module={o.look} size="head" />
            </span>
            {o.label}
          </label>
        ))}
      </fieldset>
      <p className="m-0 text-note text-muted-foreground">変えると、条件と並びは始めに戻る。「すべてのモジュール」では共通の項目(題・メモ・タグ・作った日・直した日)で絞る。</p>
    </StepForm>
  )
}

/** 保存(新しく作るだけ。名前・ホームに出す・ホームに出す件数 = 見た目.md)。保存するとチップに並ぶ */
function SaveStep({ filter, onBack, onSaved }: { filter: Filter; onBack: () => void; onSaved: (path: string) => void }) {
  const client = useQueryClient()
  const [name, setName] = useState('')
  const [showOnHome, setShowOnHome] = useState(false)
  const [homeCount, setHomeCount] = useState(5)
  const save = useMutation({
    mutationFn: () =>
      api('POST /api/saved-searches', {
        body: { ...queryOf(savedOfFilter(filter)), moduleId: filter.moduleId, name: name.trim(), showOnHome, homeCount },
      }),
    onSuccess: async ({ id }) => {
      await client.invalidateQueries({ queryKey: ['GET /api/saved-searches'] })
      onSaved(savedListPath({ id, moduleId: filter.moduleId }))
    },
  })
  return (
    <StepForm title="この条件を保存" onSubmit={() => name.trim() !== '' && save.mutate()} onBack={onBack} submit={{ label: '保存', disabled: name.trim() === '' || save.isPending }}>
      <InputField label="名前" type="text" value={name} maxLength={100} onChange={setName} required />
      <label className="choice text-label font-bold">
        <input type="checkbox" checked={showOnHome} onChange={(e) => setShowOnHome(e.target.checked)} />
        ホームに出す
      </label>
      {showOnHome && (
        <fieldset className="field m-0 flex gap-2 border-0 p-0">
          <legend className="mb-1 text-label font-bold">ホームに出す件数</legend>
          {[3, 5, 10].map((n) => (
            <label key={n} className="choice">
              <input type="radio" name="home-count" checked={homeCount === n} onChange={() => setHomeCount(n)} />
              {n} 件
            </label>
          ))}
        </fieldset>
      )}
      <p className="m-0 text-note text-muted-foreground">保存した条件は一覧のチップに並びます。</p>
      {save.isError && (
        <p className="error m-0" role="alert">
          {errorText(save.error)}
        </p>
      )}
    </StepForm>
  )
}
