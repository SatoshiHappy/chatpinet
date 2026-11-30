// レコードを作る・直す(データモデル テーブル RW)。保存は応答を待ってから移る(断りは入力の上に出す)
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Loading, Screen } from '../components/Shell'
import { api, errorText } from '../lib/api'
import { useModule, useRecord } from '../lib/queries'
import { valsFromInputs } from '../lib/vals'

type Initial = { title: string; body: string; inputs: Record<string, string> }
/** 作るか直すか(サーバーの書き方 = テーブル RW と同じ分け方) */
type Target = { kind: 'create'; moduleId: number } | { kind: 'update'; moduleId: number; recordId: number; baseVersion: number }

export function NewRecord() {
  const moduleId = Number(useParams().moduleId)
  return <RecordForm target={{ kind: 'create', moduleId }} initial={{ title: '', body: '', inputs: {} }} />
}

export function EditRecord() {
  const recordId = Number(useParams().recordId)
  const record = useRecord(recordId)
  if (record.isPending)
    return (
      <Screen title="">
        <Loading />
      </Screen>
    )
  if (record.isError)
    return (
      <Screen title="" back="/">
        <p className="error">読み込めませんでした。</p>
      </Screen>
    )
  const r = record.data
  const inputs = Object.fromEntries(Object.entries(r.vals).map(([k, v]) => [k, String(v)]))
  return <RecordForm target={{ kind: 'update', moduleId: r.moduleId, recordId: r.id, baseVersion: r.version }} initial={{ title: r.title, body: r.body, inputs }} />
}

function RecordForm({ target, initial }: { target: Target; initial: Initial }) {
  const modules = useModule(target.moduleId)
  const navigate = useNavigate()
  const client = useQueryClient()
  const [title, setTitle] = useState(initial.title)
  const [body, setBody] = useState(initial.body)
  const [inputs, setInputs] = useState(initial.inputs)
  // 定義を読めないままフォームを出さない(vals は全部を置き換えるので、フィールドの無いフォームで保存すると値が全部消える)
  const allFields = modules.module?.fields ?? null

  const save = useMutation({
    mutationFn: () => {
      // 起きない(定義を読めないときはフォームを出さない)
      if (allFields === null) throw new Error('invariant: 定義を読めないときはフォームを出さない')
      // 廃止したフィールドは入力欄を出さないが、今の値はそのまま送る(廃止は値を消さない = データモデル §2 の 9)
      const vals = valsFromInputs(
        allFields.map((f) => f.id),
        inputs,
      )
      return target.kind === 'create'
        ? api('POST /api/modules/:moduleId/records', { params: { moduleId: target.moduleId }, body: { title, body, vals } })
        : api('PUT /api/records/:recordId', { params: { recordId: target.recordId }, body: { title, body, vals, baseVersion: target.baseVersion } })
    },
    onSuccess: async (written) => {
      // 書いたレコード・そのモジュールの一覧・検索だけを読み直す(移った先の画面が古い内容を出さないよう待つ)
      await Promise.all([
        client.invalidateQueries({ queryKey: ['GET /api/records/:recordId', written.id] }),
        client.invalidateQueries({ queryKey: ['GET /api/modules/:moduleId/records', target.moduleId] }),
        client.invalidateQueries({ queryKey: ['GET /api/search'] }),
      ])
      void navigate(`/r/${written.id}`, { replace: true })
    },
  })

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!save.isPending) save.mutate()
  }

  return (
    <Screen title={target.kind === 'create' ? '新しいレコード' : '直す'} back={target.kind === 'create' ? `/m/${target.moduleId}` : `/r/${target.recordId}`}>
      {modules.isPending ? (
        <Loading />
      ) : allFields === null ? (
        <p className="error" role="alert">
          モジュールの定義を読み込めませんでした。開き直してください。
        </p>
      ) : (
        <form onSubmit={onSubmit} aria-label="レコード">
          {save.isError && (
            <p className="error" role="alert">
              {errorText(save.error)}
            </p>
          )}
          <div className="field">
            <label htmlFor="title">
              タイトル <span aria-hidden="true">*</span>
            </label>
            <input id="title" name="title" required maxLength={500} value={title} onChange={(e) => setTitle(e.target.value)} enterKeyHint="next" />
          </div>
          {allFields
            .filter((f) => !f.archived)
            .map((f) => (
            <div className="field" key={f.id}>
              <label htmlFor={`f${f.id}`}>{f.label}</label>
              <input id={`f${f.id}`} name={f.name} value={inputs[String(f.id)] ?? ''} onChange={(e) => setInputs({ ...inputs, [String(f.id)]: e.target.value })} />
            </div>
          ))}
          <div className="field">
            <label htmlFor="body">本文</label>
            <textarea id="body" name="body" value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          <button type="submit" disabled={save.isPending}>
            保存する
          </button>
        </form>
      )}
    </Screen>
  )
}
