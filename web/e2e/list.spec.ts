// 一覧の画面(見た目.md の「画面: 一覧とレコード」)。表 LP(ページ)・表 LM(長押しのメニュー)の各行を通す。
// 行の値・絞り込み・チップの規則は lib の単体テスト(表 LV・FL・FA・FV・SC)
import { expect, test, type APIRequestContext } from '@playwright/test'
import { headers, post, unique } from './helpers'

/** 一覧の列(list_order)を持つフィールドを足す */
async function listField(request: APIRequestContext, moduleId: number, data: Record<string, unknown>, listOrder: number) {
  const id = await post(request, `/api/modules/${moduleId}/fields`, { name: `f_${unique()}`, ...data })
  expect((await request.patch(`/api/fields/${id}`, { headers, data: { listOrder } })).status()).toBe(200)
  return id
}

test('LP5 9 件ずつのページ: ‹ › と下の帯で替える・端では押せない・行は 題 / 短い値 / テキスト', async ({ page, request }) => {
  const word = `ぺーじ${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `ページ ${word}` })
  const area = await listField(request, moduleId, { label: '地域', type: 'enum', config: { multiple: false }, options: ['静岡'] }, 1)
  const outdoor = await listField(request, moduleId, { label: '外気浴', type: 'tristate' }, 2)
  const memo = await listField(request, moduleId, { label: '水風呂', type: 'text' }, 3)
  const fields = ((await (await request.get('/api/modules', { headers })).json()) as { modules: { id: number; fields: { id: number; options: { id: number }[] }[] }[] }).modules.find(
    (m) => m.id === moduleId,
  )!.fields
  const shizuoka = fields.find((f) => f.id === area)!.options[0]!.id
  for (let n = 1; n <= 21; n++) await post(request, `/api/modules/${moduleId}/records`, { title: `${word} ${String(n).padStart(2, '0')}`, vals: { [area]: shizuoka, [outdoor]: 'yes', [memo]: '16℃' } })

  await page.goto(`/m/${moduleId}`)
  const pager = page.getByRole('region', { name: 'レコード' })
  await expect(pager.getByText('/ 3 ページ')).toBeVisible()
  await expect(pager.getByText('(21 件)')).toBeVisible()
  const first = pager.getByRole('group', { name: '1 / 3' })
  await expect(first.getByRole('link')).toHaveCount(9)
  // 行 = 題・項目名と値の組
  const row = first.getByRole('link').first()
  await expect(row).toContainText(`${word} 21`)
  await expect(row).toContainText('地域静岡')
  await expect(row).toContainText('外気浴あり')
  await expect(row).toContainText('水風呂16℃')

  await expect(pager.getByRole('button', { name: '前のページ' })).toBeDisabled()
  await pager.getByRole('button', { name: '次のページ' }).click()
  await expect(pager.getByRole('status')).toHaveText('2 / 3 ページ')
  await pager.getByRole('button', { name: '次の 9 件 ›' }).click()
  await expect(pager.getByRole('status')).toHaveText('3 / 3 ページ')
  await expect(pager.getByRole('button', { name: '次のページ' })).toBeDisabled()
  await expect(pager.getByRole('group', { name: '3 / 3' }).getByRole('link')).toHaveCount(3)
  await expect(pager.getByRole('group', { name: '3 / 3' }).getByRole('link').first()).toBeInViewport()
  // 下まで読んでからページを替えると一覧の頭へ戻す。頭は画面の上の端から 32px(--top-gap)の所に止める(iOS 26 の上の端のぼかしを避ける)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await pager.getByRole('button', { name: '前のページ' }).click()
  await expect(pager.getByRole('status')).toHaveText('2 / 3 ページ')
  await expect.poll(async () => Math.round((await page.locator('.pager').boundingBox())!.y)).toBe(32)
  // 上のバーの中身も上の端から 32px 下げる
  expect(await page.locator('.topbar').evaluate((el) => getComputedStyle(el).paddingTop)).toBe('32px')
  // 設定のメニューは歯車のボタンの下に開く(上の端の余白の分だけ下げる。ボタンに重ねない)。メニューは画面の頭に対して置くので、画面の頭へ戻してから
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect.poll(async () => (await page.locator('.topbar').boundingBox())!.y).toBe(0)
  await page.getByRole('button', { name: '管理と設定' }).click()
  const gear = (await page.getByRole('button', { name: '管理と設定' }).boundingBox())!
  expect((await page.locator('.popover-menu').boundingBox())!.y).toBeGreaterThanOrEqual(gear.y + gear.height)
})

test('LM1 LM3 LM4 LM5 LM6 LM7 LM9 長押し(右クリック)のメニュー: 編集・複製へ移る・確かめてから削除すると一覧から消える', async ({ page, request }) => {
  const word = `ながおし${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `長押し ${word}` })
  const keep = await post(request, `/api/modules/${moduleId}/records`, { title: `${word} 残す`, vals: {} })
  await post(request, `/api/modules/${moduleId}/records`, { title: `${word} 消す`, vals: {} })

  await page.goto(`/m/${moduleId}`)
  // 指の長押し: 0.5 秒押さえて離すと開き、離して続くクリックでは行を開かず、メニューも閉じない
  const keepRow = page.getByRole('link', { name: new RegExp(`${word} 残す`) })
  await keepRow.dispatchEvent('pointerdown', { button: 0, pointerType: 'touch', clientX: 100, clientY: 300 })
  const menu = page.getByRole('dialog', { name: `${word} 残す` })
  await expect(menu).toBeVisible()
  await keepRow.evaluate((el) => {
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }))
    ;(el as HTMLElement).click()
  })
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}$`))
  await expect(menu).toBeVisible()
  await menu.getByRole('button', { name: '閉じる' }).click()
  await expect(menu).toHaveCount(0)

  await keepRow.click({ button: 'right' })
  await menu.getByRole('link', { name: '複製' }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}/new\\?copy=${keep}$`))
  await page.goBack()
  // 中のリンクを押した時点でメニューは閉じている(次の画面が描かれる前に戻っても開いたままにしない)
  await expect(menu).toHaveCount(0)
  await keepRow.click({ button: 'right' })
  await menu.getByRole('link', { name: '編集' }).click()
  await expect(page).toHaveURL(new RegExp(`/r/${keep}/edit$`))
  await page.goBack()
  await expect(menu).toHaveCount(0)

  // 削除: やめれば消さない・確かめれば消えて、メニューが閉じる
  const gone = page.getByRole('link', { name: new RegExp(`${word} 消す`) })
  const goneMenu = page.getByRole('dialog', { name: `${word} 消す` })
  await gone.click({ button: 'right' })
  page.once('dialog', (d) => void d.dismiss())
  await goneMenu.getByRole('button', { name: '削除' }).click()
  await goneMenu.getByRole('button', { name: '閉じる' }).click()
  await expect(gone).toBeVisible()
  await gone.click({ button: 'right' })
  page.once('dialog', (d) => void d.accept())
  await goneMenu.getByRole('button', { name: '削除' }).click()
  await expect(goneMenu).toHaveCount(0)
  await expect(gone).toHaveCount(0)
  await expect(keepRow).toBeVisible()
})

