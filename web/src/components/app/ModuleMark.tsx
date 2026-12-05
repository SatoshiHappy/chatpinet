// モジュールのマーク(データモデル §2 の 16・見た目.md のホームの「モジュールのアイコンと色」): 選んだ線のアイコンをモジュールの色の字で描く。
// 札(tile)のときはモジュールの淡い色の角の丸い四角に載せる(見出し・設定の行はいつも、画面下部のメニューは今のモジュールだけ)。
// アイコンを選んでいなければ丸に頭文字(色も選んでいなければ灰色。頭文字は CSS で描き、リンクの字に混ぜない)。マークは飾りなので読み上げない(名前は隣の字が持つ)
import { MODULE_ICON_COMPONENTS } from './module-icons'

type Look = { label: string; icon: string | null; color: string | null }

/** 大きさごとの入れ物とアイコン */
const SIZES = {
  tab: { box: 'h-7.5 w-8.5 rounded-control text-note', icon: 'size-5' },
  row: { box: 'size-7 rounded-tile text-note', icon: 'size-[66%]' },
  head: { box: 'size-full rounded-tile text-body', icon: 'size-[62%]' },
}

export function ModuleMark({ module, size, tile = size !== 'tab' }: { module: Look; size: keyof typeof SIZES; tile?: boolean }) {
  const Icon = module.icon === null ? undefined : MODULE_ICON_COMPONENTS[module.icon as keyof typeof MODULE_ICON_COMPONENTS]
  return (
    <span aria-hidden="true" data-module-color={module.color ?? 'unset'} className={`module-mark grid shrink-0 place-items-center ${SIZES[size].box} ${tile ? 'bg-(--mc-bg)' : ''}`}>
      {Icon ? <Icon className={SIZES[size].icon} strokeWidth={1.8} /> : <span className="module-initial grid aspect-square h-full place-items-center rounded-full font-bold" data-initial={[...module.label][0] ?? '?'} />}
    </span>
  )
}
