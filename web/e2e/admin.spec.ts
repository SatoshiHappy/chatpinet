// 管理の画面(テーブル DF を画面から): モジュール・ブロック・フィールド・選択肢を足す・直す・廃止と、廃止をやめる・並べ替え
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { CONTRACT_VERSION, CONTRACT_VERSION_HEADER } from '../shared/contract-version'

const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }
type Def = { id: number; name: string; label: string; category: string; blocks: { id: number; name: string }[]; fields: { id: number; name: string; label: string; blockId: number | null; listOrder: number | null; archived: boolean; options: { label: string; archived: boolean }[] }[] }
async function def(request: APIRequestContext, moduleId: number) {
  const { modules } = (await (await request.get('/api/modules', { headers })).json()) as { modules: Def[] }
  const m = modules.find((x) => x.id === moduleId)
  if (!m) throw new Error('モジュールが無い')
  return m
}

/** path への PATCH を、返した関数を呼ぶまで止める(保存の間の画面を見る) */
async function holdPatch(page: Page, path: string) {
  let release = () => {}
  const released = new Promise<void>((r) => (release = r))
  await page.route(`**${path}`, async (route) => {
    if (route.request().method() === 'PATCH') await released
    await route.fallback()
  })
  return release
}

/** この後に画面が送る PATCH の数 */
function countPatches(page: Page) {
  const counter = { n: 0 }
  page.on('request', (r) => {
    if (r.method() === 'PATCH') counter.n++
  })
  return counter
}

test('画面からモジュール・ブロック・フィールド・選択肢を足して直す', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  await page.goto('/admin')
  const add = page.getByRole('form', { name: 'モジュールを足す' })
  await add.getByLabel('表示名').fill(`管理 ${suffix}`)
  await add.getByLabel('名前(英小文字・数字・_)').fill(`adm_${suffix}`)
  await add.getByRole('button', { name: '足す' }).click()
  await expect(page).toHaveURL(/\/admin\/m\/\d+$/)
  const moduleId = Number(new URL(page.url()).pathname.split('/').at(-1))

  // ブロックを足す
  await page.getByPlaceholder('ブロックの名前').fill('基本')
  await page.getByRole('button', { name: 'ブロックを足す' }).click()
  await expect(page.getByRole('list', { name: 'ブロック' }).getByLabel('ブロックの名前')).toHaveValue('基本')

  // フィールドを足す(選択肢・ブロックに置く)
  await page.getByRole('link', { name: 'フィールドを足す' }).click()
  await page.getByLabel('表示名').fill('色')
  await page.getByLabel('名前(英小文字・数字・_)').fill('color')
  await page.getByLabel('型(後から変えられません)').selectOption('enum')
  await page.getByLabel('選択肢(1 行に 1 つ。後から足せます)').fill('赤\n青')
  await page.getByLabel('ブロック').selectOption({ label: '基本' })
  await page.getByRole('button', { name: '足す' }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/m/${moduleId}$`))

  // 2 つ目のフィールド(文字)を足して、上へ動かす
  await page.getByRole('link', { name: 'フィールドを足す' }).click()
  await page.getByLabel('表示名').fill('メモ')
  await page.getByLabel('名前(英小文字・数字・_)').fill('memo')
  await page.getByRole('button', { name: '足す' }).click()
  const fields = page.getByRole('list', { name: 'フィールド' })
  await expect(fields.getByRole('link')).toHaveCount(2)
  await page.getByRole('button', { name: 'メモを上へ' }).click()
  await expect(fields.getByRole('link').first()).toContainText('メモ')

  // 選択肢を足す・廃止する
  await fields.getByRole('link', { name: /色/ }).click()
  await page.getByPlaceholder('選択肢').fill('緑')
  await page.getByRole('button', { name: '選択肢を足す' }).click()
  await page.getByRole('form', { name: '選択肢 青' }).getByRole('button', { name: '廃止' }).click()
  await expect(page.getByRole('form', { name: '選択肢 青' }).getByRole('button', { name: '廃止をやめる' })).toBeVisible()

  // フィールドを廃止して、廃止をやめる
  const archive = page.getByRole('region', { name: '廃止', exact: true })
  await archive.getByRole('button', { name: 'フィールドを廃止する' }).click()
  await archive.getByRole('button', { name: '廃止をやめる', exact: true }).click()
  await expect(archive.getByRole('button', { name: 'フィールドを廃止する' })).toBeVisible()

  // 重なる名前は断りを出し、画面に留まる
  await page.getByLabel('名前(英小文字・数字・_)').fill('memo')
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.getByRole('alert')).toContainText('同じ名前がもうあります')
  await expect(page).toHaveURL(/\/admin\/f\/\d+$/)

  // フィールドを直す(ラベル・一覧の列)。保存したらモジュールの画面へ戻る
  await page.getByLabel('名前(英小文字・数字・_)').fill('color')
  await page.getByLabel('表示名').fill('カラー')
  await page.getByLabel('一覧の列に出す').check()
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/m/${moduleId}$`))
  await expect(fields.getByRole('link', { name: /カラー/ })).toContainText('一覧の列')

  const m = await def(request, moduleId)
  const color = m.fields.find((f) => f.name === 'color')
  expect(m.fields.map((f) => f.name)).toEqual(['memo', 'color'])
  expect(color).toMatchObject({ label: 'カラー', blockId: m.blocks[0]?.id, listOrder: 1, archived: false })
  expect(color?.options).toEqual([
    { id: expect.any(Number), label: '赤', color: null, sortOrder: expect.any(Number), archived: false },
    { id: expect.any(Number), label: '青', color: null, sortOrder: expect.any(Number), archived: true },
    { id: expect.any(Number), label: '緑', color: null, sortOrder: expect.any(Number), archived: false },
  ])
})