test('横断の一覧: 行にモジュール名を添える', async ({ page, request }) => {
  const word = `おうだん${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `横断 ${word}` })
  await post(request, `/api/modules/${moduleId}/records`, { title: `${word} 行`, vals: {} })
  const saved = await post(request, '/api/saved-searches', {
    name: `横断 ${word}`,
    moduleId: null,
    condition: { op: 'and', children: [{ op: 'contains', field: 'title', value: word }] },
    showOnHome: false,
    homeCount: 3,
  })

  await page.goto(`/all?ss=${saved}`)
  const row = page.getByRole('list', { name: 'レコード' }).getByRole('link')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText(`${word} 行`)
  await expect(row).toContainText(`横断 ${word}`)
})

test('絞り込み: 条件を足して当てる(数の札・URL に残る)・保存するとチップに並ぶ・全部外す', async ({ page, request }) => {
  const word = `しぼり${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `絞り込み ${word}` })
  const area = await listField(request, moduleId, { label: '地域', type: 'enum', config: { multiple: false }, options: ['静岡', '東京'] }, 1)
  const modules = ((await (await request.get('/api/modules', { headers })).json()) as { modules: { id: number; fields: { id: number; options: { id: number; label: string }[] }[] }[] }).modules
  const options = modules.find((m) => m.id === moduleId)!.fields.find((f) => f.id === area)!.options
  await post(request, `/api/modules/${moduleId}/records`, { title: `${word} 静岡の`, vals: { [area]: options[0]!.id } })
  await post(request, `/api/modules/${moduleId}/records`, { title: `${word} 東京の`, vals: { [area]: options[1]!.id } })

  await page.goto(`/m/${moduleId}`)
  await page.getByRole('button', { name: '絞り込み', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '絞り込み' })
  await dialog.getByRole('button', { name: '条件を足す' }).click()
  const cond = page.getByRole('dialog', { name: '条件を足す' })
  await cond.getByLabel('項目').selectOption({ label: '地域' })
  await expect(cond.getByRole('button', { name: '足す', exact: true })).toBeDisabled()
  await cond.getByLabel('値').selectOption({ label: '静岡' })
  await cond.getByRole('button', { name: '足す', exact: true }).click()
  await expect(dialog.getByRole('list', { name: '条件(全部に当てはまるもの)' })).toHaveText('地域 が 静岡')
  await dialog.getByRole('button', { name: '当てる' }).click()

  await expect(page).toHaveURL(/\?f=/)
  await expect(page.getByRole('button', { name: '絞り込み(1 件の条件)' })).toBeVisible()
  const rows = page.getByRole('list', { name: 'レコード' }).getByRole('link')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText(`${word} 静岡の`)

  // 保存: 名前を付けると条件を当てた一覧(?ss=)へ移り、チップに並ぶ
  await page.getByRole('button', { name: '絞り込み(1 件の条件)' }).click()
  await dialog.getByRole('button', { name: '保存' }).click()
  const save = page.getByRole('dialog', { name: 'この条件を保存' })
  await save.getByLabel('名前').fill(`静岡だけ ${word}`)
  await save.getByRole('button', { name: '保存' }).click()
  await expect(page).toHaveURL(/\?ss=\d+$/)
  await expect(page.getByRole('list', { name: '保存した条件' }).getByRole('link', { name: `静岡だけ ${word}(当てている。押すと外す)` })).toBeVisible()
  await expect(rows).toHaveCount(1)

  // 全部外す: 条件の無い一覧へ
  await page.getByRole('button', { name: '絞り込み(1 件の条件)' }).click()
  await dialog.getByRole('button', { name: '全部外す' }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}$`))
  await expect(rows).toHaveCount(2)
  await expect(page.getByRole('button', { name: '絞り込み', exact: true })).toBeVisible()

  const saved = ((await (await request.get('/api/saved-searches', { headers })).json()) as { savedSearches: { id: number; name: string }[] }).savedSearches.find((s) => s.name === `静岡だけ ${word}`)
  if (saved !== undefined) await request.delete(`/api/saved-searches/${saved.id}`, { headers })
})

test('LP1 LP2 LP3 LP4 読み込み中・読めない・0 件・1 ページ: どれも追加を出す', async ({ page, request }) => {
  const word = `からっぽ${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `空 ${word}` })
  const add = page.getByRole('link', { name: '追加' })
  const list = `**/api/modules/${moduleId}/records`

  // LP1: 応答を待たせる
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.route(list, async (route) => {
    await held
    await route.continue()
  })
  await page.goto(`/m/${moduleId}`)
  await expect(page.getByText('読み込み中…')).toBeVisible()
  await expect(add).toBeVisible()
  release()
  // LP3: 何も当てていない 0 件
  await expect(page.getByText('レコードがまだありません。')).toBeVisible()
  await expect(add).toBeVisible()
  await page.unroute(list)

  // LP2: 読めない
  await page.route(list, (route) => route.fulfill({ status: 500, body: '{}' }))
  await page.reload()
  await expect(page.getByText('読み込めませんでした。')).toBeVisible()
  await expect(add).toBeVisible()
  await page.unroute(list)

  // LP4: 1〜9 件は 1 ページ。下の帯を出さず、‹ › は押せない
  await Promise.all(Array.from({ length: 9 }, (_, i) => post(request, `/api/modules/${moduleId}/records`, { title: `${word} ${i + 1}`, vals: {} })))
  await page.reload()
  const pager = page.getByRole('region', { name: 'レコード' })
  await expect(pager.getByText('/ 1 ページ')).toBeVisible()
  await expect(pager.getByText('(9 件)')).toBeVisible()
  await expect(pager.getByRole('button', { name: '前のページ' })).toBeDisabled()
  await expect(pager.getByRole('button', { name: '次のページ' })).toBeDisabled()
  await expect(pager.getByRole('button', { name: '次の 9 件 ›' })).toHaveCount(0)

  // LP3: 絞り込みを当てて 0 件
  await page.goto(`/m/${moduleId}?f=${encodeURIComponent(JSON.stringify({ l: [{ op: 'text', value: `無い${word}` }], s: null, d: 'desc' }))}`)
  await expect(page.getByText('当たるレコードはありません。')).toBeVisible()
  await expect(add).toBeVisible()
})

