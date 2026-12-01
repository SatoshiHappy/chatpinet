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

test('古い版で直すと断りを出す(テーブル RW の RW3)', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const moduleId = await addModule(request, `e2e_c_${suffix}`, `競合 ${suffix}`, [])
  const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }
  const created = await request.post(`/api/modules/${moduleId}/records`, { headers, data: { title: 'a', vals: {} } })
  const { id } = (await created.json()) as { id: number }

  await page.goto(`/r/${id}/edit`)
  await expect(page.getByLabel('タイトル')).toHaveValue('a')
  // 開いている間にほかの人が直す
  expect((await request.put(`/api/records/${id}`, { headers, data: { title: 'b', body: '', vals: {}, notes: {}, tags: [], refs: {}, baseVersion: 1 } })).status()).toBe(200)
  await page.getByLabel('タイトル').fill('c')
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.getByRole('alert')).toContainText('ほかの人が先に直しました')
})

test('定義を読めないときは直す画面にフォームを出さない(保存で値を全部消さない)', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const moduleId = await addModule(request, `e2e_d_${suffix}`, `定義 ${suffix}`, ['area'])
  const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }
  const modules = await (await request.get('/api/modules', { headers })).json()
  const fieldId = (modules as { modules: { id: number; fields: { id: number }[] }[] }).modules.find((m) => m.id === moduleId)?.fields[0]?.id
  const created = await request.post(`/api/modules/${moduleId}/records`, { headers, data: { title: 'a', vals: { [String(fieldId)]: '残る' } } })
  const { id } = (await created.json()) as { id: number }

  await page.route('**/api/modules', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"internal"}' }))
  await page.goto(`/r/${id}/edit`)
  await expect(page.getByRole('alert')).toContainText('モジュールの定義を読み込めませんでした')
  await expect(page.getByRole('button', { name: '保存する' })).toHaveCount(0)
  const rec = (await (await request.get(`/api/records/${id}`, { headers })).json()) as { vals: Record<string, string> }
  expect(rec.vals).toEqual({ [String(fieldId)]: '残る' })
})

test('直す画面で保存しても、入力欄の無い値(tristate・補足・タグ・関連)を消さない', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }
  const moduleId = await addModule(request, `e2e_k_${suffix}`, `残す ${suffix}`, ['memo'])
  const tri = (await (await request.post(`/api/modules/${moduleId}/fields`, { headers, data: { name: 'ok', label: 'ok', type: 'tristate' } })).json()) as { id: number }
  const rel = (await (await request.post(`/api/modules/${moduleId}/fields`, { headers, data: { name: 'to', label: 'to', type: 'relation', config: { targetModuleId: moduleId, multiple: false } } })).json()) as { id: number }
  const target = (await (await request.post(`/api/modules/${moduleId}/records`, { headers, data: { title: '先', vals: {} } })).json()) as { id: number }
  const created = await request.post(`/api/modules/${moduleId}/records`, {
    headers,
    data: { title: 'a', vals: { [tri.id]: 'yes' }, notes: { [tri.id]: '出所' }, tags: ['t'], refs: { [rel.id]: [target.id] } },
  })
  const { id } = (await created.json()) as { id: number }

  await page.goto(`/r/${id}/edit`)
  await page.getByLabel('タイトル').fill('b')
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.getByRole('heading', { name: 'b' })).toBeVisible()
  const after = (await (await request.get(`/api/records/${id}`, { headers })).json()) as { vals: object; notes: object; tags: { name: string }[]; refs: { recordId: number }[] }
  expect(after.vals).toEqual({ [tri.id]: 'yes' })
  expect(after.notes).toEqual({ [tri.id]: '出所' })
  expect(after.tags.map((t) => t.name)).toEqual(['t'])
  expect(after.refs.map((r) => r.recordId)).toEqual([target.id])
})
