// モジュールのマーク(データモデル §2 の 16・見た目.md のホームの「モジュールのアイコンと色」): 選んだ線のアイコンをモジュールの色の字で描く。
// アイコンを選んでいなければ丸に頭文字(色も選んでいなければ灰色。頭文字は CSS で描き、リンクの字に混ぜない)。マークは飾りなので読み上げない(名前は隣の字が持つ)
import { MODULE_ICON_COMPONENTS } from './module-icons'

type Look = { label: string; icon: string | null; color: string | null }

export function ModuleMark({ module, size }: { module: Look; size: 'tab' | 'head' }) {
  const Icon = module.icon === null ? undefined : MODULE_ICON_COMPONENTS[module.icon as keyof typeof MODULE_ICON_COMPONENTS]
  const box = size === 'tab' ? 'size-7 text-note' : 'size-full text-body'
  return (
    <span aria-hidden="true" data-module-color={module.color ?? 'unset'} className={`module-mark grid shrink-0 place-items-center ${box}`}>
      {Icon ? <Icon className="size-full" strokeWidth={1.6} /> : <span className="module-initial grid size-full place-items-center rounded-full font-bold" data-initial={[...module.label][0] ?? '?'} />}
    </span>
  )
}
