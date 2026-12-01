// レコードの詳細(型ごとの値・補足・タグ・関連・指される側の一覧)と、直す・複製・削除の入口。見え方はテーブル VS
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { Loading, Screen } from '../components/Shell'
import { api, ApiError, errorText } from '../lib/api'
import { useModule, useModules, useRecord } from '../lib/queries'
import { blockGroups, displayValue, type Field } from '../lib/vals'
import type { Res } from '../../shared/contracts'

type RecordDetail = Res<'GET /api/records/:recordId'>

export function RecordPage() {
  const recordId = Number(useParams().recordId)
  const record = useRecord(recordId)
  const modules = useModule(record.data?.moduleId)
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
  const mod = modules.module
  // 有効なフィールドで、値か補足のあるものを出す(廃止したフィールドは出さない = VS3・VS4)
  const refsOf = (f: Field) => r.refs.filter((x) => x.fieldId === f.id)
  const shown = (mod?.fields ?? []).filter((f) => !f.archived && (r.vals[String(f.id)] !== undefined || refsOf(f).length > 0 || r.notes[String(f.id)] !== undefined))
  return (
    <Screen title={r.title} back={`/m/${r.moduleId}`}>
      <Actions record={r} />
      {r.tags.length > 0 && (
        <ul className="chips" aria-label="タグ">
          {r.tags.map((t) => (
            <li key={t.id}>{t.name}</li>
          ))}
        </ul>
      )}
      {blockGroups(shown, mod?.blocks ?? []).map((g) => (
        <section key={g.block?.id ?? 'none'} className={g.block ? 'block' : undefined} aria-labelledby={g.block ? `b${g.block.id}` : undefined}>
          {g.block && <h2 id={`b${g.block.id}`}>{g.block.name}</h2>}
          <dl>
            {g.fields.map((f) => (
              <div key={f.id}>
                <dt>{f.label}</dt>
                <dd>
                  {f.type === 'relation' ? <RefList refs={refsOf(f)} /> : r.vals[String(f.id)] !== undefined && <span>{displayValue(f, r.vals[String(f.id)])}</span>}
                  {r.notes[String(f.id)] !== undefined && (
                    <details className="note">
                      <summary>
                        ⓘ <span className="visually-hidden">{f.label}の</span>補足
                      </summary>
                      <p>{r.notes[String(f.id)]}</p>
                    </details>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {r.body !== '' && <div className="body">{r.body}</div>}
      <ReferencedBy record={r} />
    </Screen>
  )
}

/** 指す先(消したものは「削除済み」と添えてリンクにしない = VS8) */
function RefList({ refs }: { refs: RecordDetail['refs'] }) {
  return (
    <ul className="refs">
      {refs.map((x) => (
        <li key={x.recordId}>{x.deleted ? `${x.title}(削除済み)` : <Link to={`/r/${x.recordId}`}>{x.title}</Link>}</li>
      ))}
    </ul>
  )
}

/** このレコードを指すレコード(API が消したものを除く = VS8) */
function ReferencedBy({ record }: { record: RecordDetail }) {
  const modules = useModules()
  const all = modules.data?.modules ?? []
  const items = record.referencedBy.map((x) => {
    const m = all.find((y) => y.id === x.moduleId)
    const f = m?.fields.find((y) => y.id === x.fieldId)
    const label = (d: { label: string; archived: boolean } | undefined) => (d === undefined ? undefined : d.archived ? `${d.label}(廃止)` : d.label)
    return { ...x, where: [label(m), label(f)].filter((v) => v !== undefined).join('・') }
  })
  if (items.length === 0) return null
  return (
    <section aria-labelledby="referenced-by">
      <h2 id="referenced-by">このレコードを指すレコード</h2>
      <ul className="list">
        {items.map((x) => (
          <li key={`${x.fieldId}-${x.recordId}`}>
            <Link to={`/r/${x.recordId}`}>
              <span>
                {x.title}
                <small className="hint">{x.where}</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** 直す・複製(今の内容で新しいフォームを開く。保存して初めて作る)・削除(確かめてから。読んだバージョンで消す = テーブル DL) */
function Actions({ record }: { record: RecordDetail }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  /**
   * 消せた後(もう消されていた = DL2 も、消したいという結果は同じなので同じに扱う)は一覧へ移る。
   * 待つのは、移る先のモジュールの一覧の読み直し(今の画面に出ていないので既定では読み直されず、古い一覧で消したレコードを押せてしまう)と、
   * 出ている読み(指していたレコード)だけ。検索は読み直しを始めて待たない。ほかのモジュールの一覧は触らない(消したレコードはそのモジュールの一覧にしか出ない)。
   * 消したレコードの読みは読み直さずに捨てる(読み直すと 404 を出すため)
   */
  const gone = async () => {
    void client.invalidateQueries({ queryKey: ['GET /api/search'], refetchType: 'all' })
    await Promise.all([
      client.invalidateQueries({ queryKey: ['GET /api/records/:recordId'], predicate: (q) => q.queryKey[1] !== record.id }),
      client.invalidateQueries({ queryKey: ['GET /api/modules/:moduleId/records', record.moduleId], refetchType: 'all' }),
    ])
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
    <>
      {remove.isError && (
        <p className="error" role="alert">
          {remove.error instanceof ApiError && remove.error.body?.error === 'version_conflict'
            ? 'ほかの人が先に直しました。今の内容を読み直したので、確かめてからもう一度削除してください。'
            : errorText(remove.error)}
        </p>
      )}
      <p className="row">
        <Link className="button" to={`/r/${record.id}/edit`}>
          直す
        </Link>
        <Link className="button secondary" to={`/m/${record.moduleId}/new?copy=${record.id}`}>
          複製
        </Link>
        <button
          type="button"
          className="danger"
          disabled={remove.isPending}
          onClick={() => {
            if (window.confirm('削除しますか?')) remove.mutate()
          }}
        >
          削除
        </button>
      </p>
    </>
  )
}
