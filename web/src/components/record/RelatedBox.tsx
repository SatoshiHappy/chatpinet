// 関連の箱(見た目.md の表 RL): レコードの箱の下。タブ = つながったモジュール(マーク・名前・件数)。
// 指す・指される を分けず、つながったレコードを行(題と短い説明)で並べる。行を押すと のぞき見(表 PK)。つながりが無ければ出さない
import { ChevronRight } from 'lucide-react'
import type { RelatedTab } from '../../lib/record-view'
import { ModuleMark } from '../app/ModuleMark'
import { SwipeTabs } from './SwipeTabs'

export function RelatedBox({ tabs, onPeek }: { tabs: readonly RelatedTab[]; onPeek: (recordId: number) => void }) {
  if (tabs.length === 0) return null
  return (
    <section className="rec-box" aria-labelledby="related-title">
      <h2 id="related-title" className="boxh">
        関連
      </h2>
      <SwipeTabs
        label="関連のモジュール"
        look="modules"
        // モジュールの名前と件数を見せるので、タブが 1 つでも列を出す(表 RL の RL2)
        list
        items={tabs.map((t) => ({
          key: String(t.module.id),
          tab: (
            <>
              <ModuleMark module={t.module} size="row" />
              {t.label}
              <span className="count">{t.rows.length}</span>
            </>
          ),
          panel: (
            <ul aria-label={t.label} className="rel-list">
              {t.rows.map((r) => (
                <li key={r.recordId}>
                  <button type="button" data-variant="row" aria-haspopup="dialog" onClick={() => onPeek(r.recordId)}>
                    <span className="grid min-w-0 flex-1">
                      <span className="truncate text-body font-bold">{r.title}</span>
                      {r.summary !== '' && <span className="truncate text-note text-muted-foreground">{r.summary}</span>}
                    </span>
                    <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          ),
        }))}
      />
    </section>
  )
}
