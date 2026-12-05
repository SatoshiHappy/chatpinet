// 行の長押しのメニュー(編集 / 複製 / 削除。見た目.md の「画面: 一覧とレコード」)。下から出るモーダルの dialog。
// Esc・外を押す・閉じるで閉じる。同じ操作はレコードの画面の下にもある(キーボードはそちらから)。
// 削除は確かめてから、今のバージョンを読み直して消す(一覧の行はバージョンを持たない。もう消されていたら消せた時と同じ = テーブル DL の DL2)
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { api, ApiError, errorText } from '../../lib/api'
import { refreshAfterWrite } from '../../lib/refresh'
import { Button } from '../ui/button'
import type { Row } from './RecordRow'

export function RowMenu({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const client = useQueryClient()
  // 行が来たら開き、行が無くなったら(消した・一覧が替わった)閉じる
  useEffect(() => {
    const dialog = ref.current
    if (dialog === null) return
    if (row !== null && !dialog.open) dialog.showModal()
    else if (row === null && dialog.open) dialog.close()
  }, [row])
  const close = () => ref.current?.close()
  const remove = useMutation({
    mutationFn: async (r: Row) => {
      const key = ['GET /api/records/:recordId', r.id]
      try {
        const now = await client.fetchQuery({ queryKey: key, queryFn: () => api('GET /api/records/:recordId', { params: { recordId: r.id } }), staleTime: 0 })
        await api('DELETE /api/records/:recordId', { params: { recordId: r.id }, body: { baseVersion: now.version } })
      } catch (e) {
        if (!(e instanceof ApiError && e.body?.error === 'not_found')) throw e
      }
      client.removeQueries({ queryKey: key })
      await refreshAfterWrite(client, r.moduleId, r.id).list
    },
    onSuccess: close,
  })
  return (
    <dialog
      ref={ref}
      className="row-menu"
      aria-label={row?.title ?? 'レコード'}
      onClose={() => {
        remove.reset()
        onClose()
      }}
      onClick={(e) => {
        // dialog の外(::backdrop)を押すと、要素そのものが押されたことになる
        if (e.target === e.currentTarget) close()
      }}
    >
      {row !== null && (
        <div className="grid gap-2 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <span aria-hidden="true" className="mx-auto mb-1 h-1.25 w-10 rounded-full bg-border" />
          <h2 className="m-0 truncate text-head font-bold">{row.title}</h2>
          {remove.isError && (
            <p className="error m-0 text-label" role="alert">
              {remove.error instanceof ApiError && remove.error.body?.error === 'version_conflict' ? 'ほかの人がちょうど直しました。もう一度お試しください。' : errorText(remove.error)}
            </p>
          )}
          <Button variant="tonal" asChild>
            <Link to={`/r/${row.id}/edit`}>編集</Link>
          </Button>
          <Button variant="tonal" asChild>
            <Link to={`/m/${row.moduleId}/new?copy=${row.id}`}>複製</Link>
          </Button>
          <button
            type="button"
            className="danger"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`「${row.title}」を削除しますか?`)) remove.mutate(row)
            }}
          >
            削除
          </button>
          <Button variant="text" onClick={close}>
            閉じる
          </Button>
        </div>
      )}
    </dialog>
  )
}
