/*
 * "Which data should we add next?" (DC-26, release 1).
 *
 * 1. The "request new data" form (a side panel). new-look.js puts its button on the home page and in the search box.
 * 2. Counting searches that find nothing, except for data the catalog already has and simple typos.
 * 3. The admin tab "נתונים חסרים": missing data, ranked by how many different people searched or asked in 90 days.
 *
 * Like the rest of this demo there is no server: records live in this browser's localStorage, next to
 * invented example data, and the admin check only hides the tab. A real deployment needs a server for
 * storing, counting and access, and approval from Privacy and Information Security.
 *
 * Storage: localStorage["agamim-data-requests-v1"] = {
 *   secret, records: [{ k: "s" (failed search) | "r" (request), w: words, y?: reason, p: person code, t: time }],
 *   marks: { "<cleaned words>": true | false }   // "we already have this"
 * }
 */
(function () {
  "use strict";

  var KEY = "agamim-data-requests-v1";
  var DAY = 86400000;
  var WINDOW_DAYS = 90;
  var MAX_WORDS = 100;
  var MAX_REASON = 500;
  var SEND_MS = 700; // stands in for the network, so the "sending" state can be seen

  var T = {
    button: "בקשת נתונים חדשים", sub0: "ספרו לנו מה חסר",
    words: "אילו נתונים חסרים לכם?", reason: "לשם מה הם נדרשים? (לא חובה)", warn: "אין לכתוב מידע אישי או מסווג.",
    send: "שליחה", sending: "שולח…", cancel: "ביטול", close: "סגירה", emptyWords: "יש לכתוב אילו נתונים חסרים.",
    sent: "הבקשה נשלחה. תודה, היא תעזור להחליט אילו נתונים להוסיף לקטלוג.", failed: "הבקשה לא נשלחה. נסו שוב.",
    title: "נתונים שחסרים בקטלוג", sub: "לפי מספר האנשים שחיפשו או ביקשו ב-90 הימים האחרונים. מי שגם חיפש וגם ביקש נספר פעם אחת",
    tabs: ["חסרים", "סומנו כקיימים"],
    cols: ["מה חיפשו או ביקשו", "אנשים", "חיפשו", "ביקשו", "סיבות", "פעולה"],
    hideReasons: "הסתרת סיבות", note: "הטקסט מוצג כפי שנכתב ועשוי לכלול שמות.", mark: "כבר קיים אצלנו", undo: "ביטול הסימון",
    loadError: "שגיאה בטעינה", retry: "נסו שוב", emptyTitle: "עדיין אין מה להציג",
    emptyBody: "כאן יופיעו חיפושים ללא תוצאות ובקשות מ-90 הימים האחרונים.", emptyMarked: "אין פריטים שסומנו.",
    tooFew: "מעט מדי כדי להצביע על מגמה", actionFailed: "הפעולה לא נשמרה. נסו שוב."
  };

  /* ---------- small helpers ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }
  function el(html) {
    var t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }
  var SCENE = '<svg class="scene" viewBox="0 0 560 210" aria-hidden="true"><rect width="560" height="210" fill="#e9eef5"/><rect x="56" y="33" width="212" height="152" rx="12" fill="#14263d" opacity=".06"/><rect x="56" y="29" width="212" height="152" rx="12" fill="#fff"/><path d="M56 61V41a12 12 0 0 1 12-12h188a12 12 0 0 1 12 12v20z" fill="#2e4c6d"/><g fill="#fff" opacity=".75"><rect x="84" y="42" width="34" height="6" rx="3"/><rect x="150" y="42" width="28" height="6" rx="3"/><rect x="198" y="42" width="40" height="6" rx="3"/></g><path d="M70 101h184M70 141h184" stroke="#e3e9f0"/><g fill="#c3cfdc"><rect x="82" y="78" width="36" height="6" rx="3"/><rect x="150" y="78" width="28" height="6" rx="3"/><rect x="198" y="78" width="40" height="6" rx="3"/><rect x="78" y="158" width="40" height="6" rx="3"/><rect x="144" y="158" width="34" height="6" rx="3"/><rect x="210" y="158" width="28" height="6" rx="3"/><rect x="82" y="118" width="28" height="6" rx="3"/></g><rect x="124" y="99" width="66" height="44" rx="10" fill="#fff" stroke="#e58a00" stroke-width="2" stroke-dasharray="5 5"/><path d="M358 98C322 70 300 122 204 121" fill="none" stroke="#e58a00" stroke-width="2" stroke-dasharray="2 7" stroke-linecap="round"/><path d="m213 114-9 7 9 7" fill="none" stroke="#e58a00" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M384 45h108a16 16 0 0 1 16 16v68a16 16 0 0 1-16 16h-16l-18 20v-20h-74a16 16 0 0 1-16-16V61a16 16 0 0 1 16-16z" fill="#fff"/><g fill="#c3cfdc"><rect x="408" y="61" width="84" height="6" rx="3"/><rect x="440" y="75" width="52" height="6" rx="3"/></g><rect x="405" y="91" width="66" height="42" rx="10" fill="#fdf1dc" stroke="#e58a00" stroke-width="2"/><path d="M438 104v16M430 112h16" stroke="#8a4b00" stroke-width="2.5" stroke-linecap="round"/></svg>';

  function auth() {
    try { return JSON.parse(sessionStorage.getItem("auth") || "null"); } catch (e) { return null; }
  }
  /* ---------- words: when are two entries the same? ---------- */
  var FINALS = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };
  function tidy(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
  function clean(s) {
    return tidy(tidy(s).replace(/["'״׳]/g, "")).replace(/[ךםןףץ]/g, function (c) { return FINALS[c]; }).toLowerCase();
  }
  function split(s) { return clean(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean); }

  /* ---------- does the catalog already have it, or is it a simple typo? ---------- */
  // One item per dataset, layer and lake: { hay: names + owner + table names, words: the words of its names }
  function catalog() {
    function get(name) {
      return fetch("data/consumer/" + name).then(function (r) {
        if (!r.ok) throw new Error("not available");
        return r.json();
      });
    }
    return Promise.all([get("repositories.json"), get("layers.json")]).then(function (res) {
      var items = [];
      var lakes = {};
      function add(names, others) {
        items.push({ hay: split(names.concat(others).join(" ")).join(" "), words: split(names.join(" ")) });
      }
      var tables = {};
      (res[1].items || []).forEach(function (l) {
        (tables[l.repoId] = tables[l.repoId] || []).push(l.sqlName || "");
        add([l.titleHe || "", l.titleEn || ""], [l.ownerHe || "", l.ownerEn || "", l.sqlName || ""]);
      });
      (res[0].items || []).forEach(function (r) {
        add([r.nameHe || "", r.nameEn || ""], [r.ownerHe || "", r.ownerEn || ""].concat(tables[r.id] || []));
        var g = r.group;
        if (g && !lakes[g.db]) { lakes[g.db] = true; add([g.he || "", g.en || ""], [g.db || ""]); }
      });
      return items;
    });
  }
  function found(words, items) {
    return items.some(function (it) { return words.every(function (w) { return it.hay.indexOf(w) >= 0; }); });
  }
  // one letter added, missing or replaced, or two neighbouring letters swapped
  function oneOff(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    var i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    if (a.length === b.length) {
      return a.slice(i + 1) === b.slice(i + 1) ||
        (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
    }
    return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  }
  function typo(words, items) {
    var any = false;
    var options = words.map(function (w) {
      if (w.length < 4 || items.some(function (it) { return it.hay.indexOf(w) >= 0; })) return [w];
      var near = {};
      items.forEach(function (it) { it.words.forEach(function (c) { if (oneOff(w, c)) near[c] = true; }); });
      near = Object.keys(near);
      if (!near.length) return [w];
      any = true;
      return near;
    });
    if (!any) return false;
    // try each item: every word must have at least one option that this item contains
    return items.some(function (it) {
      return options.every(function (o) { return o.some(function (w) { return it.hay.indexOf(w) >= 0; }); });
    });
  }
  function counts(text, items) {
    var words = split(text);
    return clean(text).length >= 2 && words.length > 0 && !found(words, items) && !typo(words, items);
  }
  // a finished search that found nothing. Counting is silent: if anything goes wrong nothing shows.
  function countSearch(text, items) {
    try { if (counts(text, items)) saveSearch(text); } catch (e) {}
  }

  /* ---------- dates: calendar days in Israel ---------- */
  var dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" });
  function dayNumber(t) {
    var p = dayFormat.format(new Date(t)).split("-");
    return Date.UTC(+p[0], p[1] - 1, +p[2]) / DAY;
  }
  function yearAgo() { var d = new Date(); d.setFullYear(d.getFullYear() - 1); return d.getTime(); }

  /* ---------- storage ---------- */
  function read() {
    var raw = localStorage.getItem(KEY);
    var s = raw ? JSON.parse(raw) : {};
    if (!Array.isArray(s.records)) s.records = [];
    if (!s.marks || typeof s.marks !== "object") s.marks = {};
    return s;
  }
  function write(s) {
    var oldest = yearAgo();
    s.records = s.records.filter(function (r) { return r.t >= oldest; }); // kept for 12 months
    localStorage.setItem(KEY, JSON.stringify(s));
  }
  // a lasting code per account, so that different people can be counted. Never shown on a screen.
  function person(s) {
    if (!s.secret) s.secret = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
    var text = s.secret + "|" + ((auth() || {}).role || "user");
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return "p" + (h >>> 0).toString(36);
  }
  function saveRequest(words, reason) {
    words = tidy(words);
    reason = String(reason || "").trim();
    if (!clean(words) || words.length > MAX_WORDS || reason.length > MAX_REASON) throw new Error("bad request");
    var s = read();
    var r = { k: "r", w: words, p: person(s), t: Date.now() };
    if (reason) r.y = reason;
    s.records.push(r);
    write(s);
  }
  // at most one failed search per person, entry and day; a later one that day updates its words and time
  function saveSearch(words) {
    words = tidy(tidy(words).slice(0, MAX_WORDS));
    var s = read();
    var p = person(s);
    var now = Date.now();
    var same = s.records.filter(function (r) {
      return r.k === "s" && r.p === p && clean(r.w) === clean(words) && dayNumber(r.t) === dayNumber(now);
    })[0];
    if (same) { same.w = words; same.t = now; } else s.records.push({ k: "s", w: words, p: p, t: now });
    write(s);
  }

  /* ---------- invented example data ---------- */
  // [words, people, searched, asked, days since the latest record, reasons (newest first), marked]
  var EXAMPLES = [
    ["מזג אוויר", 14, 12, 5, 1, ["לתכנון מענה באירועי חום ושיטפונות", "כדי לשלב תחזית בדוח המוכנות הרבעוני", "צריך גשם וטמפרטורה לפי יישוב"]],
    ["מקלטים ציבוריים", 11, 9, 4, 2, ["מיקום וקיבולת של מקלטים בכל רשות", "לבדוק אילו שכונות רחוקות ממקלט"]],
    ["בתי חולים", 9, 8, 3, 4, ["מספר מיטות ומיקום, לתרגיל פינוי"]],
    ["shelter capacity", 7, 5, 3, 5, ["Capacity per shelter, to compare with population"]],
    ["גני ילדים", 6, 6, 0, 10, []],
    ["תחנות כיבוי אש", 4, 2, 3, 20, ["לחישוב זמני הגעה", "לשכבה במפת התרגיל"]],
    ["צירי פינוי", 2, 2, 0, 30, []],
    ["מחסני חירום", 1, 0, 1, 40, ["לדעת מה נמצא קרוב לכל נפה"]],
    ["גבולות יישובים", 6, 5, 2, 15, ["צריך שכבת פוליגונים של כל היישובים"], true],
    ["כתובות", 3, 3, 0, 50, [], true]
  ];
  // dates are relative to today, so the example list never runs out of its 90 days
  function examples() {
    var now = Date.now();
    var records = [];
    EXAMPLES.forEach(function (e) {
      var people = e[1], searched = e[2], asked = e[3], reasons = e[5];
      function at(i) { return now - (e[4] + i * 2) * DAY; }
      var i;
      for (i = 0; i < searched; i++) records.push({ k: "s", w: e[0], p: "example-" + i, t: at(i) });
      for (i = 0; i < asked; i++) {
        var r = { k: "r", w: e[0], p: "example-" + (people - 1 - i), t: at(i) };
        if (reasons[i]) r.y = reasons[i];
        records.push(r);
      }
    });
    return records;
  }

  /* ---------- the ranked list ---------- */
  function entries(marked) {
    var s = read();
    var marks = {};
    EXAMPLES.forEach(function (e) { if (e[6]) marks[clean(e[0])] = true; });
    Object.keys(s.marks).forEach(function (k) { marks[k] = s.marks[k]; });
    var today = dayNumber(Date.now());
    var by = new Map();
    examples().concat(s.records).forEach(function (r) {
      if (dayNumber(r.t) <= today - WINDOW_DAYS) return;
      var key = clean(r.w);
      var e = by.get(key);
      if (!e) by.set(key, (e = { key: key, words: r.w, last: 0, all: new Set(), s: new Set(), r: new Set(), reasons: [] }));
      e.all.add(r.p);
      e[r.k].add(r.p);
      if (r.t >= e.last) { e.last = r.t; e.words = r.w; } // shown as typed most recently
      if (r.y) e.reasons.push(r);
    });
    return Array.from(by.values()).filter(function (e) { return !!marks[e.key] === marked; }).map(function (e) {
      return {
        key: e.key, words: e.words, last: e.last, total: e.all.size, searched: e.s.size, asked: e.r.size,
        reasons: e.reasons.sort(function (a, b) { return b.t - a.t; }).map(function (r) { return r.y; })
      };
    }).sort(function (a, b) { return b.total - a.total || b.asked - a.asked || b.last - a.last; });
  }
  function setMark(key, on) {
    var s = read();
    s.marks[key] = on;
    write(s);
  }

  /* ---------- request panel ---------- */
  var dialog = null;
  var opener = null;
  function closePanel() {
    if (!dialog) return;
    dialog.remove();
    dialog = null;
    setInert(false);
    // back to the button that opened it, or to the search box when that button is gone
    var b = opener && opener.isConnected && opener.offsetParent ? opener : $("#nl-q");
    if (b) b.focus({ preventScroll: true });
  }
  function setInert(on) {
    ["#root", "#nl-bar", "#nl-page"].forEach(function (q) { var e = $(q); if (e) e.toggleAttribute("inert", on); });
  }
  function openPanel(startWords, from) {
    if (dialog) return;
    opener = from || null;
    var f = { words: tidy(startWords).slice(0, MAX_WORDS), reason: "" };
    var dlg = dialog = el('<div class="nl-back no-print" dir="rtl"><div class="nl-panel" role="dialog" aria-modal="true" aria-label="' + T.button + '"><header>' +
      '<button type="button" class="nl-x" data-close aria-label="' + T.close + '">×</button><div><h2>' + T.button + "</h2><p>" + T.sub0 + '</p></div><img src="./agamim-logo.png" alt="ענף אגמים"></header>' +
      '<form novalidate><div class="nl-panel-body">' +
      '<label for="dr-words">' + T.words + ' <span aria-hidden="true">*</span></label><p class="nl-hint" id="dr-words-warn">' + T.warn + "</p>" +
      '<input id="dr-words" type="text" dir="auto" maxlength="' + MAX_WORDS + '" autocomplete="off" aria-required="true" aria-describedby="dr-words-err dr-words-warn"><p class="nl-err" id="dr-words-err" role="alert"></p>' +
      '<label for="dr-reason">' + T.reason + '</label><p class="nl-hint" id="dr-reason-warn">' + T.warn + "</p>" +
      '<textarea id="dr-reason" rows="4" dir="auto" maxlength="' + MAX_REASON + '" aria-describedby="dr-reason-warn"></textarea>' + SCENE + "</div>" +
      '<footer><button type="submit" class="nl-btn nl-btn--main">' + T.send + '</button><button type="button" class="nl-btn" data-cancel>' + T.cancel + '</button><span class="nl-err" id="dr-send-err" role="alert"></span></footer></form></div></div>');
    document.body.appendChild(dlg);
    setInert(true);
    var words = $("#dr-words", dlg), reason = $("#dr-reason", dlg), send = $("[type=submit]", dlg), cancel = $("[data-cancel]", dlg);
    words.value = f.words;
    $("[data-close]", dlg).addEventListener("click", closePanel);
    cancel.addEventListener("click", closePanel);
    dlg.addEventListener("mousedown", function (ev) { if (ev.target === dlg) closePanel(); });
    dlg.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") { ev.preventDefault(); closePanel(); return; }
      if (ev.key !== "Tab") return;
      var fs = $$("button:not([disabled]), input, textarea", dlg);
      var first = fs[0], last = fs[fs.length - 1];
      if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    });
    function busy(on) {
      send.disabled = cancel.disabled = words.readOnly = reason.readOnly = on;
      send.textContent = on ? T.sending : T.send;
    }
    $("form", dlg).addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (send.disabled) return;
      var bad = !clean(words.value);
      $("#dr-words-err", dlg).textContent = bad ? T.emptyWords : "";
      $("#dr-send-err", dlg).textContent = "";
      words.toggleAttribute("aria-invalid", bad);
      if (bad) { words.focus(); return; }
      busy(true);
      // closing the panel does not withdraw a request that is already on its way
      setTimeout(function () {
        var ok = true;
        try { saveRequest(words.value, reason.value); } catch (e) { ok = false; }
        if (!dlg.isConnected) return;
        if (!ok) { busy(false); $("#dr-send-err", dlg).textContent = T.failed; send.focus(); return; }
        $("form", dlg).replaceWith(el('<div class="nl-sent"><span aria-hidden="true">✓</span><p role="status">' + T.sent + '</p><button type="button" class="nl-btn nl-btn--main" data-done>' + T.close + "</button></div>"));
        $("[data-done]", dlg).addEventListener("click", closePanel);
        $("[data-done]", dlg).focus();
      }, SEND_MS);
    });
    words.focus();
  }

  /* ---------- admin tab ---------- */
  var redraw = null;
  function drawList(main) {
    var marked = false;
    var open = new Set();
    var failedKey = null;
    main.innerHTML = '<h2 class="nl-h2">' + T.title + '</h2><p class="nl-mut">' + T.sub + '</p><div class="nl-seg" role="tablist" aria-label="' + T.title + '">' +
      T.tabs.map(function (t, i) { return '<button type="button" role="tab" id="dr-tab' + i + '" aria-controls="dr-panel">' + t + "</button>"; }).join("") +
      '</div><div id="dr-panel" class="nl-card" role="tabpanel"></div>';
    var tabs = $$('[role="tab"]', main);
    var panel = $("#dr-panel", main);
    tabs.forEach(function (t, i) {
      t.addEventListener("click", function () { view(!!i); });
      t.addEventListener("keydown", function (ev) {
        if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
        ev.preventDefault();
        view(!i);
        tabs[1 - i].focus();
      });
    });
    function view(m) { marked = m; failedKey = null; draw(); }
    function message(title, text, more) {
      panel.innerHTML = '<div class="nl-empty">' + (title ? "<b>" + title + "</b>" : "") + (text ? "<p>" + text + "</p>" : "") + (more || "") + "</div>";
    }
    function draw(focusIndex) {
      tabs.forEach(function (t, i) {
        var on = !!i === marked;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
      });
      panel.setAttribute("aria-labelledby", "dr-tab" + (marked ? 1 : 0));
      var rows;
      try { rows = entries(marked); } catch (e) {
        message(T.loadError, "", '<button type="button" class="nl-btn" data-retry>' + T.retry + "</button>");
        $("[data-retry]", panel).addEventListener("click", function () { draw(); });
        return;
      }
      if (!rows.length) {
        if (marked) message("", T.emptyMarked); else message(T.emptyTitle, T.emptyBody);
        if (focusIndex != null) tabs[marked ? 1 : 0].focus();
        return;
      }
      var top = rows[0].total;
      panel.innerHTML = '<div class="nl-scroll" tabindex="0" role="region" aria-label="' + T.title + '"><table class="nl-table"><thead><tr>' +
        T.cols.map(function (c) { return '<th scope="col">' + c + "</th>"; }).join("") + "</tr></thead><tbody>" +
        rows.map(function (e, i) {
          var few = e.total < 3, n = e.reasons.length, isOpen = open.has(e.key);
          return '<tr data-i="' + i + '"><th scope="row"><bdi dir="auto">' + esc(e.words) + "</bdi></th>" +
            '<td class="dr-people"><span class="dr-meter' + (few ? " dr-meter--few" : "") + '"><b>' + e.total + '</b><i aria-hidden="true" style="width:' + (e.total / top) * 180 + 'px"></i></span>' +
            (few ? "<small>" + T.tooFew + "</small>" : "") + "</td>" +
            '<td class="dr-num">' + e.searched + '</td><td class="dr-num">' + e.asked + "</td>" +
            "<td>" + (n ? '<button type="button" class="nl-btn nl-btn--small" data-reasons aria-expanded="' + isOpen + '">' + (isOpen ? T.hideReasons : "הצגת סיבות (" + n + ")") + "</button>" : "—") + "</td>" +
            '<td><button type="button" class="nl-btn nl-btn--small" data-act>' + (marked ? T.undo : T.mark) + "</button>" +
            (failedKey === e.key ? '<small class="nl-err" role="alert">' + T.actionFailed + "</small>" : "") + "</td></tr>" +
            (isOpen && n ? '<tr class="dr-reasons"><td colspan="6"><small>' + T.note + "</small><ul>" +
              e.reasons.map(function (y) { return '<li class="dr-reason"><bdi dir="auto">' + esc(y) + "</bdi></li>"; }).join("") + "</ul></td></tr>" : "");
        }).join("") + "</tbody></table></div>";
      $$("tr[data-i]", panel).forEach(function (tr) {
        var i = +tr.getAttribute("data-i"), e = rows[i], rb = $("[data-reasons]", tr);
        function again(what) { draw(); show($('tr[data-i="' + i + '"] [' + what + "]", panel)); }
        if (rb) rb.addEventListener("click", function () {
          if (!open.delete(e.key)) open.add(e.key);
          again("data-reasons");
        });
        $("[data-act]", tr).addEventListener("click", function () {
          try { setMark(e.key, !marked); } catch (err) { failedKey = e.key; again("data-act"); return; }
          failedKey = null;
          open.delete(e.key);
          draw(i);
        });
      });
      if (focusIndex != null) {
        var acts = $$("[data-act]", panel);
        show(acts[Math.min(focusIndex, acts.length - 1)]);
      }
    }
    redraw = function () { if (main.isConnected) draw(); };
    draw();
  }
  function show(b) {
    if (!b) return;
    b.focus({ preventScroll: true });
    b.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  window.addEventListener("hashchange", closePanel);
  // another tab (for example, a consumer next to the admin) added or marked something
  window.addEventListener("storage", function (e) { if (e.key === KEY && redraw) redraw(); });
  // "reset demo" also clears what was sent and marked here
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest ? e.target.closest("button") : null;
    if (b && b.textContent.trim() === "איפוס הדגמה") { try { localStorage.removeItem(KEY); } catch (err) {} }
  }, true);

  window.__agamimRequests = { open: openPanel, drawList: drawList, catalog: catalog, countSearch: countSearch, clean: clean, split: split };
})();
