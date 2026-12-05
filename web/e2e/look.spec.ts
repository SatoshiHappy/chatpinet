// ずれの検知(見た目.md の「ずれの検知」。kakeibo の e2e/home.spec.ts の「ずれの検知」と同じ形): 押す所は 44px 以上・ボタンは決めた種類だけ・波は 1 つ・横にはみ出さない。
// 画面を作るたびに、その画面をここに足す。承認した写真との比べは、作った画面を利用者が承認してから足す
import { expect, test, type Page } from "@playwright/test";
import { headers, post, unique } from "./helpers";

/** ボタンの種類(見た目.md の「ボタン(4 種)」と、操作の決まりの危険の字・チップ・選び欄・行・つまみ)。部品の Button は data-variant を自分で付け、今の画面のボタンは種類を data-variant に書く */
const KINDS = [
  "primary",
  "tonal",
  "text",
  "icon",
  "danger",
  "chip",
  "pick",
  "row",
  "grip",
];

/** 画面のずれを 1 回で数える: 押す所(リンク・ボタン・選び)の 44×44 未満・種類の外のボタン・波の数・横のはみ出し */
const driftOf = (page: Page) =>
  page.evaluate((kinds) => {
    const shown = [...document.querySelectorAll<HTMLElement>("*")].filter((e) =>
      e.checkVisibility(),
    );
    const small = shown
      .filter((e) => e.matches('a, button, select, summary, [role="tab"]'))
      .map((e) => ({
        name:
          e.getAttribute("aria-label") ??
          e.textContent?.trim().slice(0, 30) ??
          e.className,
        box: e.getBoundingClientRect(),
      }))
      .filter((x) => x.box.height < 44 || x.box.width < 44)
      .map(
        (x) =>
          `${x.name} ${Math.round(x.box.width)}×${Math.round(x.box.height)}`,
      );
    const odd = shown
      .filter(
        (e) =>
          e instanceof HTMLButtonElement &&
          !kinds.includes(e.dataset.variant ?? ""),
      )
      .map((e) => e.outerHTML.slice(0, 100));
    const waves = shown.filter((e) =>
      getComputedStyle(e).maskImage.includes("radial-gradient"),
    ).length;
    const overflow =
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth;
    return { small, odd, waves, overflow };
  }, KINDS);

async function noDrift(page: Page) {
  const d = await driftOf(page);
  expect.soft(d.small, "44×44 に満たない押す所").toEqual([]);
  expect.soft(d.odd, "種類の外のボタン").toEqual([]);
  expect.soft(d.waves, "波の数").toBeLessThanOrEqual(1);
  expect.soft(d.overflow, "横のはみ出し").toBeLessThanOrEqual(0);
}

test("ずれの検知: ホーム", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("search")).toBeVisible();
  await noDrift(page);
});

test("ずれの検知: 一覧(ページ・チップ・行のメニュー・絞り込み)", async ({
  page,
  request,
}) => {
  const word = `ずれ${unique()}`;
  const moduleId = await post(request, "/api/modules", {
    name: `e2e_${unique()}`,
    label: `ずれ ${word}`,
  });
  for (let n = 1; n <= 12; n++)
    await post(request, `/api/modules/${moduleId}/records`, {
      title: `${word} ${n}`,
      vals: {},
    });
  const saved = await post(request, "/api/saved-searches", {
    name: `ずれ ${word}`,
    moduleId,
    condition: { op: "and", children: [] },
    showOnHome: false,
    homeCount: 3,
  });
  try {
    await page.goto(`/m/${moduleId}`);
    await expect(page.getByRole("region", { name: "レコード" })).toBeVisible();
    await noDrift(page);
    await page
      .getByRole("link", { name: new RegExp(`${word} 12`) })
      .click({ button: "right" });
    await expect(
      page.getByRole("dialog", { name: `${word} 12` }),
    ).toBeVisible();
    await noDrift(page);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "絞り込み", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "絞り込み" })).toBeVisible();
    await noDrift(page);
  } finally {
    await request.delete(`/api/saved-searches/${saved}`, { headers });
  }
});
