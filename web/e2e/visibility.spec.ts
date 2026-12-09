// テーブル VS(見え方。データモデル §2.7)。VS1・VS2 の管理の画面とメニューは線 1A、VS3〜VS8 の詳細とフォームは線 1B。
// VS3〜VS8 の定義(フィールド・選択肢・廃止・一覧の列)は API で作る
import { expect, test, type APIRequestContext } from '@playwright/test'
import { CONTRACT_VERSION, CONTRACT_VERSION_HEADER } from '../shared/contract-version'
import type { Res } from '../shared/contracts'

type Module = Res<'GET /api/modules'>['modules'][number]
const headers = { [CONTRACT_VERSION_HEADER]: CONTRACT_VERSION }

async function post<T = { id: number }>(request: APIRequestContext, path: string, data: unknown): Promise<T> {
  const res = await request.post(path, { headers, data })
  expect(res.status(), `${path} ${await res.text()}`).toBe(201)
  return (await res.json()) as T
}
const addModule = async (request: APIRequestContext, label: string) => (await post(request, '/api/modules', { name: `e2e_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`, label })).id
const addField = async (request: APIRequestContext, moduleId: number, field: Record<string, unknown>) => (await post(request, `/api/modules/${moduleId}/fields`, field)).id
const addRecord = async (request: APIRequestContext, moduleId: number, data: Record<string, unknown>) => (await post(request, `/api/modules/${moduleId}/records`, { vals: {}, ...data })).id
async function moduleDef(request: APIRequestContext, moduleId: number): Promise<Module> {
  const { modules } = (await (await request.get('/api/modules', { headers })).json()) as Res<'GET /api/modules'>
  const m = modules.find((x) => x.id === moduleId)
  if (!m) throw new Error('モジュールが無い')
  return m
}
const getRecord = async (request: APIRequestContext, id: number) => (await (await request.get(`/api/records/${id}`, { headers })).json()) as Res<'GET /api/records/:recordId'>
async function deleteRecord(request: APIRequestContext, id: number) {
  const { version } = await getRecord(request, id)
  expect((await request.delete(`/api/records/${id}`, { headers, data: { baseVersion: version } })).status()).toBe(200)
}
/** 定義を直す(廃止・一覧の列。テーブル DF) */
async function patch(request: APIRequestContext, path: string, data: unknown) {
  const res = await request.patch(path, { headers, data })
  expect(res.status(), `${path} ${await res.text()}`).toBe(200)
}
const exact = { exact: true }

test('VS1 有効なモジュールはメニューと管理の画面に出る', async ({ page }) => {
  const suffix = Date.now().toString(36)
  await page.goto('/')
  await page.getByRole('button', { name: '管理と設定' }).click()
  await page.getByRole('link', { name: 'モジュールとフィールドの管理' }).click()
  const add = page.getByRole('form', { name: 'モジュールを足す' })
  await add.getByLabel('表示名').fill(`有効 ${suffix}`)
  await add.getByLabel('名前(英小文字・数字・_)').fill(`vs1_${suffix}`)
  await add.getByRole('button', { name: '足す' }).click()
  await expect(page.getByRole('heading', { name: `有効 ${suffix}` })).toBeVisible()

  await page.getByRole('link', { name: '戻る' }).click()
  await expect(page.getByRole('list', { name: 'モジュール' }).getByRole('link', { name: new RegExp(`有効 ${suffix}`) })).toBeVisible()
  await page.goto('/')
  await page.getByRole('button', { name: 'メニュー' }).click()
  await expect(page.getByRole('dialog', { name: 'モジュール' }).getByRole('link', { name: `有効 ${suffix}` })).toBeVisible()
})

