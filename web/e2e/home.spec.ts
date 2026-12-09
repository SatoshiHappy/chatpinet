// ホームのウィジェット(見た目.md のホーム・テーブル VS のホームの列): 表示・棚・ホームから外す・並べ替え・「すべて見る」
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
async function savedSearches(request: APIRequestContext) {
  return ((await (await request.get('/api/saved-searches', { headers })).json()) as { savedSearches: { id: number; name: string; showOnHome: boolean }[] }).savedSearches
}

test('ウィジェット: 名前・対象のモジュール・新しい順に homeCount 件・「すべて見る」は保存条件を当てた一覧へ', async ({ page, request }) => {
  const word = `うぃじぇっと${unique()}`
  const moduleId = await addModule(request, `ウィジェットの元 ${word}`)
  for (const n of [1, 2, 3, 4]) await post(request, `/api/modules/${moduleId}/records`, { title: `${word} その${n}`, vals: {} })
  const savedId = await addWidget(request, `新しい 3 件 ${word}`, moduleId, word, 3)

  await page.goto('/')
  const widget = page.getByRole('region', { name: `新しい 3 件 ${word}` })
  await expect(widget.getByText(`ウィジェットの元 ${word}`)).toBeVisible()
  const rows = widget.getByRole('list', { name: 'レコード' }).getByRole('link')
  await expect(rows).toHaveCount(3)
  await expect(rows.first()).toContainText(`${word} その4`)
  await expect(widget.getByRole('link', { name: `${word} その1` })).toHaveCount(0)

  // 「すべて見る」= 保存条件を当てたモジュールの一覧(当てている条件のチップ。条件に当たるものを全部)。チップを押すと外す
  await widget.getByRole('link', { name: 'すべて見る' }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}\\?ss=${savedId}$`))
  const chip = page.getByRole('list', { name: '保存した条件' }).getByRole('link', { name: `新しい 3 件 ${word}(当てている。押すと外す)` })
  await expect(chip).toHaveAttribute('aria-current', 'true')
  await expect(page.getByRole('list', { name: 'レコード' }).getByRole('link')).toHaveCount(4)
  await chip.click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}$`))
  await expect(page.getByRole('list', { name: '保存した条件' }).getByRole('link', { name: `新しい 3 件 ${word}`, exact: true })).not.toHaveAttribute('aria-current')

  await page.goto('/')
  await page.getByRole('region', { name: `新しい 3 件 ${word}` }).getByRole('link', { name: new RegExp(`${word} その4`) }).click()
  await expect(page.getByRole('heading', { name: `${word} その4` })).toBeVisible()
})

test('VS9 非表示のモジュールのウィジェットは出さず、横断のウィジェットにそのレコードを出さない・横断の「すべて見る」は /all', async ({ page, request }) => {
  const word = `ひひょうじ${unique()}`
  const hidden = await addModule(request, `外すモジュール ${word}`)
  const shown = await addModule(request, `残すモジュール ${word}`)
  await post(request, `/api/modules/${hidden}/records`, { title: `${word} 外す側`, vals: {} })
  await post(request, `/api/modules/${shown}/records`, { title: `${word} 残す側`, vals: {} })
  await addWidget(request, `外す側のウィジェット ${word}`, hidden, word, 5)
  const crossId = await addWidget(request, `横断のウィジェット ${word}`, null, word, 5)
  const before = await hiddenNow(request)
  await setHidden(request, [...before, hidden])
  try {
    await page.goto('/')
    const cross = page.getByRole('region', { name: `横断のウィジェット ${word}` })
    await expect(cross.getByText('すべてのモジュール')).toBeVisible()
    // 横断の行の 2 行目はモジュール名
    await expect(cross.getByRole('link', { name: new RegExp(`${word} 残す側`) })).toContainText(`残すモジュール ${word}`)
    await expect(cross.getByRole('link', { name: new RegExp(`${word} 外す側`) })).toHaveCount(0)
    await expect(page.getByRole('region', { name: `外す側のウィジェット ${word}` })).toHaveCount(0)
    await cross.getByRole('link', { name: 'すべて見る' }).click()
    await expect(page).toHaveURL(new RegExp(`/all\\?ss=${crossId}$`))
    await expect(page.getByRole('heading', { name: 'すべてのモジュール' })).toBeVisible()
    await expect(page.getByRole('link', { name: new RegExp(`${word} 残す側`) })).toContainText(`残すモジュール ${word}`)
    await expect(page.getByRole('link', { name: new RegExp(`${word} 外す側`) })).toHaveCount(0)
  } finally {
    await setHidden(request, before)
  }
  // 戻せば出る
  await page.goto('/')
  await expect(page.getByRole('region', { name: `外す側のウィジェット ${word}` }).getByRole('link', { name: new RegExp(`${word} 外す側`) })).toBeVisible()
})

