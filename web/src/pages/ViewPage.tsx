import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useParams } from 'react-router'
import { Screen, Loading } from '../components/Shell'
import { Button } from '../components/ui/button'
import { ViewFrame } from '../components/views/ViewFrame'
import { ViewTabs } from '../components/views/ViewTabs'
import { useModule, useViews, VIEWS_KEY } from '../lib/queries'
import { viewNotes, viewScreen, type ViewSummary } from '../lib/views'

/** ビューの画面(見た目.md の「画面: ビュー」・表 VO): 上の帯 → 切り替えのピル → 枠の上の知らせ → 枠 */
export function ViewPage() {
  const params = useParams()
  const moduleId = Number(params.moduleId)
  const viewId = Number(params.viewId)
  const mod = useModule(moduleId).module
  const views = useViews()
  const screen = viewScreen(views.data?.views, views.isError, moduleId, viewId)
  return (
    <Screen title={mod?.label ?? ''} back="/" tabs={{ kind: 'view', module: moduleId }}>
      <ViewTabs moduleId={moduleId} open={viewId} />
      {screen.kind === 'loading' && <Loading />}
      {screen.kind === 'error' && <p className="error">読み込めませんでした。</p>}
      {screen.kind === 'missing' && <p className="empty">このビューはありません。</p>}
      {screen.kind === 'outdated' && <p className="empty">このビューは古い形で作られています。Claude に作り直しを頼んでください。</p>}
      {screen.kind === 'open' && <OpenView key={`${screen.view.id}:${screen.view.version}`} view={screen.view} />}
    </Screen>
  )
}

/** 描けるビュー(VO5): 知らせ(表 VN)と枠。呼び手は key に id と version を渡す(直されて開き直すと、直されたの知らせも消える) */
function OpenView({ view }: { view: ViewSummary }) {
  const client = useQueryClient()
  // 枠を出した後にビューが直された(ブリッジの読みが version_conflict)。開き直すと読み直した version で作り直す
  const [conflict, setConflict] = useState(false)
  const notes = viewNotes(view)
  return (
    <>
      {conflict && (
        <div role="status" className="notice flex items-center gap-2">
          <p className="m-0 flex-1">このビューは直されました。</p>
          <Button
            variant="text"
            onClick={() => {
              setConflict(false)
              void client.invalidateQueries({ queryKey: VIEWS_KEY })
            }}
          >
            開き直す
          </Button>
        </div>
      )}
      {notes.length > 0 && (
        <div className="view-notes">
          {notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      )}
      <ViewFrame view={view} onConflict={() => setConflict(true)} />
    </>
  )
}