test('VS2 廃止したモジュールはメニュー・一覧・検索に出ず、管理の画面に出て廃止をやめられる', async ({ page, request }) => {
  const suffix = Date.now().toString(36)
  const label = `廃止 ${suffix}`
  const res = await request.post('/api/modules', { headers, data: { name: `vs2_${suffix}`, label } })
  const { id: moduleId } = (await res.json()) as { id: number }
  const rec = await request.post(`/api/modules/${moduleId}/records`, { headers, data: { title: `廃止の中 ${suffix}`, vals: {} } })
  const { id: recordId } = (await rec.json()) as { id: number }
  // メニューを読み込めたことを確かめる見本(廃止しないモジュール)
  const control = `残す見本 ${suffix}`
  expect((await request.post('/api/modules', { headers, data: { name: `vs2c_${suffix}`, label: control } })).status()).toBe(201)
  // 廃止の前はモジュールのページに検索の箱と保存条件のチップが出る
  const savedName = `廃止の条件 ${suffix}`
  const saved = { name: savedName, moduleId, condition: { op: 'and', children: [{ op: 'contains', field: 'title', value: `当たらない ${suffix}` }] }, showOnHome: false, homeCount: 3 }
  const savedRes = await request.post('/api/saved-searches', { headers, data: saved })
  expect(savedRes.status()).toBe(201)
  const { id: savedId } = (await savedRes.json()) as { id: number }
  await page.goto(`/m/${moduleId}`)
  await expect(page.getByRole('list', { name: '保存した条件' }).getByRole('link', { name: savedName })).toBeVisible()

  await page.goto(`/admin/m/${moduleId}`)
  await page.getByRole('button', { name: 'モジュールを廃止する' }).click()
  await expect(page.getByRole('button', { name: '廃止をやめる', exact: true })).toBeVisible()

  // メニューと検索に出ない(そのレコードも)
  await page.goto('/')
  await page.getByRole('button', { name: 'メニュー' }).click()
  await expect(page.getByRole('dialog', { name: 'モジュール' }).getByRole('navigation')).toHaveAttribute('aria-busy', 'false')
  await expect(page.getByRole('dialog', { name: 'モジュール' }).getByRole('link', { name: control })).toBeVisible()
  await expect(page.getByRole('link', { name: label })).toHaveCount(0)
  await page.getByRole('button', { name: '閉じる' }).click()
  await page.getByRole('searchbox', { name: '検索' }).fill(`廃止の中 ${suffix}`)
  await page.getByRole('button', { name: '検索' }).click()
  await expect(page.getByText('見つかりませんでした。')).toBeVisible()

  // モジュールのページとレコードは URL で開ける
  await page.goto(`/m/${moduleId}`)
  await expect(page.getByRole('heading', { name: label })).toBeVisible()
  await expect(page.getByRole('link', { name: `廃止の中 ${suffix}` })).toBeVisible()
  // 検索の箱と保存条件のチップは出さない(VS2)
  await expect(page.getByRole('searchbox', { name: '検索' })).toHaveCount(0)
  await expect(page.getByRole('list', { name: '保存した条件' })).toHaveCount(0)
  // 保存条件の URL で開いても、外す手が無いので当てずに全部を出す
  await page.goto(`/m/${moduleId}?ss=${savedId}`)
  await expect(page.getByRole('link', { name: `廃止の中 ${suffix}` })).toBeVisible()
  await expect(page.getByRole('list', { name: '保存した条件' })).toHaveCount(0)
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
  await page.getByRole('button', { name: 'メニュー' }).click()
  await expect(page.getByRole('dialog', { name: 'モジュール' }).getByRole('link', { name: label })).toBeVisible()
})

