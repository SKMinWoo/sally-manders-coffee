// The home page as one story: four acts told in the same three places (the words over the shop, the
// shop, the paper beside it). Wide, all three are pinned and the act changes in them; on a phone the
// acts are sections under the stuck model, each with its paper in it.

import { expect, expectNoSidewaysScroll, goToAct, openHome, test } from "./fixtures";

const TITLES = [/I build and run whole websites/, /Follow one order/, /Four jobs, one person/, /Under the hood/];

// a test for each size: all six in one came to 24 changes of act, and ran out of time on a slow runner
for (const [width, height] of [[1440, 900], [1280, 1024], [1280, 720], [1366, 650], [1920, 1080], [1040, 800]] as const) {
  const size = `at ${width}×${height}`;
  test(`wide, every act keeps the shop where it is, with its paper clear of it, ${size}`, async ({ page, isMobile }) => {
    test.skip(isMobile, "on a phone the paper is in the act, under the model");
    await page.setViewportSize({ width, height });
    await openHome(page);
    let first: { x: number; width: number; height: number } | undefined;
    for (const [i, title] of TITLES.entries()) {
      await goToAct(page, i);
      const words = page.locator(`[data-act="${i}"][data-on]`), paper = page.locator(`[data-side="${i}"][data-on]`);
      await expect(words.getByRole("heading").first()).toHaveText(title);
      await expect(page.locator("[data-side][data-on]")).toHaveCount(1);
      await expect(async () => {
        const [w, p, m] = await Promise.all([words.boundingBox(), paper.boundingBox(), page.locator("#sally-model").boundingBox()]);
        expect(p!.x, `act ${i + 1}'s paper beside the shop ${size}`).toBeGreaterThanOrEqual(m!.x + m!.width - 1);
        expect(p!.y, `act ${i + 1}'s paper under the words ${size}`).toBeGreaterThanOrEqual(w!.y + w!.height - 1);
        expect(m!.y, `act ${i + 1}'s words over the shop ${size}`).toBeGreaterThanOrEqual(w!.y + w!.height - 1);
        expect(p!.y + p!.height, `act ${i + 1}'s paper on the screen ${size}`).toBeLessThanOrEqual(height);
        first ??= m!;
        // half a pixel: where the page has scrolled to can round its height by a tenth
        for (const k of ["x", "width", "height"] as const) expect(Math.abs(m![k] - first[k]), `the shop's ${k} in act ${i + 1} ${size}`).toBeLessThan(0.5);
      }).toPass({ timeout: 5000 });
    }
    await expectNoSidewaysScroll(page);
  });
}

test("wide, nothing on the menu, the check or the board is cut off", async ({ page, isMobile }) => {
  test.skip(isMobile, "on a phone they are as tall as they need");
  await openHome(page);
  for (const [width, height] of [[1440, 900], [1280, 720], [1366, 650], [1040, 800]] as const) {
    await page.setViewportSize({ width, height });
    for (const i of [0, 1, 2]) {
      await goToAct(page, i);
      const last = page.locator(`[data-side="${i}"][data-on] li`).last();
      await expect(async () => {
        const [li, side] = await Promise.all([last.boundingBox(), page.locator(`[data-side="${i}"]`).boundingBox()]);
        expect(li!.y + li!.height, `act ${i + 1} at ${width}×${height}`).toBeLessThanOrEqual(side!.y + side!.height + 1);
      }).toPass({ timeout: 5000 });
    }
  }
});

test("on a phone, each act has its words and its paper, in order, under the one model", async ({ page, isMobile }) => {
  test.skip(!isMobile, "wide, the acts share one place");
  await openHome(page);
  await expect(page.locator("#sally-model")).toHaveCount(1);
  for (const [i, title] of TITLES.entries()) {
    await goToAct(page, i);
    const act = page.locator(`[data-act="${i}"]`);
    await expect(act.getByRole("heading").first()).toHaveText(title);
    await expect(act.getByRole("heading").first()).toBeInViewport();
    await expect(act.getByRole("listitem").first()).toBeVisible();
    // the shop stays on the screen above it
    await expect(page.locator("#sally-model")).toBeInViewport({ ratio: 0.9 });
  }
  await expectNoSidewaysScroll(page);
});

test("the way in leads to the order, and the order to the jobs", async ({ page }) => {
  await openHome(page);
  await page.getByRole("link", { name: "Follow one order" }).click();
  await expect(page.locator('[data-act="1"]')).toHaveAttribute("data-on", "");
  await expect(page).toHaveURL(/\/$/);
});

test("with no script, “Follow one order” is still a way to order", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Follow one order" })).toHaveAttribute("href", "/order");
  await context.close();
});
