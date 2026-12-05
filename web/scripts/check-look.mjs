// 見た目のずれの検査(docs/仕様/見た目.md の「ずれの検知」と「操作の決まり」の「検査」の列。kakeibo の scripts/check-look.mjs と同じ形):
// 承認したモックが正で、ずれた画面は不正。機械で止められるものを npm test の始めに落とす。
// 1. 色の直書き: src/styles.css の始めの :root(トークンの置き場)の外と、画面の部品(src/**/*.tsx)に #…・rgb(・hsl( を書かない(トークンの名前だけを使う)
// 2. 字の大きさは段のトークン(--size-*)だけ(入力欄の 16 = max(1rem, 1em) は別)。画面の部品に Tailwind の字の大きさの直書き(text-[13px] など)を書かない
// 3. 角はトークン(--surface-radius・--control-radius・--radius)と丸(999px)・0 だけ
// 4. 波(var(--wave))を当てる規則は 1 つだけ(1 画面に 1 つ)
// 5. 操作の決まり: 画面の字に決まりの外の言葉(印・下のタブ・フッター)を使わない・「追加」のボタンは AddButton だけ
// 押す所の 44px・ボタンの種類・横のはみ出しは E2E(e2e/look.spec.ts の「ずれの検知」)。
// 走らせ方: `node scripts/check-look.mjs`(npm test の始めで走る)。最初に見本(落ちる例・通る例)で検査が効くことを確かめる
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const COLOR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/
/** 字の大きさで書いてよい値(段のトークンと、入力欄の 16 = iPhone が拡大しない大きさ) */
const FONT_SIZE = /^(var\(--size-(title|head|body|label|note)\)|max\(1rem, 1em\)|inherit)$/
/** 角で書いてよい値(トークン・丸・0 を空白で並べたもの) */
const RADIUS_PART = /^(0|999px|var\(--(surface-radius|control-radius|radius)\))$/

/** 注釈を空白にした CSS(行の位置は変えない) */
const cssWithoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))

/** CSS の中の色の直書き(始めの :root の塊を除く)。見つけた行を返す */
export function colorLiterals(css) {
  const plain = cssWithoutComments(css)
  const start = plain.indexOf(':root {')
  let end = start
  if (start >= 0) {
    let depth = 0
    for (let i = plain.indexOf('{', start); i < plain.length; i++) {
      if (plain[i] === '{') depth++
      else if (plain[i] === '}' && --depth === 0) {
        end = i
        break
      }
    }
  }
  const outside = start >= 0 ? plain.slice(0, start) + ' '.repeat(end - start + 1) + plain.slice(end + 1) : plain
  return outside.split('\n').filter((l) => COLOR.test(l))
}

/** 字の大きさ・角の段の外 */
export function offScale(css) {
  const plain = cssWithoutComments(css)
  const out = []
  for (const m of plain.matchAll(/font-size:\s*([^;}]+)/g)) if (!FONT_SIZE.test(m[1].trim())) out.push(`font-size: ${m[1].trim()}`)
  for (const m of plain.matchAll(/border-radius:\s*([^;}]+)/g))
    if (
      !m[1]
        .trim()
        .split(/\s+/)
        .every((p) => RADIUS_PART.test(p))
    )
      out.push(`border-radius: ${m[1].trim()}`)
  return out
}

/** 波を当てる規則の数 */
export const waveRules = (css) =>
  cssWithoutComments(css)
    .split('}')
    .filter((r) => r.includes('var(--wave)')).length

/** 注釈(行の注釈・塊の注釈・JSX の注釈)を消した tsx(画面に出る字と書き方だけを見る) */
export const withoutComments = (src) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[\s;,)}\]])\/\/.*$/gm, '$1')
/** 決まりの外の言葉(「印」は「マーク」。「矢印」は別の言葉・画面の下の並びは「画面下部のメニュー」= 2026-12-05 利用者) */
const OFF_WORDS = /(?<!矢)印|下のタブ|フッター/
export const offWords = (src) =>
  withoutComments(src)
    .split('\n')
    .filter((l) => OFF_WORDS.test(l))
