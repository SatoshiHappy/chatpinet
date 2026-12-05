// 下から出るシート(モーダルの dialog。行のメニュー・のぞき見)。open の間だけ開き、閉じる・外を押す・Esc・中のリンクで閉じる(lib/dialog.ts)。
// 中身は開いている間だけ描く。中の「閉じる」は lib/dialog.ts の closeDialog(閉じると onClose)。
// busy の間(消している途中など)は閉じない: Esc の cancel を止め、外を押しても閉じず、それでも閉じられたら(Esc を続けて押すとブラウザが閉じることがある)開き直す
import { useEffect, useRef, type ReactNode } from 'react'
import { lightDismiss } from '../../lib/dialog'

type Name = { 'aria-label': string } | { 'aria-labelledby': string }

export function Sheet({ open, busy = false, onClose, children, ...name }: { open: boolean; busy?: boolean; onClose: () => void; children: ReactNode } & Name) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog === null) return
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      className="sheet"
      {...name}
      aria-busy={busy || undefined}
      onCancel={(e) => {
        if (busy) e.preventDefault()
      }}
      onClose={(e) => {
        if (busy && open) e.currentTarget.showModal()
        else onClose()
      }}
      onClick={busy ? undefined : lightDismiss}
    >
      {open && (
        // busy の間は中を押せない(中のリンクで移ると、閉じないシートが次の画面に残るため)
        <div className="grid gap-2 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]" inert={busy}>
          <span aria-hidden="true" className="mx-auto mb-1 h-1.25 w-10 rounded-full bg-border" />
          {children}
        </div>
      )}
    </dialog>
  )
}
