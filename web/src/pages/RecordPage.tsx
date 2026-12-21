// レコードの画面(見た目.md の「画面: 一覧とレコード」)。レコードとモジュールを読み、中身は components/record/RecordView
import { useParams } from 'react-router'
import { useBackCarried } from '../lib/back'
import { RecordView } from '../components/record/RecordView'
import { Loading, Screen } from '../components/Shell'
import { useModules, useRecord } from '../lib/queries'

export function RecordPage() {
  const recordId = Number(useParams().recordId)
  const record = useRecord(recordId)
  const modules = useModules()
  // 戻る(‹)= レコードを開いた画面(lib/back.ts)。URL を直に開いたときはモジュールの一覧
  const carried = useBackCarried()
  if (record.isPending || modules.isPending)
    return (
      <Screen title="" back={carried?.back ?? '/'} backState={carried?.state}>
        <Loading />
      </Screen>
    )
  if (record.isError || modules.isError)
    return (
      <Screen title="" back={carried?.back ?? '/'} backState={carried?.state}>
        <p className="error">読み込めませんでした。</p>
      </Screen>
    )
  const r = record.data
  const all = modules.data.modules
  const mod = all.find((m) => m.id === r.moduleId)
  return (
    <Screen title={mod?.label ?? ''} back={carried?.back ?? `/m/${r.moduleId}`} backState={carried?.state} tabs={{ kind: 'record', module: r.moduleId }}>
      {/* 別のレコードへ移ったら(のぞき見の「開く」)、タブとのぞき見を始めから */}
      <RecordView key={r.id} record={r} module={mod} modules={all} />
    </Screen>
  )
}