test('LP6 条件で探して全部の数が出した数より多いと、一覧の下に断りを出す', async ({ page, request }) => {
  const word = `おおい${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `多い ${word}` })
  await post(request, `/api/modules/${moduleId}/records`, { title: `${word} 1`, vals: {} })
  // 201 件を作る代わりに、応答の全部の数だけを増やす(出し方だけを見る)
  await page.route('**/api/records/query', async (route) => {
    const res = await route.fetch()
    const body = (await res.json()) as { records: unknown[]; total: number }
    await route.fulfill({ response: res, json: { ...body, total: 250 } })
  })
  await page.goto(`/m/${moduleId}?f=${encodeURIComponent(JSON.stringify({ l: [{ op: 'text', value: word }], s: null, d: 'desc' }))}`)
  await expect(page.getByText('先頭の 1 件を出しています(全部で 250 件)。')).toBeVisible()
})

test('LM2 LM9 短く押す・動かすとメニューを出さない(押しただけなら行を開く)・外を押す・Esc で閉じる', async ({ page, request }) => {
  const word = `みじかく${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `短く ${word}` })
  const id = await post(request, `/api/modules/${moduleId}/records`, { title: `${word} 行`, vals: {} })
  await page.goto(`/m/${moduleId}`)
  const row = page.getByRole('link', { name: new RegExp(`${word} 行`) })
  const menu = page.getByRole('dialog', { name: `${word} 行` })

  // 押さえたまま 10px より動かす(スクロール)と、0.5 秒たっても出さない
  await row.dispatchEvent('pointerdown', { button: 0, pointerType: 'touch', clientX: 100, clientY: 300 })
  await row.dispatchEvent('pointermove', { pointerType: 'touch', clientX: 100, clientY: 320 })
  await page.waitForTimeout(700)
  await expect(menu).toHaveCount(0)
  await row.dispatchEvent('pointerup', { pointerType: 'touch' })

  // 外を押す・Esc で閉じる
  await row.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await page.mouse.click(5, 5)
  await expect(menu).toHaveCount(0)
  await row.click({ button: 'right' })
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)

  // 0.5 秒より前に離す(指のタップ)と、押しただけ = 行を開く(続くクリックを捨てない)
  await row.tap()
  await expect(page).toHaveURL(new RegExp(`/r/${id}$`))
})

