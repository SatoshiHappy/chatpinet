// 管理の画面: 1 つのモジュールの定義(モジュールを直す・廃止と、廃止をやめる・ブロック・フィールドの一覧と並べ替え)
import { useState, type FormEvent, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { Loading, Screen } from '../../components/Shell'
import { api } from '../../lib/api'
import { useModule } from '../../lib/queries'
import { freshModules, NAME_HINT, noteText, typeLabel, useDefine, useSaves, type ModuleDef, type Note } from './define'
import { changed } from './changed'
import { moved } from './order'
import { ArchivedBadge, MoveButtons, Outcome, Section } from './parts'
import './admin.css'

export function AdminModule() {
  const moduleId = Number(useParams().moduleId)
  const { module: m, isPending } = useModule(moduleId)
  const saves = useSaves(moduleId)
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
      {/* key: 別のモジュールへ移ったとき・保存の後に、今の定義で入力を作り直す */}
      <ModuleForm key={`${m.id}:${saves.n}`} module={m} justSaved={saves.n > 0} onSaved={saves.saved} />
      <Archive module={m} />
      <Fields module={m} />
      <Blocks module={m} />
    </Screen>
  )
}

const moduleValues = (m: ModuleDef) => ({ label: m.label, name: m.name, description: m.description, category: m.category })

