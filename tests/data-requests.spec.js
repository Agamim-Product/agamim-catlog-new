// "Which data should we add next?" (DC-26). Numbers in the test names are the spec's acceptance criteria.
const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { signIn } = require("./helpers");

const KEY = "agamim-data-requests-v1";
const ASK = "בקשת נתונים חדשים";
const DAY = 86400000;
const LIST = "/#/admin?tab=missing";
const box = (page) => page.locator("#nl-box");
const none = (page) => page.locator(".nl-none .dr-open");
/** Types in the bar's search field and waits for the answer. */
async function search(page, q) {
  await page.locator("#nl-q").fill(q);
  await expect(box(page)).toBeVisible();
  await expect(box(page).locator(".nl-none bdi, .nl-hit").first()).toBeVisible();
  await page.waitForTimeout(200);
}
/** A finished search: Enter, then the box is closed. */
async function searchDone(page, q) {
  await search(page, q);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
}
const request = async (page, reason) => {
  await none(page).click();
  if (reason) await page.locator("#dr-reason").fill(reason);
  await panel(page).getByRole("button", { name: "שליחה" }).click();
  await expect(panel(page)).toContainText("הבקשה נשלחה");
  await panel(page).locator("[data-done]").click();
};
const saved = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{"records":[]}'), KEY);
const row = (page, words) => page.locator("#dr-panel tr[data-i]").filter({ has: page.getByText(words, { exact: true }) });
const panel = (page) => page.getByRole("dialog", { name: ASK });

async function open(page, path, role = "user") {
  await signIn(page, { role, look: "new" });
  await page.goto(path);
  await expect(page.locator("#nl-bar")).toBeVisible();
}
/** Goes to another address inside the open app. */
const go = (page, path) => page.evaluate((h) => { location.hash = h; }, path.replace("/#", ""));
/** Puts records in storage before the app starts. */
const seed = (page, records, marks = {}) =>
  page.addInitScript(([k, r, m]) => {
    if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ secret: "test", records: r, marks: m }));
  }, [KEY, records, marks]);
const nums = async (page, words) => {
  const r = row(page, words);
  return [await r.locator(".dr-people b").innerText(), await r.locator(".dr-num").nth(0).innerText(), await r.locator(".dr-num").nth(1).innerText()].map(Number);
};

