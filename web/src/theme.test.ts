// カラーのテーマ(要求 R7)のコントラスト: styles.css のトークンの値が WCAG 2.2 の AA を割らないか(字 = 4.5:1・入力欄の枠 = 非テキストの 3:1)。
// 目で見て選んだ値は基準を割りやすい(元の配色の入力欄の枠は地に対して 2.98:1 だった。薄緑の上の補助の字は 4.52:1 で余裕が無い)ので、値を変えたときに止める
import { describe, expect, it } from 'vitest'
import { MODULE_COLORS } from '../shared/module-looks'
import css from './styles.css?raw'

// 画面はライト固定(見た目.md の「配色」)なので、トークンの値は 1 つ
const tokens = new Map([...css.matchAll(/--([a-z-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]] as const))

// WCAG 2.2 の相対輝度とコントラスト比
const channel = (hex: string, i: number) => {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
const luminance = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5)
const contrast = (a: string, b: string) => {
  const [la, lb] = [luminance(a), luminance(b)]
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

// [前景, 地, 下限]。前景が字なら 4.5、入力欄の枠なら 3
const pairs: [string, string, number][] = [
  ['fg', 'bg', 4.5],
  ['fg', 'surface', 4.5],
  ['muted', 'bg', 4.5],
  ['muted', 'surface', 4.5],
  ['accent', 'bg', 4.5],
  ['accent', 'surface', 4.5],
  ['accent-fg', 'accent', 4.5],
  ['danger', 'bg', 4.5],
  ['danger', 'surface', 4.5],
  ['surface', 'danger', 4.5],
  ['fg', 'soft', 4.5],
  ['muted', 'soft', 4.5],
  ['accent', 'soft', 4.5],
  ['fg', 'page', 4.5],
  ['muted', 'page', 4.5],
  ['accent', 'page', 4.5],
  ['accent', 'chip', 4.5],
  ['danger', 'danger-soft', 4.5],
  ['line-strong', 'bg', 3],
  ['line-strong', 'surface', 3],
  ['line-strong', 'page', 3],
]

// モジュールの色(選んでいない = unset も): 濃い字を淡い地(札)と白(札の無い画面下部のメニュー)の上に描く
const moduleColor = (name: string) => new RegExp(`--mc-${name}-bg: (#[0-9a-f]{6}); --mc-${name}-fg: (#[0-9a-f]{6});`).exec(css)

describe('テーマのコントラスト', () => {
  it.each(pairs)('%s / %s が %s:1 以上', (fg, bg, min) => {
    const f = tokens.get(fg)
    const b = tokens.get(bg)
    expect(f, `--${fg}`).toBeDefined()
    expect(b, `--${bg}`).toBeDefined()
    expect(contrast(f!, b!)).toBeGreaterThanOrEqual(min)
  })
  it.each([...MODULE_COLORS, 'unset'])('モジュールの色 %s の字が地と白に 4.5:1 以上', (name) => {
    const m = moduleColor(name)
    expect(m, `--mc-${name}-bg・--mc-${name}-fg`).not.toBeNull()
    // 画面が読むのはセレクターの --mc-bg・--mc-fg なので、そのモジュールの色のトークンの組を(字と地を取り違えずに)指していることも確かめる
    expect(css, `[data-module-color='${name}']`).toContain(`[data-module-color='${name}'] { --mc-bg: var(--mc-${name}-bg); --mc-fg: var(--mc-${name}-fg); }`)
    expect(contrast(m![2]!, m![1]!)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(m![2]!, tokens.get('bg')!)).toBeGreaterThanOrEqual(4.5)
  })
})
