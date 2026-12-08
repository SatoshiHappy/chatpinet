// ビューの部品の CSS(基盤 §13・仕様/見た目.md の「テーマ: Soft Cute」。見本 = 語彙のモックの #new-cute・#catalog-cute・#dash-cute)。
// 枠が HTML の頭に置き、ビューは cp- のクラスを付けて組む。色・影・字の大きさは書かず、親が渡すトークン(VIEW_TOKEN_NAMES)を
// 前置きが :root の CSS の変数にしたものを読む(画面の CSS の値のコピーを持たない)。角はトークン(面の大きさの物 = surface-radius、
// タイルの大きさの物 = radius)かピル(999)か円で、✓✕? の 9 だけは見た目.md の値を書く(src/view-kit.test.ts が段の外を止める)。
// 親の最初のメッセージが来るまで(前置きが CP_READY を付けるまで)画面を隠す(変数の無いまま描くと、字も色も無い画面が一瞬出るため)。クラスと形はビューとの約束なので、
// 消す・意味を変えるときは BRIDGE_VERSION を上げる(足すだけならそのまま)
import { MODULE_COLORS } from '../module-looks'

/** 前置きが親の最初のメッセージで :root に付ける属性(付くまで部品の CSS が画面を隠す) */
export const CP_READY = 'data-cp-ready'

/** 親が枠に渡すトークン(画面の CSS の変数の名前。値は親が画面の CSS から読んで渡す) */
export const VIEW_TOKEN_NAMES = [
  'page',
  'bg',
  'soft',
  'chip',
  'fg',
  'muted',
  'line',
  'accent',
  'accent-fg',
  'danger',
  'card-shadow',
  'puffy',
  'puffy-primary',
  'surface-radius',
  'radius',
  'size-title',
  'size-head',
  'size-body',
  'size-label',
  'size-note',
  ...[...MODULE_COLORS, 'unset'].flatMap((c) => [`mc-${c}-bg`, `mc-${c}-fg`]),
] as const

/** バッジ・積み上げの棒の色(data-color)。green = 緑(主の色)、ほかはモジュールの色の一式 */
export const VIEW_KIT_COLORS = ['green', ...MODULE_COLORS, 'unset'] as const

const colorRules = [
  `[data-color='green']{--c:var(--accent);--c-bg:var(--soft)}`,
  ...[...MODULE_COLORS, 'unset'].map((c) => `[data-color='${c}']{--c:var(--mc-${c}-fg);--c-bg:var(--mc-${c}-bg)}`),
].join('')

