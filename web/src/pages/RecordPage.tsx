// レコードの画面(見た目.md の「画面: 一覧とレコード」= モック 18 版): 1 つの箱(題・直した日・タグ → ブロックのタブ → 板 → 編集 / 複製 / 削除)と、
// 下の関連の箱。ブロックの関連の札・関連の行を押すと のぞき見。補足(notes)と作った日は出さない。見え方はテーブル VS
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { FieldCells } from '../components/record/FieldCells'
import { Peek } from '../components/record/Peek'
import { RelatedBox } from '../components/record/RelatedBox'
import { SwipeTabs } from '../components/record/SwipeTabs'
import { Loading, Screen } from '../components/Shell'
import { Button } from '../components/ui/button'
import { api, ApiError, errorText } from '../lib/api'
import { renderMarkdown } from '../lib/markdown'
import { useModules, useRecord } from '../lib/queries'
import { recordTabs, relatedTabs, showsTabList, tagPath, updatedText } from '../lib/record-view'
import { refreshAfterWrite } from '../lib/refresh'
import type { Module } from '../lib/filter'
import type { Res } from '../../shared/contracts'

type RecordDetail = Res<'GET /api/records/:recordId'>

export function RecordPage() {
  const recordId = Number(useParams().recordId)
  const record = useRecord(recordId)
  const modules = useModules()
  if (record.isPending || modules.isPending)
    return (
      <Screen title="" back="/">
        <Loading />
      </Screen>
    )
  if (record.isError || modules.isError)
    return (
      <Screen title="" back="/">
        <p className="error">読み込めませんでした。</p>
      </Screen>
    )
  const r = record.data
  const all = modules.data.modules
  const mod = all.find((m) => m.id === r.moduleId)
  return (
    <Screen title={mod?.label ?? ''} back={`/m/${r.moduleId}`} tabs={r.moduleId}>
      {/* 別のレコードへ移ったら(のぞき見の「開く」)、タブとのぞき見を始めから */}
      <RecordView key={r.id} record={r} module={mod} modules={all} />
    </Screen>
  )
}

function RecordView({ record: r, module: mod, modules }: { record: RecordDetail; module: Module | undefined; modules: readonly Module[] }) {
  const [peek, setPeek] = useState<number | null>(null)
  // 「今年か」を決める今の時刻(開いた時に 1 回だけ読む)
  const [now] = useState(() => new Date())
  const tabs = mod === undefined ? [] : recordTabs(mod, r, modules)
  return (
    <>
      <section className="rec-box" aria-labelledby="record-title" data-module-color={mod?.color ?? 'unset'}>
        <h2 id="record-title" className="rec-title">
          <span>{r.title}</span>
        </h2>
        <p className="m-0 text-note text-muted-foreground">{updatedText(r.updatedAt, now)}</p>
        {r.tags.length > 0 && (
          <ul aria-label="タグ" className="rec-tags">
            {r.tags.map((t) => (
              <li key={t.id}>
                <Link to={tagPath(t.id)}>
                  <span>#{t.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {tabs.length > 0 && (
          <SwipeTabs
            label="ブロック"
            look="blocks"
            list={showsTabList(tabs)}
            items={tabs.map((t) => ({
              key: t.key,
              tab: t.label,
              panel: 'body' in t ? <div className="markdown">{renderMarkdown(t.body)}</div> : <FieldCells cells={t.cells} onPeek={setPeek} />,
            }))}
          />
        )}
        <Actions record={r} />
      </section>
      <RelatedBox tabs={mod === undefined ? [] : relatedTabs(mod, r, modules)} onPeek={setPeek} />
      <Peek recordId={peek} modules={modules} onClose={() => setPeek(null)} />
    </>
  )
}

/** 編集・複製(今の内容で新しいフォームを開く。保存して初めて作る)・削除(確かめてから。読んだバージョンで消す = テーブル DL) */
function Actions({ record }: { record: RecordDetail }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  /**
   * 消せた後(もう消されていた = DL2 も、消したいという結果は同じなので同じに扱う)は一覧へ移る。
   * 移る先の一覧と、出ているレコードの読み(指していたレコード)の読み直しを待つ(古い一覧で消したレコードを押せないよう)。消したレコードの読みは読み直さずに捨てる(読み直すと 404 を出すため)
   */
  const gone = async () => {
    const { records, list } = refreshAfterWrite(client, record.moduleId, record.id)
    await Promise.all([records, list])
    await navigate(`/m/${record.moduleId}`, { replace: true })
    client.removeQueries({ queryKey: ['GET /api/records/:recordId', record.id] })
  }
  const remove = useMutation({
    mutationFn: () => api('DELETE /api/records/:recordId', { params: { recordId: record.id }, body: { baseVersion: record.version } }),
    onSuccess: gone,
    // もう消されていたら消せた時と同じ。バージョンが違うと断られたら、今の内容を読み直し終えてから断りを出す(確かめてから消し直せる)。
    // ほかの断り(通信の失敗など)は読み直さず、断りの文を出したままにする
    onError: async (e) => {
      if (!(e instanceof ApiError)) return
      if (e.body?.error === 'not_found') await gone()
      else if (e.body?.error === 'version_conflict') {
        await client.invalidateQueries({ queryKey: ['GET /api/records/:recordId', record.id] })
        // 直された後に消されていたら(読み直しが 404)、消せた時と同じ
        const read = client.getQueryState(['GET /api/records/:recordId', record.id])
        if (read?.error instanceof ApiError && read.error.body?.error === 'not_found') await gone()
      }
    },
  })
  return (
    <div className="boxfoot">
      {remove.isError && (
        <p className="error m-0 w-full" role="alert">
          {remove.error instanceof ApiError && remove.error.body?.error === 'version_conflict'
            ? 'ほかの人が先に直しました。今の内容を読み直したので、確かめてからもう一度削除してください。'
            : errorText(remove.error)}
        </p>
      )}
      <Button variant="primary" asChild>
        <Link to={`/r/${record.id}/edit`}>編集</Link>
      </Button>
      <Button variant="tonal" asChild>
        <Link to={`/m/${record.moduleId}/new?copy=${record.id}`}>複製</Link>
      </Button>
      <span className="flex-1" />
      <button
        type="button"
        className="danger"
        data-variant="danger"
        disabled={remove.isPending}
        onClick={() => {
          if (window.confirm('削除しますか?')) remove.mutate()
        }}
      >
        削除
      </button>
    </div>
  )
}