test('LM8 削除: 読み直した後にほかの人が直していれば断りを出し、消さない', async ({ page, request }) => {
  const word = `きょうごう${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `競合 ${word}` })
  const id = await post(request, `/api/modules/${moduleId}/records`, { title: `${word} 行`, vals: {} })
  // バージョンを 2 にしておく(1 つ古い = 1 が送れるバージョンになる。同じ内容の保存はバージョンを上げない = RW8 なので本文を変える)
  const put = await request.put(`/api/records/${id}`, { headers, data: { title: `${word} 行`, body: '直した', vals: {}, notes: {}, tags: [], refs: {}, baseVersion: 1 } })
  expect(put.status(), await put.text()).toBe(200)
  // 読み直しの応答のバージョンを 1 つ古くする(読んだ後にほかの人が直したのと同じ)
  await page.route(`**/api/records/${id}`, async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    const res = await route.fetch()
    const body = (await res.json()) as { version: number }
    await route.fulfill({ response: res, json: { ...body, version: body.version - 1 } })
  })
  await page.goto(`/m/${moduleId}`)
  const row = page.getByRole('link', { name: new RegExp(`${word} 行`) })
  await row.click({ button: 'right' })
  const menu = page.getByRole('dialog', { name: `${word} 行` })
  page.once('dialog', (d) => void d.accept())
  await menu.getByRole('button', { name: '削除' }).click()
  await expect(menu.getByRole('alert')).toHaveText('ほかの人がちょうど直しました。もう一度お試しください。')
  expect((await request.get(`/api/records/${id}`, { headers })).status()).toBe(200)
  await menu.getByRole('button', { name: '閉じる' }).click()
  await expect(row).toBeVisible()
})

test('LM7 絞った一覧(?f=)でも、消すと行が一覧から消えてメニューが閉じる(条件で探す一覧の読み直しを待つ)', async ({ page, request }) => {
  const word = `しぼりけす${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `絞り削除 ${word}` })
  const id = await post(request, `/api/modules/${moduleId}/records`, { title: `${word} 行`, vals: {} })
  const f = JSON.stringify({ l: [{ op: 'contains', field: 'title', value: word }], s: null, d: 'desc' })
  await page.goto(`/m/${moduleId}?${new URLSearchParams({ f })}`)
  const row = page.getByRole('link', { name: new RegExp(`${word} 行`) })
  await row.click({ button: 'right' })
  const menu = page.getByRole('dialog', { name: `${word} 行` })
  page.once('dialog', (d) => void d.accept())
  await menu.getByRole('button', { name: '削除' }).click()
  await expect(menu).toBeHidden()
  // 条件で探す一覧からも行が消える(読み直しの描き直しはメニューが閉じた少し後になりうるので、消えるのを待つ)
  await expect(row).toHaveCount(0)
  expect((await request.get(`/api/records/${id}`, { headers })).status()).toBe(404)
})

