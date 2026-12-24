// "Try to break it" and the X-ray view, on the home page. The drills are real: every press goes through
// the same ordering code as a check at the till, into the same database, dated before the shop opened.

import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const section = (page: Page) => page.locator("#break-it");

async function open(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => {
    const b = document.querySelector("#break-it button");
    return !!b && Object.keys(b).some((k) => k.startsWith("__reactProps"));
  });
}

for (const [button, stored, says] of [
  ["Send an order twice", /1 order stored, of 2 sent/, /already placed, nothing new stored/],
  ["Send twenty at once", /5 orders stored, of 20 sent/, /That's a lot of coffee.*×15/],
  ["Pay a penny", /0 orders stored, of 1 sent/, /priceCents/],
] as const) {
  test(`${button}: the shop holds, and shows what Postgres kept`, async ({ page }) => {
    await open(page);
    await section(page).getByRole("button", { name: button }).click();
    await expect(section(page).getByText("Held", { exact: true })).toBeVisible();
    await expect(section(page)).toContainText(stored);
    await expect(section(page)).toContainText(says);
    // that the books don't know it happened is place.test.ts's to check: other tests order here meanwhile
  });
}

test("a made-up number is turned back, and a line that only names its figures passes", async ({ page }) => {
  await open(page);
  const send = section(page).getByRole("button", { name: "Make up a number" });
  await send.click();
  await expect(section(page).getByText("Held", { exact: true })).toBeVisible();
  await expect(section(page)).toContainText("it spelled out “half”");
  await section(page).getByRole("textbox", { name: "The line to send" }).fill("A steady day, with {orders} orders.");
  await send.click();
  await expect(section(page).getByText("It passes", { exact: true })).toBeVisible();
});

test("X-ray: every built part names its file and its tests, with a speed for the ones that were timed", async ({ page, isMobile }) => {
  await open(page);
  if (isMobile) await page.locator('[data-act="2"]').scrollIntoViewIfNeeded();
  else await page.getByRole("navigation", { name: "The shop in three parts" }).getByRole("button", { name: /Résumé, running/ }).click();
  const x = page.getByRole("region", { name: "X-ray: the code behind each part" });
  await expect(x).toHaveCount(0);
  await page.getByRole("switch", { name: "X-ray: show the code" }).click();
  await expect(x.getByRole("listitem")).toHaveCount(13);
  await expect(x.getByRole("listitem").filter({ hasText: "not built yet" })).toHaveCount(3);
  await expect(x.getByRole("link", { name: "place.ts" })).toHaveAttribute("href", /\/blob\/[^/]+\/server\/orders\/place\.ts$/);
  await expect(x).toContainText(/\d ms\s*round trip to Postgres/);
  await expect(x).toContainText(/\d ms\s*from your browser/);
  // wide, each bead wears its file's name; narrow, the list alone carries them
  await expect(page.locator('#sally-model button[data-key="till"]').getByText("place.ts")).toBeVisible({ visible: !isMobile });
  await page.getByRole("switch", { name: "X-ray: show the code" }).click();
  await expect(x).toHaveCount(0);
});

test("on a phone, a part's card opens over the model, where it can be read and shut", async ({ page, isMobile }) => {
  test.skip(!isMobile, "wide, the card takes the act's place above the model (shop.spec.ts)");
  await open(page);
  await page.locator('[data-act="2"]').scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: /^Ordering/ }).or(page.locator('[data-act="2"] ul button').first()).first().click();
  const close = page.getByRole("dialog").getByRole("button");
  await expect(close.first()).toBeInViewport();
  await close.first().click(); // Playwright refuses if anything covers it
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
