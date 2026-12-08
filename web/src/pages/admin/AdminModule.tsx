// 管理の画面: 1 つのモジュールの定義(モジュールを直す・廃止と、廃止をやめる・ブロック・フィールドの一覧と並べ替え)
import { Layers, LayoutGrid, List } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { Loading, Screen } from '../../components/Shell'
import { api } from '../../lib/api'
import { useModule } from '../../lib/queries'
import { NAME_HINT, useEditForm, useReorder, type ModuleDef } from './define'
import { typeLabel } from '../../../shared/field-types'
import { AddRow, ArchiveSection, ArchivedBadge, MoveButtons, NameInput, Refusal, RenameRow, Section } from './parts'
import './admin.css'

export function AdminModule() {
  const moduleId = Number(useParams().moduleId)
  const { module: m, isPending } = useModule(moduleId)
  if (isPending)
    return (
      <Screen title="" back="/admin">
        <Loading />
      </Screen>
    )
  if (!m)
    return (
      <Screen title="" back="/admin">
        <p className="error">モジュールを読み込めませんでした。</p>
      </Screen>
    )
  return (
    <Screen title={m.label} back="/admin">
      <p>
        <Link to={`/m/${m.id}`}>モジュールのページを開く</Link>
      </p>
      {/* key: 別のモジュールへ移ったら入力を作り直す */}
      <ModuleForm key={m.id} module={m} />
      {/* 廃止はメニューと検索から外すだけ(レコードは残り、URL で開ける = テーブル VS の VS2) */}
      <ArchiveSection
        archived={m.archived}
        note={m.archived ? '廃止しています。メニューと検索に出ません(レコードは残っています)。' : '廃止すると、メニューと検索に出なくなります。レコードは消えず、後で廃止をやめられます。'}
        archiveLabel="モジュールを廃止する"
        toggle={(archived) => api('PATCH /api/modules/:moduleId', { params: { moduleId: m.id }, body: { archived } })}
      />
      <Fields module={m} />
      <Blocks module={m} />
    </Screen>
  )
}

/** 保存したら一覧へ戻る(useEditForm) */
function ModuleForm({ module: m }: { module: ModuleDef }) {
  const { save, submit } = useEditForm(
    { label: m.label, name: m.name, description: m.description, category: m.category },
    (body) => api('PATCH /api/modules/:moduleId', { params: { moduleId: m.id }, body }),
    '/admin',
  )
  const [label, setLabel] = useState(m.label)
  const [name, setName] = useState(m.name)
  const [description, setDescription] = useState(m.description)
  const [category, setCategory] = useState(m.category)
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    submit({ label, name, description, category })
  }
  return (
    <Section title="モジュール" icon={LayoutGrid} color="blue">
      <form onSubmit={onSubmit} aria-label="モジュール">
        <fieldset className="plain" disabled={save.isPending}>
          <div className="field">
            <label htmlFor="module-label">表示名</label>
            <input id="module-label" required maxLength={200} value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <NameInput id="module-name" value={name} onChange={setName} />
          <div className="field">
            <label htmlFor="module-description">説明(AI に渡す。何を入れるモジュールか)</label>
            <textarea id="module-description" maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="module-category">分類</label>
            <input id="module-category" maxLength={100} value={category} onChange={(e) => setCategory(e.target.value)} />
          </div>
        </fieldset>
        <Refusal error={save.error} hint={NAME_HINT} />
        <button type="submit" disabled={save.isPending}>
          保存する
        </button>
      </form>
    </Section>
  )
}

function Fields({ module: m }: { module: ModuleDef }) {
  const { reorder, move } = useReorder((id, sortOrder) => api('PATCH /api/fields/:fieldId', { params: { fieldId: id }, body: { sortOrder } }))
  const blockName = new Map(m.blocks.map((b) => [b.id, b.name]))
  return (
    <Section title="フィールド" icon={List} color="purple">
      {m.fields.length === 0 ? (
        <p className="empty">フィールドがまだありません。</p>
      ) : (
        <ul className="list admin-list" aria-label="フィールド">
          {m.fields.map((f, i, all) => (
            <li key={f.id}>
              <Link to={`/admin/f/${f.id}`}>
                <span>
                  {f.label} {f.archived && <ArchivedBadge />}
                  <small className="sub">
                    {f.name}・{typeLabel(f.type)}
                    {f.blockId !== null && `・${blockName.get(f.blockId) ?? ''}`}
                    {f.listOrder !== null && '・一覧の列'}
                  </small>
                </span>
              </Link>
              <MoveButtons name={f.label} first={i === 0} last={i === all.length - 1} disabled={reorder.isPending} onMove={(delta) => move(all, i, delta)} />
            </li>
          ))}
        </ul>
      )}
      <Refusal error={reorder.error} />
      <p>
        <Link className="button" to={`/admin/m/${m.id}/fields/new`}>
          フィールドを足す
        </Link>
      </p>
    </Section>
  )
}

/** ブロック = フィールドのまとまり(廃止は無い。有効なフィールドが無いブロックはレコードの画面に出ない) */
function Blocks({ module: m }: { module: ModuleDef }) {
  const { reorder, move } = useReorder((id, sortOrder) => api('PATCH /api/blocks/:blockId', { params: { blockId: id }, body: { sortOrder } }))
  return (
    <Section title="ブロック" icon={Layers} color="teal">
      {m.blocks.length > 0 && (
        <ul className="list admin-list" aria-label="ブロック">
          {m.blocks.map((b, i, all) => (
            <li key={b.id}>
              <RenameRow formName={`ブロック ${b.name}`} inputName="ブロックの名前" current={b.name} rename={(name) => api('PATCH /api/blocks/:blockId', { params: { blockId: b.id }, body: { name } })}>
                <MoveButtons name={b.name} first={i === 0} last={i === all.length - 1} disabled={reorder.isPending} onMove={(delta) => move(all, i, delta)} />
              </RenameRow>
            </li>
          ))}
        </ul>
      )}
      <Refusal error={reorder.error} />
      <AddRow formName="ブロックを足す" placeholder="ブロックの名前" button="ブロックを足す" add={(name) => api('POST /api/modules/:moduleId/blocks', { params: { moduleId: m.id }, body: { name } })} />
    </Section>
  )
}