test('LM7 検索の結果でも、消すと行が結果から消えてメニューが閉じる(検索の読み直しを待つ)', async ({ page, request }) => {
  const word = `さがしけす${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `検索削除 ${word}` })
  const id = await post(request, `/api/modules/${moduleId}/records`, { title: `${word} 行`, vals: {} })
  await page.goto(`/search?${new URLSearchParams({ q: word })}`)
  const row = page.getByRole('link', { name: new RegExp(`${word} 行`) })
  await row.click({ button: 'right' })
  const menu = page.getByRole('dialog', { name: `${word} 行` })
  page.once('dialog', (d) => void d.accept())
  await menu.getByRole('button', { name: '削除' }).click()
  await expect(menu).toBeHidden()
  await expect(row).toHaveCount(0)
  expect((await request.get(`/api/records/${id}`, { headers })).status()).toBe(404)
})

test('行の形(表 RV): モジュールの一覧・ホームのウィジェット・検索の結果が同じ行(項目名なし・選択肢の色・範囲と単位・◯✕?)', async ({ page, request }) => {
  const word = `ようてん${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `要点 ${word}`, color: 'teal' })
  const field = (data: Record<string, unknown>) => post(request, `/api/modules/${moduleId}/fields`, { name: `f_${unique()}`, ...data })
  const priority = await field({ label: '志望度', type: 'rating' })
  const axis = await field({ label: '戦略軸', type: 'enum', config: { multiple: false }, options: ['A軸', 'その他'] })
  const listed = await field({ label: '上場企業', type: 'tristate' })
  const sub = await field({ label: '大手子会社', type: 'tristate' })
  const lo = await field({ label: '年収下限', type: 'integer' })
  const hi = await field({ label: '年収上限', type: 'integer' })
  const patch = async (path: string, data: unknown) => expect((await request.patch(path, { headers, data })).status()).toBe(200)
  await patch(`/api/fields/${lo}`, { unit: '万円' })
  await patch(`/api/fields/${hi}`, { unit: '万円' })
  await patch(`/api/fields/${listed}`, { shortLabel: '上場' })
  await patch(`/api/fields/${sub}`, { shortLabel: '子会社' })
  const options = ((await (await request.get('/api/modules', { headers })).json()) as { modules: { id: number; fields: { id: number; options: { id: number }[] }[] }[] }).modules
    .find((m) => m.id === moduleId)!
    .fields.find((f) => f.id === axis)!.options
  await patch(`/api/options/${options[0]!.id}`, { color: 'blue' })
  await patch(`/api/modules/${moduleId}`, { rowLayout: { lines: [[{ field: priority }, { field: axis }], [{ range: [lo, hi] }, { field: listed }, { field: sub }]] } })
  await post(request, `/api/modules/${moduleId}/records`, { title: `${word} 朝凪`, vals: { [priority]: 4, [axis]: options[0]!.id, [listed]: 'yes', [sub]: 'no', [lo]: 680, [hi]: 1000 } })
  await post(request, '/api/saved-searches', { name: `要点 ${word}`, moduleId, condition: { op: 'and', children: [{ op: 'contains', field: 'title', value: word }] }, showOnHome: true, homeCount: 3 })

  const expectRow = async (row: import('@playwright/test').Locator) => {
    await expect(row).toContainText(`${word} 朝凪`)
    await expect(row).toContainText('★★★★☆')
    await expect(row).toContainText('680〜1,000万円')
    await expect(row).toContainText('◯上場')
    await expect(row).toContainText('✕子会社')
    await expect(row).not.toContainText('志望度')
    await expect(row.getByText('A軸', { exact: true })).toHaveAttribute('data-module-color', 'blue')
    await expect(row.getByText('✕子会社')).toHaveAttribute('data-module-color', 'gray')
  }
  await page.goto(`/m/${moduleId}`)
  await expectRow(page.getByRole('list', { name: 'レコード' }).getByRole('link').first())
  await page.goto('/')
  await expectRow(page.getByRole('region', { name: `要点 ${word}` }).getByRole('list', { name: 'レコード' }).getByRole('link').first())
  await page.goto(`/search?q=${encodeURIComponent(word)}`)
  const found = page.getByRole('list', { name: 'レコード' }).getByRole('link').first()
  await expectRow(found)
  // 横断の検索は 2 段目の頭にモジュール名
  await expect(found).toContainText(`要点 ${word}`)
})

