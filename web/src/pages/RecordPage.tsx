import { Link, useParams } from 'react-router'
import { Loading, Screen } from '../components/Shell'
import { useModule, useRecord } from '../lib/queries'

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
  const fields = modules.module?.fields ?? []
  return (
    <Screen title={r.title} back={`/m/${r.moduleId}`}>
      <p>
        <Link className="button" to={`/r/${r.id}/edit`}>
          直す
        </Link>
      </p>
      <dl>
        {fields
          .filter((f) => r.vals[String(f.id)] !== undefined)
          .map((f) => (
            <div key={f.id}>
              <dt>{f.label}</dt>
              <dd>{String(r.vals[String(f.id)])}</dd>
            </div>
          ))}
      </dl>
      {r.body !== '' && <div className="body">{r.body}</div>}
    </Screen>
  )
}
