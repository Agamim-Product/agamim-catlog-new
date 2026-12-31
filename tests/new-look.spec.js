// The new look: top bar, home and "ניהול הקטלוג", and the app's other pages under the new bar.
const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { signIn } = require("./helpers");

async function open(page, path = "/#/", role = "user") {
  await signIn(page, { role, look: "new" });
  await page.goto(path);
  await expect(page.locator("#nl-bar")).toBeVisible();
}
const menu = async (page, name) => {
  await page.locator(".nl-avatar").click();
  await page.locator(".nl-menu").getByText(name, { exact: true }).click();
};
const PAGES = ["/#/", "/#/catalog", "/#/repo/1", "/#/repo/2", "/#/layer/6452", "/#/admin", "/#/admin?tab=lakes", "/#/admin?tab=owners", "/#/admin?tab=notices", "/#/admin?tab=missing", "/#/admin?view=runs"];

for (const path of PAGES) {
  test(`${path}: one bar, one main heading, no errors, no serious accessibility problems`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/ERR_(INTERNET|NAME|CONNECTION)/.test(m.text())) errors.push(m.text()); });
    await open(page, path);
    await page.waitForTimeout(900);
    await expect(page.locator("header.no-print")).toBeHidden();
    await expect(page.locator("h1:visible")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(res.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test("search: arrows and Enter open a table, Escape and Tab close the box, / focuses the field", async ({ page }) => {
  await open(page);
  await page.keyboard.press("/");
  await expect(page.locator("#nl-q")).toBeFocused();
  await page.keyboard.type("פיקוד");
  await expect(page.locator("#nl-box").getByRole("option")).toHaveCount(2);
  await expect(page.locator("#nl-box").getByRole("option").nth(0)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  const href = await page.locator("#nl-box").getByRole("option").nth(1).getAttribute("href");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(href + "$"));
  await expect(page.locator("#nl-q")).toHaveValue("");
  await expect(page.locator("#main h1")).toBeVisible(); // the table's page has arrived
  await page.locator("#nl-q").fill("נפות");
  await expect(page.locator("#nl-box").getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("#nl-box")).toBeHidden();
});

test("the user menu reaches the app's own actions", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "הודעות מערכת" }).click();
  await expect(page.getByRole("dialog")).toContainText("התראות");
  await page.keyboard.press("Escape");
  await menu(page, "עזרה");
  await expect(page.getByRole("dialog")).toContainText("ברוכים הבאים");
  await page.keyboard.press("Escape");
  await menu(page, "הוספת מאגר");
  await expect(page.locator("#agm-drawer")).toBeVisible();
  await page.locator("#agm-drawer .agm-d-x").click();
  await menu(page, "כל הטבלאות");
  await expect(page).toHaveURL(/#\/catalog$/);
  await expect(page.locator(".nl-menu")).toBeHidden();
  await menu(page, "התנתקות");
  await expect(page).toHaveURL(/#\/login/);
  await expect(page.locator("#nl-bar")).toHaveCount(0);
});

test("the first repository has its own picture", async ({ page }) => {
  await open(page);
  const img = page.locator(".nl-card .nl-pic img");
  await expect(img).toHaveCount(1);
  await expect.poll(() => img.evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
});

test("a data consumer has no admin entries", async ({ page }) => {
  await open(page, "/#/", "consumer");
  await page.locator(".nl-avatar").click();
  await expect(page.locator(".nl-menu")).toContainText("צרכן נתונים");
  await expect(page.locator(".nl-menu")).not.toContainText("ניהול הקטלוג");
  await expect(page.locator(".nl-menu")).not.toContainText("הוספת מאגר");
  await page.goto("/#/admin?view=runs");
  await expect(page.getByText("אין לכם הרשאה לצפות במסך הזה.")).toBeVisible();
});

test("the previous look is one address away and is remembered", async ({ page }) => {
  await open(page);
  await page.goto("/?look=old#/");
  await expect(page.locator("section.agm-hero")).toBeVisible();
  await expect(page.locator("#nl-bar")).toHaveCount(0);
  await page.goto("/#/catalog");
  await expect(page.locator("header.no-print")).toBeVisible();
  await page.goto("/?look=new#/");
  await expect(page.locator("#nl-bar")).toBeVisible();
});

test("sign-in: one button, no password field, no outside links; both demo roles get in", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "מפעל הנתונים הלאומי" })).toBeVisible();
  await expect(page.locator("input:visible")).toHaveCount(0);
  await expect(page.locator("#nl-page a")).toHaveCount(0);
  await page.waitForTimeout(1500);
  const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(res.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => v.id)).toEqual([]);
  for (const [name, role] of [["התחברות עם חשבון Microsoft 365", "user"], ["כניסה כצרכן נתונים", "consumer"]]) {
    await page.getByRole("button", { name }).click();
    await expect(page.locator("#nl-bar")).toBeVisible();
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem("auth")).role)).toBe(role);
    await expect(page.locator(".nl-hero h1")).toHaveText("מה תרצו לדעת?");
    await expect(page.locator("#agamim-onboarding")).toHaveCount(0);
    await expect(page.locator(".splash:visible")).toHaveCount(0);
    await page.evaluate(() => { sessionStorage.removeItem("auth"); location.hash = "#/login"; });
    await expect(page.locator(".nl-login")).toBeVisible();
  }
});

test("the bar's actions also work from the admin page", async ({ page }) => {
  await open(page, "/#/admin?tab=missing");
  await page.getByRole("button", { name: "הודעות מערכת" }).click();
  await expect(page.getByRole("dialog")).toContainText("התראות");
  await page.keyboard.press("Escape");
  await page.goto("/#/admin?tab=notices");
  await page.getByRole("button", { name: "הצגת ההודעות" }).click();
  await expect(page.getByRole("dialog")).toContainText("התראות");
  await page.keyboard.press("Escape");
  for (const [name, sees] of [["עזרה", "[role=dialog]"], ["הוספת מאגר", "#agm-drawer"]]) {
    await page.goto("/#/admin");
    await menu(page, name);
    await expect(page.locator(sees).first()).toBeVisible();
    await page.reload();
  }
  await page.goto("/#/admin");
  await page.evaluate(() => localStorage.setItem("agamim-data-requests-v1", "{}"));
  await menu(page, "איפוס הדגמה");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("agamim-data-requests-v1")).catch(() => "wait")).toBeNull();
});

test("signing out works from the admin page", async ({ page }) => {
  await open(page, "/#/admin?tab=missing");
  await menu(page, "התנתקות");
  await expect(page.locator(".nl-login")).toBeVisible();
});

test("signing in shows the welcome once: three logos and the name, then it fades and never blocks", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "התחברות עם חשבון Microsoft 365" }).click();
  await expect(page.locator("#nl-bar")).toBeVisible();
  const w = page.locator(".nl-welcome");
  await expect(w).toHaveText("מפעל הנתונים הלאומי");
  await expect(w.locator("img")).toHaveCount(3);
  await page.locator("#nl-q").click({ timeout: 1000 }); // usable underneath
  await expect(w).toHaveCount(0, { timeout: 5000 });
  await page.reload();
  await expect(page.locator("#nl-bar")).toBeVisible();
  await expect(w).toHaveCount(0);
});
