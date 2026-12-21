// レコードを作る・直す・複製する(データモデル テーブル RW)。保存は応答を待ってから移る(断りは入力の上に出す)
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { FileText } from 'lucide-react'
import { HeadingTile } from '../components/app/HeadingTile'
import { FieldEditor, TagsEditor, type RefTitles } from '../components/FieldInputs'
import { Loading, Screen } from '../components/Shell'
import { api, ApiError, errorText } from '../lib/api'
import { useBackCarried, type BackState } from '../lib/back'
import { listPath } from '../lib/saved-search'
import { refreshAfterWrite } from '../lib/refresh'
import { useModule, useRecord } from '../lib/queries'
import { blockGroups, bodyOf, formValues, withTag, type FieldInput, type FormValues } from '../lib/vals'
import type { Res } from '../../shared/contracts'
import type { InvalidValueDetail } from '../../shared/errors'

type Module = Res<'GET /api/modules'>['modules'][number]
type RecordDetail = Res<'GET /api/records/:recordId'>

/**
 * フォームを開いた時の内容(保存までこの 1 組を変えない。読み直しで定義やバージョンだけが新しくなると、
 * 古い入力で人の変更を上書きしたり、入力欄の組が変わって値を消したりするため)。
 * 入力欄を出すのは開いた時の定義(module)で有効なフィールド(editingOf = テーブル VS の VS3・VS4)。form.keep = 入力欄の無い値(廃止したフィールドの値・補足・関連)で、
 * 保存のときそのまま送り返す(PUT は全部を置き換えるので、送らないと消える)
 */
type Opened = {
  /** copyOf = 複製の元のレコードの id(複製でなければ null) */
  target: { kind: 'create'; moduleId: number; copyOf: number | null } | { kind: 'update'; moduleId: number; recordId: number; baseVersion: number }
  module: Module
  title: string
  body: string
  form: FormValues
  tags: string[]
  refTitles: RefTitles
}

const editingOf = (mod: Module) => mod.fields.filter((f) => !f.archived)

/** 開いた時の内容を作る(stored = 直す・複製する元のレコード。複製は全部の項目を写す = v1 と同じ、例外を作らない) */
function openedOf(target: Opened['target'], mod: Module, stored: RecordDetail | null): Opened {
  return {
    target,
    module: mod,
    title: stored?.title ?? '',
    body: stored?.body ?? '',
    form: formValues(editingOf(mod), stored ?? { vals: {}, notes: {}, refs: [] }),
    tags: stored?.tags.map((t) => t.name) ?? [],
    refTitles: new Map(stored?.refs.map((r) => [r.recordId, { title: r.title, deleted: r.deleted }])),
  }
}

/** フォームの戻る(‹): 編集・複製は元のレコードの画面へ、その画面の戻る先(carried)を渡して。新しく作るのは、開いた画面(carried)か一覧へ */
function formBack(target: { kind: 'update'; recordId: number } | { kind: 'create'; moduleId: number; copyOf: number | null }, carried: BackState | undefined): BackState {
  if (target.kind === 'update') return { back: `/r/${target.recordId}`, state: carried }
  if (target.copyOf !== null) return { back: `/r/${target.copyOf}`, state: carried }
  return carried ?? { back: listPath(target.moduleId) }
}

/** 新しく作る。?copy=レコードの id なら、そのレコードの内容でフォームを開く(保存して初めて作る = 複製) */
export function NewRecord() {
  const moduleId = Number(useParams().moduleId)
  const raw = useSearchParams()[0].get('copy')
  const carried = useBackCarried()
  if (raw !== null) return <CopyRecord key={raw} moduleId={moduleId} recordId={Number(raw)} />
  return (
    // key: 別のモジュールの作る画面へ移ったら、開いた時の内容を作り直す(下の RecordForm も作り直される。直す・複製の画面は WithRecord・CopyRecord の key が同じ役)
    <WithModule key={moduleId} moduleId={moduleId} back={formBack({ kind: 'create', moduleId, copyOf: null }, carried)}>
      {(mod) => <RecordForm opened={openedOf({ kind: 'create', moduleId, copyOf: null }, mod, null)} />}
    </WithModule>
  )
}

