// ずれの検知(見た目.md の「ずれの検知」。kakeibo の e2e/home.spec.ts の「ずれの検知」と同じ形): 押す所は 44px 以上・ボタンは決めた種類だけ・波は 1 つ・横にはみ出さない。
// 画面を作るたびに、その画面をここに足す。承認した写真との比べは、作った画面を利用者が承認してから足す
import { expect, test, type Page } from '@playwright/test'
import { OPEN_VIEW_KEY } from '../src/lib/views'
import { headers, post, unique } from './helpers'

/** ボタンの種類(見た目.md の「ボタン(4 種)」と、操作の決まりの危険の字・チップ・選び欄・行・つまみ・タブ)。部品の Button は data-variant を自分で付け、今の画面のボタンは種類を data-variant に書く */
const KINDS = ['primary', 'tonal', 'text', 'icon', 'danger', 'chip', 'pick', 'row', 'grip', 'tab']

/** 画面のずれを 1 回で数える: 押す所(リンク・ボタン・選び)の 44×44 未満・種類の外のボタン・波の数・横のはみ出し */
const driftOf = (page: Page) =>
  page.evaluate((kinds) => {
    const shown = [...document.querySelectorAll<HTMLElement>('*')].filter((e) => e.checkVisibility())
    const small = shown
      .filter((e) => e.matches('a, button, select, summary, [role="tab"]'))
      .map((e) => ({ name: e.getAttribute('aria-label') ?? e.textContent?.trim().slice(0, 30) ?? e.className, box: e.getBoundingClientRect() }))
      .filter((x) => x.box.height < 44 || x.box.width < 44)
      .map((x) => `${x.name} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`)
    const odd = shown.filter((e) => e instanceof HTMLButtonElement && !kinds.includes(e.dataset.variant ?? '')).map((e) => e.outerHTML.slice(0, 100))
    const waves = shown.filter((e) => getComputedStyle(e).maskImage.includes('radial-gradient')).length
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth
    return { small, odd, waves, overflow }
  }, KINDS)

async function noDrift(page: Page) {
  const d = await driftOf(page)
  expect.soft(d.small, '44×44 に満たない押す所').toEqual([])
  expect.soft(d.odd, '種類の外のボタン').toEqual([])
  expect.soft(d.waves, '波の数').toBeLessThanOrEqual(1)
  expect.soft(d.overflow, '横のはみ出し').toBeLessThanOrEqual(0)
}

test('ずれの検知: ホーム', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('search')).toBeVisible()
  await noDrift(page)
})

test('ずれの検知: 一覧(ページ・チップ・行のメニュー・絞り込み)', async ({ page, request }) => {
  const word = `ずれ${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `ずれ ${word}` })
  for (let n = 1; n <= 12; n++) await post(request, `/api/modules/${moduleId}/records`, { title: `${word} ${n}`, vals: {} })
  const saved = await post(request, '/api/saved-searches', { name: `ずれ ${word}`, moduleId, condition: { op: 'and', children: [] }, showOnHome: false, homeCount: 3 })
  try {
    await page.goto(`/m/${moduleId}`)
    await expect(page.getByRole('region', { name: 'レコード' })).toBeVisible()
    await noDrift(page)
    await page.getByRole('link', { name: new RegExp(`${word} 12`) }).click({ button: 'right' })
    await expect(page.getByRole('dialog', { name: `${word} 12` })).toBeVisible()
    await noDrift(page)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '絞り込み', exact: true }).click()
    await expect(page.getByRole('dialog', { name: '絞り込み' })).toBeVisible()
    await noDrift(page)
  } finally {
    await request.delete(`/api/saved-searches/${saved}`, { headers })
  }
})

test('ずれの検知: レコード(箱・タブ・関連・のぞき見)', async ({ page, request }) => {
  const word = `ずれ${unique()}`
  const target = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `指す先 ${word}` })
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `ずれ ${word}` })
  const block = await post(request, `/api/modules/${moduleId}/blocks`, { name: 'ブロック' })
  const memo = await post(request, `/api/modules/${moduleId}/fields`, { name: `f_${unique()}`, label: 'メモ欄', type: 'text' })
  const site = await post(request, `/api/modules/${moduleId}/fields`, { name: `f_${unique()}`, label: 'サイト', type: 'text', blockId: block })
  const link = await post(request, `/api/modules/${moduleId}/fields`, { name: `f_${unique()}`, label: '関連', type: 'relation', config: { targetModuleId: target, multiple: true } })
  const to = await post(request, `/api/modules/${target}/records`, { title: `${word} 指す先`, vals: {} })
  const id = await post(request, `/api/modules/${moduleId}/records`, {
    title: `${word} 本体`,
    vals: { [memo]: 'a'.repeat(80), [site]: `https://example.com/${'a'.repeat(80)}` },
    tags: [`た${word}`],
    refs: { [link]: [to] },
    body: `# 見出し\n\n| a | b |\n|---|---|\n| ${'x'.repeat(80)} | y |`,
  })
  await page.goto(`/r/${id}`)
  await expect(page.getByRole('heading', { name: `${word} 本体` })).toBeVisible()
  await noDrift(page)
  await page.getByRole('tab', { name: 'メモ' }).click()
  await noDrift(page)
  await page.getByRole('region', { name: '関連' }).getByRole('button', { name: `${word} 指す先` }).click()
  await expect(page.getByRole('dialog', { name: `${word} 指す先` })).toBeVisible()
  await noDrift(page)
})

