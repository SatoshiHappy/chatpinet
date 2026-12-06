// PWA として開く準備(要求の「PWA として作る」): ホーム画面のアイコンと manifest を出す(scripts/make-icons.mjs が作るファイル)
import { expect, test } from '@playwright/test'

test('ホーム画面のアイコン(apple-touch-icon)・タブのアイコン・manifest を出し、どれも読める', async ({ page, request }) => {
  await page.goto('/')
  const href = async (rel: string) => page.locator(`link[rel="${rel}"]`).getAttribute('href')
  for (const [rel, type] of [
    ['apple-touch-icon', 'image/png'],
    ['icon', 'image/svg+xml'],
  ] as const) {
    const res = await request.get(String(await href(rel)))
    expect(res.status(), rel).toBe(200)
    expect(res.headers()['content-type'], rel).toContain(type)
  }
  const manifest = await (await request.get(String(await href('manifest')))).json()
  expect(manifest).toMatchObject({ name: 'ChatPinet', display: 'standalone', start_url: '/' })
  for (const icon of manifest.icons as { src: string; sizes: string; type: string }[]) {
    const res = await request.get(icon.src)
    expect(res.status(), icon.src).toBe(200)
    expect(res.headers()['content-type'], icon.src).toContain('image/png')
    // 画像の本当の大きさ(PNG の IHDR の幅と高さ = 16〜23 バイト目)が manifest の sizes と同じ
    const png = await res.body()
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.src).toBe(icon.sizes)
  }
})
