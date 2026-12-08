// 管理の画面: 1 つのフィールドを直す(ラベル・説明・名前・ブロック・一覧の列・廃止と、廃止をやめる)と、enum の選択肢(足す・直す・廃止と、廃止をやめる・並べ替え)
import { CircleCheck, List } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useParams } from 'react-router'
import { Loading, Screen } from '../../components/Shell'
import { api } from '../../lib/api'
import { useModules } from '../../lib/queries'
import { NAME_HINT, RESERVED_NAMES_HINT, useDefine, useEditForm, useReorder, type FieldDef, type ModuleDef } from './define'
import { typeLabel } from '../../../shared/field-types'
import { AddRow, ArchiveSection, ArchivedBadge, BlockSelect, MoveButtons, NameInput, Refusal, RenameRow, Section } from './parts'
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
      {/* 廃止は画面と AI の候補から外すだけ(レコードの値は消えない = データモデル §2 の 9) */}
      <ArchiveSection
        archived={f.archived}
        note={f.archived ? '廃止しています。レコードの画面に出ません(値は残っています)。' : '廃止すると、レコードの画面に出なくなります。値は消えず、後で廃止をやめられます。'}
        archiveLabel="フィールドを廃止する"
        toggle={(archived) => api('PATCH /api/fields/:fieldId', { params: { fieldId: f.id }, body: { archived } })}
      />
      {f.type === 'enum' && <Options field={f} />}
    </Screen>
  )
}

/** 保存したらモジュールの画面へ戻る(useEditForm) */
function FieldForm({ module: m, field: f }: { module: ModuleDef; field: FieldDef }) {
  const { save, submit } = useEditForm(
    { label: f.label, name: f.name, description: f.description, blockId: f.blockId, listOrder: f.listOrder },
    (body) => api('PATCH /api/fields/:fieldId', { params: { fieldId: f.id }, body }),
    `/admin/m/${m.id}`,
  )
  const [label, setLabel] = useState(f.label)
  const [name, setName] = useState(f.name)
  const [description, setDescription] = useState(f.description)
  const [blockId, setBlockId] = useState(f.blockId === null ? '' : String(f.blockId))
  const [listed, setListed] = useState(f.listOrder !== null)
  // 一覧の列に新しく出すときは、今の列の後ろに並べる
  const nextListOrder = Math.max(0, ...m.fields.map((x) => x.listOrder ?? 0)) + 1
  const [listOrder, setListOrder] = useState(String(f.listOrder ?? nextListOrder))
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    submit({ label, name, description, blockId: blockId === '' ? null : Number(blockId), listOrder: listed ? Number(listOrder) : null })
  }
  return (
    <Section title="フィールド" icon={List} color="purple">
      <form onSubmit={onSubmit} aria-label="フィールド">
        <fieldset className="plain" disabled={save.isPending}>
          <div className="field">
            <label htmlFor="field-label">表示名</label>
            <input id="field-label" required maxLength={200} value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <NameInput id="field-name" value={name} onChange={setName} />
          <div className="field">
            <label htmlFor="field-description">説明(AI に渡す。何を入れるか・単位)</label>
            <textarea id="field-description" maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <BlockSelect blocks={m.blocks} value={blockId} onChange={setBlockId} />
          {/* relation は一覧の列に出せない(一覧の API が関連を返さない = テーブル VS の脚注) */}
          {f.type !== 'relation' && (
            <label className="check">
              <input type="checkbox" checked={listed} onChange={(e) => setListed(e.target.checked)} />
              一覧の列に出す
            </label>
          )}
          {listed && f.type !== 'relation' && (
            <div className="field">
              <label htmlFor="field-list-order">一覧の列の並び(小さいほど左)</label>
              <input id="field-list-order" type="number" inputMode="numeric" step={1} required value={listOrder} onChange={(e) => setListOrder(e.target.value)} />
            </div>
          )}
        </fieldset>
        <Refusal error={save.error} hint={NAME_HINT + RESERVED_NAMES_HINT} />
        <button type="submit" disabled={save.isPending}>
          保存する
        </button>
      </form>
    </Section>
  )
}

function Options({ field: f }: { field: FieldDef }) {
  const { reorder, move } = useReorder((id, sortOrder) => api('PATCH /api/options/:optionId', { params: { optionId: id }, body: { sortOrder } }))
  return (
    <Section title="選択肢" icon={CircleCheck} color="yellow">
      {f.options.length > 0 && (
        <ul className="list admin-list" aria-label="選択肢">
          {f.options.map((o, i, all) => (
            <li key={o.id}>
              <RenameRow formName={`選択肢 ${o.label}`} inputName="選択肢のラベル" current={o.label} rename={(label) => api('PATCH /api/options/:optionId', { params: { optionId: o.id }, body: { label } })}>
                <OptionArchive option={o} />
                <MoveButtons name={o.label} first={i === 0} last={i === all.length - 1} disabled={reorder.isPending} onMove={(delta) => move(all, i, delta)} />
              </RenameRow>
            </li>
          ))}
        </ul>
      )}
      <Refusal error={reorder.error} />
      <AddRow formName="選択肢を足す" placeholder="選択肢" button="選択肢を足す" add={(label) => api('POST /api/fields/:fieldId/options', { params: { fieldId: f.id }, body: { label } })} />
    </Section>
  )
}

/** 選択肢の廃止と、廃止をやめる(断りは RenameRow の行の下でなく、ボタンの後ろに出す) */
function OptionArchive({ option: o }: { option: FieldDef['options'][number] }) {
  const save = useDefine()
  return (
    <>
      {o.archived && <ArchivedBadge />}
      <button type="button" className="secondary" disabled={save.isPending} onClick={() => save.mutate(() => api('PATCH /api/options/:optionId', { params: { optionId: o.id }, body: { archived: !o.archived } }))}>
        {o.archived ? '廃止をやめる' : '廃止'}
      </button>
      <Refusal error={save.error} />
    </>
  )
}
