// PWA のアイコンを作る(`node scripts/make-icons.mjs`。出したファイルはコミットする。ビルドでは走らせない)。
// 形はアプリのロゴ(src/components/app/Logo.tsx)を大きく描き、胴の下に暗い色をずらして厚みを付ける(AiSee・家計簿のアイコンと同じ描き方)。
// 地は白で、上に薄い緑の波の帯(見た目.md の「PWA のアイコン」= 2026-12-06 利用者が選んだ)。iPhone はアイコンの角を自分で丸めるので、角の無い正方形で描く(透明を残さない)。
// 出すもの(家計簿と同じ一式): public/favicon.svg(タブ。角を丸める)・apple-touch-icon.png(180)・icon-192.png・icon-512.png・icon-512-maskable.png(Android。ロボットを安全領域 = 中心から半径 4 割の円に収める)
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { webkit } from '@playwright/test'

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
const ROBOT = { x: 6.8, y: 10, scale: 2.6 }
const robot = `<g transform="translate(${ROBOT.x} ${ROBOT.y}) scale(${ROBOT.scale})"><rect x="8" y="30" width="48" height="30" rx="5" fill="${DEPTH}"/>${logo('#36745a', '#ffffff')}</g>`
/** ロボットの外の箱(Logo の x 8〜56・y 2(アンテナの先)〜60(厚みの下)を上の位置に置いたもの) */
const box = { x0: ROBOT.x + 8 * ROBOT.scale, x1: ROBOT.x + 56 * ROBOT.scale, y0: ROBOT.y + 2 * ROBOT.scale, y1: ROBOT.y + 60 * ROBOT.scale }
/** 家計簿と同じ波の帯(上から 76 まで。半円は幅 36・深さ 18 = 上の帯の波 28×14 と同じ比) */
const WAVE = 'M0 0H180V76a18 18 0 0 1 -36 0a18 18 0 0 1 -36 0a18 18 0 0 1 -36 0a18 18 0 0 1 -36 0a18 18 0 0 1 -36 0Z'
const GROUND = `<rect width="180" height="180" fill="#ffffff"/><path d="${WAVE}" fill="#e1efe5"/>`
const svgOf = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180">${GROUND}${inner}</svg>`
const icon = () => svgOf(robot)
/** Android の maskable: ロボットの箱の真ん中を中心に寄せ、箱の角まで中心から半径 72(= 180 の 4 割)に収める */
const maskable = () => {
  const cx = (box.x0 + box.x1) / 2
  const cy = (box.y0 + box.y1) / 2
  const k = 72 / Math.hypot((box.x1 - box.x0) / 2, (box.y1 - box.y0) / 2)
  return svgOf(`<g transform="translate(90 90) scale(${k}) translate(${-cx} ${-cy})">${robot}</g>`)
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
    ['icon-512-maskable.png', 512, maskable()],
  ]) {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(`<html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" style="display:block" `)}</body></html>`)
    await page.screenshot({ path: join(publicDir, name) })
  }
} finally {
  await browser.close()
}
console.log(`public/favicon.svg・apple-touch-icon.png・icon-192.png・icon-512.png・icon-512-maskable.png を書いた`)
