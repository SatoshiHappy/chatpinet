// 行の長押しのメニュー(編集 / 複製 / 削除。見た目.md の「画面: 一覧とレコード」の表 LM)。下から出るモーダルの dialog。
// Esc・外を押す・閉じるで閉じる。同じ操作はレコードの画面の下にもある(キーボードはそちらから)。
// シートは一覧の行から開く(行が一覧から無くなれば閉じる = 消せた・絞った一覧から外れた・一覧が替わった)。消した結果でシートを開いたままにしない。
// 削除は確かめてから、一覧で読んだ時のバージョンで消す(読んだ後にほかの人が直していれば断る = データモデル §2 の 12・テーブル DL の DL3。もう消されていたら消せた時と同じ = DL2)。
// 断られたら、一覧とそのレコードの読みを読み直してから、確かめと同じ形(window.alert)で知らせる(LM8。シートが閉じても知らせが残る。もう一度押すと読み直した行のバージョンで消す)
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { api, ApiError, errorText } from '../../lib/api'
import { closeDialog } from '../../lib/dialog'
import { refreshAfterWrite } from '../../lib/refresh'
import { Sheet } from '../app/Sheet'
import { Button } from '../ui/button'
import type { Row } from './RecordRow'

const isError = (e: unknown, code: string) => e instanceof ApiError && e.body?.error === code

export function RowMenu({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const client = useQueryClient()
  const reload = async (moduleId: number, except?: number) => {
    const { list, query } = refreshAfterWrite(client, moduleId, except)
    await Promise.all([list, query])
  }
  const remove = useMutation({
    mutationFn: async (r: Row) => {
      try {
        await api('DELETE /api/records/:recordId', { params: { recordId: r.id }, body: { baseVersion: r.version } })
      } catch (e) {
        if (isError(e, 'version_conflict')) {
          await reload(r.moduleId)
          window.alert('ほかの人がちょうど直しました。一覧を読み直したので、確かめてからもう一度お試しください。')
          return
        }
        if (!isError(e, 'not_found')) throw e
      }
      // 消せた(もう消されていたも同じ)。読み直した一覧から行が無くなり、シートが閉じる
      client.removeQueries({ queryKey: ['GET /api/records/:recordId', r.id] })
      await reload(r.moduleId, r.id)
    },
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
              {errorText(remove.error)}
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
