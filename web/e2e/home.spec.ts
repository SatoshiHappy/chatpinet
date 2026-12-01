// ホームのウィジェット(v1 の画面仕様の「ホーム」・テーブル VS のホームの列。線 2B)
import { expect, test, type APIRequestContext } from '@playwright/test'
import { CONTRACT_VERSION, CONTRACT_VERSION_HEADER } from '../shared/contract-version'

const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }

async function post(request: APIRequestContext, path: string, data: unknown) {
  const res = await request.post(path, { headers, data })
  expect(res.status(), `${path} ${await res.text()}`).toBe(201)
  return ((await res.json()) as { id: number }).id
}
const unique = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
const addModule = (request: APIRequestContext, label: string) => post(request, '/api/modules', { name: `e2e_${unique()}`, label })
/** タイトルに語を含むレコードを探す保存条件(ホームに出す) */
const addWidget = (request: APIRequestContext, name: string, moduleId: number | null, word: string, homeCount: number) =>
  post(request, '/api/saved-searches', { name, moduleId, condition: { op: 'and', children: [{ op: 'contains', field: 'title', value: word }] }, showOnHome: true, homeCount })
async function me(request: APIRequestContext) {
  return ((await (await request.get('/api/me', { headers })).json()) as { id: number }).id
}
async function setHidden(request: APIRequestContext, moduleIds: number[]) {
  const res = await request.put(`/api/users/${await me(request)}/hidden-modules`, { headers, data: { moduleIds } })
  expect(res.status()).toBe(200)
}
async function hiddenNow(request: APIRequestContext) {
  const { users } = (await (await request.get('/api/users', { headers })).json()) as { users: { id: number; hiddenModuleIds: number[] }[] }
  const id = await me(request)
  return users.find((u) => u.id === id)?.hiddenModuleIds ?? []
}

test('ウィジェット: 名前・対象のモジュール・新しい順に homeCount 件・「すべて見る」は保存条件を有効にした一覧へ', async ({ page, request }) => {
  const word = `うぃじぇっと${unique()}`
  const moduleId = await addModule(request, `ウィジェットの元 ${word}`)
  for (const n of [1, 2, 3]) await post(request, `/api/modules/${moduleId}/records`, { title: `${word} その${n}`, vals: {} })
  const savedId = await addWidget(request, `新しい 2 件 ${word}`, moduleId, word, 2)

  await page.goto('/')
  const widget = page.getByRole('region', { name: `新しい 2 件 ${word}` })
  await expect(widget.getByText(`ウィジェットの元 ${word}`)).toBeVisible()
  await expect(widget.getByRole('listitem')).toHaveCount(2)
  await expect(widget.getByRole('link', { name: `${word} その3` })).toBeVisible()
  await expect(widget.getByRole('link', { name: `${word} その2` })).toBeVisible()
  const all = widget.getByRole('link', { name: /すべて見る/ })
  await expect(all).toHaveText('すべて見る(3 件)')
  await expect(all).toHaveAttribute('href', `/m/${moduleId}?ss=${savedId}`)
  await widget.getByRole('link', { name: `${word} その3` }).click()
  await expect(page.getByRole('heading', { name: `${word} その3` })).toBeVisible()
})

test('VS9 非表示のモジュールのウィジェットは出さず、横断のウィジェットにそのレコードを出さない', async ({ page, request }) => {
  const word = `ひひょうじ${unique()}`
  const hidden = await addModule(request, `外すモジュール ${word}`)
  const shown = await addModule(request, `残すモジュール ${word}`)
  await post(request, `/api/modules/${hidden}/records`, { title: `${word} 外す側`, vals: {} })
  await post(request, `/api/modules/${shown}/records`, { title: `${word} 残す側`, vals: {} })
  await addWidget(request, `外す側のウィジェット ${word}`, hidden, word, 5)
  await addWidget(request, `横断のウィジェット ${word}`, null, word, 5)
  const before = await hiddenNow(request)
  await setHidden(request, [...before, hidden])
  try {
    await page.goto('/')
    const cross = page.getByRole('region', { name: `横断のウィジェット ${word}` })
    await expect(cross.getByText('すべてのモジュール')).toBeVisible()
    await expect(cross.getByRole('link', { name: `${word} 残す側` })).toBeVisible()
    await expect(cross.getByRole('link', { name: `${word} 外す側` })).toHaveCount(0)
    await expect(cross.getByRole('link', { name: /すべて見る/ })).toHaveAttribute('href', /^\/all\?ss=\d+$/)
    await expect(page.getByRole('region', { name: `外す側のウィジェット ${word}` })).toHaveCount(0)
  } finally {
    await setHidden(request, before)
  }
  // 戻せば出る
  await page.goto('/')
  await expect(page.getByRole('region', { name: `外す側のウィジェット ${word}` }).getByRole('link', { name: `${word} 外す側` })).toBeVisible()
})