/** 画面の部品の色・字の大きさの直書き(Tailwind の [..] の値を含む) */
export const tsxLiterals = (src) =>
  withoutComments(src)
    .split('\n')
    .filter((l) => COLOR.test(l) || /\btext-\[\d/.test(l))
/** AddButton の外の「追加」の字(一覧に足すボタンは AddButton だけ = 操作の決まり) */
export const addOutside = (src) =>
  withoutComments(src)
    .replace(/function AddButton\b[\s\S]*?\n\}\n/, '')
    .split('\n')
    .filter((l) => /(^|>)\s*[＋+]?\s*追加\s*(<|$)/.test(l))

function selfTest() {
  const samples = [
    colorLiterals(':root { --a: #fff; }\n.x { color: #202522; }').length === 1,
    colorLiterals(':root { --a: #fff; }\n.x { background: rgb(0 0 0 / .3); }').length === 1,
    colorLiterals(':root { --a: #fff; }\n/* #fff は注釈 */\n.x { color: var(--a); }').length === 0,
    colorLiterals(':root { --a: #fff; }\n@media (x) { :root { --b: #000; } }').length === 1,
    offScale('.x { font-size: 13px; }').length === 1,
    offScale('.x { font-size: 1.125rem; }').length === 1,
    offScale('.x { font-size: var(--size-body); } input { font-size: max(1rem, 1em); }').length === 0,
    offScale('.x { border-radius: 12px; }').length === 1,
    offScale('.x { border-radius: var(--surface-radius) var(--surface-radius) 0 0; } .y { border-radius: 999px; }').length === 0,
    waveRules('.a { mask: var(--wave); } .b { mask: var(--wave); }') === 2,
    waveRules('/* var(--wave) */ .a { mask: var(--wave); }') === 1,
    offWords('<span>印</span>').length === 1,
    offWords('<p>下のタブ</p>').length === 1,
    offWords('<p>上下の矢印のキー</p>').length === 0,
    offWords('// 印 は注釈\n<span>マーク</span>').length === 0,
    offWords('{/* フッター */}\n<span>画面下部のメニュー</span>').length === 0,
    tsxLiterals('<p className="text-[13px]">a</p>').length === 1,
    tsxLiterals('<p style={{ color: "#fff" }}>a</p>').length === 1,
    tsxLiterals('<p className="text-label">a</p>').length === 0,
    addOutside('function AddButton() {\n  return <a>\n    追加\n  </a>\n}\n').length === 0,
    addOutside('<button>\n  追加\n</button>').length === 1,
    addOutside('<button>＋ 追加</button>').length === 1,
    addOutside('/** 追加のボタン */\nconst add = 1').length === 0,
  ]
  const i = samples.indexOf(false)
  if (i >= 0) throw new Error(`見た目の検査の見本 ${i + 1} が期待どおりでない(検査が効いていない)`)
  return samples.length
}

function tsxFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return tsxFiles(p)
    return e.name.endsWith('.tsx') && !e.name.includes('.test.') ? [p] : []
  })
}

// 入口として走ったときだけ検査する(パスに空白・日本語があっても比べられるよう、両方を URL の形にそろえる)
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const samples = selfTest()
  const css = readFileSync(join(root, 'src/styles.css'), 'utf8')
  const problems = [
    ...colorLiterals(css).map((l) => `src/styles.css の色の直書き(:root のトークンに置く): ${l.trim()}`),
    ...offScale(css).map((x) => `src/styles.css の字・角が見た目.md の段の外: ${x}`),
  ]
  const waves = waveRules(css)
  if (waves !== 1) problems.push(`波の規則が ${waves} つ(1 画面に 1 つ)`)
  for (const f of tsxFiles(join(root, 'src'))) {
    const src = readFileSync(f, 'utf8')
    const name = f.slice(root.length)
    for (const l of tsxLiterals(src)) problems.push(`${name} の色・字の大きさの直書き: ${l.trim()}`)
    for (const l of offWords(src)) problems.push(`${name} に決まりの外の言葉(印 → マーク・下のタブ / フッター → 画面下部のメニュー): ${l.trim()}`)
    for (const l of addOutside(src)) problems.push(`${name} に AddButton の外の「追加」のボタン(操作の決まり): ${l.trim()}`)
  }
  if (problems.length > 0) {
    console.error(`見た目の検査で ${problems.length} 件:`)
    for (const p of problems) console.error(`  ${p}`)
    process.exit(1)
  }
  console.log(`見た目の検査: 見本 ${samples} 個のとおり・色の直書き 0・字と角は段のとおり・波は 1 つ・操作の決まりの外 0`)
}
