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
  await page.getByRole('button', { name: 'メニュー' }).click()
  await page.getByRole('dialog', { name: 'モジュール' }).getByRole('link', { name: `サウナ ${suffix}` }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}$`))
  await page.getByRole('link', { name: '追加' }).click()
  await page.getByLabel('タイトル').fill(`しきじ ${suffix}`)
  await page.getByLabel('エリア', { exact: true }).fill('静岡')
  await page.getByLabel('本文').fill('水風呂が良い')
  await page.getByRole('button', { name: '保存する' }).click()

  await expect(page.getByRole('heading', { name: `しきじ ${suffix}` })).toBeVisible()
  await expect(page.getByText('静岡')).toBeVisible()
  await expect(page.getByText('水風呂が良い')).toBeVisible()

  await page.getByRole('link', { name: '編集' }).click()
  await page.getByLabel('エリア', { exact: true }).fill('')
  await page.getByLabel('タイトル').fill(`サウナしきじ ${suffix}`)
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.getByRole('heading', { name: `サウナしきじ ${suffix}` })).toBeVisible()
  await expect(page.getByText('静岡')).toHaveCount(0)

  await page.goto('/')
  await page.getByRole('searchbox', { name: '検索' }).fill(`さうなしきじ ${suffix}`)
  await page.getByRole('button', { name: '検索' }).click()
  await expect(page.getByRole('link', { name: `サウナしきじ ${suffix}` })).toBeVisible()
})

test('古いバージョンで直すと断りを出す(テーブル RW の RW3)', async ({ page, request }) => {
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

test('直す画面でタイトルだけ直して保存しても、ほかの値(tristate・補足・タグ・関連)を消さない', async ({ page, request }) => {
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
  await expect(page.getByRole('heading', { name: 'b', exact: true })).toBeVisible()
  const after = (await (await request.get(`/api/records/${id}`, { headers })).json()) as { vals: object; notes: object; tags: { name: string }[]; refs: { recordId: number }[] }
  expect(after.vals).toEqual({ [tri.id]: 'yes' })
  expect(after.notes).toEqual({ [tri.id]: '出所' })
  expect(after.tags.map((t) => t.name)).toEqual(['t'])
  expect(after.refs.map((r) => r.recordId)).toEqual([target.id])
})

test('複製: 今のレコードの全部の項目を写したフォームを開き、保存して初めて作る', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }
  const moduleId = await addModule(request, `e2e_cp_${suffix}`, `複製 ${suffix}`, ['memo'])
  const tri = (await (await request.post(`/api/modules/${moduleId}/fields`, { headers, data: { name: 'ok', label: '可否', type: 'tristate' } })).json()) as { id: number }
  const rel = (await (await request.post(`/api/modules/${moduleId}/fields`, { headers, data: { name: 'to', label: '先', type: 'relation', config: { targetModuleId: moduleId, multiple: false } } })).json()) as { id: number }
  const target = (await (await request.post(`/api/modules/${moduleId}/records`, { headers, data: { title: '指す先', vals: {} } })).json()) as { id: number }
  const src = { title: `元 ${suffix}`, body: '本文', vals: { [tri.id]: 'no' }, notes: { [tri.id]: '出所' }, tags: ['t1', 't2'], refs: { [rel.id]: [target.id] } }
  const { id } = (await (await request.post(`/api/modules/${moduleId}/records`, { headers, data: src })).json()) as { id: number }

  await page.goto(`/r/${id}`)
  await page.getByRole('link', { name: '複製' }).click()
  await expect(page.getByRole('heading', { name: '複製' })).toBeVisible()
  await expect(page.getByLabel('タイトル')).toHaveValue(`元 ${suffix}`)
  await expect(page.getByLabel('可否', { exact: true })).toHaveValue('no')
  // 保存するまでは作らない
  const before = (await (await request.get(`/api/modules/${moduleId}/records`, { headers })).json()) as { records: unknown[] }
  expect(before.records).toHaveLength(2)
  await page.getByLabel('タイトル').fill(`写し ${suffix}`)
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.getByRole('heading', { name: `写し ${suffix}` })).toBeVisible()
  const copyId = Number(new URL(page.url()).pathname.split('/').pop())
  expect(copyId).not.toBe(id)
  const copy = (await (await request.get(`/api/records/${copyId}`, { headers })).json()) as { body: string; vals: object; notes: object; tags: { name: string }[]; refs: { recordId: number }[] }
  expect(copy.body).toBe('本文')
  expect(copy.vals).toEqual(src.vals)
  expect(copy.notes).toEqual(src.notes)
  expect(copy.tags.map((t) => t.name)).toEqual(['t1', 't2'])
  expect(copy.refs.map((r) => r.recordId)).toEqual([target.id])
  // 元はそのまま
  expect(((await (await request.get(`/api/records/${id}`, { headers })).json()) as { title: string }).title).toBe(`元 ${suffix}`)
})

test('削除: 確かめてから消し、一覧へ戻る(やめれば消さない)', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }
  const moduleId = await addModule(request, `e2e_del_${suffix}`, `削除 ${suffix}`, [])
  const { id } = (await (await request.post(`/api/modules/${moduleId}/records`, { headers, data: { title: `消す ${suffix}`, vals: {} } })).json()) as { id: number }

  // 一覧を読んでから開く(古い一覧の読みが残っていても、消した後に出さない)
  await page.goto(`/m/${moduleId}`)
  await page.getByRole('link', { name: `消す ${suffix}` }).click()
  page.once('dialog', (d) => {
    expect(d.message()).toBe('削除しますか?')
    void d.dismiss()
  })
  await page.getByRole('button', { name: '削除' }).click()
  await expect(page.getByRole('heading', { name: `消す ${suffix}` })).toBeVisible()
  expect((await request.get(`/api/records/${id}`, { headers })).status()).toBe(200)

  page.once('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: '削除' }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}$`))
  await expect(page.getByText('レコードがまだありません。')).toBeVisible()
  expect((await request.get(`/api/records/${id}`, { headers })).status()).toBe(404)
})

