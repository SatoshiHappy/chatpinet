// ホームの共通の段: 画面下部のメニュー(データモデル §2 の 17・テーブル TB)とスクロールで隠れる上下の帯(見た目.md のホーム)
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

async function me(request: APIRequestContext) {
  return ((await (await request.get('/api/me', { headers })).json()) as { id: number }).id
}
async function setTabs(request: APIRequestContext, moduleIds: number[]) {
  const res = await request.put(`/api/users/${await me(request)}/tab-modules`, { headers, data: { moduleIds } })
  expect(res.status(), await res.text()).toBe(200)
}

test.afterEach(async ({ request }) => setTabs(request, []))

test('BT1 BT3 BT4 BT5 画面下部のメニュー: 選んだ順に出し、押すと一覧を開いて今のモジュールを示す・レコードの画面はそのモジュールを true で示す・管理の画面には出さない', async ({ page, request }) => {
  const suffix = unique()
  const first = await addModule(request, `タブ一 ${suffix}`, { icon: 'coffee', color: 'teal' })
  const second = await addModule(request, `タブ二 ${suffix}`)
  await setTabs(request, [second, first])

  await page.goto('/')
  const tabs = page.getByRole('navigation', { name: '画面下部のメニュー' })
  // 左端はいつもホーム(ホームではホームが今の画面)
  await expect(tabs.getByRole('link')).toHaveText(['ホーム', `タブ二 ${suffix}`, `タブ一 ${suffix}`])
  await expect(tabs.locator('[aria-current]')).toHaveText('ホーム')

  await tabs.getByRole('link', { name: `タブ一 ${suffix}` }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${first}$`))
  await expect(page.getByRole('heading', { name: `タブ一 ${suffix}` })).toBeVisible()
  await expect(tabs.getByRole('link', { name: `タブ一 ${suffix}` })).toHaveAttribute('aria-current', 'page')
  await expect(tabs.getByRole('link', { name: `タブ二 ${suffix}` })).not.toHaveAttribute('aria-current')

  // レコードの画面: メニューを出し、そのモジュールは true(今の画面はその一覧ではない)・ホームとほかは付けない
  const recordId = await post(request, `/api/modules/${first}/records`, { title: `タブの中 ${suffix}`, vals: {} })
  await page.goto(`/r/${recordId}`)
  await expect(page.getByRole('heading', { name: `タブの中 ${suffix}` })).toBeVisible()
  await expect(tabs.getByRole('link', { name: `タブ一 ${suffix}` })).toHaveAttribute('aria-current', 'true')
  await expect(tabs.getByRole('link', { name: 'ホーム' })).not.toHaveAttribute('aria-current')
  await expect(tabs.getByRole('link', { name: `タブ二 ${suffix}` })).not.toHaveAttribute('aria-current')

  // 起きない: 横断の一覧・管理・設定にはメニューを出さない(表 BT)
  for (const path of ['/all', `/admin/m/${first}`, '/settings']) {
    await page.goto(path)
    await expect(page.getByRole('main')).toBeVisible()
    await expect(page.getByRole('navigation', { name: '画面下部のメニュー' })).toHaveCount(0)
  }
})

test('画面下部のメニュー: 選んでいなければホームとメニューの順の先頭 4 つまで', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'メニュー' }).click()
  const menu = page.getByRole('dialog', { name: 'モジュール' })
  await expect(menu.getByRole('navigation')).toHaveAttribute('aria-busy', 'false')
  const inMenu = (await menu.getByRole('navigation').getByRole('link').allTextContents()).slice(0, 4)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('navigation', { name: '画面下部のメニュー' }).getByRole('link')).toHaveText(['ホーム', ...inMenu])
})

test('ホームは下に送ると上下の帯が隠れ、上に戻すと出る・一覧では画面下部のメニューを隠さない(行の高さを合わせるため)', async ({ page, request }) => {
  const suffix = unique()
  const moduleId = await addModule(request, `長い一覧 ${suffix}`)
  for (let i = 0; i < 30; i++) await post(request, `/api/modules/${moduleId}/records`, { title: `行 ${i} ${suffix}`, vals: {} })
  await setTabs(request, [moduleId])
  // ホームを長くする(ウィジェットを 4 つ)
  const widgets: number[] = []
  for (let i = 0; i < 4; i++)
    widgets.push(await post(request, '/api/saved-searches', { name: `長いホーム ${i} ${suffix}`, moduleId, condition: { op: 'and', children: [] }, showOnHome: true, homeCount: 3 }))

  try {
    await page.goto('/')
    const tabs = page.getByRole('navigation', { name: '画面下部のメニュー' })
    await expect(page.getByRole('region', { name: `長いホーム 3 ${suffix}` })).toBeVisible()
    await expect(tabs).toHaveAttribute('data-hidden', 'false')
    await page.evaluate(() => window.scrollTo(0, 600))
    await expect(tabs).toHaveAttribute('data-hidden', 'true')
    await expect(page.getByRole('banner')).toHaveAttribute('data-hidden', 'true')
    await page.evaluate(() => window.scrollTo(0, 100))
    await expect(tabs).toHaveAttribute('data-hidden', 'false')
    await expect(page.getByRole('banner')).toHaveAttribute('data-hidden', 'false')

    await page.goto(`/m/${moduleId}`)
    await expect(page.getByRole('link', { name: `行 29 ${suffix}` })).toBeVisible()
    await page.evaluate(() => window.scrollTo(0, 600))
    await expect(tabs).toBeVisible()
    await expect(tabs).toHaveAttribute('data-hidden', 'false')
  } finally {
    for (const id of widgets) await request.delete(`/api/saved-searches/${id}`, { headers })
  }
})

test('設定の画面下部のメニュー: 足す・前へ(押せなくなれば隣のボタンに焦点)・外す・選ぶのをやめる。押すたびに保存する', async ({ page, request }) => {
  const suffix = unique()
  const a = await addModule(request, `設定の一 ${suffix}`, { icon: 'book-open', color: 'purple' })
  const b = await addModule(request, `設定の二 ${suffix}`)
  await setTabs(request, [a])
  const myId = await me(request)
  const stored = async () => {
    const { users } = (await (await request.get('/api/users', { headers })).json()) as { users: { id: number; tabModuleIds: number[] }[] }
    return users.find((u) => u.id === myId)?.tabModuleIds
  }

  await page.goto('/settings')
  const section = page.getByRole('region', { name: '画面下部のメニュー' })
  const chosen = section.getByRole('list', { name: '画面下部のメニュー' }).getByRole('listitem')
  await expect(chosen).toHaveText([new RegExp(`設定の一 ${suffix}`)])

  await section.getByRole('button', { name: `設定の二 ${suffix}を足す` }).click()
  await expect(chosen).toHaveText([new RegExp(`設定の一 ${suffix}`), new RegExp(`設定の二 ${suffix}`)])
  await expect.poll(stored).toEqual([a, b])

  // 先頭へ動かすと「前へ」は押せなくなるので、焦点は同じ行の「後ろへ」に移る
  await section.getByRole('button', { name: `設定の二 ${suffix}を前へ` }).click()
  await expect(chosen.first()).toContainText(`設定の二 ${suffix}`)
  await expect(section.getByRole('button', { name: `設定の二 ${suffix}を後ろへ` })).toBeFocused()
  await expect(section.getByRole('status')).toHaveText(`設定の二 ${suffix}を 1 番目にしました`)
  await expect.poll(stored).toEqual([b, a])

  await section.getByRole('button', { name: `設定の一 ${suffix}を画面下部のメニューから外す` }).click()
  await expect(chosen).toHaveText([new RegExp(`設定の二 ${suffix}`)])
  await expect.poll(stored).toEqual([b])

  // ホームの画面下部のメニューに出る
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: '画面下部のメニュー' }).getByRole('link')).toHaveText(['ホーム', `設定の二 ${suffix}`])

  await page.goto('/settings')
  await section.getByRole('button', { name: /選ぶのをやめる/ }).click()
  await expect.poll(stored).toEqual([])
  await expect(section.getByRole('button', { name: /選ぶのをやめる/ })).toHaveCount(0)
})
