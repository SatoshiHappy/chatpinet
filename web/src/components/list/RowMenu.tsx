// 行の長押しのメニュー(編集 / 複製 / 削除。見た目.md の「画面: 一覧とレコード」)。下から出るモーダルの dialog。
// Esc・外を押す・閉じるで閉じる。同じ操作はレコードの画面の下にもある(キーボードはそちらから)。
// 削除は確かめてから、今のバージョンを読み直して消す(一覧の行はバージョンを持たない。もう消されていたら消せた時と同じ = テーブル DL の DL2)
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import type { BackState } from '../../lib/back'
import { api, ApiError, errorText } from '../../lib/api'
import { closeDialog } from '../../lib/dialog'
import { refreshAfterWrite } from '../../lib/refresh'
import { Sheet } from '../app/Sheet'
import { Button } from '../ui/button'
import type { Row } from './RecordRow'

/** here = 編集・複製から保存して移ったレコードの画面の戻る(‹)の行き先(この一覧) */
export function RowMenu({ row, here, onClose }: { row: Row | null; here: BackState; onClose: () => void }) {
  const client = useQueryClient()
  const remove = useMutation({
    mutationFn: async (r: Row) => {
      try {
        const now = await api('GET /api/records/:recordId', { params: { recordId: r.id } })
        await api('DELETE /api/records/:recordId', { params: { recordId: r.id }, body: { baseVersion: now.version } })
      } catch (e) {
        if (!(e instanceof ApiError && e.body?.error === 'not_found')) throw e
      }
      client.removeQueries({ queryKey: ['GET /api/records/:recordId', r.id] })
      // 今の一覧が条件で探す一覧(保存条件・絞り込み・横断)や検索の結果でも、消した行が残らないように全部を待つ(表 LM の LM7)
      const { list, query, search } = refreshAfterWrite(client, r.moduleId, r.id)
      await Promise.all([list, query, search])
    },
    // 閉じる(行が無くなればシートが閉じる)
    onSuccess: onClose,
  })
  return (
    // 行が来たら開き、行が無くなったら(消した・一覧が替わった)閉じる
    <Sheet
      open={row !== null}
      aria-label={row?.title ?? 'レコード'}
      onClose={() => {
        remove.reset()
        onClose()
      }}
    >
      {row !== null && (
        <>
          <h2 className="m-0 truncate text-head font-bold">{row.title}</h2>
          {remove.isError && (
            <p className="error m-0 text-label" role="alert">
              {remove.error instanceof ApiError && remove.error.body?.error === 'version_conflict' ? 'ほかの人がちょうど直しました。もう一度お試しください。' : errorText(remove.error)}
            </p>
          )}
          <Button variant="tonal" asChild>
            <Link to={`/r/${row.id}/edit`} state={here}>編集</Link>
          </Button>
          <Button variant="tonal" asChild>
            <Link to={`/m/${row.moduleId}/new?copy=${row.id}`} state={here}>複製</Link>
          </Button>
          <button
            type="button"
            className="danger"
            data-variant="danger"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`「${row.title}」を削除しますか?`)) remove.mutate(row)
            }}
          >
            削除
          </button>
          <Button variant="text" onClick={closeDialog}>
            閉じる
          </Button>
        </>
      )}
    </Sheet>
  )
}