test('VS3 有効なフィールドは詳細とフォームに出る(全部の型を画面で入れて見る・一覧の列)', async ({ page, request }) => {
  const moduleId = await addModule(request, `全部の型 ${Date.now()}`)
  const memo = await addField(request, moduleId, { name: 'memo', label: 'メモ', type: 'text' })
  const price = await addField(request, moduleId, { name: 'price', label: '料金', type: 'integer' })
  await addField(request, moduleId, { name: 'score', label: '評価', type: 'rating' })
  await addField(request, moduleId, { name: 'water', label: '水風呂', type: 'tristate' })
  await addField(request, moduleId, { name: 'area', label: '地方', type: 'enum', config: { multiple: false }, options: ['関東', '東海'] })
  await addField(request, moduleId, { name: 'kinds', label: '種類', type: 'enum', config: { multiple: true }, options: ['ドライ', 'ミスト', '塩'] })
  await patch(request, `/api/fields/${memo}`, { listOrder: 0 })
  await patch(request, `/api/fields/${price}`, { listOrder: 1 })

  await page.goto(`/m/${moduleId}/new`)
  await page.getByLabel('タイトル').fill('しきじ')
  await page.getByLabel('メモ', exact).fill('静岡')
  await page.getByLabel('料金', exact).fill('1300')
  await page.getByLabel('評価', exact).selectOption({ label: '★★★★' })
  await page.getByLabel('水風呂', exact).selectOption({ label: 'あり' })
  await page.getByLabel('地方', exact).selectOption({ label: '東海' })
  await page.getByRole('checkbox', { name: 'ドライ' }).check()
  await page.getByRole('checkbox', { name: '塩' }).check()
  await page.locator('summary', { hasText: 'メモの補足' }).click()
  await page.getByLabel('メモの補足').fill('https://example.com/shikiji')
  await page.getByLabel('足すタグ').fill('静岡')
  await page.getByRole('button', { name: '足す', exact: true }).click()
  await page.getByLabel('足すタグ').fill('天然水') // 足すを押さずに保存しても入る
  await page.getByRole('button', { name: '保存する' }).click()

  await expect(page.getByRole('heading', { name: 'しきじ' })).toBeVisible()
  const detail = page.locator('main dl')
  await expect(detail.getByText('静岡', exact)).toBeVisible()
  await expect(detail.getByText('1,300', exact)).toBeVisible()
  await expect(detail.getByLabel('4 / 5', exact)).toBeVisible()
  await expect(detail.getByText('あり', exact)).toBeVisible()
  await expect(detail.getByText('東海', exact)).toBeVisible()
  await expect(detail.getByText('ドライ・塩', exact)).toBeVisible()
  // 補足はレコードの画面に出さない(値は残る = 下の編集のフォーム。見た目.md の「レコードの項目」)
  await expect(page.getByText('https://example.com/shikiji')).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'タグ' })).toHaveText(/#静岡\s*#天然水/)

  // 直すフォームに今の値が出る
  await page.getByRole('link', { name: '編集' }).click()
  await expect(page.getByLabel('料金', exact)).toHaveValue('1300')
  await expect(page.getByLabel('評価', exact)).toHaveValue('4')
  await expect(page.getByLabel('水風呂', exact)).toHaveValue('yes')
  await expect(page.getByRole('checkbox', { name: '塩' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'ミスト' })).not.toBeChecked()
  await expect(page.getByLabel('メモの補足')).toHaveValue('https://example.com/shikiji')

  // 一覧の列(list_order の順。短い値(数)は 2 行目、テキストは 3 行目)
  await page.goto(`/m/${moduleId}`)
  await expect(page.getByRole('link', { name: /しきじ/ })).toContainText('しきじ料金1,300メモ静岡')
})

test('VS4 廃止したフィールドは詳細とフォームに出ず、保存しても値が残る', async ({ page, request }) => {
  const moduleId = await addModule(request, `廃止 ${Date.now()}`)
  const live = await addField(request, moduleId, { name: 'live', label: '生きている', type: 'text' })
  const old = await addField(request, moduleId, { name: 'old', label: '古い項目', type: 'text' })
  const id = await addRecord(request, moduleId, { title: 'a', vals: { [live]: '今', [old]: '残る値' }, notes: { [old]: '残る補足' } })
  await patch(request, `/api/fields/${old}`, { archived: true })

  await page.goto(`/r/${id}`)
  await expect(page.getByText('今', exact)).toBeVisible()
  await expect(page.getByText('古い項目')).toHaveCount(0)
  await expect(page.getByText('残る値')).toHaveCount(0)
  await page.getByRole('link', { name: '編集' }).click()
  await expect(page.getByLabel('生きている', exact)).toBeVisible()
  await expect(page.getByLabel('古い項目', exact)).toHaveCount(0)
  await page.getByLabel('タイトル').fill('b')
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.getByRole('heading', { name: 'b', exact: true })).toBeVisible()
  const after = await getRecord(request, id)
  expect(after.vals).toEqual({ [live]: '今', [old]: '残る値' })
  expect(after.notes).toEqual({ [old]: '残る補足' })
})

