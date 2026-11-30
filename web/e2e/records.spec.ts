// 縦の 1 本(スライス 0): 画面 → API → DO → 履歴。モジュールとフィールドは画面が無いので API で足す(画面はスライス 1)
import { expect, test, type APIRequestContext } from '@playwright/test'
import { CONTRACT_VERSION, CONTRACT_VERSION_HEADER } from '../shared/contract-version'

async function addModule(request: APIRequestContext, name: string, label: string, fields: string[]) {
  const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }
  const res = await request.post('/api/modules', { headers, data: { name, label } })
  expect(res.status()).toBe(201)
  const { id } = (await res.json()) as { id: number }
  for (const f of fields) expect((await request.post(`/api/modules/${id}/fields`, { headers, data: { name: f, label: f === 'area' ? 'エリア' : f, type: 'text' } })).status()).toBe(201)
  return id
}

test('レコードを作る → 見る → 直す → 検索で見つかる', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const moduleId = await addModule(request, `e2e_${suffix}`, `サウナ ${suffix}`, ['area'])

  await page.goto('/')
  await page.getByRole('link', { name: `サウナ ${suffix}` }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}$`))
  await page.getByRole('link', { name: '新しく作る' }).click()
  await page.getByLabel('タイトル').fill(`しきじ ${suffix}`)
  await page.getByLabel('エリア').fill('静岡')
  await page.getByLabel('本文').fill('水風呂が良い')
  await page.getByRole('button', { name: '保存する' }).click()

  await expect(page.getByRole('heading', { name: `しきじ ${suffix}` })).toBeVisible()
  await expect(page.getByText('静岡')).toBeVisible()
  await expect(page.getByText('水風呂が良い')).toBeVisible()

  await page.getByRole('link', { name: '直す' }).click()
  await page.getByLabel('エリア').fill('')
  await page.getByLabel('タイトル').fill(`サウナしきじ ${suffix}`)
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.getByRole('heading', { name: `サウナしきじ ${suffix}` })).toBeVisible()
  await expect(page.getByText('静岡')).toHaveCount(0)

  await page.goto('/')
  await page.getByRole('searchbox', { name: '検索' }).fill(`さうなしきじ ${suffix}`)
  await page.getByRole('button', { name: '検索' }).click()
  await expect(page.getByRole('link', { name: `サウナしきじ ${suffix}` })).toBeVisible()
})

test('古い版で直すと断りを出す(表 RW の RW2)', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const moduleId = await addModule(request, `e2e_c_${suffix}`, `競合 ${suffix}`, [])
  const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }
  const created = await request.post(`/api/modules/${moduleId}/records`, { headers, data: { title: 'a', vals: {} } })
  const { id } = (await created.json()) as { id: number }

  await page.goto(`/r/${id}/edit`)
  await expect(page.getByLabel('タイトル')).toHaveValue('a')
  // 開いている間にほかの人が直す
  expect((await request.put(`/api/records/${id}`, { headers, data: { title: 'b', body: '', vals: {}, baseVersion: 1 } })).status()).toBe(200)
  await page.getByLabel('タイトル').fill('c')
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.getByRole('alert')).toContainText('ほかの人が先に直しました')
})
