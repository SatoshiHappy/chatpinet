// ロゴと「ChatPinet」(見た目.md のホーム): ホームの上のバーの題(押すとホーム)と、メニューの頭(押せない)が同じ形を使う
import { Link } from 'react-router'
import { Logo } from './Logo'

/** ホームの上のバーの題。押すとホーム */
export function Brand({ title }: { title: string }) {
  return (
    <Link to="/" className="text-foreground no-underline">
      <BrandMark title={title} />
    </Link>
  )
}

/** ロゴと題(リンクにしない所 = メニューの頭) */
export function BrandMark({ title }: { title: string }) {
  return (
    <span className="brand inline-flex items-center gap-1.5 text-body">
      <Logo className="size-6" />
      {title}
    </span>
  )
}
