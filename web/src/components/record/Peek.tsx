// のぞき見(見た目.md の表 PK): 関連の行・ブロックの関連の札を押すと、下からシート(モジュール・題・主な項目と「閉じる」「開く」)。
// 主な項目 = そのモジュールの一覧の列の値(表 RF の出し方)。閉じる・外を押す・Esc で閉じて、元の画面のまま
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { lightDismiss } from '../../lib/dialog'
import type { Module } from '../../lib/filter'
import { useRecord } from '../../lib/queries'
import { fieldCell } from '../../lib/record-view'
import { listColumns } from '../../lib/vals'
import { ModuleMark } from '../app/ModuleMark'
import { Loading } from '../Shell'
import { Button } from '../ui/button'
import { FieldCells } from './FieldCells'

export function Peek({ recordId, modules, onClose }: { recordId: number | null; modules: readonly Module[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog === null) return
    if (recordId !== null && !dialog.open) dialog.showModal()
    else if (recordId === null && dialog.open) dialog.close()
  }, [recordId])
  return (
    <dialog ref={ref} className="peek" aria-labelledby="peek-title" onClose={onClose} onClick={lightDismiss}>
      {recordId !== null && <PeekBody recordId={recordId} modules={modules} close={() => ref.current?.close()} />}
    </dialog>
  )
}

function PeekBody({ recordId, modules, close }: { recordId: number; modules: readonly Module[]; close: () => void }) {
  const record = useRecord(recordId)
  const r = record.data
  const mod = modules.find((m) => m.id === r?.moduleId)
  const cells = r === undefined || mod === undefined ? [] : listColumns(mod.fields).flatMap((f) => fieldCell(f, r, modules) ?? [])
  return (
    <div className="grid gap-2 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]" data-module-color={mod?.color ?? 'unset'}>
      <span aria-hidden="true" className="mx-auto mb-1 h-1.25 w-10 rounded-full bg-border" />
      {record.isPending ? (
        <>
          <h2 id="peek-title" className="visually-hidden">
            のぞき見
          </h2>
          <Loading />
        </>
      ) : record.isError || r === undefined ? (
        <>
          <h2 id="peek-title" className="visually-hidden">
            のぞき見
          </h2>
          <p className="error m-0">このレコードは開けません。</p>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2.5">
            {mod && (
              <span className="size-9 shrink-0">
                <ModuleMark module={mod} size="head" />
              </span>
            )}
            <div className="min-w-0">
              <small className="grid text-note text-muted-foreground">{mod?.label}</small>
              <h2 id="peek-title" className="m-0 truncate text-head font-bold">
                {r.title}
              </h2>
            </div>
          </div>
          {cells.length > 0 && <FieldCells cells={cells} onPeek={() => {}} />}
        </>
      )}
      <div className="flex items-center">
        <Button variant="text" onClick={close}>
          閉じる
        </Button>
        <span className="flex-1" />
        {r !== undefined && !record.isError && (
          <Button variant="primary" asChild>
            <Link to={`/r/${r.id}`}>開く</Link>
          </Button>
        )}
      </div>
    </div>
  )
}
