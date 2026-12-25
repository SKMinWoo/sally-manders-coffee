// "One order", the home page's second act: one press is a real order, and each part of the shop lights
// up with what the server said about it.

import type { Page } from "@playwright/test";
import { expect, expectNoSidewaysScroll, goToAct, openHome, test } from "./fixtures";

const words = (page: Page) => page.getByRole("group", { name: "Your order" });
const part = (page: Page, key: string) => page.locator(`[data-part="${key}"]`);
const reached = (page: Page) => page.locator("[data-part][data-on]");
const order = (page: Page, name: RegExp) => page.getByRole("list", { name: "Order one and follow it" }).getByRole("button", { name }).click();
const over = (page: Page) => page.getByRole("heading", { name: /^That was one order/ });

test("one press on the menu is a real order, followed part by part to the end", async ({ page }) => {
  await openHome(page);
  await expect(reached(page)).toHaveCount(0);
  await order(page, /^Latte/);

  // the page goes to the order's act, the keyboard with it, and the parts light one after another
  await expect(page.locator('[data-act="1"]')).toHaveAttribute("data-on", "");
  await expect(words(page)).toBeFocused();
  await expect(part(page, "menu")).toHaveAttribute("data-now", "");
  await expect(reached(page)).toHaveCount(2);
  await expect(words(page)).toBeInViewport({ ratio: 1 });
  await expect(page.locator('[data-bead="menu"]')).toHaveAttribute("data-on", "");
  await expect(page.locator('[data-bead="books"]')).not.toHaveAttribute("data-on", "");

  await expect(over(page)).toBeVisible({ timeout: 30_000 });
  await expect(reached(page)).toHaveCount(8);
  await expect(part(page, "till")).toContainText("1 Latte");
  await expect(part(page, "books")).toContainText(/[\d,]+ orders/);
  await expectNoSidewaysScroll(page);

  // what it says was saved is an order anyone can look up
  const label = await page.locator('svg[aria-label^="Barcode of order"]').getAttribute("aria-label");
  const id = label!.match(/order ([2-9a-z]{10})$/)![1]!;

  // and the way on is the next act
  await page.getByRole("button", { name: "What keeps it running" }).click();
  await expect(page.locator('[data-act="2"]')).toHaveAttribute("data-on", "");
  await page.goto(`/order/${id}`);
  await expect(page.getByText(/Latte/).first()).toBeVisible();
});

test("the visitor's own guest walks in on the model", async ({ page }) => {
  await openHome(page);
  await order(page, /^Latte/);
  await expect(page.locator("#sally-model svg title", { hasText: "Your order" })).toHaveCount(1, { timeout: 8_000 });
});

test("it can be paused, and any part looked at before and after ordering", async ({ page }) => {
  await openHome(page);
  await goToAct(page, 1);
  await part(page, "books").getByRole("button").click();
  await expect(part(page, "books")).toHaveAttribute("data-now", "");
  await expect(page.getByRole("heading", { name: /^The books/ })).toBeVisible();
  await expect(reached(page)).toHaveCount(0); // looked at, not reached: there is no order yet
  await words(page).getByRole("button", { name: "Pick something to order" }).click();

  await words(page).getByRole("button", { name: /^Iced matcha/i }).click();
  await expect(part(page, "till")).toHaveAttribute("data-now", "");
  await words(page).getByRole("button", { name: "Pause" }).click();
  await part(page, "storeroom").getByRole("button").click();
  await expect(reached(page)).toHaveCount(4);
  await expect(words(page).getByRole("button", { name: "Carry on" })).toBeVisible();
});

test("with less motion asked for, the whole journey is there at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openHome(page);
  await order(page, /^Sausage kolache/i);
  await expect(over(page)).toBeVisible();
  await expect(reached(page)).toHaveCount(8);
});

test("the shop's limit on orders is said in the act, not thrown", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openHome(page);
  await goToAct(page, 1);
  for (let i = 0; i < 5; i++) {
    await words(page).getByRole("button", { name: /^Latte/ }).click();
    await words(page).getByRole("button", { name: "Order again" }).click();
  }
  await words(page).getByRole("button", { name: /^Latte/ }).click();
  await expect(words(page).getByRole("alert")).toHaveText(/lot of coffee/);
});
