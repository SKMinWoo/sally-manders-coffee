// The shop's home page, the header's four parts, and every page on a phone.

import { cents, expect, expectNoSidewaysScroll, goToAct, openHome, test } from "./fixtures";

const PAGES = ["/", "/order", "/behind", "/board", "/docs", "/office", "/office/twelve-factor"];

test("the board shows the whole menu, in its four sections, with prices", async ({ page }) => {
  await page.goto("/order");
  const board = page.locator("#board");
  await expect(board.getByRole("heading", { level: 3 })).toHaveText(["Espresso bar", "Brewed", "Not coffee", "From the warmer"]);
  await expect(board.getByRole("listitem")).toHaveCount(13);
  for (const price of await board.getByRole("listitem").locator("span").filter({ hasText: /^\$?\d+\.\d\d$/ }).allInnerTexts()) {
    expect(cents(price)).toBeGreaterThan(0);
  }
  await expect(board).toContainText("iced hibiscus espresso, cold as the springs");
});

test("the whole menu is a link away, from the first act and the end of the page", async ({ page }) => {
  await openHome(page);
  await expect(page.getByRole("link", { name: "See the whole menu" })).toHaveAttribute("href", "/order");
  await page.getByRole("link", { name: "Order from the whole menu" }).click();
  await expect(page).toHaveURL(/\/order$/);
  await expect(page.getByRole("heading", { name: "Pick from the board" })).toBeVisible();
});

test("the model: letters only in the last act, one per running part, and each one's card links to its proof", async ({ page, isMobile }) => {
  await openHome(page);
  const model = page.getByRole("region", { name: "The model" });
  await expect(model.locator("button[data-key]")).toHaveCount(0);
  await goToAct(page, 3);
  // eleven of the thirteen parts run; the two still coming have only their dashed lines in the list
  await expect(model.locator("button[data-key]")).toHaveCount(11);
  // a first visit lifts the roof (a beat, then 1.6s), and the beads take no pointer until it's off
  await expect(model.locator('[data-roof="off"]')).toHaveCount(1);

  // a part's line in the list and its bead light together
  await model.getByRole("region", { name: "The code behind each part" }).getByRole("button", { name: /brief/i }).hover();
  await expect(model.locator('button[data-key="desk"]')).toHaveAttribute("data-hot", "");

  // tapped where it stands, as a person would: Playwright's own scroll-into-view would take the stuck
  // model back to its place in the page, and the page back to the first act, before clicking
  const bead = (await model.locator('button[data-key="desk"]').boundingBox())!;
  const [x, y] = [bead.x + bead.width / 2, bead.y + bead.height / 2];
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
  await expect(model.getByRole("dialog")).toBeVisible();
  await expect(model.getByRole("link", { name: "The proof", exact: true })).toHaveAttribute("href", "/office#ai-adoption");
  await page.keyboard.press("Escape");
  await expect(model.getByRole("link", { name: "The proof", exact: true })).toHaveCount(0);

  // the clock runs here, so the caption counts the quarter hour (visual.spec.ts covers it stopped)
  await expect(model).toContainText(/\d+ orders? in the last 15 min/);
});

test("the header names the four parts, says which one you're in, and leads back to the résumé", async ({ page }) => {
  await page.goto("/");
  const parts = page.getByRole("navigation", { name: "Sections" });
  await expect(parts.getByRole("link")).toHaveCount(4);
  await expect(parts.getByRole("link", { name: /The shop/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: /Back to the résumé/ })).toHaveAttribute("href", /^https:\/\/.+\.vercel\.app/);

  await parts.getByRole("link", { name: /The numbers/ }).click();
  await expect(page).toHaveURL(/\/behind$/);
  await expect(parts.getByRole("link", { name: /The numbers/ })).toHaveAttribute("aria-current", "page");
  await expect(parts.getByRole("link", { name: /The shop/ })).not.toHaveAttribute("aria-current", /./);

  await parts.getByRole("link", { name: /Résumé, running/ }).click();
  await expect(page).toHaveURL(/\/office$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Résumé, running");
  await expect(parts.getByRole("link", { name: /Résumé, running/ })).toHaveAttribute("aria-current", "page");

  await page.getByRole("link", { name: "Sally Mander’s" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("every page is sent with its security headers", async ({ page }) => {
  for (const path of PAGES) {
    const res = await page.goto(path);
    const h = res!.headers();
    expect(h["content-security-policy"], path).toContain("frame-ancestors 'none'");
    expect(h["x-content-type-options"], path).toBe("nosniff");
    expect(h["x-powered-by"], path).toBeUndefined();
  }
});

for (const path of PAGES) {
  test(`${path} fits the screen and has a title`, async ({ page }) => {
    await page.goto(path);
    await expectNoSidewaysScroll(page);
    await expect(page).toHaveTitle(/Sally Mander/);
  });
}
