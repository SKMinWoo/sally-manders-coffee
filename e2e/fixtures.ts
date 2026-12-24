// What every browser test shares: its own visitor, and a console that has to stay clean.

import { createHash } from "node:crypto";
import { test as base, expect, type Locator, type Page } from "@playwright/test";

type Fixtures = {
  /** the IP this test orders from; the rate limit (five orders in ten minutes) is per visitor */
  visitor: string;
  /** console errors a test expects, such as the 404 it asked for */
  allowedErrors: RegExp[];
};

export const test = base.extend<Fixtures>({
  allowedErrors: [[], { option: true }],

  // The shop reads a visitor's IP from x-real-ip, which on Vercel only Vercel can set. Here each
  // test (and each retry of it) sends its own, so one test's orders never count against another's.
  visitor: async ({}, provide, info) => {
    const [a, b, c] = createHash("sha256").update(`${info.testId}:${info.retry}`).digest();
    await provide(`10.${a}.${b}.${c}`);
  },
  context: async ({ context, visitor }, provide) => {
    await context.setExtraHTTPHeaders({ "x-real-ip": visitor });
    await provide(context);
  },

  // A test fails if the page threw or logged an error, even when everything it checked passed.
  page: async ({ page, allowedErrors }, provide) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(`uncaught: ${e.message}`));
    page.on("console", (m) => {
      const text = `${m.text()} (${m.location().url || "the page"})`;
      if (m.type() === "error" && !allowedErrors.some((r) => r.test(text))) errors.push(text);
    });
    await provide(page);
    expect(errors, "nothing in the browser console").toEqual([]);
  },
});

export { expect };

/** The page is no wider than the screen: nothing pokes out sideways on a phone. */
export async function expectNoSidewaysScroll(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(scroll, "page width against the screen's").toBeLessThanOrEqual(client);
}

/** "$4.25" or "4.25" as cents. */
export const cents = (text: string) => Math.round(Number(text.replace(/[^0-9.]/g, "")) * 100);

/** React has hydrated the board, so a tap reaches its handler instead of a dead button. */
export async function openOrderPage(page: Page) {
  await page.goto("/order");
  await page.waitForFunction(() => {
    const b = document.querySelector("#board button");
    return !!b && Object.keys(b).some((k) => k.startsWith("__reactProps"));
  });
}

export const add = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^Add ${name},`) }).click();

/** Places an order of `items` and lands on its page. */
export async function placeOrder(page: Page, items: string[]) {
  await openOrderPage(page);
  for (const name of items) await add(page, name);
  await page.getByRole("button", { name: "Put it on the rail" }).click();
  await page.waitForURL(/\/order\/[2-9a-z]{10}$/);
}

/** The home page once its script is running. The server sends each act's paper twice, for a wide screen
 * and a narrow one, and the copy that isn't needed goes when the width is known: then it can be used. */
export async function openHome(page: Page) {
  await page.goto("/");
  await expect(page.locator('[aria-label="Order one and follow it"]')).toHaveCount(1);
}

/** Waits until something has stopped moving, on the screen and in the page. Playwright clicks a thing that is still
 *  easing in by trying again with the page dragged to line it up with the window's edge, which no reader's click
 *  does, and on the home page a drag that long is the act before (CI, 2026-12-24). So let it land first. */
export async function atRest(target: Locator) {
  await target.evaluate(async (el) => {
    const where = () => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, scrollY].join(); };
    for (let last = "", same = 0; same < 6; ) {
      await new Promise(requestAnimationFrame);
      const now = where();
      same = now === last ? same + 1 : 0;
      last = now;
    }
  });
}

/** Brings an act of the home page on, 0 to 3: its tab, or on a narrow screen a scroll to its section. */
export async function goToAct(page: Page, i: number) {
  const act = page.locator(`[data-act="${i}"]`);
  const tab = page.getByRole("navigation", { name: "The shop in four parts" }).getByRole("button").nth(i);
  if (await tab.isVisible()) await tab.click();
  else await act.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "instant" }));
  await expect(act).toHaveAttribute("data-on", "");
  await atRest(act);
}
