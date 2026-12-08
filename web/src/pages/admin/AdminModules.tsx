// 管理の画面: モジュールの一覧(廃止を含む = テーブル VS の VS1・VS2)・並べ替え・足す
import { LayoutGrid, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Loading, Screen } from '../../components/Shell'
import { api } from '../../lib/api'
import { useModules } from '../../lib/queries'
import { NAME_HINT, useDefine, useReorder } from './define'
import { ArchivedBadge, MoveButtons, NameInput, Refusal, Section } from './parts'
import './admin.css'

export function AdminModules() {
  const modules = useModules()
  const { reorder, move } = useReorder((id, sortOrder) => api('PATCH /api/modules/:moduleId', { params: { moduleId: id }, body: { sortOrder } }))
  return (
    <Screen title="管理" back="/">
      <Section title="モジュール" icon={LayoutGrid} color="blue">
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
                <MoveButtons name={m.label} first={i === 0} last={i === all.length - 1} disabled={reorder.isPending} onMove={(delta) => move(all, i, delta)} />
              </li>
            ))}
          </ul>
        )}
        <Refusal error={reorder.error} />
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
    add.mutate(() => api('POST /api/modules', { body: { name, label } }), { onSuccess: (r) => void navigate(`/admin/m/${r.id}`) })
  }
  return (
    <Section title="モジュールを足す" icon={Plus}>
      <form onSubmit={onSubmit} aria-label="モジュールを足す">
        <Refusal error={add.error} hint={NAME_HINT} />
        <div className="field">
          <label htmlFor="new-module-label">表示名</label>
          <input id="new-module-label" required maxLength={200} value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <NameInput id="new-module-name" value={name} onChange={setName} />
        <button type="submit" disabled={add.isPending}>
          足す
        </button>
      </form>
    </Section>
  )
}
