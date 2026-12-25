// The four jobs, the home page's third act, and the code each one leads to in the fold under the story.

import { expect, expectNoSidewaysScroll, goToAct, openHome, test } from "./fixtures";

const JOBS = { "What you see": "page", "Taking orders": "server", "Testing changes": "tests", "Keeping it running": "upkeep" };
const LAYERS = ["page", "server", "data", "tests", "release", "upkeep"];

test("the first screen says what the site is for, before any scroll", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("I build and run whole websites");
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("link", { name: "Follow one order" })).toBeInViewport({ ratio: 1 });
});

test("the board names the four jobs, with today's charts beside them and the code folded away", async ({ page }) => {
  await openHome(page);
  await goToAct(page, 2);
  const board = page.getByRole("list", { name: "The four jobs" });
  await expect(board.getByRole("link")).toHaveCount(4);
  for (const [name, layer] of Object.entries(JOBS)) {
    await expect(board.getByRole("link", { name: new RegExp(`^${name}`) })).toHaveAttribute("href", `#how-${layer}`);
  }
  await expect(page.getByText("Top sellers today")).toBeVisible();
  await expect(page.locator("#how pre").first()).toBeHidden();
});

test("a job's line opens the fold at its layer, and each layer shows its code", async ({ page }) => {
  await openHome(page);
  await goToAct(page, 2);
  await page.getByRole("list", { name: "The four jobs" }).getByRole("link", { name: /^Taking orders/ }).click();
  await expect(page.locator('[data-stage="server"]')).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#how-server-panel pre")).toBeInViewport();
  await goToAct(page, 2);
  await page.getByRole("list", { name: "The four jobs" }).getByRole("link", { name: /^Keeping it running/ }).click();
  // and a later layer lands at its top, though the one above it closes on the way
  await expect(page.locator('[data-stage="upkeep"]')).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => page.locator("#how-upkeep").evaluate((el) => Math.abs(Math.round(el.getBoundingClientRect().top)))).toBeLessThan(3);
  for (const key of LAYERS) {
    await page.locator(`[data-stage="${key}"]`).click();
    // one layer at a time
    await expect(page.locator('[data-stage][aria-expanded="true"]')).toHaveCount(1);
    await expect(page.locator(`#how-${key}-panel pre`)).toBeVisible();
    await expectNoSidewaysScroll(page);
  }
});

test("the last layer asks the health check from this browser and says what came back", async ({ page }) => {
  const answered = page.waitForResponse(/\/api\/v1\/health$/);
  await page.goto("/#how-upkeep");
  expect((await answered).status()).toBe(200);
  await expect(page.locator("#how-upkeep-panel")).toContainText(/Healthy: the health check answered your browser in \d/);
});

test.describe("with the health check down", () => {
  test.use({ allowedErrors: [/api\/v1\/health/] });
  test("the page says there was no answer", async ({ page }) => {
    await page.route(/\/api\/v1\/health$/, (r) => r.abort());
    await page.goto("/#how-upkeep");
    await expect(page.locator("#how-upkeep-panel")).toContainText("No answer");
    await expect(page.locator('[aria-label="The four jobs"]').first()).toContainText(/no answer/i);
  });
});