/** justSaved = 保存の後に作り直した(「保存しました」から始める)。onSaved = 読み直せた後に呼ぶ(親が key を変えて作り直す) */
function ModuleForm({ module: m, justSaved, onSaved }: { module: ModuleDef; justSaved: boolean; onSaved: () => void }) {
  const save = useDefine()
  const client = useQueryClient()
  // 開いた時のサーバーの値。変えたキーだけを送る(ほかの所の変更を古い値で戻さない)
  const [base, setBase] = useState(moduleValues(m))
  const [label, setLabel] = useState(m.label)
  const [name, setName] = useState(m.name)
  const [description, setDescription] = useState(m.description)
  const [category, setCategory] = useState(m.category)
  // 「保存しました」「変更はありません」は、その後に入力を変えたら消す
  const [note, setNote] = useState<Note>(justSaved ? 'saved' : null)
  const edit = (set: (v: string) => void) => (v: string) => {
    set(v)
    setNote(null)
  }
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (save.isPending) return
    const now = { label, name, description, category }
    const body = changed(base, now)
    if (Object.keys(body).length === 0) {
      save.reset()
      setNote('unchanged')
      return
    }
    const sentAt = Date.now()
    save.mutate(() => api('PATCH /api/modules/:moduleId', { params: { moduleId: m.id }, body }), {
      onSuccess: () => {
        // 読み直せたら今の定義で作り直す。読み直せなければ送った値を基にする(前の定義に戻さない)
        if (freshModules(client, sentAt)?.some((x) => x.id === m.id)) return onSaved()
        setBase(now)
        setNote('saved')
      },
    })
  }
  return (
    <Section title="モジュール">
      <form onSubmit={onSubmit} aria-label="モジュール">
        <div className="field">
          <label htmlFor="module-label">表示名</label>
          <input id="module-label" required maxLength={200} value={label} onChange={(e) => edit(setLabel)(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="module-name">名前(英小文字・数字・_)</label>
          <input id="module-name" required pattern="[a-z][a-z0-9_]*" maxLength={64} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={name} onChange={(e) => edit(setName)(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="module-description">説明(AI に渡す。何を入れるモジュールか)</label>
          <textarea id="module-description" maxLength={2000} value={description} onChange={(e) => edit(setDescription)(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="module-category">分類</label>
          <input id="module-category" maxLength={100} value={category} onChange={(e) => edit(setCategory)(e.target.value)} />
        </div>
        <Outcome error={save.error} saved={noteText(note)} hint={NAME_HINT} />
        <button type="submit" disabled={save.isPending}>
          保存する
        </button>
      </form>
    </Section>
  )
}

/** 廃止はメニューと検索から外すだけ(レコードは残り、URL で開ける = テーブル VS の VS2) */
function Archive({ module: m }: { module: ModuleDef }) {
  const save = useDefine()
  return (
    <Section title="廃止">
      <p className="hint">{m.archived ? '廃止しています。メニューと検索に出ません(レコードは残っています)。' : '廃止すると、メニューと検索に出なくなります。レコードは消えず、後で廃止をやめられます。'}</p>
      {save.isError && <Outcome error={save.error} saved="" />}
      <button
        type="button"
        className="secondary"
        disabled={save.isPending}
        onClick={() => save.mutate(() => api('PATCH /api/modules/:moduleId', { params: { moduleId: m.id }, body: { archived: !m.archived } }))}
      >
        {m.archived ? '廃止をやめる' : 'モジュールを廃止する'}
      </button>
    </Section>
  )
}

function Fields({ module: m }: { module: ModuleDef }) {
  const reorder = useDefine()
  const blockName = new Map(m.blocks.map((b) => [b.id, b.name]))
  return (
    <Section title="フィールド">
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
              <MoveButtons
                name={f.label}
                first={i === 0}
                last={i === all.length - 1}
                disabled={reorder.isPending}
                onMove={(delta) => reorder.mutate(() => Promise.all(moved(all, i, delta).map((c) => api('PATCH /api/fields/:fieldId', { params: { fieldId: c.id }, body: { sortOrder: c.sortOrder } }))))}
              />
            </li>
          ))}
        </ul>
      )}
      {reorder.isError && <Outcome error={reorder.error} saved="" />}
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
  const reorder = useDefine()
  const add = useDefine()
  const [name, setName] = useState('')
  const onAdd = (e: FormEvent) => {
    e.preventDefault()
    if (!add.isPending) add.mutate(() => api('POST /api/modules/:moduleId/blocks', { params: { moduleId: m.id }, body: { name } }), { onSuccess: () => setName('') })
  }
  return (
    <Section title="ブロック">
      {m.blocks.length > 0 && (
        <ul className="list admin-list" aria-label="ブロック">
          {m.blocks.map((b, i, all) => (
            <li key={b.id}>
              <BlockName block={b}>
                <MoveButtons
                  name={b.name}
                  first={i === 0}
                  last={i === all.length - 1}
                  disabled={reorder.isPending}
                  onMove={(delta) => reorder.mutate(() => Promise.all(moved(all, i, delta).map((c) => api('PATCH /api/blocks/:blockId', { params: { blockId: c.id }, body: { sortOrder: c.sortOrder } }))))}
                />
              </BlockName>
            </li>
          ))}
        </ul>
      )}
      {reorder.isError && <Outcome error={reorder.error} saved="" />}
      <form onSubmit={onAdd} aria-label="ブロックを足す" className="row">
        <label htmlFor="new-block" className="visually-hidden">
          ブロックの名前
        </label>
        <input id="new-block" required maxLength={200} placeholder="ブロックの名前" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" disabled={add.isPending}>
          ブロックを足す
        </button>
      </form>
      {add.isError && <Outcome error={add.error} saved="" />}
    </Section>
  )
}

/** children = 並べ替えのボタン(入力の下の行に、ほかのボタンと並べる) */
function BlockName({ block, children }: { block: ModuleDef['blocks'][number]; children: ReactNode }) {
  const save = useDefine()
  const [name, setName] = useState(block.name)
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!save.isPending) save.mutate(() => api('PATCH /api/blocks/:blockId', { params: { blockId: block.id }, body: { name } }))
  }
  return (
    <form onSubmit={onSubmit} className="inline" aria-label={`ブロック ${block.name}`}>
      <input aria-label="ブロックの名前" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
      <button type="submit" className="secondary" disabled={save.isPending || name === block.name}>
        保存
      </button>
      {children}
      {save.isError && <Outcome error={save.error} saved="" />}
    </form>
  )
}
