/*
 * The new look (31 December 2026), after the design of the new site: sign-in page, top bar with search, home page and
 * "ניהול הקטלוג". It covers the pages that DC-26 uses; every other page keeps its content under the new bar.
 *
 * It draws its own #nl-bar and #nl-page next to the app's #root and hides the app's bar, home and admin page with
 * CSS (html.nl, html.nl-own). Nothing the app owns is moved. The previous look is still there: open ?look=old
 * (remembered in this browser; ?look=new goes back).
 */
(function () {
  "use strict";

  var LOOK = "agamim-look";
  var FINISH_MS = 3000; // a search is finished when the person stops typing for this long
  var html = document.documentElement;
  try {
    var asked = new URLSearchParams(location.search).get("look");
    if (asked === "old") localStorage.setItem(LOOK, "old");
    if (asked === "new") localStorage.removeItem(LOOK);
    if (localStorage.getItem(LOOK) === "old") return;
    sessionStorage.setItem("splash-seen", "1"); // the new site has no welcome screen: the app takes it as already shown
  } catch (e) {}
  var DR = window.__agamimRequests;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function svg(paths, size) {
    return '<svg width="' + (size || 20) + '" height="' + (size || 20) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + "</svg>";
  }
  var DB = svg('<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14a8 3 0 0 0 16 0V5"/><path d="M4 12a8 3 0 0 0 16 0"/>');
  var TABLE = svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>');
  var LOCK = svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', 14);
  var OPEN = svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.500-2"/>', 14);
  var ASK = svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM12 7v6M9 10h6"/>', 18) + "<span>בקשת נתונים חדשים</span>";
  var MISSING = '<svg class="dr-icon" viewBox="0 0 48 48" fill="none" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="48" height="48" rx="14" fill="#e9eef5"/><path d="M23 35h-8a3 3 0 0 1-3-3V16a3 3 0 0 1 3-3h18a3 3 0 0 1 3 3v7M12 20h24M12 27.500h11M20.500 20v15" stroke="#2e4c6d"/><rect x="26.500" y="26.500" width="12" height="12" rx="3.500" fill="#fdf1dc" stroke="#e58a00"/><path d="M32.500 30v5M30 32.500h5" stroke="#8a4b00"/></svg>';

  function auth() { try { return JSON.parse(sessionStorage.getItem("auth") || "null") || {}; } catch (e) { return {}; } }
  function isAdmin() { return !!auth().signedIn && typeof window.__agamimIsAdmin === "function" && window.__agamimIsAdmin(); }
  function person() { try { return (JSON.parse(localStorage.getItem("agamim-profile-v1") || "{}") || {}).name || ""; } catch (e) { return ""; } }
  function route() {
    var h = location.hash.replace(/^#/, "") || "/", i = h.indexOf("?");
    return { path: i < 0 ? h : h.slice(0, i), p: new URLSearchParams(i < 0 ? "" : h.slice(i + 1)) };
  }
  function day(iso) { return iso ? new Date(iso).toLocaleDateString("he-IL", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jerusalem" }) : "—"; }
  function access(blocked) { return '<span class="nl-access' + (blocked ? " nl-access--blocked" : "") + '">' + (blocked ? LOCK + "חסום" : OPEN + "פתוח") + "</span>"; }

  /* ---------- data: the same files the app reads, so edits, deletions and access changes show here too ---------- */
  var data = null;
  function load() {
    if (data) return data;
    function get(name) { return fetch("data/consumer/" + name).then(function (r) { if (!r.ok) throw new Error(name); return r.json(); }); }
    data = Promise.all([get("repositories.json"), get("layers.json"), DR.catalog()]).then(function (res) {
      var layers = {}, lakes = [], by = {};
      (res[1].items || []).forEach(function (l) { if (!layers[l.repoId]) layers[l.repoId] = l; });
      var tables = (res[0].items || []).map(function (r) {
        var l = layers[r.id] || {}, g = r.group || {}, key = g.db || "";
        if (!by[key]) lakes.push((by[key] = { name: String(g.he || key || "מאגר מידע").replace(/\s*\(.*\)\s*$/, ""), db: key, tables: [], owners: [] }));
        var t = { id: r.id, name: r.nameHe || "", en: r.nameEn || "", desc: r.purposeHe || l.descHe || "", owner: r.ownerHe || "", sql: l.sqlName || "", lake: by[key], blocked: !!r.restricted, updated: l.lastUpdated || "" };
        by[key].tables.push(t);
        if (t.owner && by[key].owners.indexOf(t.owner) < 0) by[key].owners.push(t.owner);
        return t;
      });
      return { tables: tables, lakes: lakes, words: res[2], updated: tables.map(function (t) { return t.updated; }).sort().pop() };
    });
    data.catch(function () { data = null; });
    return data;
  }

  /* ---------- search ---------- */
  function hay(parts) { return DR.split(parts.join(" ")).join(" "); }
  function find(d, q, field) {
    var words = DR.split(q);
    if (!words.length) return { lakes: [], tables: [] };
    function has(parts) { var h = hay(parts); return words.every(function (w) { return h.indexOf(w) >= 0; }); }
    return {
      lakes: d.lakes.filter(function (k) { return field === "all" || field === "name" || field === "lake" ? has([k.name, k.db]) : false; }),
      tables: d.tables.filter(function (t) {
        var parts = { name: [t.name, t.en], description: [t.desc], lake: [t.lake.name, t.lake.db], owner: [t.owner] };
        // a blocked table is not found by its address name
        return has(field === "all" ? [t.name, t.en, t.desc, t.owner, t.blocked ? "" : t.sql] : parts[field]);
      })
    };
  }
  function highlight(text, q) {
    var low = text.toLowerCase(), w = q.toLowerCase().split(/\s+/).filter(function (x) { return x && low.indexOf(x) >= 0; })[0];
    if (!w) return esc(text);
    var i = low.indexOf(w);
    return esc(text.slice(0, i)) + "<mark>" + esc(text.slice(i, i + w.length)) + "</mark>" + esc(text.slice(i + w.length));
  }

  var bar = null, input, box, field, avatar, menu;
  var timer = 0, wait = 0, seq = 0, active = 0;
  /* One search begins when the person starts typing and ends when the box closes or is emptied.
     "failed" is its last finished text that found nothing; it is counted when the search ends. */
  var shown = null;   // { q, none } for the results on screen
  var failed = null;
  var entered = false; // Enter was pressed before the results arrived
  var known = null;   // the catalog's names, for the counting rules
  function finish() {
    clearTimeout(timer);
    if (shown && shown.none && field.value === "all" && shown.q === input.value) failed = shown.q;
  }
  function endSearch() {
    clearTimeout(timer);
    if (failed != null && known) DR.countSearch(failed, known);
    failed = shown = null;
  }
  function closeBox() {
    seq++;
    clearTimeout(wait);
    endSearch();
    box.hidden = true;
    box.textContent = "";
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function options() { return $$("[role=option]", box); }
  function choose(i) {
    var o = options();
    if (!o.length) return;
    active = (i + o.length) % o.length;
    o.forEach(function (x, k) { x.setAttribute("aria-selected", String(k === active)); });
    input.setAttribute("aria-activedescendant", o[active].id);
    o[active].scrollIntoView({ block: "nearest" });
  }
  function type() {
    clearTimeout(timer);
    clearTimeout(wait);
    shown = null;
    entered = false;
    if (DR.clean(input.value).length < 2) {
      if (!input.value.trim()) endSearch();
      box.hidden = true;
      input.setAttribute("aria-expanded", "false");
      return;
    }
    var mine = ++seq, q = input.value;
    wait = setTimeout(function () {
      load().then(function (d) {
        if (mine !== seq) return;
        known = d.words;
        results(q, find(d, q, field.value));
      }, function () {
        if (mine !== seq) return;
        draw('<p class="nl-none">שגיאה בטעינה</p>');
      });
    }, 120);
  }
  function draw(inner) {
    box.innerHTML = inner;
    box.hidden = false;
    input.setAttribute("aria-expanded", "true");
    input.removeAttribute("aria-activedescendant");
  }
  function results(q, r) {
    var none = !r.lakes.length && !r.tables.length;
    shown = { q: q, none: none };
    if (none) {
      draw('<div class="nl-none"><p role="status">לא נמצאו תוצאות עבור ״<bdi>' + esc(q.trim()) + '</bdi>״. נסו מילה אחרת או חיפוש בכל השדות.<b>לא מצאתם? ספרו לנו מה חסר</b></p><button type="button" class="nl-btn nl-btn--main dr-open">' + ASK + "</button></div>");
      $(".dr-open", box).addEventListener("click", function () {
        finish();
        closeBox();
        DR.open(q, null);
      });
      if (entered) finish(); else timer = setTimeout(finish, FINISH_MS);
      return;
    }
    failed = null; // the last text found something
    var n = 0;
    function group(title, list, row) { return list.length ? '<div role="group" aria-label="' + title + '"><p class="nl-group" aria-hidden="true">' + title + "</p>" + list.map(row).join("") + "</div>" : ""; }
    function option(href, icon, title, sub, end) {
      return '<a role="option" tabindex="-1" id="nl-o' + n++ + '" href="' + href + '" class="nl-hit">' + icon + "<span><b>" + title + "</b><small>" + sub + "</small></span>" + end + "</a>";
    }
    draw('<div role="listbox" id="nl-list" aria-label="תוצאות חיפוש">' + group("מאגרים", r.lakes, function (k) { return option("#/catalog", DB, highlight(k.name, q), k.tables.length + " טבלאות", ""); }) +
      group("טבלאות", r.tables, function (t) { return option("#/repo/" + t.id, TABLE, highlight(t.name, q), esc(t.lake.name), access(t.blocked)); }) + "</div>");
    options().forEach(function (o) { o.addEventListener("click", function () { input.value = ""; closeBox(); input.blur(); }); });
    choose(0);
    if (entered) options()[0].click();
  }

  /* ---------- top bar ---------- */
  // the app's own buttons still do the work: notices, help, reset, sign-out, add a repository
  // (its admin page has no such buttons, so from there the action happens on the home page)
  function press(text) {
    function find() {
      return $$("header.no-print button, header.no-print a").filter(function (x) { return ((x.getAttribute("aria-label") || "") + x.textContent).indexOf(text) >= 0; })[0];
    }
    var b = find();
    if (b) { b.click(); return; }
    location.hash = "#/";
    var left = 40;
    (function again() {
      b = find();
      if (b) b.click(); else if (left--) setTimeout(again, 50);
    })();
  }
  function drawBar() {
    var admin = isAdmin(), name = person();
    var key = admin + "|" + name;
    if (bar && bar.isConnected && bar.getAttribute("data-key") === key) return;
    if (bar) bar.remove();
    var t = document.createElement("template");
    t.innerHTML = '<header id="nl-bar" dir="rtl"><div class="nl-w"><a class="nl-brand" href="#/"><img src="./pakar-logo.svg" alt="פיקוד העורף"><img src="./agamim-logo.png" alt="ענף אגמים"><img src="./agamim-emblem.png" alt="סמל ענף אגמים"><b>מפעל הנתונים הלאומי</b></a>' +
      '<div class="nl-search" role="search">' + svg('<circle cx="11" cy="11" r="7"/><path d="m21 21-5-5"/>') +
      '<input id="nl-q" type="text" role="combobox" aria-label="חיפוש בקטלוג" aria-autocomplete="list" aria-expanded="false" aria-controls="nl-box" autocomplete="off" placeholder="חיפוש מקורות מידע"><kbd aria-hidden="true">/</kbd>' +
      '<select id="nl-field" aria-label="שדה לחיפוש"><option value="all">הכל</option><option value="name">שם</option><option value="description">תיאור</option><option value="lake">מאגר</option><option value="owner">בעלים</option></select>' +
      '<div id="nl-box" class="nl-box" hidden></div></div>' +
      '<button type="button" class="nl-round" data-press="התראות" aria-label="הודעות מערכת">' + svg('<path d="M18 9a6 6 0 0 0-12 0c0 6-2 7-2 7h16s-2-1-2-7M10 20a2 2 0 0 0 4 0"/>') + "</button>" +
      '<div class="nl-user"><button type="button" class="nl-avatar" aria-haspopup="true" aria-expanded="false" aria-label="תפריט משתמש" data-initials="' + esc(name.split(/\s+/).map(function (w) { return w[0] || ""; }).join("").slice(0, 2) || "א") + '"></button><div class="nl-menu" hidden><p><b>' + esc(name || "משתמש הדגמה") + "</b><span>" + (admin ? "מנהל קטלוג" : "צרכן נתונים") + "</span></p>" +
      (admin ? '<a href="#/admin">ניהול הקטלוג</a><button type="button" data-press="הוספת מאגר">הוספת מאגר</button>' : "") +
      '<a href="#/catalog">כל הטבלאות</a><button type="button" data-press="עזרה">עזרה</button><button type="button" data-press="איפוס הדגמה">איפוס הדגמה</button><button type="button" data-press="יציאה">התנתקות</button></div></div></div></header>';
    bar = t.content.firstElementChild;
    bar.setAttribute("data-key", key);
    document.body.insertBefore(bar, document.body.firstChild);
    input = $("#nl-q", bar);
    field = $("#nl-field", bar);
    box = $("#nl-box", bar);
    var search = $(".nl-search", bar);
    avatar = $(".nl-avatar", bar);
    menu = $(".nl-menu", bar);

    input.addEventListener("input", type);
    input.addEventListener("focus", function () { if (box.hidden && input.value) type(); });
    field.addEventListener("change", type);
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); choose(active + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); choose(active - 1); }
      else if (e.key === "Enter") {
        e.preventDefault();
        var o = !box.hidden && shown && shown.q === input.value ? options()[active] : null;
        if (o) o.click(); else { finish(); entered = true; }
      }
    });
    search.addEventListener("keydown", function (e) { if (e.key === "Escape") { closeBox(); input.focus(); } });
    search.addEventListener("focusout", function (e) { if (!search.contains(e.relatedTarget)) setTimeout(function () { if (search.isConnected && !search.contains(document.activeElement)) closeBox(); }, 150); });

    avatar.addEventListener("click", function () { toggle(menu.hidden); });
    $(".nl-user", bar).addEventListener("keydown", function (e) { if (e.key === "Escape") { toggle(false); avatar.focus(); } });
    $(".nl-user", bar).addEventListener("focusout", function (e) { if (e.relatedTarget && !$(".nl-user", bar).contains(e.relatedTarget)) toggle(false); });
    $$("[data-press]", bar).forEach(function (b) { b.addEventListener("click", function () { press(b.getAttribute("data-press")); }); });
  }
  function toggle(on) { menu.hidden = !on; avatar.setAttribute("aria-expanded", String(on)); }
  document.addEventListener("click", function (e) {
    if (bar && (!e.target.closest(".nl-user") || e.target.closest(".nl-menu a, .nl-menu button"))) toggle(false);
  });
  document.addEventListener("keydown", function (e) {
    if (!bar || !bar.isConnected || bar.hasAttribute("inert")) return;
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) { e.preventDefault(); input.focus(); }
  });
  window.addEventListener("pagehide", function () { if (bar) endSearch(); });

  /* ---------- pages ---------- */
  var page = null, on = "";
  var PICTURES = { "db-oref-base": "./repo-geography.svg" }; // a repository without its own picture gets the icon
  function home(d) {
    page.innerHTML = '<section class="nl-hero"><div class="nl-w"><p class="nl-hello">שלום ' + esc(person().split(/\s+/)[0]) + '</p><span class="nl-dash"></span><h1>מה תרצו לדעת?</h1><p class="nl-lead">חפשו מאגר או טבלה בשורת החיפוש למעלה, או בחרו מאגר מהרשימה</p>' +
      (d ? '<div class="nl-chips"><span><b>' + d.lakes.length + "</b>מאגרים</span><span><b>" + d.tables.length + "</b>טבלאות</span><span>עודכן " + day(d.updated) + "</span></div>" : "") + '</div></section><div class="nl-w">' +
      (d ? '<ul class="nl-cards">' + d.lakes.map(function (k) {
        return '<li><a class="nl-card" href="#/catalog"><span class="nl-pic" aria-hidden="true">' + (PICTURES[k.db] ? '<img src="' + PICTURES[k.db] + '" alt="">' : DB) + "</span><span class=\"nl-card-in\"><b>" + DB + esc(k.name) + "</b><span>" + esc(k.tables.map(function (t) { return t.name; }).join(", ")) + "</span><small><span>" + k.tables.length + " טבלאות</span><span>" + esc(k.owners.join(", ")) + "</span></small></span></a></li>";
      }).join("") + "</ul>" : '<p class="nl-mut nl-pad" role="alert">שגיאה בטעינה</p>') +
      '<div class="dr-row">' + MISSING + '<p><b>לא מצאתם את מה שחיפשתם?</b> ספרו לנו מה חסר</p><button type="button" class="nl-btn nl-btn--pill dr-open">' + ASK + "</button></div></div>";
    $(".dr-open", page).addEventListener("click", function () { DR.open("", this); });
  }

  var WELCOME = "agamim-welcome";
  if (sessionStorage.getItem(WELCOME)) html.classList.add("nl-enter"); // the same background from the first moment, so the page does not flash
  /* Right after signing in: the three logos and the name, then a fade into the home page. It never blocks anything. */
  function welcome(stay) {
    var w = document.createElement("div");
    w.className = "nl-welcome " + (stay ? "nl-welcome--wait" : "nl-welcome--out");
    w.dir = "rtl";
    w.setAttribute("aria-hidden", "true");
    w.innerHTML = '<div class="nl-logos">' + ["pakar-logo.svg", "agamim-logo.png", "agamim-emblem.png"].map(function (f) { return '<span class="nl-tile"><img src="./' + f + '" alt=""></span>'; }).join("") + "</div>" +
      '<svg viewBox="0 0 520 92">' + ["M68 14V34Q68 48 82 48H246Q260 48 260 62V78", "M260 14V78", "M452 14V34Q452 48 438 48H274Q260 48 260 62V78"].map(function (d) { return '<path pathLength="1" d="' + d + '"/>'; }).join("") + '<circle cx="260" cy="84" r="6"/></svg><p>מפעל הנתונים הלאומי</p>';
    document.body.appendChild(w);
    if (!stay) w.addEventListener("animationend", function (e) { if (e.target === w) w.remove(); });
  }

  /* The sign-in page looks like the new site's, but nothing here goes to Microsoft and no password is asked. */
  var DIAGRAM = '<svg class="nl-d-diagram" viewBox="0 0 480 360" aria-hidden="true" focusable="false"><g><path class="nl-d-line" pathLength="1" d="M240 70 V110 H88 V150"></path><g><path class="nl-d-line" pathLength="1" d="M88 206 V250 H46 V292"></path><rect class="nl-d-tile" x="28" y="292" width="36" height="36" rx="9" style="--d: 900ms;"></rect></g><g><path class="nl-d-line" pathLength="1" d="M88 206 V250 H88 V292"></path><rect class="nl-d-tile" x="70" y="292" width="36" height="36" rx="9" style="--d: 960ms;"></rect></g><g><path class="nl-d-line" pathLength="1" d="M88 206 V250 H130 V292"></path><rect class="nl-d-tile" x="112" y="292" width="36" height="36" rx="9" style="--d: 1020ms;"></rect></g><rect class="nl-d-lake" x="24" y="150" width="128" height="56" rx="16"></rect><path class="nl-d-wave" d="M46 180 q10 -9 21 0 t21 0 t21 0 t21 0"></path></g><g><path class="nl-d-line" pathLength="1" d="M240 70 V110 H240 V150"></path><g><path class="nl-d-line" pathLength="1" d="M240 206 V250 H198 V292"></path><rect class="nl-d-tile" x="180" y="292" width="36" height="36" rx="9" style="--d: 1020ms;"></rect></g><g><path class="nl-d-line" pathLength="1" d="M240 206 V250 H240 V292"></path><rect class="nl-d-tileAccent" x="222" y="292" width="36" height="36" rx="9" style="--d: 1080ms;"></rect></g><g><path class="nl-d-line" pathLength="1" d="M240 206 V250 H282 V292"></path><rect class="nl-d-tile" x="264" y="292" width="36" height="36" rx="9" style="--d: 1140ms;"></rect></g><rect class="nl-d-lake" x="176" y="150" width="128" height="56" rx="16"></rect><path class="nl-d-wave" d="M198 180 q10 -9 21 0 t21 0 t21 0 t21 0"></path></g><g><path class="nl-d-line" pathLength="1" d="M240 70 V110 H392 V150"></path><g><path class="nl-d-line" pathLength="1" d="M392 206 V250 H350 V292"></path><rect class="nl-d-tile" x="332" y="292" width="36" height="36" rx="9" style="--d: 1140ms;"></rect></g><g><path class="nl-d-line" pathLength="1" d="M392 206 V250 H392 V292"></path><rect class="nl-d-tile" x="374" y="292" width="36" height="36" rx="9" style="--d: 1200ms;"></rect></g><g><path class="nl-d-line" pathLength="1" d="M392 206 V250 H434 V292"></path><rect class="nl-d-tile" x="416" y="292" width="36" height="36" rx="9" style="--d: 1260ms;"></rect></g><rect class="nl-d-lake" x="328" y="150" width="128" height="56" rx="16"></rect><path class="nl-d-wave" d="M350 180 q10 -9 21 0 t21 0 t21 0 t21 0"></path></g><circle class="nl-d-root" cx="240" cy="56" r="14"></circle></svg>';
  function login() {
    page.innerHTML = '<main class="nl-login"><section><div class="nl-login-in"><div class="nl-logos"><img src="./pakar-logo.svg" alt="פיקוד העורף"><img src="./agamim-logo.png" alt="ענף אגמים"><img src="./agamim-emblem.png" alt="סמל ענף אגמים"></div>' +
      '<div class="nl-login-head"><h1>מפעל הנתונים הלאומי</h1><p class="nl-login-sub">מפסיקים לחפש נתונים. מתחילים לייצר תובנות.</p>' +
      '<p>מפעל הנתונים הלאומי משמש כקטלוג מרכזי למאגרי הנתונים ושכבות המידע הזמינים בענף אגמי"ם, ממקורות פנימיים של פיקוד העורף ומגופים חיצוניים, בהם גופים ממשלתיים וארגונים נוספים.</p>' +
      '<p>הקטלוג מאפשר לאתר את הנתונים הקיימים, להכיר את תוכנם ומבנם ולגשת אליהם במקום אחד, כדי לייעל את איתור המידע ולהנגיש אותו לצורכי מחקר, ניתוח ופיתוח.</p></div>' +
      '<button type="button" class="nl-btn nl-btn--main nl-ms" data-role="user"><svg width="18" height="18" viewBox="0 0 21 21" aria-hidden="true"><path fill="#f25022" d="M1 1h9v9H1z"/><path fill="#7fba00" d="M11 1h9v9h-9z"/><path fill="#00a4ef" d="M1 11h9v9H1z"/><path fill="#ffb900" d="M11 11h9v9h-9z"/></svg><span>התחברות עם חשבון Microsoft 365</span></button>' +
      '<div class="nl-help"><span class="nl-wa" aria-hidden="true">' + svg('<path d="M4 20l1.300-4A8 8 0 1 1 8.200 18.800z"/><path d="M9 9c0 3 3 6 6 6l1-2-2-1-1 1c-1-.5-2-1.500-2-2.500l1-1-1-2z"/>', 15) + '</span><span>בעיה בהתחברות? חמ"ל אגמי"ם בוואטסאפ</span></div>' +
      '<p class="nl-foot">הדגמה: כניסה כמנהל קטלוג, בלי Microsoft ובלי סיסמה. <button type="button" data-role="consumer">כניסה כצרכן נתונים</button></p></div></section><aside aria-hidden="true">' + DIAGRAM + "</aside></main>";
    $$("[data-role]", page).forEach(function (b) {
      b.addEventListener("click", function () {
        // the name comes with the account, so the old "welcome" form is not needed: an invented person stands in
        if (!person()) localStorage.setItem("agamim-profile-v1", JSON.stringify({ name: "דנה כהן", role: "ראש צוות נתונים", rank: "סרן", hierarchy: "HFC", endDate: "2027-06-30" }));
        sessionStorage.setItem("auth", JSON.stringify({ signedIn: true, role: b.getAttribute("data-role") }));
        sessionStorage.setItem(WELCOME, "1");
        welcome(true); // an empty cover while the page reloads; the logos come in after it
        setTimeout(function () {
          location.hash = "#/";
          location.reload(); // the app reads the sign-in when it starts
        }, 350);
      });
    });
  }

  var TABS = [["tables", "טבלאות"], ["lakes", "מאגרים"], ["owners", "בעלים"], ["notices", "הודעות"], ["missing", "נתונים חסרים"]];
  function table(cols, rows) {
    return '<div class="nl-card nl-scroll"><table class="nl-table"><thead><tr>' + cols.map(function (c) { return '<th scope="col">' + c + "</th>"; }).join("") + "</tr></thead><tbody>" +
      rows.map(function (r) { return "<tr>" + r.map(function (c, i) { return i ? "<td>" + c + "</td>" : '<th scope="row">' + c + "</th>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
  }
  function admin(d, tab) {
    if (!isAdmin()) {
      page.innerHTML = '<div class="nl-w nl-pad"><div class="nl-card nl-empty" role="alert"><b>אין לכם הרשאה לצפות במסך הזה.</b><a class="nl-btn" href="#/">לדף הבית</a></div></div>';
      return;
    }
    page.innerHTML = '<section class="nl-hero"><div class="nl-w"><span class="nl-dash"></span><h1 class="nl-h1">ניהול הקטלוג</h1><p class="nl-lead">פרטי הטבלאות, מי רואה אותן ומי הבעלים, במקום אחד</p><nav class="nl-seg" aria-label="ניהול הקטלוג">' +
      TABS.map(function (t) { return '<a href="#/admin?tab=' + t[0] + '"' + (t[0] === tab ? ' aria-current="page"' : "") + ">" + t[1] + "</a>"; }).join("") +
      '</nav><a class="nl-btn nl-btn--pill nl-runs" href="#/admin?view=runs">סטטוס הרצות</a></div></section><main class="nl-w nl-pad" id="nl-tab"></main>';
    var main = $("#nl-tab", page);
    if (tab === "missing") { DR.drawList(main); return; }
    if (tab === "notices") {
      main.innerHTML = '<div class="nl-card nl-empty"><p>הודעות המערכת נפתחות מהפעמון שבסרגל העליון.</p><button type="button" class="nl-btn">הצגת ההודעות</button></div>';
      $("button", main).addEventListener("click", function () { press("התראות"); });
      return;
    }
    if (!d) { main.innerHTML = '<div class="nl-card nl-empty" role="alert"><b>שגיאה בטעינה</b></div>'; return; }
    main.innerHTML = tab === "lakes" ? table(["מאגר", "טבלאות", "בעלים"], d.lakes.map(function (k) { return [esc(k.name), k.tables.length, esc(k.owners.join(", "))]; }))
      : tab === "owners" ? table(["בעלים", "טבלאות"], Array.from(new Set(d.tables.map(function (t) { return t.owner; }))).map(function (o) { return [esc(o), esc(d.tables.filter(function (t) { return t.owner === o; }).map(function (t) { return t.name; }).join(", "))]; }))
      : table(["טבלה", "מאגר", "גישה", "בעלים", "עדכון אחרון"], d.tables.map(function (t) { return ['<a href="#/repo/' + t.id + '">' + esc(t.name) + '</a><small dir="ltr">' + esc(t.sql) + "</small>", esc(t.lake.name), access(t.blocked), esc(t.owner), day(t.updated)]; }));
  }

  /* ---------- keep in step with the app ---------- */
  function newPage() {
    if (page) page.remove();
    page = document.createElement("div");
    page.id = "nl-page";
    page.dir = "rtl";
    document.body.insertBefore(page, bar ? bar.nextSibling : document.body.firstChild);
  }
  function run() {
    raf = 0;
    var r = route();
    html.classList.add("nl");
    if (r.path.indexOf("/login") === 0 || !auth().signedIn) {
      html.classList.add("nl-own");
      if (bar) { bar.remove(); bar = null; }
      if (on === "login") return;
      on = "login";
      newPage();
      login();
      return;
    }
    if (sessionStorage.getItem(WELCOME)) { sessionStorage.removeItem(WELCOME); welcome(false); html.classList.remove("nl-enter"); }
    drawBar();
    var isHome = r.path === "/", isList = r.path === "/admin" && !(r.p.get("view") === "runs" && isAdmin());
    var tab = r.p.get("tab") || "tables";
    if (!TABS.some(function (t) { return t[0] === tab; })) tab = "tables";
    html.classList.toggle("nl-own", isHome || isList);
    var want = isHome ? "home" : isList ? "admin:" + tab + ":" + isAdmin() : "";
    if (want === on) return;
    on = want;
    if (!want) { if (page) page.remove(); page = null; return; }
    newPage();
    var mine = page;
    function show(d) { if (page === mine) { if (isHome) home(d); else admin(d, tab); } }
    load().then(show, function () { show(null); });
  }
  var raf = 0;
  function schedule() { if (!raf) raf = requestAnimationFrame(run); }
  window.addEventListener("hashchange", function () { if (bar) { input.value = ""; closeBox(); toggle(false); } window.scrollTo(0, 0); schedule(); });
  new MutationObserver(schedule).observe(html, { childList: true, subtree: true });
  schedule();
})();
