// 行の長押しのメニュー(編集 / 複製 / 削除。見た目.md の「画面: 一覧とレコード」)。下から出るモーダルの dialog。
// Esc・外を押す・閉じるで閉じる。同じ操作はレコードの画面の下にもある(キーボードはそちらから)。
// 削除は確かめてから、一覧で読んだ時のバージョンで消す(読んだ後にほかの人が直していれば断る = データモデル §2 の 12・テーブル DL の DL3。もう消されていたら消せた時と同じ = DL2)。
// 断られたら、一覧を読み直さずに断りを出す(絞った一覧では、直された行が読み直しで外れてシートごと消え、断りが見えなくなるため)。
// 断りを見た後にもう一度押すと、今のバージョンを読み直して消す。閉じるときに今の一覧を読み直す。消せた後は今の一覧(モジュールの一覧か、条件で探す一覧 = 保存条件・絞り込み・横断)を読み直し終えてから閉じる
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { Link } from 'react-router'
import { api, ApiError, errorText } from '../../lib/api'
import { closeDialog } from '../../lib/dialog'
import { refreshAfterWrite } from '../../lib/refresh'
import { Sheet } from '../app/Sheet'
import { Button } from '../ui/button'
import type { Row } from './RecordRow'

const isConflict = (e: unknown) => e instanceof ApiError && e.body?.error === 'version_conflict'

export function RowMenu({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const client = useQueryClient()
  // 断られた行(断りを見た後の 2 回目は今のバージョンを読み直して消す。閉じたら一覧を読み直す)
  const conflicted = useRef<Row | null>(null)
  const reload = async (r: Row) => {
    const { list, query } = refreshAfterWrite(client, r.moduleId, r.id)
    await Promise.all([list, query])
  }
  const remove = useMutation({
    mutationFn: async (r: Row) => {
      try {
        const baseVersion = conflicted.current?.id === r.id ? (await api('GET /api/records/:recordId', { params: { recordId: r.id } })).version : r.version
        await api('DELETE /api/records/:recordId', { params: { recordId: r.id }, body: { baseVersion } })
      } catch (e) {
        if (isConflict(e)) conflicted.current = r
        if (!(e instanceof ApiError && e.body?.error === 'not_found')) throw e
      }
      conflicted.current = null
      client.removeQueries({ queryKey: ['GET /api/records/:recordId', r.id] })
      await reload(r)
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
        // 断られたまま閉じたら、ほかの人の直しを一覧に出す
        if (conflicted.current !== null) void reload(conflicted.current)
        conflicted.current = null
        onClose()
      }}
    >
      {row !== null && (
        <>
          <h2 className="m-0 truncate text-head font-bold">{row.title}</h2>
          {remove.isError && (
            <p className="error m-0 text-label" role="alert">
              {isConflict(remove.error) ? 'ほかの人がちょうど直しました。もう一度お試しください。' : errorText(remove.error)}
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
