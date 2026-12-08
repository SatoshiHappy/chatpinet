// ビューの部品の CSS(shared/contracts/view-kit.ts・基盤 §13): 色の値を持たず、親が渡すトークンだけを読む(画面の CSS の値のコピーを持たない)。
// 親は画面の CSS から値を読んで渡すので、渡す名前が画面の CSS に無いと、ビューの部品が色を失う(黙って透ける)
import { describe, expect, it } from 'vitest'
import { FRAME_PRELUDE } from '../shared/contracts/bridge'
import { CP_READY, VIEW_KIT_CSS, VIEW_TOKEN_NAMES } from '../shared/contracts/view-kit'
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
  it('字の大きさは段のトークンだけ・角はトークンかピルか円か ✓✕? の 9 だけ(見た目.md の「テーマ: Soft Cute」)', () => {
    const sizes = [...VIEW_KIT_CSS.matchAll(/font-size:([^;}]+)/g)].map((m) => m[1]!)
    expect(sizes.filter((v) => !/^var\(--size-(title|head|body|label|note)\)$/.test(v))).toEqual([])
    // font の一括の書き方は大きさを抜けるので、inherit のほかは書かない
    expect([...VIEW_KIT_CSS.matchAll(/(?<![-\w])font:([^;}]+)/g)].map((m) => m[1])).toEqual(['inherit'])
    const radii = [...VIEW_KIT_CSS.matchAll(/([^{}]+)\{[^}]*?border-radius:([^;}]+)/g)].map((m) => [m[1]!.trim(), m[2]!] as const)
    expect(radii.filter(([sel, v]) => !/^(var\(--(surface-radius|radius)\)|999px|50%)$/.test(v) && !(v === '9px' && sel === '.cp-tri em'))).toEqual([])
  })
  it('前置きが付ける属性が付くまで画面を隠す(名前が食い違うと、どのビューも隠れたままになる)', () => {
    expect(VIEW_KIT_CSS).toContain(`html:not([${CP_READY}])>body{visibility:hidden}`)
    expect(FRAME_PRELUDE).toContain(`setAttribute('${CP_READY}', '')`)
  })
  it('親が渡すトークンは、どれも画面の CSS の :root にある', () => {
    const root = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')))
    expect(VIEW_TOKEN_NAMES.filter((n) => !new RegExp(`--${n}:`).test(root))).toEqual([])
  })
})

/** 前置きの script を、枠の window の代わりの入れ物で走らせる(DOM を使わない)。listeners = 足された message の受け手 */
function runPrelude() {
  const code = FRAME_PRELUDE.replace(/^<script>/, '').replace(/<\/script>$/, '')
  const listeners = new Set<(e: { data: unknown; source: unknown }) => void>()
  const props = new Map<string, string>()
  const attrs = new Set<string>()
  const parent = {}
  const win = {}
  const env = {
    window: win,
    parent,
    HTMLIFrameElement: function HTMLIFrameElement() {},
    addEventListener: (type: string, f: (e: { data: unknown; source: unknown }) => void) => type === 'message' && listeners.add(f),
    removeEventListener: (type: string, f: (e: { data: unknown; source: unknown }) => void) => type === 'message' && listeners.delete(f),
    document: { documentElement: { style: { setProperty: (k: string, v: string) => props.set(k, v) }, setAttribute: (k: string) => attrs.add(k) } },
  }
  new Function(...Object.keys(env), code)(...Object.values(env))
  const post = (data: unknown, source: unknown = parent) => {
    for (const f of [...listeners]) f({ data, source })
  }
  return { listeners, props, attrs, post, parent }
}

describe('枠の前置きのトークンの受け取り', () => {
  const message = (tokens: unknown) => ({ type: 'chatpinet-bridge', bridgeVersion: 1, tokens })
  it('親の最初のメッセージのトークンを、知っている名前だけ :root の変数にし、画面を出す', () => {
    const f = runPrelude()
    f.post(message({ accent: '#36745a', 'mc-blue-bg': '#e1ecfa', unknown: 'x', fg: 1 }))
    expect([...f.props]).toEqual([
      ['--accent', '#36745a'],
      ['--mc-blue-bg', '#e1ecfa'],
    ])
    expect(f.attrs).toEqual(new Set([CP_READY]))
    // 1 回で受け手を外す(後のメッセージで変数を書き替えない)
    expect(f.listeners.size).toBe(0)
  })
  it('親でない送り手・種類の違うメッセージは読まない', () => {
    const f = runPrelude()
    f.post(message({ accent: 'red' }), {})
    f.post({ type: 'other', tokens: { accent: 'red' } })
    f.post(null)
    expect(f.props.size).toBe(0)
    expect(f.attrs.size).toBe(0)
    expect(f.listeners.size).toBe(1)
  })
  it('トークンの無い・形の違うメッセージでも画面は出す(変数は書かない)', () => {
    for (const tokens of [undefined, null, 'x']) {
      const f = runPrelude()
      f.post(message(tokens))
      expect(f.props.size).toBe(0)
      expect(f.attrs).toEqual(new Set([CP_READY]))
      expect(f.listeners.size).toBe(0)
    }
  })
})
