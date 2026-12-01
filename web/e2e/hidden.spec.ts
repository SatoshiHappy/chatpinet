// テーブル VS の VS9(非表示)と設定の画面(要求 R4・テーブル HD)・メニュー(線 2B)
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { CONTRACT_VERSION, CONTRACT_VERSION_HEADER } from '../shared/contract-version'

const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }

async function post(request: APIRequestContext, path: string, data: unknown) {
  const res = await request.post(path, { headers, data })
  expect(res.status(), `${path} ${await res.text()}`).toBe(201)
  return ((await res.json()) as { id: number }).id
}
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const addModule = (request: APIRequestContext, label: string, category = '') => post(request, '/api/modules', { name: `e2e_${unique()}`, label, category })

async function openMenu(page: Page) {
  await page.getByRole('button', { name: 'メニュー' }).click()
  return page.getByRole('dialog', { name: 'モジュール' })
}
async function search(page: Page, q: string) {
  await page.getByRole('searchbox', { name: '検索' }).fill(q)
  await page.getByRole('button', { name: '検索' }).click()
}

test('メニュー: カテゴリごとに出し、モジュールを押すと開いて閉じる・Esc で閉じる', async ({ page, request }) => {
  const suffix = unique()
  const label = `メニューの中 ${suffix}`
  const moduleId = await addModule(request, label, `カテゴリ ${suffix}`)
  await page.goto('/')
  const menu = await openMenu(page)
  const group = menu.getByRole('region', { name: `カテゴリ ${suffix}` })
  await expect(group.getByRole('heading', { name: `カテゴリ ${suffix}` })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()

  await (await openMenu(page)).getByRole('link', { name: label }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}$`))
  await expect(page.getByRole('heading', { name: label })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'モジュール' })).toBeHidden()
})

test('VS9 設定で外したモジュールは、メニューと全体の検索に出ず、URL とモジュールの中の検索では出る・戻せる', async ({ page, request }) => {
  const suffix = unique()
  const label = `外す ${suffix}`
  const moduleId = await addModule(request, label)
  // 読み込めたことを確かめる見本(外さないモジュール)
  const control = `残す見本 ${suffix}`
  await addModule(request, control)
  await post(request, `/api/modules/${moduleId}/records`, { title: `外すの中 ${suffix}`, vals: {} })

  // 歯車のメニューから設定を開き、自分の分で外す
  await page.goto('/')
  await page.getByRole('button', { name: '管理と設定' }).click()
  // ログアウトは Access の URL へのリンク(開発用のログインには無いので押さない)
  await expect(page.getByRole('link', { name: 'ログアウト' })).toHaveAttribute('href', '/cdn-cgi/access/logout')
  await page.getByRole('link', { name: '設定', exact: true }).click()
  await expect(page.getByRole('heading', { name: '表示するモジュール' })).toBeVisible()
  await expect(page.getByLabel('誰の設定')).toContainText('(自分)')
  const box = page.getByRole('checkbox', { name: label })
  await expect(box).toBeChecked()
  await box.uncheck()
  await expect(box).not.toBeChecked()
  await expect(box).toBeEnabled()
  // 開き直しても外したまま(保存された)
  await page.reload()
  await expect(page.getByRole('checkbox', { name: label })).not.toBeChecked()

  // メニューに出ない
  await page.goto('/')
  const menu = await openMenu(page)
  await expect(menu.getByRole('navigation')).toHaveAttribute('aria-busy', 'false')
  await expect(menu.getByRole('link', { name: control })).toBeVisible()
  await expect(menu.getByRole('link', { name: label })).toHaveCount(0)
  await menu.getByRole('button', { name: '閉じる' }).click()
  // 全体の検索に出ない
  await search(page, `外すの中 ${suffix}`)
  await expect(page.getByText('見つかりませんでした。')).toBeVisible()
  // URL で開け、モジュールの中の検索では出る
  await page.goto(`/m/${moduleId}`)
  await expect(page.getByRole('heading', { name: label })).toBeVisible()
  await search(page, `外すの中 ${suffix}`)
  await expect(page.getByRole('link', { name: `外すの中 ${suffix}` })).toBeVisible()

  // 戻す
  await page.goto('/settings')
  await page.getByRole('checkbox', { name: label }).check()
  await expect(page.getByRole('checkbox', { name: label })).toBeEnabled()
  await page.goto('/')
  await expect((await openMenu(page)).getByRole('link', { name: label })).toBeVisible()
})
