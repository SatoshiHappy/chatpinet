// ホームのウィジェットの並び(見た目.md のホーム): 「並べ替え」で見出しだけにし、つまみを上下に引いて動かす(キーボードは上下の矢印・Esc でやめる)。
// 「完了」で保存条件の sortOrder に保存する(ホームに出ていない保存条件の席は変えない)。modern-web-guidance の drag-and-drop の手引き:
// つまみを掴む・指を 1 本だけ追う・ポインターを捕まえ、要素が動いて捕まえが外れたら捕まえ直す・Esc で元に戻す・動いた先を読み上げる
import { useQueryClient } from '@tanstack/react-query'
import { GripVertical } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Res } from '../../../shared/contracts'
import { nextAnnouncement } from '../../lib/announce'
import { api } from '../../lib/api'
import { homeWidgets, moveTo, sortOrderPatches } from '../../lib/home'
import { labelsById } from '../../lib/menu'
import type { SavedSearch } from '../../lib/saved-search'
import { Button } from '../ui/button'
import { HomeWidget } from './HomeWidget'

type Module = Res<'GET /api/modules'>['modules'][number]
const SAVED_KEY = ['GET /api/saved-searches']

export function HomeWidgets({ saved, modules, hiddenIds }: { saved: readonly SavedSearch[]; modules: readonly Module[]; hiddenIds: readonly number[] }) {
  const client = useQueryClient()
  const widgets = homeWidgets(saved, modules, hiddenIds)
  // null = 並べ替えていない。並べ替えの間はウィジェットの id をこの順で出す
  const [order, setOrder] = useState<number[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [announce, setAnnounce] = useState('')
  // 指とキーの受け手が今の並びを読む(描くたびに読み直さない。並びを変えるのは apply だけ)
  const orderRef = useRef<number[]>([])
  const apply = (next: number[] | null) => {
    orderRef.current = next ?? []
    setOrder(next)
  }
  const panels = useRef(new Map<number, HTMLElement>())
  const grips = useRef(new Map<number, HTMLButtonElement>())

  // キーで動かすと要素を入れ直して焦点が外れることがあるので、次に描いた後に 1 回だけ、動かしたつまみに焦点を戻す
  const refocus = useRef<number | null>(null)
  useEffect(() => {
    if (refocus.current === null) return
    grips.current.get(refocus.current)?.focus()
    refocus.current = null
  }, [order])

  if (widgets.length === 0) return <p className="empty">ホームに出す保存条件はまだありません(AI に頼むと作れます)。</p>

  const byId = new Map(widgets.map((w) => [w.saved.id, w]))
  const labels = labelsById(modules)
  const shown = order === null ? widgets : order.flatMap((id) => byId.get(id) ?? [])
  const nameOf = (id: number) => byId.get(id)?.saved.name ?? ''
  const told = (id: number, list: readonly number[]) => setAnnounce((prev) => nextAnnouncement(prev, `${nameOf(id)}を ${list.indexOf(id) + 1} 番目に動かしました`))

  const save = async () => {
    const patches = sortOrderPatches(saved, orderRef.current)
    setSaving(true)
    setError('')
    try {
      await Promise.all(patches.map((p) => api('PATCH /api/saved-searches/:savedSearchId', { params: { savedSearchId: p.id }, body: { sortOrder: p.sortOrder } })))
      await client.invalidateQueries({ queryKey: SAVED_KEY })
      apply(null)
    } catch {
      setError('並びを保存できませんでした。もう一度「完了」を押してください。')
      void client.invalidateQueries({ queryKey: SAVED_KEY })
    } finally {
      setSaving(false)
    }
  }

  const remove = async (w: SavedSearch) => {
    if (!window.confirm(`「${w.name}」をホームから外しますか?(保存条件は残ります)`)) return
    setError('')
    try {
      await api('PATCH /api/saved-searches/:savedSearchId', { params: { savedSearchId: w.id }, body: { showOnHome: false } })
    } catch {
      setError('ホームから外せませんでした。')
    }
    await client.invalidateQueries({ queryKey: SAVED_KEY })
  }

  /** 指の高さに合わせて、掴んだウィジェットを入れる席を決める(ほかのウィジェットの真ん中より上なら、その前) */
  const place = (id: number, y: number) => {
    const others = orderRef.current.filter((x) => x !== id)
    const at = others.findIndex((x) => {
      const r = panels.current.get(x)?.getBoundingClientRect()
      return r !== undefined && y < r.top + r.height / 2
    })
    const next = [...others]
    next.splice(at === -1 ? others.length : at, 0, id)
    if (next.join() !== orderRef.current.join()) apply(next)
  }

  const grab = (e: PointerEvent<HTMLButtonElement>, id: number) => {
    if (e.button !== 0) return
    e.preventDefault()
    const handle = e.currentTarget
    const pointer = e.pointerId
    const before = orderRef.current
    handle.setPointerCapture(pointer)
    document.documentElement.setAttribute('data-dragging', '')
    const move = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== pointer) return
      place(id, ev.clientY)
      // Safari は要素を入れ直すと捕まえが外れる(moveBefore が無い)ので捕まえ直す
      if (handle.isConnected && !handle.hasPointerCapture(pointer)) handle.setPointerCapture(pointer)
    }
    const end = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId === pointer) done()
    }
    const key = (ev: globalThis.KeyboardEvent) => {
      if (ev.key !== 'Escape') return
      apply(before)
      setAnnounce((prev) => nextAnnouncement(prev, '動かすのをやめました'))
      done()
    }
    const done = () => {
      document.documentElement.removeAttribute('data-dragging')
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', end)
      document.removeEventListener('pointercancel', end)
      document.removeEventListener('keydown', key)
      told(id, orderRef.current)
    }
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', end)
    document.addEventListener('pointercancel', end)
    document.addEventListener('keydown', key)
  }

  const step = (e: KeyboardEvent<HTMLButtonElement>, id: number) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    const from = orderRef.current.indexOf(id)
    const next = moveTo(orderRef.current, from, from + (e.key === 'ArrowUp' ? -1 : 1))
    refocus.current = id
    apply(next)
    told(id, next)
  }

  return (
    <>
      <div className="grid gap-4">
        {shown.map(({ saved: s, module }) => (
          <div
            key={s.id}
            ref={(el) => {
              if (el) panels.current.set(s.id, el)
              else panels.current.delete(s.id)
            }}
          >
            <HomeWidget
              saved={s}
              module={module}
              labels={labels}
              onRemove={() => void remove(s)}
              grip={
                order === null ? undefined : (
                  <button
                    type="button"
                    data-slot="grip"
                    data-variant="grip"
                    disabled={saving}
                    ref={(el) => {
                      if (el) grips.current.set(s.id, el)
                      else grips.current.delete(s.id)
                    }}
                    aria-label={`${s.name}を動かす(上下の矢印のキーでも動く)`}
                    aria-describedby="widget-order-status"
                    className="-ml-2.5 grid size-11 shrink-0 cursor-grab touch-none place-items-center text-muted-foreground select-none focus-visible:outline-2 focus-visible:outline-ring"
                    onPointerDown={(e) => grab(e, s.id)}
                    onKeyDown={(e) => step(e, s.id)}
                  >
                    <GripVertical className="size-5.5" />
                  </button>
                )
              }
            />
          </div>
        ))}
      </div>
      <p id="widget-order-status" role="status" className="visually-hidden">
        {announce}
      </p>
      {error !== '' && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {widgets.length > 1 && (
        <div className="mt-2 grid justify-center">
          {order === null ? (
            <Button variant="text" onClick={() => apply(widgets.map((w) => w.saved.id))}>
              並べ替え
            </Button>
          ) : (
            <Button variant="text" disabled={saving} onClick={() => void save()}>
              完了
            </Button>
          )}
        </div>
      )}
    </>
  )
}