test.describe("button and form", () => {
  test("1: the home page has the request row under the last repository card", async ({ page }) => {
    await open(page, "/#/");
    const row = page.locator(".dr-row");
    await expect(row).toContainText("לא מצאתם את מה שחיפשתם?");
    const [card, y] = await page.evaluate(() => [document.querySelector(".nl-cards").getBoundingClientRect().bottom, document.querySelector(".dr-row").getBoundingClientRect().top]);
    expect(y).toBeGreaterThanOrEqual(card);
    await row.getByRole("button", { name: ASK }).click();
    await expect(page.locator("#dr-words")).toHaveValue("");
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    await expect(row.getByRole("button", { name: ASK })).toBeFocused();
  });

  test("2: the box offers the request only when nothing is found, on any page", async ({ page }) => {
    await open(page, "/#/");
    for (const path of ["/#/", "/#/catalog", "/#/repo/1", "/#/admin"]) {
      await go(page, path);
      await search(page, "מזג אוויר");
      await expect(box(page)).toContainText("לא נמצאו תוצאות עבור ״מזג אוויר״");
      await expect(none(page)).toBeVisible();
      await search(page, "נפות");
      await expect(box(page).getByRole("option")).toHaveCount(1);
      await expect(none(page)).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
  });

  test("2, 9: a search error shows no button and is not counted", async ({ page }) => {
    await page.route("**/repositories.json", (r) => r.abort());
    await open(page, "/#/");
    await page.locator("#nl-q").fill("מזג אוויר");
    await expect(box(page)).toContainText("שגיאה בטעינה");
    await expect(none(page)).toHaveCount(0);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    expect((await saved(page)).records).toEqual([]);
  });

  test("3, 6: the panel opens with the words, cancel sends nothing, sending stores one request", async ({ page }) => {
    await open(page, "/#/");
    await search(page, "מזג אוויר");
    await none(page).click();
    await expect(page.locator("#dr-words")).toHaveValue("מזג אוויר");
    await expect(page.locator("#dr-words")).toBeFocused();
    await expect(page.locator("#dr-reason")).toHaveValue("");
    await expect(panel(page).getByText("אין לכתוב מידע אישי או מסווג.")).toHaveCount(2);
    await panel(page).getByRole("button", { name: "ביטול" }).click();
    expect((await saved(page)).records.map((r) => r.k)).toEqual(["s"]); // the search, no request
    await search(page, "מזג אוויר");
    await none(page).click();
    await page.locator("#dr-reason").fill("לתכנון פינוי");
    await panel(page).getByRole("button", { name: "שליחה" }).click();
    await expect(panel(page).getByRole("button", { name: "שולח…" })).toBeDisabled();
    await expect(panel(page).getByRole("button", { name: "ביטול" })).toBeDisabled();
    await expect(panel(page)).toContainText("הבקשה נשלחה. תודה");
    const records = (await saved(page)).records;
    expect(records.filter((r) => r.k === "r")).toEqual([expect.objectContaining({ w: "מזג אוויר", y: "לתכנון פינוי" })]);
    expect(records.filter((r) => r.k === "s")).toHaveLength(1);
  });

  test("3: closing while sending does not withdraw the request; a click outside closes", async ({ page }) => {
    await open(page, "/#/");
    await page.locator(".dr-row .dr-open").click();
    await page.mouse.click(1100, 400);
    await expect(panel(page)).toHaveCount(0);
    await page.locator(".dr-row .dr-open").click();
    await page.locator("#dr-words").fill("נתוני רוח");
    await panel(page).getByRole("button", { name: "שליחה" }).click();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    await expect.poll(async () => (await saved(page)).records.map((r) => r.k + r.w)).toEqual(["rנתוני רוח"]);
  });

  test("4, 5: empty words are refused and long text stops at the limit", async ({ page }) => {
    await open(page, "/#/");
    await page.locator(".dr-row .dr-open").click();
    for (const bad of ["", '  "׳ ״ ']) {
      await page.locator("#dr-words").fill(bad);
      await panel(page).getByRole("button", { name: "שליחה" }).click();
      await expect(page.locator("#dr-words-err")).toHaveText("יש לכתוב אילו נתונים חסרים.");
    }
    expect((await saved(page)).records).toEqual([]);
    await page.locator("#dr-words").fill("");
    await page.locator("#dr-words").pressSequentially("a".repeat(105), { delay: 0 });
    expect((await page.locator("#dr-words").inputValue()).length).toBe(100);
    await expect(page.locator("#dr-reason")).toHaveAttribute("maxlength", "500");
  });

  test("7: a failed send keeps the text and can be sent again", async ({ page }) => {
    await open(page, "/#/");
    await page.locator(".dr-row .dr-open").click();
    await page.evaluate((k) => {
      const set = Storage.prototype.setItem;
      window.__fix = () => { Storage.prototype.setItem = set; };
      Storage.prototype.setItem = function (key) { if (key === k) throw new Error("full"); return set.apply(this, arguments); };
    }, KEY);
    await page.locator("#dr-words").fill("נתוני רוח");
    await page.locator("#dr-reason").fill("סיבה");
    await panel(page).getByRole("button", { name: "שליחה" }).click();
    await expect(page.locator("#dr-send-err")).toHaveText("הבקשה לא נשלחה. נסו שוב.");
    await expect(page.locator("#dr-words")).toHaveValue("נתוני רוח");
    await expect(page.locator("#dr-reason")).toHaveValue("סיבה");
    await page.evaluate(() => window.__fix());
    await panel(page).getByRole("button", { name: "שליחה" }).click();
    await expect(panel(page)).toContainText("הבקשה נשלחה");
    expect((await saved(page)).records).toHaveLength(1);
  });
});

test.describe("counting", () => {
  // the names the spec assumes, in place of the site's own
  const NAMES = [["מחוזות התגוננות", "zones", "curated.def_zones"], ["נפות", "areas", "curated.areas"]];
  async function assumeNames(page) {
    const repo = (n, i) => ({ id: i + 1, nameHe: n[0], nameEn: n[1], ownerHe: "רע״ן", ownerEn: "head", restricted: true, accessState: "blocked", blocked: { reasonHe: "x" }, group: { db: "db", he: "אגם", en: "lake" } });
    const layer = (n, i) => ({ id: i + 10, repoId: i + 1, titleHe: n[0], titleEn: n[1], ownerHe: "רע״ן", sqlName: n[2] });
    await page.route("**/data/consumer/repositories.json", (r) => r.fulfill({ json: { items: NAMES.map(repo), total: 2, facets: {} } }));
    await page.route("**/data/consumer/layers.json", (r) => r.fulfill({ json: { items: NAMES.map(layer), total: 2, facets: {} } }));
  }
  const words = async (page) => (await saved(page)).records.map((r) => r.w);

  test("8: Enter, the button and 3 quiet seconds each count one search", async ({ page }) => {
    await open(page, "/#/");
    await page.locator("#nl-q").pressSequentially("סופות חול", { delay: 0 });
    await page.keyboard.press("Enter"); // before the answer is on screen
    await expect(none(page)).toBeVisible();
    await page.keyboard.press("Escape");
    expect(await words(page)).toEqual(["סופות חול"]);
    await search(page, "מפלס הכנרת");
    await none(page).click();
    await page.keyboard.press("Escape");
    expect(await words(page)).toEqual(["סופות חול", "מפלס הכנרת"]);
    await search(page, "רעידות אדמה");
    await page.waitForTimeout(3100);
    await page.mouse.click(700, 700); // closes the box
    await expect.poll(() => words(page)).toEqual(["סופות חול", "מפלס הכנרת", "רעידות אדמה"]);
  });

  test("8, 9: one record per search: unfinished typing, and a search that ends well, are not counted", async ({ page }) => {
    await open(page, "/#/");
    await search(page, "מקלטימ זמניים");
    await page.keyboard.press("Escape"); // left before it was finished
    expect(await words(page)).toEqual([]);
    await search(page, "אאא");
    await page.keyboard.press("Enter");
    await search(page, "אאא בבב");
    await page.keyboard.press("Enter");
    await page.locator("#nl-q").fill("");
    expect(await words(page)).toEqual(["אאא בבב"]); // only the last finished text
    await search(page, "גגג");
    await page.keyboard.press("Enter");
    await search(page, "נפות");
    await page.keyboard.press("Escape");
    expect(await words(page)).toEqual(["אאא בבב"]);
  });

  test("9: a search with another filter is not counted", async ({ page }) => {
    await open(page, "/#/");
    await page.locator("#nl-field").selectOption("owner");
    await searchDone(page, "נפות");
    expect(await words(page)).toEqual([]);
    await page.locator("#nl-field").selectOption("name");
    await search(page, "נפות");
    await expect(box(page).getByRole("option")).toHaveCount(1);
  });

  test("10: simple typos are left out, real gaps are kept", async ({ page }) => {
    await assumeNames(page);
    await open(page, "/#/");
    const kept = ["נפת", "מחזת", "מחוזת מקלטים", "המחוזת", "מחוזת נפןת", "מקלטים"];
    const ignored = ["מחוזת", "מחזוות", "נפןת", "מחוזת התגוננת", "המחוזות"];
    for (const w of [...ignored, ...kept]) await searchDone(page, w);
    expect((await words(page)).sort()).toEqual([...kept].sort());
  });

  test("9, 11: data we have and searches under 2 characters are not counted", async ({ page }) => {
    await assumeNames(page);
    await open(page, "/#/");
    await search(page, "def_zones"); // a blocked table's address name is not shown, but we do have it
    await expect(none(page)).toBeVisible();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await page.locator("#nl-q").fill("ש");
    await page.keyboard.press("Enter");
    await expect(box(page)).toBeHidden();
    await page.locator("#nl-q").fill("");
    expect(await words(page)).toEqual([]);
  });

  test("12: a repeated search is one record a day with the latest spelling", async ({ page }) => {
    await open(page, "/#/");
    await searchDone(page, "מקלטים");
    await searchDone(page, "מקלטימ");
    const s = await saved(page);
    expect(s.records).toHaveLength(1);
    expect(s.records[0]).toEqual(expect.objectContaining({ w: "מקלטימ", p: expect.stringMatching(/^p/) }));
  });

  test("13: the box works when counting fails", async ({ page }) => {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript((k) => localStorage.setItem(k, "{broken"), KEY);
    await open(page, "/#/");
    await search(page, "מזג אוויר");
    await page.keyboard.press("Enter");
    await expect(none(page)).toBeVisible();
    await page.keyboard.press("Escape");
    expect(errors).toEqual([]);
  });
});

test.describe("ranked list", () => {
  const now = Date.now();
  const s = (w, p, d = 1) => ({ k: "s", w, p, t: now - d * DAY });
  const r = (w, p, y, d = 1) => ({ k: "r", w, p, t: now - d * DAY, ...(y ? { y } : {}) });

  test("14: a consumer sees the no-access screen and no link; signed out goes to sign-in", async ({ page, browser }) => {
    await open(page, LIST, "consumer");
    await expect(page.getByText("אין לכם הרשאה לצפות במסך הזה.")).toBeVisible();
    await expect(page.locator("#dr-panel")).toHaveCount(0);
    await expect(page.getByText("מקלטים ציבוריים")).toHaveCount(0);
    await page.getByRole("link", { name: "לדף הבית" }).click();
    await expect(page.locator(".dr-row")).toBeVisible();
    await expect(page.getByText("נתונים חסרים", { exact: true })).toHaveCount(0);
    const other = await browser.newPage();
    await other.goto(page.url().split("#")[0] + "#/admin?tab=missing");
    await expect(other).toHaveURL(/#\/login/);
    await other.close();
  });

  test("the user menu leads to the list", async ({ page }) => {
    await open(page, "/#/");
    await page.locator(".nl-avatar").click();
    await page.getByRole("link", { name: "ניהול הקטלוג" }).click();
    await page.getByRole("link", { name: "נתונים חסרים" }).click();
    await expect(page.getByRole("heading", { name: "נתונים שחסרים בקטלוג" })).toBeVisible();
    await expect(page.locator("main:visible")).toHaveCount(1);
  });

  test("16, 17: same words are one entry, different words are two, people are counted once", async ({ page }) => {
    await seed(page, [
      s("אאא", "A"), r("אאא", "A"), s("אאא", "B"), r("אאא", "C"),
      s('רע"ן אב"כ', "A", 3), s("רע״ן אב״כ", "B", 2), s("רען  אבכ", "C", 1),
      s("סירנה", "A"), s("הסירנה", "A"), s("ABC", "A", 2), s("abc", "B", 1), s("גשרימ", "A", 2), s("גשרים", "B", 1)
    ]);
    await open(page, LIST);
    expect(await nums(page, "אאא")).toEqual([3, 2, 2]);
    expect(await nums(page, "רען אבכ")).toEqual([3, 3, 0]);
    expect(await nums(page, "abc")).toEqual([2, 2, 0]);
    expect(await nums(page, "גשרים")).toEqual([2, 2, 0]);
    expect(await nums(page, "סירנה")).toEqual([1, 1, 0]);
    expect(await nums(page, "הסירנה")).toEqual([1, 1, 0]);
  });

  test("18, 25: 90 Israel calendar days are counted, and records over 12 months old are deleted", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2027-05-31T12:00:00+03:00"));
    const at = (w, iso) => ({ k: "s", w, p: "A", t: Date.parse(iso) });
    await seed(page, [at("בפנים", "2027-03-03T00:30:00+02:00"), at("בחוץ", "2027-03-02T23:30:00+02:00"), at("ישן", "2026-05-01T12:00:00+03:00")]);
    await open(page, LIST);
    await expect(row(page, "בפנים")).toHaveCount(1);
    await expect(row(page, "בחוץ")).toHaveCount(0);
    await row(page, "בפנים").getByRole("button", { name: "כבר קיים אצלנו" }).click();
    expect((await saved(page)).records.map((x) => x.w)).toEqual(["בפנים", "בחוץ"]);
  });

  test("15, 19, 20: order, bars and the 'too few' text; no person code on the page", async ({ page }) => {
    await seed(page, [
      ...["A", "B", "C"].map((p) => s("שלוש חיפשו", p, 1)), ...["A", "B", "C"].map((p) => r("שלוש ביקשו", p, "", 9)),
      s("שניים ישן", "A", 9), s("שניים ישן", "B", 9), s("שניים חדש", "A", 1), s("שניים חדש", "B", 1)
    ]);
    await open(page, LIST);
    const words = await page.locator("#dr-panel tbody th").allInnerTexts();
    const at = (w) => words.indexOf(w);
    expect(words[0]).toBe("מזג אוויר");
    expect(at("שלוש ביקשו")).toBeLessThan(at("שלוש חיפשו"));
    expect(at("שלוש חיפשו")).toBeLessThan(at("שניים חדש"));
    expect(at("שניים חדש")).toBeLessThan(at("שניים ישן"));
    expect(words[words.length - 1]).toBe("מחסני חירום"); // one person
    const widths = await page.locator(".dr-meter i").evaluateAll((b) => b.map((x) => x.getBoundingClientRect().width));
    expect(widths).toEqual([...widths].sort((a, b) => b - a));
    await expect(row(page, "שניים חדש")).toContainText("מעט מדי כדי להצביע על מגמה");
    await expect(row(page, "שלוש ביקשו")).not.toContainText("מעט מדי");
    expect(await page.locator("#dr-panel").innerHTML()).not.toMatch(/example-\d|secret/);
  });

  test("21: reasons open newest first, as typed", async ({ page }) => {
    await seed(page, [r("דדד", "A", "ישנה", 5), r("דדד", "B", "<b>חדשה</b>\nשורה", 1), r("דדד", "C", "", 1)]);
    await open(page, LIST);
    const e = row(page, "דדד");
    await e.getByRole("button", { name: "הצגת סיבות (2)" }).click();
    await expect(page.getByText("הטקסט מוצג כפי שנכתב ועשוי לכלול שמות.")).toBeVisible();
    expect(await page.locator(".dr-reason").allInnerTexts()).toEqual(["<b>חדשה</b>\nשורה", "ישנה"]);
    await e.getByRole("button", { name: "הסתרת סיבות" }).click();
    await expect(page.locator(".dr-reason")).toHaveCount(0);
    await expect(row(page, "גני ילדים")).toContainText("—");
  });

  test("22, 23: mark, more requests, undo", async ({ page }) => {
    await open(page, LIST);
    expect(await nums(page, "מקלטים ציבוריים")).toEqual([11, 9, 4]);
    await row(page, "מקלטים ציבוריים").getByRole("button", { name: "כבר קיים אצלנו" }).click();
    await expect(row(page, "מקלטים ציבוריים")).toHaveCount(0);
    await go(page, "/#/");
    await search(page, "מקלטים ציבוריים");
    await request(page, "סיבה חדשה");
    await go(page, LIST);
    await expect(row(page, "גני ילדים")).toHaveCount(1);
    await expect(row(page, "מקלטים ציבוריים")).toHaveCount(0);
    await page.getByRole("tab", { name: "סומנו כקיימים" }).click();
    expect(await nums(page, "מקלטים ציבוריים")).toEqual([12, 10, 5]);
    await row(page, "מקלטים ציבוריים").getByRole("button", { name: "ביטול הסימון" }).click();
    await page.getByRole("tab", { name: "חסרים", exact: true }).click();
    await expect(page.locator("#dr-panel tbody th").nth(1)).toHaveText("מקלטים ציבוריים");
  });

  test("the demo story: search, ask, and see it at the top", async ({ page }) => {
    await open(page, "/#/");
    await search(page, "מזג אוויר");
    await request(page, "לתכנון פינוי לפני סופה");
    await go(page, LIST);
    expect(await nums(page, "מזג אוויר")).toEqual([15, 13, 6]);
    await row(page, "מזג אוויר").getByRole("button", { name: "הצגת סיבות (4)" }).click();
    await expect(page.locator(".dr-reason").first()).toHaveText("לתכנון פינוי לפני סופה");
  });

  test("two accounts are two people", async ({ page }) => {
    await open(page, "/#/");
    await searchDone(page, "סופות חול");
    await page.evaluate(() => sessionStorage.setItem("auth", JSON.stringify({ signedIn: true, role: "consumer" })));
    await go(page, "/#/catalog");
    await expect(page.locator('#nl-bar a[href="#/admin"]')).toHaveCount(0);
    await searchDone(page, "סופות חול");
    expect(new Set((await saved(page)).records.map((x) => x.p)).size).toBe(2);
  });

  test("24: failed mark, load error and empty marked view", async ({ page }) => {
    await open(page, LIST);
    await page.evaluate((k) => {
      const set = Storage.prototype.setItem;
      window.__fix = () => { Storage.prototype.setItem = set; };
      Storage.prototype.setItem = function (key) { if (key === k) throw new Error("full"); return set.apply(this, arguments); };
    }, KEY);
    await row(page, "בתי חולים").getByRole("button", { name: "כבר קיים אצלנו" }).click();
    await expect(page.locator("#dr-panel [role=alert]")).toHaveText("הפעולה לא נשמרה. נסו שוב.");
    await expect(row(page, "בתי חולים")).toHaveCount(1);
    await page.evaluate(() => window.__fix());
    await page.getByRole("tab", { name: "סומנו כקיימים" }).click();
    for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "ביטול הסימון" }).first().click();
    await expect(page.getByText("אין פריטים שסומנו.")).toBeVisible();
    await expect(page.getByRole("tab", { name: "סומנו כקיימים" })).toBeFocused();
    await page.evaluate((k) => localStorage.setItem(k, "{broken"), KEY);
    await page.reload();
    await expect(page.locator("#dr-panel")).toContainText("שגיאה בטעינה");
    await page.evaluate((k) => localStorage.removeItem(k), KEY);
    await page.getByRole("button", { name: "נסו שוב" }).click();
    await expect(row(page, "מזג אוויר")).toHaveCount(1);
  });

  test("reset demo clears what was sent", async ({ page }) => {
    await open(page, "/#/");
    await searchDone(page, "אאא");
    expect((await saved(page)).records).toHaveLength(1);
    await page.locator(".nl-avatar").click();
    await page.getByRole("button", { name: "איפוס הדגמה" }).click();
    await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), KEY).catch(() => "wait")).toBeNull();
  });
});

test.describe("accessibility", () => {
  const scan = async (page) => {
    await page.waitForTimeout(700);
    const res = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    return res.violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
  };
  test("nothing found, and the panel", async ({ page }) => {
    await open(page, "/#/");
    await search(page, "מזג אוויר");
    expect(await scan(page)).toEqual([]);
    await none(page).click();
    expect(await scan(page)).toEqual([]);
  });
  test("ranked list with reasons open", async ({ page }) => {
    await open(page, "/#/admin?tab=missing");
    await page.locator("[data-reasons]").first().click();
    expect(await scan(page)).toEqual([]);
  });
});
