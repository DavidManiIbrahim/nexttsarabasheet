import { expect, test, type Page } from "@playwright/test";
import { MockApi } from "./mock-api";

/**
 * Date-filter data-loss regression (docs/date-filter-data-loss.md).
 * Edits typed on one day must be saved under that day when the user switches
 * days, must not leak into other days, and must come back after a reload.
 */

function dayKey(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function signIn(page: Page) {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.locator("#email, td[data-key]").first().waitFor({ timeout: 60_000 });
  const email = page.locator("#email");
  if (await email.isVisible()) {
    await expect(async () => {
      await email.fill("e2e@example.test");
      await page.locator("#password").fill("e2e-pass-123");
      await expect(email).toHaveValue("e2e@example.test");
    }).toPass();
    await page.locator("button[type=submit]").click();
  }
  await expect(page.locator("td[data-key]").first()).toBeVisible();
}

async function openSheet(page: Page, name: string) {
  await page.getByRole("button", { name, exact: true }).click();
  await page.waitForTimeout(500);
}

const cell = (page: Page, key: string) => page.locator(`td[data-key="${key}"]`);

async function typeInto(page: Page, key: string, text: string) {
  await cell(page, key).click();
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await expect(cell(page, key)).toContainText(text);
}

/** Picks a day from the date filter calendar, moving across months if needed. */
async function pickDay(page: Page, key: string) {
  await page.locator('button[title="Filter rows by date"]').click();
  const target = page.locator(`button[title="${key}"], button[title="${key} has data"]`);
  for (let i = 0; i < 3 && !(await target.isVisible()); i++) {
    await page
      .locator(key < dayKey() ? 'button[title="Previous month"]' : 'button[title="Next month"]')
      .click();
  }
  await target.click();
  await page.waitForTimeout(800);
}

async function pickToday(page: Page) {
  await page.locator('button[title="Filter rows by date"]').click();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page.waitForTimeout(800);
}

test.describe("date filter", () => {
  let api: MockApi;
  const errors: string[] = [];

  test.beforeEach(async ({ page }) => {
    api = new MockApi();
    await api.install(page);
    errors.length = 0;
    page.on("pageerror", (e) => errors.push(e.message));
  });

  test("row-stamped sheet (KITCHEN): edit is saved under today and survives day switch + reload", async ({
    page,
  }) => {
    const today = dayKey();
    const other = dayKey(1);
    await signIn(page);
    await openSheet(page, "KITCHEN");

    await typeInto(page, "B5", "E2E Alice");

    // Switching day flushes the edit under the day it was written on.
    await pickDay(page, other);
    await expect
      .poll(() => api.puts.flatMap((p) => p.cells.map((c) => `${p.date}:${c.address}=${c.value}`)))
      .toContain(`${today}:B5=E2E Alice`);
    expect(api.puts.every((p) => p.date !== other)).toBe(true);

    // The other day must not show today's row.
    await expect(cell(page, "B5")).not.toContainText("E2E Alice");

    // Back to today: the value is still there.
    await pickToday(page);
    await expect(cell(page, "B5")).toContainText("E2E Alice");

    // Data written on the other day stays on the other day.
    await pickDay(page, other);
    await typeInto(page, "B6", "E2E Bob");
    await pickToday(page);
    await expect
      .poll(() => api.puts.flatMap((p) => p.cells.map((c) => `${p.date}:${c.address}=${c.value}`)))
      .toContain(`${today}:B6=E2E Bob`);
    await expect(cell(page, "B5")).toContainText("E2E Alice");

    // Reload: the saved value comes back from the server.
    await page.reload();
    await signIn(page);
    await openSheet(page, "KITCHEN");
    await expect(cell(page, "B5")).toContainText("E2E Alice");

    expect(errors).toEqual([]);
  });

  test("re-selecting the active day keeps unsaved typing", async ({ page }) => {
    await signIn(page);
    await openSheet(page, "KITCHEN");
    await typeInto(page, "B7", "E2E Carol");
    await pickToday(page);
    await expect(cell(page, "B7")).toContainText("E2E Carol");
    expect(errors).toEqual([]);
  });

  test("switching sheets and back keeps edits (PAY ROLL)", async ({ page }) => {
    const today = dayKey();
    await signIn(page);
    await openSheet(page, "PAY ROLL");
    await typeInto(page, "B5", "E2E Dan");
    await openSheet(page, "KITCHEN");
    await openSheet(page, "PAY ROLL");
    await expect(cell(page, "B5")).toContainText("E2E Dan");
    await pickDay(page, dayKey(1));
    await expect
      .poll(() => api.puts.flatMap((p) => p.cells.map((c) => `${p.date}:${c.address}=${c.value}`)))
      .toContain(`${today}:B5=E2E Dan`);
    expect(errors).toEqual([]);
  });
});

test.describe("main page sheets", () => {
  test("tabs are the main-page sheets and there is no add-sheet control", async ({ page }) => {
    const api = new MockApi();
    await api.install(page);
    await signIn(page);
    const expected = [
      "A.STOCK INVENTORY",
      "A.CASH SUMMARY",
      "PRO.FORM",
      "PRINTING",
      "A.CASH FLOW",
      "KITCHEN",
      "PAY ROLL",
      "SALES POINT",
      "CREDITORS",
      "TARGET",
      "PAY ROLL (2)",
      "PAYMENT",
      "BUDGET",
      "A.Production Report",
      "Summary",
    ];
    for (const name of expected) {
      await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "+ Sheet" })).toHaveCount(0);
    await expect(page.locator('button[title="New sheet from a coded template"]')).toHaveCount(0);
  });
});
