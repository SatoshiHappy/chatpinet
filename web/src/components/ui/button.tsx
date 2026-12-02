// ボタンの 4 種(docs の 仕様/見た目.md の「ボタン」)。shadcn/ui の Button(radix-nova)を写し、種類を規則の 4 つだけにした。
// 画面から色・字・角・高さを上書きさせないため className と style を受けない(見た目.md の「部品」)
import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import type { ComponentProps } from 'react'
import { cn } from './cn'

const buttonVariants = cva(
  // キーボードの焦点の輪・押せないときの薄さ
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-medium select-none transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        // 主・控えめはぷっくり: 押すと影の分だけ沈んで影が消える(動きを減らす設定では沈まず、影だけ消える)
        // 主: 緑の地・白い字・高さ 56・濃い緑の下の影。1 画面に 1 つ(新しく作る・直す・保存)
        primary: 'h-14 rounded-control bg-primary px-6 text-body text-primary-foreground shadow-puffy-primary active:translate-y-1 active:shadow-none motion-reduce:active:translate-y-0',
        // 控えめ: 薄緑の地・緑の字・高さ 44・縁と下の影(複製・行の中の操作)
        tonal: 'h-11 rounded-control border-2 border-border bg-secondary px-4 text-label text-secondary-foreground shadow-puffy active:translate-y-1 active:shadow-none motion-reduce:active:translate-y-0',
        // 字: 地なし・緑の字(取り消し・補足)。地が無いのでぷっくりは付けない
        text: 'h-11 px-1 text-label text-primary',
        // アイコン: 地なし・主の字・44 の丸(戻る・…)。名前は aria-label で付ける。地が無いのでぷっくりは付けない
        icon: 'size-11 rounded-full text-foreground',
      },
    },
  },
)

type Props = Omit<ComponentProps<'button'>, 'className' | 'style'> &
  Required<VariantProps<typeof buttonVariants>> & {
    /** 子の要素(リンクなど)をボタンの見た目で描く */
    asChild?: boolean
  }

function Button({ variant, asChild = false, ...props }: Props) {
  const Comp = asChild ? Slot.Root : 'button'
  return <Comp data-slot="button" data-variant={variant} className={cn(buttonVariants({ variant }))} {...props} />
}

export { Button }
