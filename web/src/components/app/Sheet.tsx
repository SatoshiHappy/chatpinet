// 下から出るシート(モーダルの dialog。行のメニュー・のぞき見)。open の間だけ開き、閉じる・外を押す・Esc・中のリンクで閉じる(lib/dialog.ts)。
// 中身は開いている間だけ描く。中の「閉じる」は lib/dialog.ts の closeDialog(閉じると onClose)
import { useEffect, useRef, type ReactNode } from 'react'
import { lightDismiss } from '../../lib/dialog'

type Name = { 'aria-label': string } | { 'aria-labelledby': string }

export function Sheet({ open, onClose, children, ...name }: { open: boolean; onClose: () => void; children: ReactNode } & Name) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog === null) return
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  }, [open])
  return (
    <dialog ref={ref} className="sheet" {...name} onClose={onClose} onClick={lightDismiss}>
      {open && (
        <div className="grid gap-2 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <span aria-hidden="true" className="mx-auto mb-1 h-1.25 w-10 rounded-full bg-border" />
          {children}
        </div>
      )}
    </dialog>
  )
}
