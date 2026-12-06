// PWA のアイコンを作る(`node scripts/make-icons.mjs`。出したファイルはコミットする。ビルドでは走らせない)。
// 形はアプリのロゴ(src/components/app/Logo.tsx)を大きく描き、胴の下に暗い色をずらして厚みを付ける(AiSee・家計簿のアイコンと同じ描き方)。
// 地の扱いは PLAN で選ぶ(見た目.md の「PWA のアイコン」)。iPhone はアイコンの角を自分で丸めるので、角の無い正方形で描く(透明を残さない)。
// 出すもの(家計簿と同じ一式): public/favicon.svg(タブ。角を丸める)・apple-touch-icon.png(180)・icon-192.png・icon-512.png・icon-512-maskable.png(Android。ロボットを安全領域に縮める)
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { webkit } from '@playwright/test'

/** wave = 白の地の上に薄い緑の波の帯(上の帯と家計簿と同じ波)・glow = 白から薄い緑へのにじみ・green = 緑の地に白のロボット */
const PLAN = 'wave'

// Logo.tsx と同じ形(viewBox 0 0 64 64)。a = 線と塗り・b = 中の地
const logo = (a, b) => `
  <path d="M32 12V6" stroke="${a}" stroke-width="3" stroke-linecap="round"/>
  <circle cx="32" cy="5" r="3" fill="${a}"/>
  <rect x="17" y="12" width="30" height="30" rx="9" fill="${b}" stroke="${a}" stroke-width="3"/>
  <circle cx="26" cy="22.5" r="2.7" fill="${a}"/>
  <circle cx="38" cy="22.5" r="2.7" fill="${a}"/>
  <rect x="8" y="27" width="48" height="30" rx="5" fill="${a}"/>
  <rect x="26" y="34.5" width="12" height="3.5" rx="1.75" fill="${b}"/>
  <rect x="26" y="47.5" width="12" height="3.5" rx="1.75" fill="${b}"/>
  <rect x="13" y="24" width="9" height="6.5" rx="3.25" fill="${b}" stroke="${a}" stroke-width="2.5"/>
  <rect x="42" y="24" width="9" height="6.5" rx="3.25" fill="${b}" stroke="${a}" stroke-width="2.5"/>`
const DEPTH = '#24503e'
/** ロボット(viewBox 180 の中。胴の下に暗い色を少しずらして厚み) */
const robot = (a, b) => `<g transform="translate(6.8 10) scale(2.6)"><rect x="8" y="30" width="48" height="30" rx="5" fill="${DEPTH}"/>${logo(a, b)}</g>`
/** 家計簿と同じ波の帯(上から 76 まで。半円は幅 36・深さ 18 = 上の帯の波 28×14 と同じ比) */
const WAVE = 'M0 0H180V76a18 18 0 0 1 -36 0a18 18 0 0 1 -36 0a18 18 0 0 1 -36 0a18 18 0 0 1 -36 0a18 18 0 0 1 -36 0Z'
const PLANS = {
  wave: { ground: '<rect width="180" height="180" fill="#ffffff"/><path d="' + WAVE + '" fill="#e1efe5"/>', a: '#36745a', b: '#ffffff' },
  glow: {
    ground: '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d6ebdd"/></linearGradient></defs><rect width="180" height="180" fill="url(#g)"/>',
    a: '#36745a',
    b: '#ffffff',
  },
  green: { ground: '<rect width="180" height="180" fill="#36745a"/>', a: '#ffffff', b: '#36745a' },
}
const p = PLANS[PLAN]
/** scale = ロボットの大きさ(maskable は中の 8 割の円に収める) */
const icon = (scale = 1) => {
  const shift = (180 * (1 - scale)) / 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180">${p.ground}<g transform="translate(${shift} ${shift}) scale(${scale})">${robot(p.a, p.b)}</g></svg>`
}

const publicDir = fileURLToPath(new URL('../public/', import.meta.url))
// タブのアイコンは角を丸める(家計簿の favicon.svg と同じ rx 40)
writeFileSync(
  join(publicDir, 'favicon.svg'),
  icon().replace('viewBox="0 0 180 180">', 'viewBox="0 0 180 180"><clipPath id="r"><rect width="180" height="180" rx="40"/></clipPath><g clip-path="url(#r)">').replace(/<\/svg>$/, '</g></svg>') + '\n',
)

const browser = await webkit.launch()
try {
  const page = await browser.newPage()
  for (const [name, size, svg] of [
    ['apple-touch-icon.png', 180, icon()],
    ['icon-192.png', 192, icon()],
    ['icon-512.png', 512, icon()],
    ['icon-512-maskable.png', 512, icon(0.8)],
  ]) {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" style="display:block" `)}</body></html>`)
    await page.screenshot({ path: join(publicDir, name) })
  }
} finally {
  await browser.close()
}
console.log(`PLAN = ${PLAN}: public/favicon.svg・apple-touch-icon.png・icon-192.png・icon-512.png・icon-512-maskable.png を書いた`)
