// テーブル VS(見え方。データモデル §2.7)。VS1・VS2 の管理の画面とメニューは線 1A、VS3〜VS8 の詳細とフォームは線 1B が fixme をテストに替える
import { expect, test } from '@playwright/test'
import { CONTRACT_VERSION, CONTRACT_VERSION_HEADER } from '../shared/contract-version'

const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }

test('VS1 有効なモジュールはメニューと管理の画面に出る', async ({ page }) => {
  const suffix = Date.now().toString(36)
  await page.goto('/')
  await page.getByRole('link', { name: 'モジュールとフィールドの管理' }).click()
  const add = page.getByRole('form', { name: 'モジュールを足す' })
  await add.getByLabel('表示名').fill(`有効 ${suffix}`)
  await add.getByLabel('名前(英小文字・数字・_)').fill(`vs1_${suffix}`)
  await add.getByRole('button', { name: '足す' }).click()
  await expect(page.getByRole('heading', { name: `有効 ${suffix}` })).toBeVisible()

  await page.getByRole('link', { name: '戻る' }).click()
  await expect(page.getByRole('list', { name: 'モジュール' }).getByRole('link', { name: new RegExp(`有効 ${suffix}`) })).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('list', { name: 'モジュール' }).getByRole('link', { name: `有効 ${suffix}` })).toBeVisible()
})

test('VS2 廃止したモジュールはメニュー・一覧・検索に出ず、管理の画面に出て廃止をやめられる', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const label = `廃止 ${suffix}`
  const res = await request.post('/api/modules', { headers, data: { name: `vs2_${suffix}`, label } })
  const { id: moduleId } = (await res.json()) as { id: number }
  const rec = await request.post(`/api/modules/${moduleId}/records`, { headers, data: { title: `廃止の中 ${suffix}`, vals: {} } })
  const { id: recordId } = (await rec.json()) as { id: number }

  await page.goto(`/admin/m/${moduleId}`)
  await page.getByRole('button', { name: 'モジュールを廃止する' }).click()
  await expect(page.getByRole('button', { name: '廃止をやめる', exact: true })).toBeVisible()

  // メニューと検索に出ない(そのレコードも)
  await page.goto('/')
  await expect(page.getByRole('list', { name: 'モジュール' })).toBeVisible()
  await expect(page.getByRole('link', { name: label })).toHaveCount(0)
  await page.getByRole('searchbox', { name: '検索' }).fill(`廃止の中 ${suffix}`)
  await page.getByRole('button', { name: '検索' }).click()
  await expect(page.getByText('見つかりませんでした。')).toBeVisible()

  // モジュールのページとレコードは URL で開ける
  await page.goto(`/m/${moduleId}`)
  await expect(page.getByRole('heading', { name: label })).toBeVisible()
  await expect(page.getByRole('link', { name: `廃止の中 ${suffix}` })).toBeVisible()
  await page.goto(`/r/${recordId}`)
  await expect(page.getByRole('heading', { name: `廃止の中 ${suffix}` })).toBeVisible()

  // 管理の画面には「廃止」と出て、廃止をやめられる
  await page.goto('/admin')
  const row = page.getByRole('list', { name: 'モジュール' }).getByRole('link', { name: new RegExp(label) })
  await expect(row).toContainText('廃止')
  await row.click()
  await page.getByRole('button', { name: '廃止をやめる', exact: true }).click()
  await expect(page.getByRole('button', { name: 'モジュールを廃止する' })).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('link', { name: label })).toBeVisible()
})

test.fixme('VS3 有効なフィールドは詳細とフォームに出る', async () => {})
test.fixme('VS4 廃止したフィールドは詳細とフォームに出ず、保存しても値が残る', async () => {})
test.fixme('VS5 有効な選択肢はフォームの候補に出る', async () => {})
test.fixme('VS6 廃止した選択肢は、選んであるときだけ「廃止」と添えて出る', async () => {})
test.fixme('VS7 有効なレコードは関連の候補に出る', async () => {})
test.fixme('VS8 消したレコードは関連の候補に出ず、指してあれば「削除済み」と出る・指される側の一覧に出ない', async () => {})
