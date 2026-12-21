// のぞき見(見た目.md の表 PK): 関連の行・ブロックの関連の札を押すと、下からシート(モジュール・題・主な項目と「閉じる」「開く」)。
// 主な項目 = そのモジュールの行に出すフィールドの値(行の形があればその項目、無ければ一覧の列。表 RF の出し方)。閉じる・外を押す・Esc で閉じて、元の画面のまま
import { Link } from 'react-router'
import { useBackHere } from '../../lib/back'
import { closeDialog } from '../../lib/dialog'
import type { Module } from '../../lib/filter'
import { useRecord } from '../../lib/queries'
import { fieldCell } from '../../lib/record-view'
import { rowFields } from '../../lib/list-rows'
import { ModuleMark } from '../app/ModuleMark'
import { Sheet } from '../app/Sheet'
import { Loading } from '../Shell'
import { Button } from '../ui/button'
import { FieldCells } from './FieldCells'

export function Peek({ recordId, modules, onClose }: { recordId: number | null; modules: readonly Module[]; onClose: () => void }) {
  return (
    <Sheet open={recordId !== null} aria-labelledby="peek-title" onClose={onClose}>
      {recordId !== null && <PeekBody recordId={recordId} modules={modules} />}
    </Sheet>
  )
}

function PeekBody({ recordId, modules }: { recordId: number; modules: readonly Module[] }) {
  const record = useRecord(recordId)
  // 開いたレコードの画面の戻る(‹)で、のぞき見の元のレコードへ戻る
  const here = useBackHere()
  const r = record.isError ? undefined : record.data
  const mod = modules.find((m) => m.id === r?.moduleId)
  return (
    <>
      {r === undefined ? (
        <>
          <h2 id="peek-title" className="visually-hidden">
            のぞき見
          </h2>
          {record.isPending ? <Loading /> : <p className="error m-0">このレコードは開けません。</p>}
        </>
      ) : (
        <div className="grid gap-2" data-module-color={mod?.color ?? 'unset'}>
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
          {/* 行に出すフィールドは関連を含まない(札は出ない) */}
          {mod && <FieldCells cells={rowFields(mod).flatMap((f) => fieldCell(f, r, modules) ?? [])} />}
        </div>
      )}
      <div className="flex items-center">
        <Button variant="text" onClick={closeDialog}>
          閉じる
        </Button>
        <span className="flex-1" />
        {r !== undefined && (
          <Button variant="primary" asChild>
            <Link to={`/r/${r.id}`} state={here}>開く</Link>
          </Button>
        )}
      </div>
    </>
  )
}
