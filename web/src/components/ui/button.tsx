// ボタンの 4 種(docs の 仕様/見た目.md の「ボタン」)。shadcn/ui の Button(radix-nova)を写し、種類を規則の 4 つだけにした。
// 画面から色・字・角・高さを上書きさせないため className と style を受けない(見た目.md の「部品」)
import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import type { ComponentProps } from 'react'

/** 押すと少し縮む(動きを減らす設定では縮まない) */
const PRESS = 'active:scale-97 motion-reduce:active:scale-100'

const buttonVariants = cva(
  // キーボードの焦点の輪・押せないときの薄さ
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap font-medium select-none transition motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        // 主・控えめはふんわりした影(Soft Cute): 押すと少し縮む(動きを減らす設定では縮まない)
        // 主: 緑の地・白い字 600・高さ 48 のピル・主ボタンの影。1 画面に 1 つ(新しく作る・直す・保存)
        primary: `h-12 rounded-full bg-primary px-6 text-label font-semibold text-primary-foreground shadow-puffy-primary ${PRESS}`,
        // 控えめ: 白の地・緑の字 600・高さ 44 のピル・部品の影(複製・行の中の操作)
        tonal: `h-11 rounded-full bg-background px-4 text-label font-semibold text-secondary-foreground shadow-puffy ${PRESS}`,
        // 字: 地なし・緑の字(取り消し・補足)。地が無いので影は付けない
        text: 'h-11 min-w-11 px-1 text-label font-semibold text-primary',
        // アイコン: 地なし・主の字・44 の丸(戻る・…)。名前は aria-label で付ける。地が無いので影は付けない
        icon: 'size-11 rounded-full text-muted-foreground',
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
  return <Comp data-slot="button" data-variant={variant} className={buttonVariants({ variant })} {...props} />
}

export { Button }