test('直す画面を開いている間にフィールドの廃止をやめても、text の値が消えない(共通の段の修正方針 #21)', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const { id: moduleId } = (await (await request.post('/api/modules', { headers, data: { name: `adm21_${suffix}`, label: `再開 ${suffix}` } })).json()) as { id: number }
  const { id: memo } = (await (await request.post(`/api/modules/${moduleId}/fields`, { headers, data: { name: 'memo', label: 'メモ', type: 'text' } })).json()) as { id: number }
  const { id: recordId } = (await (await request.post(`/api/modules/${moduleId}/records`, { headers, data: { title: 'a', vals: { [memo]: '残る' } } })).json()) as { id: number }
  expect((await request.patch(`/api/fields/${memo}`, { headers, data: { archived: true } })).status()).toBe(200)

  // 廃止したまま直す画面を開く(メモの入力欄は出ない)
  await page.goto(`/r/${recordId}/edit`)
  await expect(page.getByLabel('タイトル')).toHaveValue('a')
  await expect(page.getByLabel('メモ')).toHaveCount(0)

  // 開いている間に、ほかの所(管理の画面・AI)で廃止をやめる
  expect((await request.patch(`/api/fields/${memo}`, { headers, data: { archived: false } })).status()).toBe(200)

  // 直す画面に戻ると定義を読み直す(TanStack Query の画面に戻ったときの読み直し)。読み直した後に保存する
  const refetched = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/modules' && r.request().method() === 'GET')
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
  await refetched
  await page.getByLabel('タイトル').fill('b')
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.getByRole('heading', { name: 'b', exact: true })).toBeVisible()

  const after = (await (await request.get(`/api/records/${recordId}`, { headers })).json()) as { vals: Record<string, unknown> }
  expect(after.vals).toEqual({ [memo]: '残る' })
})

test('直す画面は変えたキーだけを送り、保存したら戻る(開いている間にほかの所で変えた定義を古い値で戻さない)', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const { id: moduleId } = (await (await request.post('/api/modules', { headers, data: { name: `admk_${suffix}`, label: `重ね ${suffix}` } })).json()) as { id: number }
  const { id: memo } = (await (await request.post(`/api/modules/${moduleId}/fields`, { headers, data: { name: 'memo', label: 'メモ', type: 'text' } })).json()) as { id: number }

  await page.goto(`/admin/f/${memo}`)
  await expect(page.getByLabel('表示名')).toHaveValue('メモ')
  // 開いている間に、ほかの所(AI)が名前と一覧の列を変える。こちらは説明だけを変えて保存する
  expect((await request.patch(`/api/fields/${memo}`, { headers, data: { name: 'note', listOrder: 3 } })).status()).toBe(200)
  const release = await holdPatch(page, `/api/fields/${memo}`)
  await page.getByLabel('説明(AI に渡す。何を入れるか・単位)').fill('自由に書く')
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.getByLabel('表示名')).toBeDisabled()
  release()
  await expect(page).toHaveURL(new RegExp(`/admin/m/${moduleId}$`))
  const field = (await def(request, moduleId)).fields.find((f) => f.id === memo)
  expect(field).toMatchObject({ name: 'note', listOrder: 3, label: 'メモ' })
  expect((field as { description?: string } | undefined)?.description).toBe('自由に書く')

  // 開き直すと今の定義を出す。何も変えずに保存すると送らずに戻る
  await page.goto(`/admin/f/${memo}`)
  await expect(page.getByLabel('名前(英小文字・数字・_)')).toHaveValue('note')
  await expect(page.getByLabel('一覧の列の並び(小さいほど左)')).toHaveValue('3')
  const patches = countPatches(page)
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/m/${moduleId}$`))
  expect(patches.n).toBe(0)
})

test('モジュールを直す画面: 変えたキーだけを送り、保存の間は入力を止め、保存したら一覧へ戻る', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const { id: moduleId } = (await (await request.post('/api/modules', { headers, data: { name: `admm_${suffix}`, label: `直す ${suffix}` } })).json()) as { id: number }
  const form = page.getByRole('form', { name: 'モジュール' })

  await page.goto(`/admin/m/${moduleId}`)
  await expect(form.getByLabel('表示名')).toHaveValue(`直す ${suffix}`)
  // 開いている間に、ほかの所(AI)が表示名を変える。こちらは分類だけを変えて保存する(保存は遅らせて、その間の入力を見る)
  expect((await request.patch(`/api/modules/${moduleId}`, { headers, data: { label: `AI ${suffix}` } })).status()).toBe(200)
  const release = await holdPatch(page, `/api/modules/${moduleId}`)
  await form.getByLabel('分類').fill('旅')
  await form.getByRole('button', { name: '保存する' }).click()
  await expect(form.getByLabel('表示名')).toBeDisabled()
  release()
  await expect(page).toHaveURL(/\/admin$/)
  expect(await def(request, moduleId)).toMatchObject({ label: `AI ${suffix}`, category: '旅' })

  // 開き直すと今の定義を出す。何も変えずに保存すると送らずに戻る
  await page.goto(`/admin/m/${moduleId}`)
  await expect(form.getByLabel('表示名')).toHaveValue(`AI ${suffix}`)
  const patches = countPatches(page)
  await form.getByRole('button', { name: '保存する' }).click()
  await expect(page).toHaveURL(/\/admin$/)
  expect(patches.n).toBe(0)
})