export const VIEW_KIT_CSS = [
  `*,*::before,*::after{box-sizing:border-box}`,
  `html:not([${CP_READY}])>body{visibility:hidden}`,
  `body{margin:0;padding:16px 16px 32px;background:var(--page);color:var(--fg);font-family:-apple-system,BlinkMacSystemFont,'Hiragino Sans','Hiragino Kaku Gothic ProN','Noto Sans JP',system-ui,sans-serif;font-size:var(--size-body);font-weight:400;line-height:1.5;-webkit-text-size-adjust:100%;-webkit-font-smoothing:antialiased}`,
  `b,strong{font-weight:700}`,
  `button{font:inherit;color:inherit}`,
  colorRules,
  // 面・見出し・字
  `.cp-box{background:var(--bg);border-radius:var(--surface-radius);box-shadow:var(--card-shadow);padding:20px;margin:0 0 14px}`,
  `.cp-title{margin:0 0 4px;font-size:var(--size-title);font-weight:700;line-height:1.35}`,
  `.cp-sec{display:flex;align-items:center;gap:10px;margin:0 0 12px;font-size:var(--size-head);font-weight:700}`,
  `.cp-tile{display:grid;flex:none;place-items:center;inline-size:30px;block-size:30px;border-radius:var(--radius);background:var(--c-bg,var(--soft));color:var(--c,var(--accent))}`,
  `.cp-tile svg{inline-size:17px;block-size:17px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}`,
  `.cp-label{font-size:var(--size-note);color:var(--muted)}`,
  `.cp-sub{font-size:var(--size-label);color:var(--muted)}`,
  `.cp-value{margin-top:2px;font-weight:500}`,
  `.cp-empty{color:var(--muted)}`,
  `.cp-num,.cp-money,.cp-rank,.cp-hero,.cp-cmp td{font-variant-numeric:tabular-nums}`,
  // 並べ方と区切り
  `.cp-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}`,
  `.cp-wide{grid-column:1/-1}`,
  `.cp-divider{border:0;border-block-start:2px dotted var(--line);margin:14px 0}`,
  `.cp-box>.cp-divider{margin-inline:-20px}`,
  `.cp-list{margin:0;padding:0;list-style:none}`,
  `.cp-list>li+li{border-block-start:2px dotted var(--line)}`,
  `.cp-row{display:flex;align-items:center;gap:10px;inline-size:100%;min-block-size:44px;padding:10px 0;border:0;background:none;text-align:start}`,
  `.cp-row>.cp-grow{flex:1;min-inline-size:0}`,
  `.cp-kv{display:grid;grid-template-columns:auto 1fr;gap:8px 14px;margin:0;font-size:var(--size-body)}`,
  `.cp-kv dt{color:var(--muted);font-size:var(--size-note)}`,
  `.cp-kv dd{margin:0;text-align:end;font-weight:500}`,
  // バッジ・タグ
  `.cp-badge{display:inline-flex;align-items:center;gap:5px;min-block-size:20px;padding:1px 8px;border-radius:999px;background:var(--c-bg,var(--chip));color:var(--c,var(--accent));font-size:var(--size-label);font-weight:600;white-space:nowrap}`,
  `.cp-badge>i{inline-size:7px;block-size:7px;border-radius:50%;background:currentColor}`,
  `.cp-tags{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none}`,
  `.cp-tag{display:inline-flex;align-items:center;padding:1px 10px;border:2px solid var(--soft);border-radius:999px;background:var(--bg);color:var(--accent);font-size:var(--size-note);font-weight:600}`,
  // 段階
  `.cp-steps{display:flex;align-items:flex-start;margin:6px 0 0;padding:0;list-style:none}`,
  `.cp-steps>li{position:relative;display:grid;flex:1;justify-items:center;gap:4px;color:var(--muted);font-size:var(--size-note);text-align:center}`,
  `.cp-steps>li::before{content:'';position:absolute;inset-block-start:12px;inset-inline:-50% 50%;block-size:3px;background:var(--line)}`,
  `.cp-steps>li:first-child::before{display:none}`,
  `.cp-steps>li:is(.done,.cur)::before{background:var(--accent)}`,
  `.cp-steps em{position:relative;display:grid;place-items:center;inline-size:26px;block-size:26px;border:2px solid var(--line);border-radius:50%;background:var(--bg);font-style:normal;font-size:var(--size-note)}`,
  `.cp-steps .done em{border-color:var(--accent);background:var(--accent);color:var(--accent-fg)}`,
  `.cp-steps .cur{color:var(--fg);font-weight:700}`,
  `.cp-steps .cur em{border-color:var(--accent);box-shadow:0 0 0 4px var(--soft);color:var(--accent)}`,
  // ✓ ✕ ?
  `.cp-tri{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0;padding:0;list-style:none}`,
  `.cp-tri>li{display:flex;align-items:center;gap:8px}`,
  `.cp-tri em{display:grid;flex:none;place-items:center;inline-size:26px;block-size:26px;border-radius:9px;font-style:normal;font-size:var(--size-label);font-weight:700}`,
  `.cp-tri .yes em{background:var(--soft);color:var(--accent)}`,
  `.cp-tri .no{color:var(--muted)}`,
  `.cp-tri .no em{background:var(--mc-unset-bg);color:var(--muted)}`,
  `.cp-tri .unknown em{background:var(--mc-yellow-bg);color:var(--mc-yellow-fg)}`,
  // 数
  `.cp-money,.cp-rank,.cp-hero{font-size:var(--size-title);font-weight:700}`,
  `:is(.cp-money,.cp-rank,.cp-hero) small{margin-inline-start:2px;color:var(--muted);font-size:var(--size-label);font-weight:500}`,
  `.cp-delta{color:var(--accent);font-size:var(--size-label);font-weight:600}`,
  `.cp-delta.down{color:var(--danger)}`,
  `.cp-stars{color:var(--mc-orange-fg);font-size:var(--size-head);letter-spacing:1px}`,
  `.cp-stars small{margin-inline-start:4px;color:var(--muted);font-size:var(--size-label);letter-spacing:0}`,
  // 棒
  `.cp-range,.cp-meter{position:relative;block-size:10px;margin:8px 0 4px;overflow:hidden;border-radius:999px;background:var(--chip)}`,
  `.cp-range>i{position:absolute;inset-block:0;border-radius:999px;background:var(--accent)}`,
  `.cp-meter>i{display:block;block-size:100%;border-radius:999px;background:var(--accent)}`,
  `.cp-meter.warn>i{background:var(--mc-yellow-fg)}`,
  `.cp-axis{display:flex;justify-content:space-between;color:var(--muted);font-size:var(--size-note)}`,
  `.cp-stack{display:flex;gap:2px;block-size:14px;margin:8px 0;overflow:hidden;border-radius:999px}`,
  `.cp-stack>i{display:block;background:var(--c,var(--accent))}`,
  `.cp-legend{display:flex;flex-wrap:wrap;gap:4px 12px;margin:0;padding:0;list-style:none;font-size:var(--size-label)}`,
  `.cp-legend>li{display:inline-flex;align-items:center;gap:5px}`,
  `.cp-legend>li::before{content:'';inline-size:8px;block-size:8px;border-radius:50%;background:var(--c,var(--accent))}`,
  `.cp-spark{display:block;inline-size:100%;block-size:36px;overflow:visible;fill:none;stroke:var(--accent);stroke-width:2}`,
  `.cp-spark *{vector-effect:non-scaling-stroke}`,
  // 期限・知らせ
  `.cp-due{display:inline-flex;align-items:center;gap:4px;padding:1px 10px;border-radius:999px;background:var(--chip);color:var(--accent);font-size:var(--size-label);font-weight:600}`,
  `.cp-due.soon{background:var(--mc-yellow-bg);color:var(--mc-yellow-fg)}`,
  `.cp-due.over{background:var(--mc-red-bg);color:var(--danger)}`,
  `.cp-alert{display:flex;align-items:center;gap:10px;margin:0 0 12px;padding:10px 12px;border-radius:var(--surface-radius);background:var(--mc-yellow-bg);color:var(--mc-yellow-fg)}`,
  `.cp-alert>.cp-ico{display:grid;flex:none;place-items:center;inline-size:30px;block-size:30px;border-radius:50%;background:var(--bg)}`,
  // 長い文
  `.cp-more{display:-webkit-box;overflow:hidden;-webkit-box-orient:vertical;-webkit-line-clamp:3;white-space:pre-wrap}`,
  `.cp-more.open{display:block}`,
  // 押せる物
  `.cp-chips{display:flex;gap:8px;margin:-8px -16px 0;padding:4px 16px 12px;overflow-x:auto;scrollbar-width:none}`,
  // 押す所は 44、見えるピルは上下を 4 ずつ空けた 36(アプリの切り替えのタブと同じ = 見た目.md の「画面への当て方」)
  `.cp-chip{position:relative;isolation:isolate;display:inline-flex;flex:none;align-items:center;block-size:44px;padding:0 16px;border:0;background:none;color:var(--accent);font-size:var(--size-label);font-weight:600;white-space:nowrap}`,
  `.cp-chip::before{content:'';position:absolute;inset:4px 0;z-index:-1;border-radius:999px;background:var(--bg);box-shadow:var(--puffy)}`,
  `.cp-chip[aria-pressed='true']{color:var(--accent-fg)}`,
  `.cp-chip[aria-pressed='true']::before{background:var(--accent)}`,
  `.cp-button{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-block-size:44px;padding:0 20px;border:0;border-radius:999px;background:var(--accent);box-shadow:var(--puffy-primary);color:var(--accent-fg);font-size:var(--size-body);font-weight:600}`,
  `.cp-button.secondary{background:var(--bg);box-shadow:var(--puffy);color:var(--accent)}`,
  `:is(.cp-chip,.cp-button):active{transform:scale(.97)}`,
  `@media (prefers-reduced-motion:reduce){:is(.cp-chip,.cp-button):active{transform:none}}`,
  `:is(.cp-row,.cp-button):focus-visible,.cp-chip:focus-visible::before{outline:2px solid var(--accent);outline-offset:2px}`,
  `.cp-chip:focus-visible{outline:0}`,
  // 比べる表
  `.cp-cmp{inline-size:100%;border-collapse:separate;border-spacing:0;font-size:var(--size-label)}`,
  `.cp-cmp :is(th,td){padding:8px 6px;border-block-end:2px dotted var(--line);text-align:center;vertical-align:middle}`,
  `.cp-cmp tr:last-child>*{border-block-end:0}`,
  `.cp-cmp :is(th,td):first-child{inline-size:72px;color:var(--muted);font-size:var(--size-note);font-weight:500;text-align:start}`,
  `.cp-cmp thead th{color:var(--fg);font-size:var(--size-body);font-weight:700}`,
  `.cp-cmp .best{border-radius:var(--radius);background:var(--chip)}`,
].join('\n')
