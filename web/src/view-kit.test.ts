// AI のビューの部品の CSS(shared/view-kit.css・基盤 §13): 読む変数はトークン(shared/theme.css)にあるものだけ。色・字・角の段は scripts/check-look.mjs が見る
import { describe, expect, it } from 'vitest'
import { VIEW_KIT_COLORS } from '../shared/contracts/view-kit'
import theme from '../shared/theme.css?raw'
import kit from '../shared/view-kit.css?raw'

describe('ビューの部品の CSS', () => {
  it('読む変数は、トークンか部品の中の色の組(--c・--c-bg)だけ(無い変数は黙って効かない)', () => {
    const defined = new Set([...theme.matchAll(/(--[a-z0-9-]+):/g)].map((m) => m[1]))
    const used = new Set([...kit.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]))
    expect([...used].filter((n) => !defined.has(n) && n !== '--c' && n !== '--c-bg')).toEqual([])
  })
  it('案内に出す色(VIEW_KIT_COLORS)は、どれも data-color の規則がある', () => {
    const rules = [...kit.matchAll(/\[data-color='([a-z]+)'\]/g)].map((m) => m[1])
    expect(rules).toEqual([...VIEW_KIT_COLORS])
  })
})
