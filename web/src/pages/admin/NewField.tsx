// 管理の画面: フィールドを足す(型と config は後から変えられないので、ここでだけ選ぶ = データモデル §2 の 8)
import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Loading, Screen } from '../../components/Shell'
import { api } from '../../lib/api'
import { useModules } from '../../lib/queries'
import type { Body } from '../../../shared/contracts'
import { NAME_HINT, OPTIONS_HINT, RESERVED_NAMES_HINT, TYPE_LABELS, useDefine, type FieldType, type ModuleDef } from './define'
import { Outcome, Section } from './parts'
import './admin.css'

export function NewField() {
  const moduleId = Number(useParams().moduleId)
  const modules = useModules()
  const m = modules.data?.modules.find((x) => x.id === moduleId)
  const back = `/admin/m/${moduleId}`
  if (modules.isPending)
    return (
      <Screen title="フィールドを足す" back={back}>
        <Loading />
      </Screen>
    )
  if (!modules.data || !m)
    return (
      <Screen title="フィールドを足す" back={back}>
        <p className="error">モジュールを読み込めませんでした。</p>
      </Screen>
    )
  return <NewFieldForm key={m.id} module={m} modules={modules.data.modules} />
}

function NewFieldForm({ module: m, modules }: { module: ModuleDef; modules: readonly ModuleDef[] }) {
  const navigate = useNavigate()
  const add = useDefine()
  const [label, setLabel] = useState('')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [type, setType] = useState<FieldType>('text')
  const [blockId, setBlockId] = useState('')
  const [multiple, setMultiple] = useState(false)
  const [options, setOptions] = useState('')
  const [target, setTarget] = useState(String(m.id))
  const back = `/admin/m/${m.id}`

  const body = (): Body<'POST /api/modules/:moduleId/fields'> => {
    const common = { name, label, description, ...(blockId === '' ? {} : { blockId: Number(blockId) }) }
    if (type === 'enum') {
      const labels = options
        .split('\n')
        .map((x) => x.trim())
        .filter((x) => x !== '')
      return { ...common, type, config: { multiple }, options: labels }
    }
    if (type === 'relation') return { ...common, type, config: { targetModuleId: Number(target), multiple } }
    return { ...common, type }
  }
  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!add.isPending) add.mutate(() => api('POST /api/modules/:moduleId/fields', { params: { moduleId: m.id }, body: body() }), { onSuccess: () => void navigate(back) })
  }

  return (
    <Screen title="フィールドを足す" back={back}>
      <Section title={m.label}>
        <form onSubmit={onSubmit} aria-label="フィールドを足す">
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
            <label htmlFor="field-type">型(後から変えられません)</label>
            <select id="field-type" value={type} onChange={(e) => setType(e.target.value as FieldType)}>
              {(Object.keys(TYPE_LABELS) as FieldType[]).map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          {type === 'relation' && (
            <div className="field">
              <label htmlFor="field-target">指す先のモジュール(後から変えられません)</label>
              <select id="field-target" value={target} onChange={(e) => setTarget(e.target.value)}>
                {modules.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                    {x.archived ? '(廃止)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
          {(type === 'enum' || type === 'relation') && (
            <label className="check">
              <input type="checkbox" checked={multiple} onChange={(e) => setMultiple(e.target.checked)} />
              複数を選べる(後から変えられません)
            </label>
          )}
          {type === 'enum' && (
            <div className="field">
              <label htmlFor="field-options">選択肢(1 行に 1 つ。後から足せます)</label>
              <textarea id="field-options" value={options} onChange={(e) => setOptions(e.target.value)} />
            </div>
          )}
          {m.blocks.length > 0 && (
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
          )}
          {add.isError && <Outcome error={add.error} saved="" hint={NAME_HINT + RESERVED_NAMES_HINT + (type === 'enum' ? OPTIONS_HINT : '')} />}
          <button type="submit" disabled={add.isPending}>
            足す
          </button>
        </form>
      </Section>
    </Screen>
  )
}
