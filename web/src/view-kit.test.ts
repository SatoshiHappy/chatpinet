// ビューの部品の CSS(shared/contracts/view-kit.ts・基盤 §13): 色の値を持たず、親が渡すトークンだけを読む(画面の CSS の値のコピーを持たない)。
// 親は画面の CSS から値を読んで渡すので、渡す名前が画面の CSS に無いと、ビューの部品が色を失う(黙って透ける)
import { describe, expect, it } from 'vitest'
import { VIEW_KIT_CSS, VIEW_TOKEN_NAMES } from '../shared/contracts/view-kit'
import css from './styles.css?raw'

describe('ビューの部品の CSS', () => {
  it('色の値を直に書かない(トークンの変数だけを使う)', () => {
    expect(VIEW_KIT_CSS).not.toMatch(/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|(?<![-\w])(?:white|black)(?![-\w])/i)
  })
  it('読む変数は、親が渡すトークンか部品の中の色の組(--c・--c-bg)だけ', () => {
    const used = new Set([...VIEW_KIT_CSS.matchAll(/var\(--([a-z0-9-]+)/g)].map((m) => m[1]))
    const known = new Set<string>([...VIEW_TOKEN_NAMES, 'c', 'c-bg'])
    expect([...used].filter((n) => !known.has(n!))).toEqual([])
  })
  it('親が渡すトークンは、どれも画面の CSS の :root にある', () => {
    const root = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')))
    expect(VIEW_TOKEN_NAMES.filter((n) => !new RegExp(`--${n}:`).test(root))).toEqual([])
  })
})
