// "Under the hood", the home page's last act: a letter on each part of the model, the list that names
// its code, and the card a picked part opens.

import { atRest, expect, goToAct, openHome, test } from "./fixtures";

test("every built part names its file and its tests, with a speed for the ones that were timed", async ({ page }) => {
  await openHome(page);
  await goToAct(page, 3);
  const x = page.getByRole("region", { name: "The code behind each part" });
  await expect(x.getByRole("listitem")).toHaveCount(13);
  await expect(x.getByRole("listitem").filter({ hasText: "not built yet" })).toHaveCount(2);
  await expect(x.getByRole("link", { name: "place.ts" })).toHaveAttribute("href", /\/blob\/[^/]+\/server\/orders\/place\.ts$/);
  await expect(x).toContainText(/\d ms\s*round trip to Postgres/);
  await expect(x).toContainText(/\d ms\s*from your browser/);
  // the list and the model use the same letters
  const letter = await page.locator('#sally-model button[data-key="till"]').innerText();
  await expect(x.getByRole("listitem").filter({ hasText: "place.ts" })).toContainText(letter.trim().slice(0, 1));
});

test("a picked part's card opens where the list was, off the model, and closing it goes back to the part", async ({ page, isMobile }) => {
  await openHome(page);
  await goToAct(page, 3);
  const line = page.getByRole("region", { name: "The code behind each part" }).getByRole("button", { name: "Order intake" });
  await atRest(line);
  await line.click();
  const card = page.getByRole("dialog");
  await expect(card).toBeVisible();
  await expect(card.getByRole("button")).toBeFocused();
  await expect(async () => {
    const [c, m] = await Promise.all([card.boundingBox(), page.locator("#sally-model").boundingBox()]);
    if (isMobile) expect(c!.y, "the sheet under the shop").toBeGreaterThanOrEqual(m!.y + m!.height);
    else expect(c!.x, "the card beside the shop").toBeGreaterThanOrEqual(m!.x + m!.width - 1);
  }).toPass({ timeout: 5000 });
  await atRest(card);
  await card.getByRole("button").click(); // Playwright refuses if anything covers it
  await expect(card).toHaveCount(0);
  await expect(line).toBeFocused();
});
