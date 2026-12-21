// レコードの画面(見た目.md の「画面: 一覧とレコード」)の表 RX(タブを替える)・表 PK(のぞき見)。DOM を通さないと確かめられない表
import { expect, test, type APIRequestContext } from '@playwright/test'
import { headers, post, unique } from './helpers'

/** ブロック 2 つ(値の数が違う = 板の高さが違う)・関連・本文のあるレコードと、それを指すレコード */
async function setup(request: APIRequestContext) {
  const word = `れこ${unique()}`
  const food = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `飲食店 ${word}` })
  const dish = await post(request, `/api/modules/${food}/fields`, { name: `f_${unique()}`, label: '料理', type: 'text' })
  expect((await request.patch(`/api/fields/${dish}`, { headers, data: { listOrder: 1 } })).status()).toBe(200)
  const moduleId = await post(request, '/api/modules', { name: `e2e_${unique()}`, label: `サウナ ${word}` })
  const bath = await post(request, `/api/modules/${moduleId}/blocks`, { name: 'お風呂' })
  const field = (label: string, type: string, more: object = {}) => post(request, `/api/modules/${moduleId}/fields`, { name: `f_${unique()}`, label, type, ...more })
  const [a, b, c, d, water, meal] = [
    await field('地域', 'text'),
    await field('営業', 'text'),
    await field('料金', 'text'),
    await field('定休日', 'text'),
    await field('水風呂', 'integer', { blockId: bath }),
    await field('サ飯', 'relation', { config: { targetModuleId: food, multiple: true } }),
  ]
  const eat = await post(request, `/api/modules/${food}/records`, { title: `${word} 食堂`, vals: { [dish]: 'ハンバーグ' } })
  const gone = await post(request, `/api/modules/${food}/records`, { title: `${word} 閉店`, vals: {} })
  const id = await post(request, `/api/modules/${moduleId}/records`, {
    title: `${word} 本体`,
    vals: { [a]: '静岡', [b]: '9:00〜21:00', [c]: '1,500 円', [d]: 'なし', [water]: 16 },
    refs: { [meal]: [eat, gone] },
    body: '## 行き方\nバス',
  })
  // 指した後に消す(札は「削除済み」で押せず、関連の箱には出ない = RF8・RL4)
  expect((await request.delete(`/api/records/${gone}`, { headers, data: { baseVersion: 1 } })).status()).toBe(200)
  return { word, id, eat, moduleId }
}

