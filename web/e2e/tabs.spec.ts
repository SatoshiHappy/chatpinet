// ホームの共通の段: フッター(データモデル §2 の 17・テーブル TB)とスクロールで隠れる上下の帯(見た目.md のホーム)
import { expect, test, type APIRequestContext } from '@playwright/test'
import { CONTRACT_VERSION, CONTRACT_VERSION_HEADER } from '../shared/contract-version'

const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }

async function post(request: APIRequestContext, path: string, data: unknown) {
  const res = await request.post(path, { headers, data })
  expect(res.status(), `${path} ${await res.text()}`).toBe(201)
  return ((await res.json()) as { id: number }).id
}
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const addModule = (request: APIRequestContext, label: string, look: { icon?: string; color?: string } = {}) =>
  post(request, '/api/modules', { name: `e2e_${unique()}`, label, ...look })

async function setTabs(request: APIRequestContext, moduleIds: number[]) {
  const me = (await (await request.get('/api/me', { headers })).json()) as { id: number }
  const res = await request.put(`/api/users/${me.id}/tab-modules`, { headers, data: { moduleIds } })
  expect(res.status(), await res.text()).toBe(200)
}

test.afterEach(async ({ request }) => setTabs(request, []))

test('フッター: 選んだ順に出し、押すと一覧を開いて今のモジュールを示す・レコードと管理の画面には出さない', async ({ page, request }) => {
  const suffix = unique()
  const first = await addModule(request, `タブ一 ${suffix}`, { icon: 'coffee', color: 'teal' })
  const second = await addModule(request, `タブ二 ${suffix}`)
  await setTabs(request, [second, first])

  await page.goto('/')
  const tabs = page.getByRole('navigation', { name: 'フッター' })
  await expect(tabs.getByRole('link')).toHaveText([`タブ二 ${suffix}`, `タブ一 ${suffix}`])
  await expect(tabs.locator('[aria-current]')).toHaveCount(0)

  await tabs.getByRole('link', { name: `タブ一 ${suffix}` }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${first}$`))
  await expect(page.getByRole('heading', { name: `タブ一 ${suffix}` })).toBeVisible()
  await expect(tabs.getByRole('link', { name: `タブ一 ${suffix}` })).toHaveAttribute('aria-current', 'page')
  await expect(tabs.getByRole('link', { name: `タブ二 ${suffix}` })).not.toHaveAttribute('aria-current')

  const recordId = await post(request, `/api/modules/${first}/records`, { title: `タブの中 ${suffix}`, vals: {} })
  for (const path of [`/r/${recordId}`, `/admin/m/${first}`, '/settings']) {
    await page.goto(path)
    await expect(page.getByRole('main')).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'フッター' })).toHaveCount(0)
  }
})

test('フッター: 選んでいなければメニューの順の先頭 5 つまで', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'メニュー' }).click()
  const menu = page.getByRole('dialog', { name: 'モジュール' })
  await expect(menu.getByRole('navigation')).toHaveAttribute('aria-busy', 'false')
  const inMenu = (await menu.getByRole('navigation').getByRole('link').allTextContents()).slice(0, 5)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation', { name: 'フッター' }).getByRole('link')).toHaveText(inMenu)
})

test('下に送ると上下の帯が隠れ、上に戻すと出る', async ({ page, request }) => {
  const suffix = unique()
  const moduleId = await addModule(request, `長い一覧 ${suffix}`)
  for (let i = 0; i < 30; i++) await post(request, `/api/modules/${moduleId}/records`, { title: `行 ${i} ${suffix}`, vals: {} })
  await setTabs(request, [moduleId])

  await page.goto(`/m/${moduleId}`)
  const tabs = page.getByRole('navigation', { name: 'フッター' })
  await expect(page.getByRole('link', { name: `行 29 ${suffix}` })).toBeVisible()
  await expect(tabs).toHaveAttribute('data-hidden', 'false')
  await page.evaluate(() => window.scrollTo(0, 600))
  await expect(tabs).toHaveAttribute('data-hidden', 'true')
  await expect(page.getByRole('banner')).toHaveAttribute('data-hidden', 'true')
  await page.evaluate(() => window.scrollTo(0, 100))
  await expect(tabs).toHaveAttribute('data-hidden', 'false')
  await expect(page.getByRole('banner')).toHaveAttribute('data-hidden', 'false')
})
