import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useParams } from 'react-router'
import { Screen, Loading } from '../components/Shell'
import { Button } from '../components/ui/button'
import { ViewFrame } from '../components/views/ViewFrame'
import { ViewTabs } from '../components/views/ViewTabs'
import { useModule, useViews, VIEWS_KEY } from '../lib/queries'
import { viewNotes, viewScreen } from '../lib/views'

/** ビューの画面(見た目.md の「画面: ビュー」・表 VO): 上の帯 → 切り替えのピル → 枠の上の知らせ → 枠 */
export function ViewPage() {
  const params = useParams()
  const moduleId = Number(params.moduleId)
  const viewId = Number(params.viewId)
  const mod = useModule(moduleId).module
  const views = useViews()
  const client = useQueryClient()
  const screen = viewScreen(views.data?.views, views.isError, moduleId, viewId)
  // 枠を出した後にビューが直された(ブリッジの読みが version_conflict)枠の id と version。開き直すと読み直した version で枠を作り直す
  const [conflictAt, setConflictAt] = useState<string | null>(null)
  const frameKey = screen.kind === 'open' ? `${screen.view.id}:${screen.view.version}` : null
  const notes = screen.kind === 'open' ? viewNotes(screen.view) : []
  return (
    <Screen title={mod?.label ?? ''} back="/" tabs={{ kind: 'view', module: moduleId }}>
      <ViewTabs moduleId={moduleId} open={viewId} />
      {screen.kind === 'loading' && <Loading />}
      {screen.kind === 'error' && <p className="error">読み込めませんでした。</p>}
      {screen.kind === 'missing' && <p className="empty">このビューはありません。</p>}
      {screen.kind === 'outdated' && <p className="empty">このビューは古い形で作られています。Claude に作り直しを頼んでください。</p>}
      {screen.kind === 'open' && frameKey !== null && (
        <>
          {conflictAt === frameKey && (
            <div role="status" className="notice flex items-center gap-2">
              <p className="m-0 flex-1">このビューは直されました。</p>
              <Button
                variant="text"
                onClick={() => {
                  setConflictAt(null)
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
          <ViewFrame key={frameKey} view={screen.view} onConflict={() => setConflictAt(frameKey)} />
        </>
      )}
    </Screen>
  )
}