test('RX1 RX3 RX4 タブを押す・← → で替わる(焦点も移る)・箱の高さは出している板の高さ', async ({ page, request }) => {
  const { word, id } = await setup(request)
  await page.goto(`/r/${id}`)
  await expect(page.getByRole('heading', { name: `${word} 本体` })).toBeVisible()
  const tabs = page.getByRole('tablist', { name: 'ブロック' })
  await expect(tabs.getByRole('tab')).toHaveText(['基本', 'お風呂', 'メモ'])
  const swiper = page.locator('.rec-box .swiper').first()
  // RX4: 帯の高さ = 出している板の高さ(一番高い板に合わせない)
  const fits = async (name: string) => {
    const pane = await page.getByRole('tabpanel', { name }).boundingBox()
    await expect.poll(async () => (await swiper.boundingBox())?.height).toBe(pane?.height)
  }
  await fits('基本')

  // RX1: 押すとその板。選んだタブだけ選ばれている
  await tabs.getByRole('tab', { name: 'お風呂' }).click()
  await expect(tabs.getByRole('tab', { name: 'お風呂' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tabpanel', { name: 'お風呂' })).toContainText('16')
  await expect(tabs.getByRole('tab', { name: '基本' })).toHaveAttribute('aria-selected', 'false')
  await fits('お風呂')

  // RX3: ← → で隣へ(焦点も移る)。端から先は反対の端。タブの列は Tab の止まりが 1 つ
  await page.keyboard.press('ArrowRight')
  await expect(tabs.getByRole('tab', { name: 'メモ' })).toBeFocused()
  await expect(tabs.getByRole('tab', { name: 'メモ' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('tabpanel', { name: 'メモ' }).getByRole('heading', { name: '行き方' })).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(tabs.getByRole('tab', { name: '基本' })).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(tabs.getByRole('tab', { name: 'メモ' })).toBeFocused()
  await expect(tabs.locator('[tabindex="0"]')).toHaveCount(1)
  await fits('メモ')
  // 端のタブへ飛ぶ(途中の板を通り、帯の高さが何度も替わる)と、その板に止まる(高さが替わっても吸い付きが途中の板に戻さない)。
  // このデータでは 基本 が一番高い(基本 → メモ は途中で縮み、メモ → 基本 は途中で伸びる)
  const [basic, bath, memo] = await swiper.evaluate((el) => [...el.children].map((p) => p.getBoundingClientRect().height))
  expect(basic).toBeGreaterThan(Math.max(bath ?? 0, memo ?? 0))
  await tabs.getByRole('tab', { name: '基本' }).click()
  await expect.poll(() => swiper.evaluate((el) => el.scrollLeft / el.clientWidth)).toBe(0)
  await tabs.getByRole('tab', { name: 'メモ' }).click()
  await expect.poll(() => swiper.evaluate((el) => el.scrollLeft / el.clientWidth)).toBe(2)
  await page.waitForTimeout(500)
  expect(await swiper.evaluate((el) => el.scrollLeft / el.clientWidth)).toBe(2)
  await expect(tabs.getByRole('tab', { name: 'メモ' })).toHaveAttribute('aria-selected', 'true')
  await fits('メモ')
  // 逆向き(途中で帯が伸びる・縮むの順が替わる)にも飛んで、その板に止まる
  await tabs.getByRole('tab', { name: '基本' }).click()
  await expect.poll(() => swiper.evaluate((el) => el.scrollLeft / el.clientWidth)).toBe(0)
  await page.waitForTimeout(500)
  expect(await swiper.evaluate((el) => el.scrollLeft / el.clientWidth)).toBe(0)
  await expect(tabs.getByRole('tab', { name: '基本' })).toHaveAttribute('aria-selected', 'true')
  await fits('基本')
  // 高さの違う板を出すと帯の高さも替わる(このデータでは 基本 と お風呂 の高さが違う)
  expect(await page.getByRole('tabpanel', { name: '基本' }).evaluate((el) => el.getBoundingClientRect().height)).not.toBe(
    await page.getByRole('tabpanel', { name: 'お風呂' }).evaluate((el) => el.getBoundingClientRect().height),
  )
})

test('RX2 RX4 板を横にスワイプすると 1 枚ずつ止まり、隣の板とタブに替わる。送っている途中の高さは見えている板の高い方', async ({ page, request }) => {
  const { word, id } = await setup(request)
  await page.goto(`/r/${id}`)
  await expect(page.getByRole('heading', { name: `${word} 本体` })).toBeVisible()
  const swiper = page.locator('.rec-box .swiper').first()
  // 指で半分より少し多く送る(scroll-snap が次の板に止める)
  await swiper.evaluate((el) => el.scrollBy({ left: el.clientWidth * 0.6, behavior: 'instant' }))
  await expect(page.getByRole('tab', { name: 'お風呂' })).toHaveAttribute('aria-selected', 'true')
  expect(await swiper.evaluate((el) => el.scrollLeft / el.clientWidth)).toBe(1)

  // RX4: 送っている途中は、見えている 2 枚の高い方の高さ(高い板の下を切らない)。途中で止めるため、この確かめの間だけ吸い付きを外す
  await swiper.evaluate((el) => {
    el.style.scrollSnapType = 'none'
    el.scrollTo({ left: el.clientWidth * 0.5, behavior: 'instant' })
  })
  const tall = await swiper.evaluate((el) => Math.max(...[...el.children].slice(0, 2).map((p) => p.getBoundingClientRect().height)))
  await expect.poll(async () => (await swiper.boundingBox())?.height).toBe(tall)
})

test('PK1 PK4 PK5 関連の札・関連の行を押すと のぞき見(モジュール・題・主な項目・閉じる・開く)。閉じる・外・Esc で閉じ、開くでそのレコードへ', async ({ page, request }) => {
  const { word, id, eat } = await setup(request)
  await page.goto(`/r/${id}`)
  const peek = page.getByRole('dialog', { name: `${word} 食堂` })

  // ブロックの関連の札(消した指す先は押せない)
  await page.locator('main dl').getByRole('button', { name: `${word} 食堂` }).click()
  await expect(peek).toBeVisible()
  await expect(peek).toContainText(`飲食店 ${word}`)
  await expect(peek).toContainText('料理')
  await expect(peek).toContainText('ハンバーグ')
  await expect(page.getByRole('button', { name: new RegExp(`${word} 閉店`) })).toHaveCount(0)
  await expect(page.getByText(`${word} 閉店(削除済み)`)).toBeVisible()
  await peek.getByRole('button', { name: '閉じる' }).click()
  await expect(peek).toHaveCount(0)

  // 関連の箱の行。Esc で閉じる
  const related = page.getByRole('region', { name: '関連' })
  await related.getByRole('button', { name: new RegExp(`${word} 食堂`) }).click()
  await expect(peek).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(peek).toHaveCount(0)
  // 外を押して閉じる(元の画面のまま)
  await related.getByRole('button', { name: new RegExp(`${word} 食堂`) }).click()
  await expect(peek).toBeVisible()
  await page.mouse.click(10, 10)
  await expect(peek).toHaveCount(0)
  await expect(page).toHaveURL(new RegExp(`/r/${id}$`))

  // 開く: そのレコードの画面へ(のぞき見は閉じている)
  await page.locator('main dl').getByRole('button', { name: `${word} 食堂` }).click()
  await peek.getByRole('link', { name: '開く' }).click()
  await expect(page).toHaveURL(new RegExp(`/r/${eat}$`))
  await expect(page.getByRole('heading', { name: `${word} 食堂`, level: 2 })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('PK2 PK3 読み込み中は「読み込み中…」で閉じるは押せる・読めなければ「このレコードは開けません。」で「開く」を出さない', async ({ page, request }) => {
  const { word, id, eat } = await setup(request)
  await page.goto(`/r/${id}`)
  await expect(page.getByRole('heading', { name: `${word} 本体` })).toBeVisible()
  const peek = page.getByRole('dialog', { name: 'のぞき見' })

  // PK2: 応答を待たせる
  let release = () => {}
  const held = new Promise<void>((r) => (release = r))
  await page.route(`**/api/records/${eat}`, async (route) => {
    await held
    await route.fulfill({ status: 404, json: { error: 'not_found' } })
  })
  await page.locator('main dl').getByRole('button', { name: `${word} 食堂` }).click()
  await expect(peek.getByText('読み込み中…')).toBeVisible()
  await expect(peek.getByRole('button', { name: '閉じる' })).toBeEnabled()
  // PK3: 読めない(404)
  release()
  await expect(peek.getByText('このレコードは開けません。')).toBeVisible()
  await expect(peek.getByRole('link', { name: '開く' })).toHaveCount(0)
  await peek.getByRole('button', { name: '閉じる' }).click()
  await expect(peek).toHaveCount(0)
})

test('のぞき見で開いたレコードの戻る(‹)は元のレコードへ、もう一度で元の一覧へ保存条件のまま戻る', async ({ page, request }) => {
  const { word, id, eat, moduleId } = await setup(request)
  const saved = await post(request, '/api/saved-searches', {
    name: `本体 ${word}`,
    moduleId,
    condition: { op: 'and', children: [{ op: 'contains', field: 'title', value: word }] },
    showOnHome: false,
    homeCount: 3,
  })
  await page.goto(`/m/${moduleId}?ss=${saved}`)
  await page.getByRole('link', { name: new RegExp(`${word} 本体`) }).click()
  await expect(page).toHaveURL(new RegExp(`/r/${id}$`))
  await page.locator('main dl').getByRole('button', { name: `${word} 食堂` }).click()
  await page.getByRole('dialog', { name: `${word} 食堂` }).getByRole('link', { name: '開く' }).click()
  await expect(page).toHaveURL(new RegExp(`/r/${eat}$`))
  await page.getByRole('link', { name: '戻る' }).click()
  await expect(page).toHaveURL(new RegExp(`/r/${id}$`))
  await expect(page.getByRole('heading', { name: `${word} 本体`, level: 2 })).toBeVisible()
  await page.getByRole('link', { name: '戻る' }).click()
  await expect(page).toHaveURL(new RegExp(`/m/${moduleId}\\?ss=${saved}$`))
})