test('VS5 有効な選択肢はフォームの候補に出る', async ({ page, request }) => {
  const moduleId = await addModule(request, `選択肢 ${Date.now()}`)
  await addField(request, moduleId, { name: 'color', label: '色', type: 'enum', config: { multiple: false }, options: ['赤', '青'] })
  await page.goto(`/m/${moduleId}/new`)
  await expect(page.getByLabel('色', exact).locator('option')).toHaveText(['未記入', '赤', '青'])
  await page.getByLabel('タイトル').fill('t')
  await page.getByLabel('色', exact).selectOption({ label: '青' })
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.locator('main dl').getByText('青', exact)).toBeVisible()
})

test('VS6 廃止した選択肢は、選んであるときだけ「廃止」と添えて出る', async ({ page, request }) => {
  const moduleId = await addModule(request, `廃止の選択肢 ${Date.now()}`)
  const color = await addField(request, moduleId, { name: 'color', label: '色', type: 'enum', config: { multiple: false }, options: ['赤', '青', '緑'] })
  const tags = await addField(request, moduleId, { name: 'tags2', label: '目じるし', type: 'enum', config: { multiple: true }, options: ['甲', '乙', '丙'] })
  const opts = (await moduleDef(request, moduleId)).fields.flatMap((f) => f.options)
  const opt = (label: string) => opts.find((o) => o.label === label)?.id ?? 0
  const id = await addRecord(request, moduleId, { title: 'a', vals: { [color]: opt('青'), [tags]: [opt('甲')] } })
  for (const label of ['青', '緑', '甲', '乙']) await patch(request, `/api/options/${opt(label)}`, { archived: true })

  await page.goto(`/r/${id}`)
  await expect(page.locator('main dl').getByText('青(廃止)', exact)).toBeVisible()
  await expect(page.locator('main dl').getByText('甲(廃止)', exact)).toBeVisible()
  await page.getByRole('link', { name: '編集' }).click()
  // 選んである廃止の選択肢(青・甲)だけ出る。選んでいない廃止(緑・乙)は出ない
  await expect(page.getByLabel('色', exact).locator('option')).toHaveText(['未記入', '赤', '青(廃止)'])
  await expect(page.getByLabel('色', exact)).toHaveValue(String(opt('青')))
  await expect(page.getByRole('group', { name: '目じるし' }).getByRole('checkbox')).toHaveCount(2)
  await expect(page.getByRole('checkbox', { name: '甲(廃止)' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: '丙' })).not.toBeChecked()
  // 外しても、保存までは候補に残る(選び直せる)
  await page.getByRole('checkbox', { name: '甲(廃止)' }).uncheck()
  await expect(page.getByRole('checkbox', { name: '甲(廃止)' })).toBeVisible()
  await page.getByRole('checkbox', { name: '丙' }).check()
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.locator('main dl').getByText('丙', exact)).toBeVisible()
  expect((await getRecord(request, id)).vals).toEqual({ [color]: opt('青'), [tags]: [opt('丙')] })
})

test('VS7 有効なレコードは関連の候補に出る(選ぶと詳細に出て、指された側に一覧が出る)', async ({ page, request }) => {
  const placeModule = await addModule(request, `場所 ${Date.now()}`)
  const moduleId = await addModule(request, `行き先 ${Date.now()}`)
  await addField(request, moduleId, { name: 'place', label: '場所', type: 'relation', config: { targetModuleId: placeModule, multiple: false } })
  await addField(request, moduleId, { name: 'near', label: '近く', type: 'relation', config: { targetModuleId: placeModule, multiple: true } })
  const ueno = await addRecord(request, placeModule, { title: '上野' })
  await addRecord(request, placeModule, { title: '浅草' })
  await addRecord(request, placeModule, { title: '神田' })

  await page.goto(`/m/${moduleId}/new`)
  await page.getByLabel('タイトル').fill('散歩')
  await expect(page.getByLabel('場所を選ぶ').locator('option')).toHaveText(['選ぶ…', '神田', '浅草', '上野'])
  await page.getByLabel('場所を選ぶ').selectOption({ label: '浅草' })
  await page.getByLabel('場所を選ぶ').selectOption({ label: '上野' }) // 1 つを指すフィールドは置き換え
  await expect(page.getByRole('list', { name: '場所で選んだもの' })).toHaveText(/上野/)
  await expect(page.getByRole('list', { name: '場所で選んだもの' }).getByRole('listitem')).toHaveCount(1)
  await page.getByLabel('近くを足す').selectOption({ label: '浅草' })
  await page.getByLabel('近くを足す').selectOption({ label: '神田' })
  await page.getByRole('button', { name: '神田を外す' }).click()
  await page.getByRole('button', { name: '保存する' }).click()

  await expect(page.getByRole('heading', { name: '散歩' })).toBeVisible()
  await expect(page.locator('main dl').getByRole('button', { name: '上野', exact: true })).toBeVisible()
  await expect(page.locator('main dl').getByRole('button', { name: '浅草', exact: true })).toBeVisible()
  await expect(page.locator('main dl').getByText('神田')).toHaveCount(0)
  await page.goto(`/r/${ueno}`)
  await expect(page.getByRole('region', { name: '関連' }).getByRole('button', { name: /散歩/ })).toBeVisible()
})

