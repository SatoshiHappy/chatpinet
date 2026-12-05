// ずれの検知(見た目.md の「ずれの検知」。kakeibo の e2e/home.spec.ts の「ずれの検知」と同じ形): 押す所は 44px 以上・ボタンは決めた種類だけ・波は 1 つ・横にはみ出さない。
// 画面を作るたびに、その画面をここに足す。承認した写真との比べは、作った画面を利用者が承認してから足す
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { CONTRACT_VERSION, CONTRACT_VERSION_HEADER } from '../shared/contract-version'

const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
async function post(request: APIRequestContext, path: string, data: unknown) {
  const res = await request.post(path, { headers, data })
  expect(res.status(), `${path} ${await res.text()}`).toBe(201)
  return ((await res.json()) as { id: number }).id
}

/** 押す所(リンク・ボタン・選び)のうち、見えていて 44×44 に満たないもの */
const smallTargets = (page: Page, scope: string) =>
  page.locator(scope).evaluate((root) =>
    [...root.querySelectorAll<HTMLElement>('a, button, select, summary, [role="tab"]')]
      .filter((e) => e.checkVisibility())
      .map((e) => ({ name: e.getAttribute('aria-label') ?? e.textContent?.trim().slice(0, 30) ?? e.className, box: e.getBoundingClientRect() }))
      .filter((x) => x.box.height < 44 || x.box.width < 44)
      .map((x) => `${x.name} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`),
  )

/** ボタンの種類(見た目.md の「ボタン(4 種)」と、操作の決まりの危険の字・チップ・選び欄・行・つまみ)。部品の Button は data-variant を自分で付け、今の画面のボタンは種類を data-variant に書く */
const KINDS = ['primary', 'tonal', 'text', 'icon', 'danger', 'chip', 'pick', 'row', 'grip']
/** 種類の外のボタン */
const oddButtons = (page: Page, scope: string) =>
  page
    .locator(scope)
    .evaluate(
      (root, kinds) => [...root.querySelectorAll<HTMLButtonElement>('button')].filter((b) => b.checkVisibility() && !kinds.includes(b.dataset.variant ?? '')).map((b) => b.outerHTML.slice(0, 100)),
      KINDS,
    )

async function noDrift(page: Page) {
  await expect.soft(await smallTargets(page, 'body'), '44×44 に満たない押す所').toEqual([])
  await expect.soft(await oddButtons(page, 'body'), '種類の外のボタン').toEqual([])
  const waves = await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => e.checkVisibility() && getComputedStyle(e).maskImage.includes('radial-gradient')).length)
  expect.soft(waves, '波の数').toBeLessThanOrEqual(1)
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), '横のはみ出し').toBeLessThanOrEqual(0)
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
