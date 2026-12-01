// 管理の画面: 1 つのフィールドを直す(ラベル・説明・名前・ブロック・一覧の列・廃止と、廃止をやめる)と、enum の選択肢(足す・直す・廃止と、廃止をやめる・並べ替え)
import { useState, type FormEvent, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { Loading, Screen } from '../../components/Shell'
import { api } from '../../lib/api'
import { useModules } from '../../lib/queries'
import { cachedModules, RESERVED_NAMES_HINT, typeLabel, useDefine, type FieldDef, type ModuleDef } from './define'
import { changed } from './changed'
import { moved } from './order'
import { ArchivedBadge, MoveButtons, Outcome, Section } from './parts'
import './admin.css'

export function AdminField() {
  const fieldId = Number(useParams().fieldId)
  const modules = useModules()
  const all = modules.data?.modules ?? []
  const m = all.find((x) => x.fields.some((f) => f.id === fieldId))
  const f = m?.fields.find((x) => x.id === fieldId)
  if (modules.isPending)
    return (
      <Screen title="" back="/admin">
        <Loading />
      </Screen>
    )
  if (!m || !f)
    return (
      <Screen title="" back="/admin">
        <p className="error">フィールドを読み込めませんでした。</p>
      </Screen>
    )
  const target = f.config.targetModuleId === undefined ? undefined : all.find((x) => x.id === f.config.targetModuleId)
  return (
    <Screen title={f.label} back={`/admin/m/${m.id}`}>
      <p className="hint">
        型: {typeLabel(f.type)}
        {f.config.multiple === true && '(複数)'}
        {target && `・指す先: ${target.label}`}(型は変えられません。変えたいときは廃止して別の名前で足します)
      </p>
      {/* key: 別のフィールドへ移ったら入力を作り直す */}
      <FieldForm key={f.id} module={m} field={f} />
      <Archive field={f} />
      {f.type === 'enum' && <Options field={f} />}
    </Screen>
  )
}

const fieldValues = (f: FieldDef) => ({ label: f.label, name: f.name, description: f.description, blockId: f.blockId, listOrder: f.listOrder })

function FieldForm({ module: m, field: f }: { module: ModuleDef; field: FieldDef }) {
  const save = useDefine()
  const client = useQueryClient()
  // 開いた時(か前に保存した時)のサーバーの値。変えたキーだけを送る(ほかの所の変更を古い値で戻さない)
  const [base, setBase] = useState(fieldValues(f))
  const [label, setLabel] = useState(f.label)
  const [name, setName] = useState(f.name)
  const [description, setDescription] = useState(f.description)
  const [blockId, setBlockId] = useState(f.blockId === null ? '' : String(f.blockId))
  const [listed, setListed] = useState(f.listOrder !== null)
  // 一覧の列に新しく出すときは、今の列の後ろに並べる
  const nextListOrder = Math.max(0, ...m.fields.map((x) => x.listOrder ?? 0)) + 1
  const [listOrder, setListOrder] = useState(String(f.listOrder ?? nextListOrder))
  const [unchanged, setUnchanged] = useState(false)
  /** 保存の後は、読み直した定義で入力と base を作り直す(開いている間にほかの所で変えた値も出す) */
  const reset = (x: FieldDef) => {
    setBase(fieldValues(x))
    setLabel(x.label)
    setName(x.name)
    setDescription(x.description)
    setBlockId(x.blockId === null ? '' : String(x.blockId))
    setListed(x.listOrder !== null)
    setListOrder(String(x.listOrder ?? nextListOrder))
  }
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (save.isPending) return
    const body = changed(base, { label, name, description, blockId: blockId === '' ? null : Number(blockId), listOrder: listed ? Number(listOrder) : null })
    setUnchanged(Object.keys(body).length === 0)
    if (Object.keys(body).length === 0) return save.reset()
    save.mutate(() => api('PATCH /api/fields/:fieldId', { params: { fieldId: f.id }, body }), {
      onSuccess: () => {
        const fresh = cachedModules(client)
          .flatMap((x) => x.fields)
          .find((x) => x.id === f.id)
        if (fresh) reset(fresh)
      },
    })
  }
  return (
    <Section title="フィールド">
      <form onSubmit={onSubmit} aria-label="フィールド">
        <div className="field">
          <label htmlFor="field-label">表示名</label>
          <input id="field-label" required maxLength={200} value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="field-name">名前(英小文字・数字・_)</label>
          <input id="field-name" required pattern="[a-z][a-z0-9_]*" maxLength={64} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="field-description">説明(AI に渡す。何を入れるか・単位)</label>
          <textarea id="field-description" maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="field-block">ブロック</label>
          <select id="field-block" value={blockId} onChange={(e) => setBlockId(e.target.value)}>
            <option value="">(ブロックの外)</option>
            {m.blocks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <label className="check">
          <input type="checkbox" checked={listed} onChange={(e) => setListed(e.target.checked)} />
          一覧の列に出す
        </label>
        {listed && (
          <div className="field">
            <label htmlFor="field-list-order">一覧の列の並び(小さいほど左)</label>
            <input id="field-list-order" type="number" inputMode="numeric" step={1} required value={listOrder} onChange={(e) => setListOrder(e.target.value)} />
          </div>
        )}
        <Outcome error={save.error} saved={unchanged ? '変更はありません。' : save.isSuccess ? '保存しました。' : ''} hint={RESERVED_NAMES_HINT} />
        <button type="submit" disabled={save.isPending}>
          保存する
        </button>
      </form>
    </Section>
  )
}

/** 廃止は画面と AI の候補から外すだけ(レコードの値は消えない = データモデル §2 の 9) */
function Archive({ field: f }: { field: FieldDef }) {
  const save = useDefine()
  return (
    <Section title="廃止">
      <p className="hint">{f.archived ? '廃止しています。レコードの画面に出ません(値は残っています)。' : '廃止すると、レコードの画面に出なくなります。値は消えず、後で廃止をやめられます。'}</p>
      {save.isError && <Outcome error={save.error} saved="" />}
      <button type="button" className="secondary" disabled={save.isPending} onClick={() => save.mutate(() => api('PATCH /api/fields/:fieldId', { params: { fieldId: f.id }, body: { archived: !f.archived } }))}>
        {f.archived ? '廃止をやめる' : 'フィールドを廃止する'}
      </button>
    </Section>
  )
}

function Options({ field: f }: { field: FieldDef }) {
  const reorder = useDefine()
  const add = useDefine()
  const [label, setLabel] = useState('')
  const onAdd = (e: FormEvent) => {
    e.preventDefault()
    if (!add.isPending) add.mutate(() => api('POST /api/fields/:fieldId/options', { params: { fieldId: f.id }, body: { label } }), { onSuccess: () => setLabel('') })
  }
  return (
    <Section title="選択肢">
      {f.options.length > 0 && (
        <ul className="list admin-list" aria-label="選択肢">
          {f.options.map((o, i, all) => (
            <li key={o.id}>
              <OptionRow option={o}>
                <MoveButtons
                  name={o.label}
                  first={i === 0}
                  last={i === all.length - 1}
                  disabled={reorder.isPending}
                  onMove={(delta) => reorder.mutate(() => Promise.all(moved(all, i, delta).map((c) => api('PATCH /api/options/:optionId', { params: { optionId: c.id }, body: { sortOrder: c.sortOrder } }))))}
                />
              </OptionRow>
            </li>
          ))}
        </ul>
      )}
      {reorder.isError && <Outcome error={reorder.error} saved="" />}
      <form onSubmit={onAdd} aria-label="選択肢を足す" className="row">
        <label htmlFor="new-option" className="visually-hidden">
          選択肢
        </label>
        <input id="new-option" required maxLength={200} placeholder="選択肢" value={label} onChange={(e) => setLabel(e.target.value)} />
        <button type="submit" disabled={add.isPending}>
          選択肢を足す
        </button>
      </form>
      {add.isError && <Outcome error={add.error} saved="" />}
    </Section>
  )
}

/** children = 並べ替えのボタン(入力の下の行に、ほかのボタンと並べる) */
function OptionRow({ option: o, children }: { option: FieldDef['options'][number]; children: ReactNode }) {
  const save = useDefine()
  const [label, setLabel] = useState(o.label)
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!save.isPending) save.mutate(() => api('PATCH /api/options/:optionId', { params: { optionId: o.id }, body: { label } }))
  }
  return (
    <form onSubmit={onSubmit} className="inline" aria-label={`選択肢 ${o.label}`}>
      <input aria-label="選択肢のラベル" required maxLength={200} value={label} onChange={(e) => setLabel(e.target.value)} />
      {o.archived && <ArchivedBadge />}
      <button type="submit" className="secondary" disabled={save.isPending || label === o.label}>
        保存
      </button>
      <button type="button" className="secondary" disabled={save.isPending} onClick={() => save.mutate(() => api('PATCH /api/options/:optionId', { params: { optionId: o.id }, body: { archived: !o.archived } }))}>
        {o.archived ? '廃止をやめる' : '廃止'}
      </button>
      {children}
      {save.isError && <Outcome error={save.error} saved="" />}
    </form>
  )
}