test('VS8 消したレコードは関連の候補に出ず、指してあれば「削除済み」と出る・指される側の一覧に出ない', async ({ page, request }) => {
  const placeModule = await addModule(request, `場所 ${Date.now()}`)
  const moduleId = await addModule(request, `行き先 ${Date.now()}`)
  const place = await addField(request, moduleId, { name: 'place', label: '場所', type: 'relation', config: { targetModuleId: placeModule, multiple: true } })
  const gone = await addRecord(request, placeModule, { title: '閉店した店' })
  const goneOther = await addRecord(request, placeModule, { title: '消した候補' })
  const alive = await addRecord(request, placeModule, { title: '今もある店' })
  const id = await addRecord(request, moduleId, { title: '指す側', refs: { [place]: [gone] } })
  const removed = await addRecord(request, moduleId, { title: '消した指す側', refs: { [place]: [alive] } })
  await deleteRecord(request, gone)
  await deleteRecord(request, goneOther)
  await deleteRecord(request, removed)

  await page.goto(`/r/${id}`)
  await expect(page.locator('main dl').getByText('閉店した店(削除済み)')).toBeVisible()
  await expect(page.locator('main dl').getByRole('button', { name: /閉店した店/ })).toHaveCount(0)
  await page.getByRole('link', { name: '編集' }).click()
  await expect(page.getByRole('list', { name: '場所で選んだもの' })).toContainText('閉店した店(削除済み)')
  await expect(page.getByLabel('場所を足す').locator('option')).toHaveText(['足す…', '今もある店'])
  // 消した指す先は送り返しても通る(VL14)
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.getByRole('heading', { name: '指す側' })).toBeVisible()
  expect((await getRecord(request, id)).refs.map((r) => r.recordId)).toEqual([gone])

  // 消したレコードは指される側の一覧に出ない
  await page.goto(`/r/${alive}`)
  await expect(page.getByRole('heading', { name: '今もある店' })).toBeVisible()
  await expect(page.getByText('消した指す側')).toHaveCount(0)
  // 消したレコードの詳細は開けない
  await page.goto(`/r/${gone}`)
  await expect(page.getByText('読み込めませんでした。')).toBeVisible()
})

test('VS2 廃止したモジュールのレコードは関連の候補に出ず、指してあれば「廃止」と添えて出る', async ({ page, request }) => {
  const target = await addModule(request, '店')
  const from = await addModule(request, '行き先')
  const rel = await addField(request, from, { name: 'shop', label: '店', type: 'relation', config: { targetModuleId: target, multiple: false } })
  const shop = await addRecord(request, target, { title: '廃止前の店' })
  const id = await addRecord(request, from, { title: '行く', refs: { [rel]: [shop] } })
  await patch(request, `/api/modules/${target}`, { archived: true })

  await page.goto(`/r/${id}`)
  await expect(page.getByRole('button', { name: '廃止前の店(廃止)' })).toBeVisible()
  await page.goto(`/m/${from}/new`)
  await expect(page.getByText('指す先のモジュールは廃止しています。')).toBeVisible()
  await expect(page.getByRole('combobox', { name: '店を選ぶ' })).toHaveCount(0)
})