function CopyRecord({ moduleId, recordId }: { moduleId: number; recordId: number }) {
  const carried = useBackCarried()
  return (
    <WithRecord recordId={recordId} back={formBack({ kind: 'create', moduleId, copyOf: recordId }, carried)}>
      {(r) =>
        // URL のモジュールと元のレコードのモジュールが違えば作らない(URL と違うモジュールに黙って作らない)
        r.moduleId !== moduleId ? (
          <Screen title="複製" back={`/m/${moduleId}`}>
            <p className="error" role="alert">
              このモジュールのレコードではないので複製できません。
            </p>
          </Screen>
        ) : (
        <WithModule moduleId={r.moduleId} back={formBack({ kind: 'create', moduleId: r.moduleId, copyOf: r.id }, carried)}>
          {(mod) => <RecordForm opened={openedOf({ kind: 'create', moduleId: r.moduleId, copyOf: r.id }, mod, r)} />}
        </WithModule>
        )
      }
    </WithRecord>
  )
}

export function EditRecord() {
  const recordId = Number(useParams().recordId)
  const carried = useBackCarried()
  return (
    <WithRecord key={recordId} recordId={recordId} back={formBack({ kind: 'update', recordId }, carried)}>
      {(r) => (
        <WithModule moduleId={r.moduleId} back={formBack({ kind: 'update', recordId: r.id }, carried)}>
          {(mod) => <RecordForm opened={openedOf({ kind: 'update', moduleId: r.moduleId, recordId: r.id, baseVersion: r.version }, mod, r)} />}
        </WithModule>
      )}
    </WithRecord>
  )
}

/** 元のレコードを読めてからフォームを出す。読み直しの失敗(data は残る)では入力中のフォームを消さない */
function WithRecord({ recordId, back, children }: { recordId: number; back: BackState; children: (r: RecordDetail) => ReactNode }) {
  const record = useRecord(recordId)
  if (record.isPending)
    return (
      <Screen title="" back={back}>
        <Loading />
      </Screen>
    )
  if (record.data === undefined)
    return (
      <Screen title="" back={back}>
        <p className="error">読み込めませんでした。</p>
      </Screen>
    )
  return children(record.data)
}

/** 定義を読めてからフォームを出す(読めないままフォームを出すと、保存で値を全部消しうる) */
function WithModule({ moduleId, back, children }: { moduleId: number; back: BackState; children: (mod: Module) => ReactNode }) {
  const modules = useModule(moduleId)
  // 一度フォームを出したら、読み直しで定義が消えても(モジュールの廃止など)開いた時の定義でフォームを出し続ける(入力を消さない)。
  // 別のモジュール・レコードへ移ったら、呼び手の key(NewRecord の WithModule・EditRecord の WithRecord・CopyRecord)で作り直す
  const [shown, setShown] = useState<Module | null>(null)
  const live = modules.module
  if (live && shown === null) setShown(live)
  const mod = live ?? shown
  if (modules.isPending)
    return (
      <Screen title="" back={back}>
        <Loading />
      </Screen>
    )
  if (!mod)
    return (
      <Screen title="" back={back}>
        <p className="error" role="alert">
          モジュールの定義を読み込めませんでした。開き直してください。
        </p>
      </Screen>
    )
  return children(mod)
}

