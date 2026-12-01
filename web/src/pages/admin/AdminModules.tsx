// 管理の画面: モジュールの一覧(廃止を含む = テーブル VS の VS1・VS2)・並べ替え・足す
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Loading, Screen } from '../../components/Shell'
import { api } from '../../lib/api'
import { useModules } from '../../lib/queries'
import { NAME_HINT, useDefine } from './define'
import { moved } from './order'
import { ArchivedBadge, MoveButtons, Outcome, Section } from './parts'
import './admin.css'

export function AdminModules() {
  const modules = useModules()
  const reorder = useDefine()
  return (
    <Screen title="管理" back="/">
      <Section title="モジュール">
        {modules.isPending ? (
          <Loading />
        ) : modules.isError ? (
          <p className="error">読み込めませんでした。</p>
        ) : modules.data.modules.length === 0 ? (
          <p className="empty">モジュールがまだありません。</p>
        ) : (
          <ul className="list admin-list" aria-label="モジュール">
            {modules.data.modules.map((m, i, all) => (
              <li key={m.id}>
                <Link to={`/admin/m/${m.id}`}>
                  <span>
                    {m.label} {m.archived && <ArchivedBadge />}
                    <small className="sub">{m.name}</small>
                  </span>
                </Link>
                <MoveButtons
                  name={m.label}
                  first={i === 0}
                  last={i === all.length - 1}
                  disabled={reorder.isPending}
                  onMove={(delta) => reorder.mutate(() => Promise.all(moved(all, i, delta).map((c) => api('PATCH /api/modules/:moduleId', { params: { moduleId: c.id }, body: { sortOrder: c.sortOrder } }))))}
                />
              </li>
            ))}
          </ul>
        )}
        {reorder.isError && <Outcome error={reorder.error} saved="" />}
      </Section>
      <NewModule />
    </Screen>
  )
}

function NewModule() {
  const navigate = useNavigate()
  const add = useDefine<{ id: number }>()
  const [name, setName] = useState('')
  const [label, setLabel] = useState('')
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (add.isPending) return
    add.mutate(() => api('POST /api/modules', { body: { name, label } }), { onSuccess: (r) => void navigate(`/admin/m/${r.id}`) })
  }
  return (
    <Section title="モジュールを足す">
      <form onSubmit={onSubmit} aria-label="モジュールを足す">
        {add.isError && <Outcome error={add.error} saved="" hint={NAME_HINT} />}
        <div className="field">
          <label htmlFor="new-module-label">表示名</label>
          <input id="new-module-label" required maxLength={200} value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="new-module-name">名前(英小文字・数字・_)</label>
          <input id="new-module-name" required pattern="[a-z][a-z0-9_]*" maxLength={64} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <button type="submit" disabled={add.isPending}>
          足す
        </button>
      </form>
    </Section>
  )
}