test('ずれの検知: ビュー(切り替えのピル・枠の上の知らせ・枠・固まった知らせ)', async ({ page, request }) => {
  const word = `ずれ${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `ずれ ${word}` })
  const used = await post(request, `/api/modules/${moduleId}/fields`, { name: `f_${unique()}`, label: '使う', type: 'text' })
  await post(request, `/api/modules/${moduleId}/fields`, { name: `f_${unique()}`, label: '使わない', type: 'text' })
  const html = '<div class="cp-box"><h1 class="cp-title">ずれ</h1></div>'
  const names = ['選考ボード', `とても長いビューの名前 ${word}`, '要点']
  const ids: number[] = []
  for (const name of names) ids.push(await post(request, `/api/modules/${moduleId}/views`, { name, intent: 'E2E', html, uses: { used }, bridgeVersion: 1 }))
  await page.goto(`/m/${moduleId}`)
  await expect(page.getByRole('navigation', { name: '見方' }).getByRole('link')).toHaveCount(4)
  await noDrift(page)
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ viewId: 1, name: '選考ボード' })), OPEN_VIEW_KEY)
  await page.goto(`/m/${moduleId}/v/${ids[0]}`)
  await expect(page.getByRole('status').filter({ hasText: '選考ボード' })).toBeVisible()
  await expect(page.frameLocator('iframe.view-frame').locator('h1')).toHaveText('ずれ')
  await expect(page.getByText('このビューに渡していない項目が 1 個あります')).toBeVisible()
  await noDrift(page)
})

// メニュー(2026-12-12 利用者がモックの案 B・幅 272 を選んだ。前は字が 16 の太字・幅 320 のまま取り残され、詳細画面と合っていなかった)
test('ずれの検知: メニュー(幅・字の大きさ・行の高さ・マーク)', async ({ page, request }) => {
  const word = `ずれ${unique()}`
  const label = word
  await post(request, '/api/modules', { name: `e2e_${unique()}`, label, category: `カテゴリ ${word}`, color: 'purple' })
  await page.goto('/')
  await page.getByRole('button', { name: 'メニュー' }).click()
  const menu = page.getByRole('dialog', { name: 'モジュール' })
  const link = menu.getByRole('link', { name: label })
  await expect(link).toBeVisible()
  await noDrift(page)
  expect(await menu.evaluate((e) => e.getBoundingClientRect().width)).toBe(272)
  await expect(link).toHaveCSS('font-size', '14px')
  // 1 行の行は押す所の 44 ちょうど(余白を足して高くしない)
  expect(await link.evaluate((e) => e.getBoundingClientRect().height)).toBe(44)
  await expect(menu.getByRole('heading', { name: `カテゴリ ${word}` })).toHaveCSS('font-size', '12px')
  await expect(link.locator('.module-mark[data-module-color="purple"]')).toBeVisible()
})