/** opened は最初の 1 回だけを使う(入力欄の組と型は開いた時の定義で決める) */
function RecordForm({ opened: openedProp }: { opened: Opened }) {
  const [opened] = useState(openedProp)
  const { target } = opened
  const editing = editingOf(opened.module)
  const navigate = useNavigate()
  const client = useQueryClient()
  // 開いた画面が受け取ったレコードの画面の戻る先(lib/back.ts)。保存して移るレコードの画面と、戻る(‹)で移るレコードの画面へ受け継ぐ
  const carried = useBackCarried()
  const [title, setTitle] = useState(opened.title)
  const [body, setBody] = useState(opened.body)
  const [inputs, setInputs] = useState(opened.form.inputs)
  const [notes, setNotes] = useState(opened.form.notes)
  const [tags, setTags] = useState(opened.tags)
  const [pendingTag, setPendingTag] = useState('')

  const save = useMutation({
    mutationFn: () => {
      const { vals, notes: allNotes, refs } = bodyOf(editing, { inputs, notes, keep: opened.form.keep })
      // 足す欄に書いたままのタグも保存する(書いた値を黙って失わない)
      const content = { title, body, vals, notes: allNotes, tags: withTag(tags, pendingTag), refs }
      return target.kind === 'create'
        ? api('POST /api/modules/:moduleId/records', { params: { moduleId: target.moduleId }, body: content })
        : api('PUT /api/records/:recordId', { params: { recordId: target.recordId }, body: { ...content, baseVersion: target.baseVersion } })
    },
    onSuccess: async (written) => {
      // 移る先は書いたレコードの画面なので、レコードの読み直しだけを待つ(移った先が古い内容を出さないよう)
      await refreshAfterWrite(client, target.moduleId).records
      void navigate(`/r/${written.id}`, { replace: true, state: carried })
    },
  })

  const detail = save.error instanceof ApiError && save.error.body?.error === 'invalid_value' ? (save.error.body.detail as InvalidValueDetail | undefined) : undefined
  const invalid = new Set(detail?.fieldIds ?? [])

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!save.isPending) save.mutate()
  }

  const screenTitle = target.kind === 'update' ? '編集' : target.copyOf !== null ? '複製' : '新しいレコード'
  return (
    <Screen title={screenTitle} back={formBack(target, carried)}>
      <form onSubmit={onSubmit} aria-label="レコード">
        {save.isError && (
          <div className="error" role="alert">
            <p>{errorText(save.error)}</p>
            {invalid.size > 0 && <p>使えない値: {editing.filter((f) => invalid.has(String(f.id))).map((f) => f.label).join('、')}</p>}
            {detail && detail.tags.length > 0 && <p>使えないタグ: {detail.tags.join('、')}(1〜100 文字・カンマなし・50 個まで)</p>}
          </div>
        )}
        <div className="field">
          <label htmlFor="title">
            タイトル <span aria-hidden="true">*</span>
          </label>
          <input id="title" name="title" required maxLength={500} value={title} onChange={(e) => setTitle(e.target.value)} enterKeyHint="next" />
        </div>
        <TagsEditor tags={tags} onChange={setTags} pending={pendingTag} onPending={setPendingTag} />
        {blockGroups(editing, opened.module.blocks).map((g) => {
          const editors = g.fields.map((f) => {
            const id = String(f.id)
            return (
              <FieldEditor
                key={f.id}
                field={f}
                value={inputs[id] ?? ''}
                initial={opened.form.inputs[id] ?? ''}
                onChange={(v: FieldInput) => setInputs((prev) => ({ ...prev, [id]: v }))}
                invalid={invalid.has(id)}
                refTitles={opened.refTitles}
                note={notes[id] ?? ''}
                onNote={(v) => setNotes((prev) => ({ ...prev, [id]: v }))}
              />
            )
          })
          return g.block === null ? (
            <div key="none">{editors}</div>
          ) : (
            <section key={g.block.id} className="block" aria-labelledby={`b${g.block.id}`} data-module-color={opened.module.color ?? 'unset'}>
              <h2 id={`b${g.block.id}`}>
                <HeadingTile icon={FileText} />
                {g.block.name}
              </h2>
              {editors}
            </section>
          )
        })}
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