test('レコードの画面の戻る(‹): 開いた一覧へ保存条件のまま戻る・編集して保存した後も同じ・URL を直に開けばモジュールの一覧', async ({ page, request }) => {
  const word = `もどる${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `戻る ${word}` })
  const hit = await post(request, `/api/modules/${moduleId}/records`, { title: `${word} 当たる`, vals: {} })
  await post(request, `/api/modules/${moduleId}/records`, { title: `ほか${unique()}`, vals: {} })
  const saved = await post(request, '/api/saved-searches', {
    name: `戻る ${word}`,
    moduleId,
    condition: { op: 'and', children: [{ op: 'contains', field: 'title', value: word }] },
    showOnHome: false,
    homeCount: 3,
  })
  const list = `/m/${moduleId}?ss=${saved}`
  const rows = page.getByRole('region', { name: 'レコード' }).getByRole('link', { name: /当たる|ほか/ })

  await page.goto(list)
  await expect(rows).toHaveCount(1)
  await rows.first().click()
  await expect(page).toHaveURL(new RegExp(`/r/${hit}$`))
  await page.getByRole('link', { name: '戻る' }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}\\?ss=${saved}$`))
  await expect(rows).toHaveCount(1)

  // 編集して保存して移ったレコードの画面でも、開いた一覧へ戻る
  await rows.first().click()
  await page.getByRole('link', { name: '編集' }).click()
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page).toHaveURL(new RegExp(`/r/${hit}$`))
  await page.getByRole('link', { name: '戻る' }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}\\?ss=${saved}$`))

  // URL を直に開いたレコードの画面は、モジュールの一覧へ戻る
  await page.goto(`/r/${hit}`)
  // 読み込み中の画面の戻るはホーム(モジュールが分からない)なので、読み終えてから
  await expect(page.getByRole('link', { name: '編集' })).toBeVisible()
  await page.getByRole('link', { name: '戻る' }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}$`))
})

test('SC2 保存条件のチップ: 30 までは畳まずに 1 行に出す・後ろの方を当てても当てているチップを見える所へ送る', async ({ page, request }) => {
  const word = `ちっぷ${unique()}`
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `チップ ${word}` })
  const ids: number[] = []
  for (let n = 1; n <= 30; n++)
    ids.push(
      await post(request, '/api/saved-searches', {
        name: `${word} ${String(n).padStart(2, '0')}`,
        moduleId,
        condition: { op: 'and', children: [{ op: 'contains', field: 'title', value: word }] },
        showOnHome: false,
        homeCount: 3,
      }),
    )
  await page.goto(`/m/${moduleId}?ss=${ids[27]}`)
  const chips = page.getByRole('list', { name: '保存した条件' })
  await expect(chips.getByRole('listitem')).toHaveCount(30)
  await expect(chips.getByRole('button', { name: /すべて/ })).toHaveCount(0)
  await expect(chips.locator('[aria-current="true"]')).toBeInViewport()
})
