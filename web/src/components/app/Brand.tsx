// ホームの上のバーの題(見た目.md のホーム: ロゴと「ChatPinet」。押すとホーム)
import { Link } from 'react-router'
import { Logo } from './Logo'

export function Brand({ title }: { title: string }) {
  return (
    <Link to="/" className="brand inline-flex items-center gap-1.5 text-body text-foreground no-underline">
      <Logo className="size-6" />
      {title}
    </Link>
  )
}