test('ごみ箱: 確かめてからホームから外す(保存条件は残る)・やめれば外さない', async ({ page, request }) => {
  const word = `はずす${unique()}`
  const moduleId = await addModule(request, `外す元 ${word}`)
  const savedId = await addWidget(request, `外すウィジェット ${word}`, moduleId, word, 3)
  await page.goto('/')
  const widget = page.getByRole('region', { name: `外すウィジェット ${word}` })
  const trash = widget.getByRole('button', { name: `外すウィジェット ${word}をホームから外す` })

  page.once('dialog', (d) => void d.dismiss())
  await trash.click()
  await expect(widget).toBeVisible()

  page.once('dialog', (d) => void d.accept())
  await trash.click()
  await expect(widget).toHaveCount(0)
  const kept = (await savedSearches(request)).find((s) => s.id === savedId)
  expect(kept?.showOnHome).toBe(false)
})

test('並べ替え: 見出しだけにして、つまみ(キーボード)で動かし、「完了」で保存する', async ({ page, request }) => {
  const word = `ならべ${unique()}`
  const moduleId = await addModule(request, `並べる元 ${word}`)
  await addWidget(request, `前 ${word}`, moduleId, word, 3)
  await addWidget(request, `後 ${word}`, moduleId, word, 3)
  const order = async () => (await page.getByRole('region').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).filter((n) => n?.endsWith(word))

  await page.goto('/')
  await expect(page.getByRole('region', { name: `後 ${word}` })).toBeVisible()
  expect(await order()).toEqual([`前 ${word}`, `後 ${word}`])

  await page.getByRole('button', { name: '並べ替え' }).click()
  // 見出しだけ(棚と「すべて見る」とごみ箱を出さない)
  await expect(page.getByRole('region', { name: `後 ${word}` }).getByRole('link', { name: 'すべて見る' })).toHaveCount(0)
  const grip = page.getByRole('button', { name: `後 ${word}を動かす(上下の矢印のキーでも動く)` })
  await grip.focus()
  await page.keyboard.press('ArrowUp')
  await expect(grip).toBeFocused()
  await expect(page.getByRole('status')).toContainText(`後 ${word}を `)
  expect(await order()).toEqual([`後 ${word}`, `前 ${word}`])
  await page.getByRole('button', { name: '完了' }).click()
  await expect(page.getByRole('button', { name: '並べ替え' })).toBeVisible()

  // 開き直しても動かした順(保存された)
  await page.reload()
  await expect(page.getByRole('region', { name: `前 ${word}` })).toBeVisible()
  expect(await order()).toEqual([`後 ${word}`, `前 ${word}`])
  const names = (await savedSearches(request)).map((s) => s.name).filter((n) => n.endsWith(word))
  expect(names).toEqual([`後 ${word}`, `前 ${word}`])
})

test('棚は 5 件ずつ縦に束ね(束の頭は点線なし)、行の題の左にモジュールの色の縦線(色が無ければ灰・読み上げない)', async ({ page, request }) => {
  const word = `たて${unique()}`
  const colored = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `縦線 ${word}`, color: 'teal' })
  const plain = await addModule(request, `縦線なし ${word}`)
  for (let i = 1; i <= 7; i++) await post(request, `/api/modules/${colored}/records`, { title: `${word} その${i}`, vals: {} })
  await post(request, `/api/modules/${plain}/records`, { title: `${word} 灰`, vals: {} })
  await addWidget(request, `縦線 ${word}`, colored, word, 10)
  await page.goto('/')
  const rows = page.getByRole('region', { name: `縦線 ${word}` }).getByRole('list', { name: 'レコード' }).locator(':scope > li')
  await expect(rows).toHaveCount(7)
  const top = (i: number) => rows.nth(i).evaluate((el) => getComputedStyle(el).borderTopStyle)
  expect([await top(0), await top(1), await top(4), await top(5), await top(6)]).toEqual(['none', 'dotted', 'dotted', 'none', 'dotted'])
  // 縦線 = 行のモジュールの色(--mc-teal-fg #1f737b)。リンクの名前は題だけ
  const bar = (link: ReturnType<typeof page.getByRole>) => link.locator('span[aria-hidden="true"]').first()
  const first = rows.first().getByRole('link')
  await expect(first).toHaveAccessibleName(new RegExp(`^${word} その7`))
  await expect(bar(first)).toHaveCSS('background-color', 'rgb(31, 115, 123)')
  // 色を選んでいないモジュールの行は灰(--mc-unset-fg #5d6561)
  await page.goto(`/m/${plain}`)
  await expect(bar(page.getByRole('link', { name: new RegExp(`${word} 灰`) }))).toHaveCSS('background-color', 'rgb(93, 101, 97)')
})
