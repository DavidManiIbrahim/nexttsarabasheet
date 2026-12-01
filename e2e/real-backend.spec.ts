import { expect, test } from "@playwright/test";

/**
 * Runs against the real /api routes and a live MongoDB (no mocks). Opt in with
 * E2E_REAL=1 npm run test:e2e — it creates an account in the database, so use a
 * throwaway MONGODB_DB or clear the database afterwards.
 */
test.skip(!process.env.E2E_REAL, "set E2E_REAL=1 to run against the real MongoDB backend");

const day = (o = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + o);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

test("real MongoDB backend: signup, edit, day switch, reload", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const puts: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().includes("/cells")) puts.push(r.postData() ?? "");
  });
  await page.goto("/signup");
  await page.waitForLoadState("networkidle");
  await page.locator("#name").waitFor({ timeout: 60_000 });
  await expect(async () => {
    await page.fill("#name", "E2E Admin");
    await page.fill("#email", "e2e-admin@example.test");
    await page.fill("#password", "e2e-pass-123");
    await expect(page.locator("#email")).toHaveValue("e2e-admin@example.test");
  }).toPass();
  await page.locator("button[type=submit]").click();
  await expect(page.locator("td[data-key]").first()).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "KITCHEN", exact: true }).click();
  await page.waitForTimeout(800);
  await page.locator('td[data-key="B5"]').click();
  await page.keyboard.type("Mongo Alice");
  await page.keyboard.press("Enter");
  await page.locator('button[title="Filter rows by date"]').click();
  await page.locator(`button[title="${day(1)}"]`).click();
  await expect.poll(() => puts.join("|")).toContain("Mongo Alice");
  await expect(page.locator('td[data-key="B5"]')).not.toContainText("Mongo Alice");
  await page.locator('button[title="Filter rows by date"]').click();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(page.locator('td[data-key="B5"]')).toContainText("Mongo Alice");
  // Fresh browser storage: the value must come back from MongoDB alone.
  await page.evaluate(async () => {
    const dbs = await indexedDB.databases();
    for (const d of dbs) if (d.name) indexedDB.deleteDatabase(d.name);
    const t = localStorage.getItem("sheets.auth.token");
    const s = localStorage.getItem("sheets.session.v2");
    const u = localStorage.getItem("sheets.users.v2");
    const w = localStorage.getItem("sheets.workbook.id");
    localStorage.clear();
    if (t) localStorage.setItem("sheets.auth.token", t);
    if (s) localStorage.setItem("sheets.session.v2", s);
    if (u) localStorage.setItem("sheets.users.v2", u);
    if (w) localStorage.setItem("sheets.workbook.id", w);
  });
  await page.reload();
  await expect(page.locator("td[data-key]").first()).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "KITCHEN", exact: true }).click();
  await expect(page.locator('td[data-key="B5"]')).toContainText("Mongo Alice", { timeout: 20_000 });
  expect(errors).toEqual([]);
});
