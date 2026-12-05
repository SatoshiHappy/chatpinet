// ホームの検索の面(見た目.md のホーム・崩しの 1 = 波): 端まで広げたミントの面(桃と青をにじませ、星がまたたく)に、今日の日付・一言・全体の検索。下の縁だけを波にする(1 画面に 1 つ)
import { useState, type ReactNode } from 'react'

const dateText = (d: Date) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'long' }).formatToParts(d).map((x) => [x.type, x.value]))
  return `${p.month}月${p.day}日 ${p.weekday}`
}

export function HomeHero({ children }: { children: ReactNode }) {
  // 開いた日の日付(開いたまま日をまたいでも直さない)
  const [today] = useState(() => dateText(new Date()))
  return (
    <div className="wave grid gap-3">
      <p className="m-0 text-label text-muted-foreground">
        {today}
        <b className="grid text-head text-foreground">何を探しますか</b>
      </p>
      {children}
    </div>
  )
}
