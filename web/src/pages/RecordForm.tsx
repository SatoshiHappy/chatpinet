// レコードを作る・直す(データモデル テーブル RW)。保存は応答を待ってから移る(断りは入力の上に出す)
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Loading, Screen } from '../components/Shell'
import { api, errorText } from '../lib/api'
import { useModule, useRecord } from '../lib/queries'
import { splitVals, valsFromInputs } from '../lib/vals'
import type { Res } from '../../shared/contracts'

type Fields = Res<'GET /api/modules'>['modules'][number]['fields']

/** このフォームが入力欄を持つ型(全部の型の入力欄は線 1B が作る) */
const editableType = (type: string) => type === 'text'

/**
 * フォームを開いた時の内容(保存までこの 1 組を変えない。読み直しで定義やバージョンだけが新しくなると、
 * 古い入力で人の変更を上書きしたり、入力欄の組が変わって値を消したりするため)。
 * editing = 入力欄を出すフィールドの id。inputs = その値。keep = 入力欄の無い値(ほかの型・廃止したフィールド・補足・タグ・関連)で、
 * 保存のときそのまま送り返す(PUT は全部を置き換えるので、送らないと消える)
 */
type Opened = {
  target: { kind: 'create'; moduleId: number } | { kind: 'update'; moduleId: number; recordId: number; baseVersion: number }
  title: string
  body: string
  editing: number[]
  inputs: Record<string, string>
  keep: { vals: Record<string, unknown>; notes: Record<string, string>; tags: string[]; refs: Record<string, number[]> }
}

const editingIds = (fields: Fields) => fields.filter((f) => !f.archived && editableType(f.type)).map((f) => f.id)

export function NewRecord() {
  const moduleId = Number(useParams().moduleId)
  return (
    <WithFields key={moduleId} moduleId={moduleId} back={`/m/${moduleId}`}>
      {(fields) => (
        // key: 別のモジュールの作る画面へ移ったら、開いた時の内容を作り直す
        <RecordForm
          key={moduleId}
          fields={fields}
          opened={{ target: { kind: 'create', moduleId }, title: '', body: '', editing: editingIds(fields), inputs: {}, keep: { vals: {}, notes: {}, tags: [], refs: {} } }}
        />
      )}
    </WithFields>
  )
}

export function EditRecord() {
  const recordId = Number(useParams().recordId)
  const record = useRecord(recordId)
  if (record.isPending)
    return (
      <Screen title="" back={`/r/${recordId}`}>
        <Loading />
      </Screen>
    )
  // 読み直しの失敗(data は残る)では入力中のフォームを消さない
  if (record.data === undefined)
    return (
      <Screen title="" back={`/r/${recordId}`}>
        <p className="error">読み込めませんでした。</p>
      </Screen>
    )
  const r = record.data
  return (
    <WithFields key={r.id} moduleId={r.moduleId} back={`/r/${r.id}`}>
      {(fields) => {
        const { inputs, keep } = splitVals(fields, r.vals, editableType)
        const refs: Record<string, number[]> = {}
        for (const x of r.refs) (refs[x.fieldId] ??= []).push(x.recordId)
        return (
          // key: 別のレコードの直す画面へ移ったら、開いた時の内容を作り直す
          <RecordForm
            key={r.id}
            fields={fields}
            opened={{
              target: { kind: 'update', moduleId: r.moduleId, recordId: r.id, baseVersion: r.version },
              title: r.title,
              body: r.body,
              editing: editingIds(fields),
              inputs,
              keep: { vals: keep, notes: r.notes, tags: r.tags.map((x) => x.name), refs },
            }}
          />
        )
      }}
    </WithFields>
  )
}

/** 定義を読めてからフォームを出す(読めないままフォームを出すと、保存で値を全部消しうる) */
function WithFields({ moduleId, back, children }: { moduleId: number; back: string; children: (fields: Fields) => ReactNode }) {
  const modules = useModule(moduleId)
  // 一度フォームを出したら、読み直しで定義が消えても(モジュールの廃止など)開いた時の定義でフォームを出し続ける(入力を消さない)。
  // 別のモジュール・レコードへ移ったら key で作り直す
  const [shown, setShown] = useState<Fields | null>(null)
  const live = modules.module?.fields
  if (live && shown === null) setShown(live)
  const fields = live ?? shown
  if (modules.isPending)
    return (
      <Screen title="" back={back}>
        <Loading />
      </Screen>
    )
  if (!fields)
    return (
      <Screen title="" back={back}>
        <p className="error" role="alert">
          モジュールの定義を読み込めませんでした。開き直してください。
        </p>
      </Screen>
    )
  return children(fields)
}

/** fields = 今の定義(ラベルを出すだけに使う)。opened は最初の 1 回だけを使う */
function RecordForm({ fields, opened: openedProp }: { fields: Fields; opened: Opened }) {
  const [opened] = useState(openedProp)
  const { target } = opened
  const navigate = useNavigate()
  const client = useQueryClient()
  const [title, setTitle] = useState(opened.title)
  const [body, setBody] = useState(opened.body)
  const [inputs, setInputs] = useState(opened.inputs)
  const byId = new Map(fields.map((f) => [f.id, f]))

  const save = useMutation({
    mutationFn: () => {
      const vals = { ...opened.keep.vals, ...valsFromInputs(opened.editing, inputs) }
      const { notes, tags, refs } = opened.keep
      return target.kind === 'create'
        ? api('POST /api/modules/:moduleId/records', { params: { moduleId: target.moduleId }, body: { title, body, vals, notes, tags, refs } })
        : api('PUT /api/records/:recordId', { params: { recordId: target.recordId }, body: { title, body, vals, notes, tags, refs, baseVersion: target.baseVersion } })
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
        {opened.editing.map((id) => (
          <div className="field" key={id}>
            <label htmlFor={`f${id}`}>{byId.get(id)?.label}</label>
            <input id={`f${id}`} name={byId.get(id)?.name} value={inputs[String(id)] ?? ''} onChange={(e) => setInputs({ ...inputs, [String(id)]: e.target.value })} />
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
    </Screen>
  )
}