test('削除: 開いた後にほかの人が直していれば断りを出す(テーブル DL の DL3)', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }
  const moduleId = await addModule(request, `e2e_dc_${suffix}`, `削除競合 ${suffix}`, [])
  const { id } = (await (await request.post(`/api/modules/${moduleId}/records`, { headers, data: { title: 'a', vals: {} } })).json()) as { id: number }
  await page.goto(`/r/${id}`)
  await expect(page.getByRole('heading', { name: 'a', exact: true })).toBeVisible()
  expect((await request.put(`/api/records/${id}`, { headers, data: { title: 'b', body: '', vals: {}, notes: {}, tags: [], refs: {}, baseVersion: 1 } })).status()).toBe(200)
  page.once('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: '削除' }).click()
  await expect(page.getByRole('alert')).toContainText('もう一度削除してください')
  // 断りを出す時には今の内容を読み直し終えている(待たずに読む。レコードの題は箱の見出し = level 2 の先頭)
  expect(await page.getByRole('heading', { level: 2 }).first().textContent()).toBe('b')
  expect((await request.get(`/api/records/${id}`, { headers })).status()).toBe(200)
  page.once('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: '削除' }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}$`))
  expect((await request.get(`/api/records/${id}`, { headers })).status()).toBe(404)
})

test('複製: URL のモジュールと元のレコードのモジュールが違えばフォームを出さない', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }
  const moduleId = await addModule(request, `e2e_cpm_${suffix}`, `複製元 ${suffix}`, [])
  const other = await addModule(request, `e2e_cpo_${suffix}`, `ほか ${suffix}`, [])
  const { id } = (await (await request.post(`/api/modules/${moduleId}/records`, { headers, data: { title: 'a', vals: {} } })).json()) as { id: number }
  await page.goto(`/m/${other}/new?copy=${id}`)
  await expect(page.getByRole('alert')).toContainText('このモジュールのレコードではないので複製できません')
  await expect(page.getByRole('button', { name: '保存する' })).toHaveCount(0)
})

test('使えない値は、どのフィールドとタグかを出す(テーブル RW の RW5)', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const moduleId = await addModule(request, `e2e_iv_${suffix}`, `断り ${suffix}`, ['memo'])
  await page.goto(`/m/${moduleId}/new`)
  await page.getByLabel('タイトル').fill('t')
  await page.getByLabel('memo', { exact: true }).fill('x'.repeat(10_001))
  await page.getByLabel('足すタグ').fill('a,b')
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.getByRole('alert')).toContainText('使えない値: memo')
  await expect(page.getByRole('alert')).toContainText('使えないタグ: a,b')
  await expect(page.getByLabel('memo', { exact: true })).toHaveAttribute('aria-invalid', 'true')
  // 直そうとして触れても、誤りの赤い縁のまま(触れた欄の緑の縁に負けない)
  const memo = page.getByLabel('memo', { exact: true })
  await memo.focus()
  const danger = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--danger').trim())
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(danger.slice(i, i + 2), 16))
  await expect(memo).toHaveCSS('border-top-color', `rgb(${r}, ${g}, ${b})`)
})

test('削除: 開いた後にほかの人が消していれば、消せた時と同じく一覧へ移る(テーブル DL の DL2)', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }
  const moduleId = await addModule(request, `e2e_dg_${suffix}`, `削除済み ${suffix}`, [])
  const { id } = (await (await request.post(`/api/modules/${moduleId}/records`, { headers, data: { title: `消される ${suffix}`, vals: {} } })).json()) as { id: number }
  await page.goto(`/m/${moduleId}`)
  await page.getByRole('link', { name: `消される ${suffix}` }).click()
  await expect(page.getByRole('heading', { name: `消される ${suffix}` })).toBeVisible()
  expect((await request.delete(`/api/records/${id}`, { headers, data: { baseVersion: 1 } })).status()).toBe(200)
  page.once('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: '削除' }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}$`))
  await expect(page.getByText('レコードがまだありません。')).toBeVisible()
})
