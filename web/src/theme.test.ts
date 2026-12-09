// カラーのテーマ(要求 R7)のコントラスト: shared/theme.css のトークンの値が WCAG 2.2 の AA を割らないか(字 = 4.5:1)。
// 目で見て選んだ値は基準を割りやすい(薄緑の上の補助の字は 4.52:1 で余裕が無い)ので、値を変えたときに止める。
// 入力欄は縁の無い iOS の形で、地との差は 3:1 より小さい(利用者が代償を受けて選んだ = 見た目.md の「テーマ: Soft Cute」)ので、非テキストの 3:1 は見ない
import { describe, expect, it } from 'vitest'
import { MODULE_COLORS } from '../shared/module-looks'
import css from '../shared/theme.css?raw'
import styles from './styles.css?raw'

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

// [前景, 地, 下限]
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
  ['fg', 'chip', 4.5],
  ['muted', 'chip', 4.5],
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
    expect(styles, `[data-module-color='${name}']`).toContain(`[data-module-color='${name}'] { --mc-bg: var(--mc-${name}-bg); --mc-fg: var(--mc-${name}-fg); }`)
    expect(contrast(m![2]!, m![1]!)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(m![2]!, tokens.get('bg')!)).toBeGreaterThanOrEqual(4.5)
  })
  it('選択肢の色 gray は unset と同じ組を指す', () => {
    expect(styles).toContain(`[data-module-color='gray'] { --mc-bg: var(--mc-unset-bg); --mc-fg: var(--mc-unset-fg); }`)
  })
})
