// 行の長押しのメニュー(編集 / 複製 / 削除。見た目.md の「画面: 一覧とレコード」の表 LM)。下から出るモーダルの dialog。
// Esc・外を押す・閉じるで閉じる。同じ操作はレコードの画面の下にもある(キーボードはそちらから)。
// 削除は確かめてから、一覧で読んだ時のバージョンで消す(読んだ後にほかの人が直していれば断る = データモデル §2 の 12・テーブル DL の DL3。もう消されていたら消せた時と同じ = DL2)。
// 断られたら、レコードの画面の削除と同じく、今の内容を読み直してから断りを出す(LM8): シートの題を今の題にし、もう一度押すと読み直したバージョンで消す。
// 消している間はシートを閉じさせない(Sheet の busy)。消すを始めた行はシートが持つ(読み直しや絞った一覧で行が外れても、結果を出すまで閉じない)。断ったときに一覧とそのレコードの読みも読み直す
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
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
  // 消すを始めた行・断られた後に読み直した行(題とバージョン)。あれば一覧の行より先に出す
  const [held, setHeld] = useState<Row | null>(null)
  const shown = held ?? row
  const reload = async (moduleId: number, except?: number) => {
    const { list, query } = refreshAfterWrite(client, moduleId, except)
    await Promise.all([list, query])
  }
  const remove = useMutation({
    mutationFn: async (r: Row) => {
      setHeld(r)
      try {
        await api('DELETE /api/records/:recordId', { params: { recordId: r.id }, body: { baseVersion: r.version } })
      } catch (e) {
        if (isError(e, 'version_conflict')) {
          // 今の内容を読み直してから断りを出す(読み直す前に消されていたら、消せた時と同じ)
          const now = await api('GET /api/records/:recordId', { params: { recordId: r.id } }).catch((g: unknown) => {
            if (isError(g, 'not_found')) return null
            throw g
          })
          if (now !== null) {
            setHeld({ ...r, title: now.title, version: now.version })
            void reload(r.moduleId)
            throw e
          }
        } else if (!isError(e, 'not_found')) throw e
      }
      client.removeQueries({ queryKey: ['GET /api/records/:recordId', r.id] })
      await reload(r.moduleId, r.id)
    },
    // 閉じる(行が無くなればシートが閉じる)
    onSuccess: () => {
      setHeld(null)
      onClose()
    },
  })
  return (
    // 行が来たら開き、行が無くなったら(消した・一覧が替わった)閉じる。断られた後は読み直した行で開いたまま
    <Sheet
      open={shown !== null}
      busy={remove.isPending}
      aria-label={shown?.title ?? 'レコード'}
      onClose={() => {
        remove.reset()
        setHeld(null)
        onClose()
      }}
    >
      {shown !== null && (
        <>
          <h2 className="m-0 truncate text-head font-bold">{shown.title}</h2>
          {remove.isError && (
            <p className="error m-0 text-label" role="alert">
              {isError(remove.error, 'version_conflict') ? 'ほかの人がちょうど直しました。もう一度お試しください。' : errorText(remove.error)}
            </p>
          )}
          <Button variant="tonal" asChild>
            <Link to={`/r/${shown.id}/edit`}>編集</Link>
          </Button>
          <Button variant="tonal" asChild>
            <Link to={`/m/${shown.moduleId}/new?copy=${shown.id}`}>複製</Link>
          </Button>
          <button
            type="button"
            className="danger"
            data-variant="danger"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`「${shown.title}」を削除しますか?`)) remove.mutate(shown)
            }}
          >
            削除
          </button>
          <Button variant="text" disabled={remove.isPending} onClick={closeDialog}>
            閉じる
          </Button>
        </>
      )}
    </Sheet>
  )
}
