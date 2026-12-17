import { inject } from '@vercel/analytics';
import { heb } from "./hebrew.js";
import { getText, getMidrashLinks, sefariaPageUrl } from "./sefaria.js";
import { linkVerses } from "./midrash-match.js";
import { getCalendar, hebrewDate, gregorianDate, todayISO, hebrewDay } from "./calendar.js";

// Initialize Vercel Analytics
inject();

// ---------- עזרים ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// מצב בדיקה: להוסיף ?debug לכתובת, למשל http://localhost:8000/?debug#/parasha/נח
const DEBUG = new URLSearchParams(location.search).has("debug");

const dataCache = {};
async function loadData(kind) {
  if (!dataCache[kind]) {
    dataCache[kind] = fetch(`data/${kind}.json`).then((r) => r.json());
  }
  return dataCache[kind];
}

// #/parasha/<פרשה>/<מסורת>/<מספר הפרק ברשימה>
function link(page, item, trad, idx) {
  return "#/" + [page, item, trad, idx].filter((x) => x != null && x !== "").map((x) => encodeURIComponent(x)).join("/");
}

function parseHash() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  return { page: parts[0] || "parasha", item: parts[1], trad: parts[2], idx: parts[3] ? Number(parts[3]) : null };
}

const PAGES = {
  parasha: { kind: "parashot", label: "פרשה" },
  moed: { kind: "moadim", label: "מועד" },
};

const BOOKS = [[1, "בראשית"], [13, "שמות"], [24, "ויקרא"], [34, "במדבר"], [44, "דברים"]];
function bookOf(order) {
  let name = BOOKS[0][1];
  for (const [from, b] of BOOKS) if (order >= from) name = b;
  return name;
}

// קישור למקור של מסורת (מוצג ליד שם המסורת)
const TRADITION_SOURCES = {
  "מסכת סופרים": { label: "מסכת סופרים פרק יח", href: "https://www.sefaria.org.il/Tractate_Soferim.18?lang=he" },
};
function sourceLink(t, short) {
  const s = TRADITION_SOURCES[t];
  if (!s) return null;
  const text = short ? s.label.replace(t, "").trim() : s.label; // בטבלה: "פרק יח" בלבד
  return h("a", { class: "src-link", href: s.href, target: "_blank", rel: "noopener" }, text + " בספריא ↗");
}

let scrollToReading = false;

// גלילה לכרטיס, ותיקון הגלילה כשטקסטים שמעליו נטענים ודוחפים אותו למטה
function scrollToCard(card, before) {
  card.scrollIntoView({ block: "start" });
  let moved = false;
  const stop = () => { moved = true; };
  const evs = ["wheel", "touchstart", "keydown", "mousedown"];
  evs.forEach((e) => window.addEventListener(e, stop, { once: true, passive: true }));
  for (const p of before) p.then(() => { if (!moved) card.scrollIntoView({ block: "start" }); }, () => {});
  Promise.allSettled(before).then(() => evs.forEach((e) => window.removeEventListener(e, stop)));
}

// ---------- הדפסה / שמירה כ-PDF ----------
async function printCards(cards, title) {
  const btns = document.querySelectorAll(".print-btn");
  btns.forEach((b) => b.setAttribute("disabled", ""));
  await Promise.allSettled(cards.map((c) => c._ready));
  cards.forEach((c) => c.querySelectorAll("details").forEach((d) => { d.dataset.wasOpen = d.open; d.open = true; }));
  const oldTitle = document.title;
  document.title = title; // משמש כשם הקובץ ב"שמירה כ-PDF"
  document.body.classList.add("printing");
  if (cards.length === 1) {
    document.body.classList.add("print-one");
    cards[0].classList.add("print-target");
  }
  const cleanup = () => {
    document.title = oldTitle;
    document.body.classList.remove("printing", "print-one");
    cards.forEach((c) => {
      c.classList.remove("print-target");
      c.querySelectorAll("details").forEach((d) => { d.open = d.dataset.wasOpen === "true"; });
    });
    btns.forEach((b) => b.removeAttribute("disabled"));
  };
  window.addEventListener("afterprint", cleanup, { once: true });
  window.print();
  setTimeout(cleanup, 500); // גיבוי לדפדפנים שלא שולחים afterprint
}

// ---------- לוח שנה ----------
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);

async function defaultItem(page, items) {
  const cal = await withTimeout(getCalendar(), 3000);
  if (!cal) return null;
  if (page === "parasha" && cal.parasha) return (items.find((i) => i.order === cal.parasha.order) || {}).name;
  if (page === "moed" && cal.moed) return cal.moed.name;
  return null;
}

function renderToday() {
  const box = document.getElementById("today");
  if (!box) return;
  const now = new Date();
  const hd = hebrewDay(now); // התאריך העברי מתחלף בשקיעה, הלועזי בחצות
  box.replaceChildren(h("span", { class: "today-date" },
    h("strong", {}, hebrewDate(hd.date)), hd.afterSunset ? " (אחרי השקיעה)" : "", " · ", gregorianDate(now)));
  Promise.all([getCalendar(), loadData("parashot")]).then(([{ parasha, moed }, pdata]) => {
    const parts = [];
    const pItem = parasha && pdata.items.find((i) => i.order === parasha.order);
    if (pItem) {
      parts.push(h("span", {}, "השבת הקרובה: ",
        h("a", { href: link("parasha", pItem.name) }, parasha.full)));
    }
    if (moed) {
      const d = new Date(moed.date + "T12:00:00");
      const when = moed.date === todayISO(hd.date) ? "היום" : hebrewDate(d, false);
      const links = moed.names.flatMap((n, i) => [i ? " / " : null, h("a", { href: link("moed", n) }, n)]);
      parts.push(h("span", {}, "המועד הקרוב: ", ...links, ` (${when})`));
    }
    if (parts.length) box.append(h("span", { class: "today-cal" }, ...parts.flatMap((x, i) => (i ? [" · ", x] : [x]))));
  });
}

// ---------- דף פרשות / מועדים ----------
async function renderList(page, itemName, tradName, targetIdx) {
  const cfg = PAGES[page];
  const data = await loadData(cfg.kind);
  const items = data.items;
  if (!itemName) itemName = await defaultItem(page, items); // ברירת מחדל: הפרשה / המועד הקרובים
  const idx = Math.max(0, items.findIndex((i) => i.name === itemName));
  const item = items[idx];
  const trad = item.cells[tradName] ? tradName : data.traditions.find((t) => item.cells[t]);

  const app = document.getElementById("app");
  app.replaceChildren();

  // בחירת פרשה / מועד
  const select = h("select", {
    id: "item-select",
    onchange: (e) => { location.hash = link(page, e.target.value, trad); },
  });
  if (page === "parasha") {
    let group;
    for (const it of items) {
      const b = bookOf(it.order);
      if (!group || group.label !== b) { group = h("optgroup", { label: b }); select.append(group); }
      group.append(h("option", { value: it.name, selected: it === item }, it.name));
    }
  } else {
    for (const it of items) select.append(h("option", { value: it.name, selected: it === item }, it.name));
  }
  const prev = items[idx - 1], next = items[idx + 1];
  app.append(h("div", { class: "controls" },
    h("label", { for: "item-select" }, cfg.label + ":"),
    select,
    h("div", { class: "stepper" },
      h("a", { class: "btn" + (prev ? "" : " disabled"), href: prev ? link(page, prev.name, trad) : null, "aria-label": "הקודם" }, "→ " + (prev ? prev.name : "")),
      h("a", { class: "btn" + (next ? "" : " disabled"), href: next ? link(page, next.name, trad) : null, "aria-label": "הבא" }, (next ? next.name : "") + " ←"),
    ),
  ));

  // טבלת המסורות: לחיצה על שורה בוחרת מסורת, לחיצה על פרק קופצת ישר אליו
  const rows = data.traditions.map((t) => {
    const cell = item.cells[t];
    if (!cell) {
      return h("div", { class: "trad-row empty" },
        h("span", { class: "trad-name" }, t), h("span", { class: "trad-refs" }, h("span", { class: "muted" }, "—")));
    }
    const chips = cell.refs.map((r, i) => h("a", {
      class: "chip" + (r.role === "alt" ? " alt" : "") + (r.uncertain ? " unsure" : ""),
      href: link(page, item.name, t, i + 1),
      title: "מעבר לפרק",
    }, r.role === "alt" ? `(${r.label})` : r.label));
    return h("div", {
      class: "trad-row" + (t === trad ? " active" : ""),
      onclick: (e) => {
        if (e.target.closest("a.chip, a.src-link")) return;
        scrollToReading = true;
        const target = link(page, item.name, t);
        if (location.hash === target) route(); else location.hash = target;
      },
    },
      h("span", { class: "trad-name" },
        h("a", { href: link(page, item.name, t), onclick: (e) => e.preventDefault() }, t), sourceLink(t, true)),
      h("span", { class: "trad-refs" }, chips));
  });
  app.append(h("section", { class: "traditions", id: "traditions", "aria-label": "המסורות" },
    h("h2", {}, `${item.name}: המזמורים לפי המסורות`), ...rows,
    h("p", { class: "legend muted" }, "לחיצה על מספר פרק קופצת ישר אליו. בסוגריים: מזמורים שמופיעים בסוגריים במקור. סימן שאלה: קריאה מסופקת."),
  ));

  // אזור הקריאה
  const reading = h("section", { class: "reading", id: "reading" });
  app.append(reading);
  if (!trad) {
    reading.append(h("p", { class: "muted" }, "אין מזמורים לפריט זה."));
    return;
  }
  const cell = item.cells[trad];
  const cards = cell.refs.map((ref, i) => refCard(ref, i, `${item.name} - ${trad}`));
  const printAll = h("button", {
    class: "btn print-btn print-all", type: "button",
    onclick: () => printCards(cards, `${item.name} - ${trad}`),
  }, "הדפסה / PDF של הכול");
  reading.append(
    h("div", { class: "reading-head" }, h("h2", {}, `${item.name} · ${trad}`), cards.length > 1 ? printAll : null),
    h("p", { class: "source" }, "במקור: ", h("span", { class: "raw" }, cell.raw),
      TRADITION_SOURCES[trad] ? [" · ", sourceLink(trad)] : null),
  );
  if (cell.note) reading.append(h("p", { class: "note" }, cell.note));
  reading.append(...cards);

  if (targetIdx && cards[targetIdx - 1]) {
    scrollToCard(cards[targetIdx - 1], cards.slice(0, targetIdx - 1).map((c) => c._ready));
  } else if (scrollToReading) {
    reading.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  scrollToReading = false;
}

function refCard(ref, i, printTitle) {
  const tags = [];
  if (ref.role === "alt") tags.push(h("span", { class: "tag" }, "בסוגריים במקור"));
  if (ref.uncertain) tags.push(h("span", { class: "tag warn" }, "מסופק"));
  const title = ref.book ? `${ref.book} ${ref.label}` : ref.label;
  const body = h("div", { class: "card-body" });
  const card = h("article", { class: "card", id: `ch-${i + 1}` });

  const collapseBtn = h("button", {
    class: "tool", type: "button", "aria-expanded": "true",
    onclick: () => {
      const c = card.classList.toggle("collapsed");
      collapseBtn.setAttribute("aria-expanded", String(!c));
      collapseBtn.textContent = c ? "פתיחה ▾" : "קיפול ▴";
    },
  }, "קיפול ▴");

  const tools = h("div", { class: "card-tools" },
    ref.ref && h("a", { class: "tool", href: sefariaPageUrl(ref.ref), target: "_blank", rel: "noopener" }, "ספריא ↗"),
    ref.page929 && h("a", { class: "tool", href: `https://www.929.org.il/page/${ref.page929}`, target: "_blank", rel: "noopener" }, "929 ↗"),
    ref.ref && h("button", {
      class: "tool print-btn", type: "button",
      onclick: () => printCards([card], `${printTitle} - ${title}`),
    }, "הדפסה / PDF"),
    collapseBtn,
  );
  card.append(
    h("header", {}, h("h3", {}, title), ...tags, tools),
    body,
    h("div", { class: "card-foot" },
      h("button", { class: "back-top", type: "button", onclick: () => window.scrollTo({ top: 0, behavior: "smooth" }) }, "↑ חזרה למעלה")),
  );

  if (!ref.ref) {
    body.append(h("p", { class: "muted" },
      ref.invalid ? "הערך אינו מספר מזמור תקין, ולכן לא ניתן להציג טקסט." : "המזמור אינו ידוע (במקור: סימן שאלה)."));
    card._ready = Promise.resolve();
    return card;
  }

  const textBox = h("div", { class: "text" }, h("p", { class: "muted" }, "טוען טקסט..."));
  body.append(textBox);
  const verseEls = new Map();
  const textP = getText(ref.ref).then(({ segments }) => {
    textBox.replaceChildren(...segments.map((s) => {
      const p = h("p", { class: "verse" }, h("span", { class: "vnum" }, heb(s.n)), " ", s.text);
      const wrap = h("div", { class: "verse-wrap" }, p);
      verseEls.set(s.n, { wrap, p });
      return wrap;
    }));
    return segments;
  }).catch((e) => {
    textBox.replaceChildren(h("p", { class: "error" }, "לא הצלחתי לטעון את הטקסט מספריא. ",
      h("a", { href: sefariaPageUrl(ref.ref), target: "_blank", rel: "noopener" }, "לפתוח בספריא")));
    throw e;
  });

  if (!ref.midrash) {
    card._ready = textP.catch(() => {});
    return card;
  }

  const mBody = h("div", { class: "midrash-text" }, h("p", { class: "muted" }, "טוען..."));
  const details = h("details", { class: "midrash", open: true },
    h("summary", {}, `מדרש שוחר טוב על מזמור ${heb(ref.psalm)}${ref.verses ? ` (לפסוקים ${heb(ref.verses[0])}-${heb(ref.verses[1])})` : ""}`), mBody);
  body.append(details);

  const midP = getText(ref.midrash);
  const linksP = getMidrashLinks(ref.psalm).catch(() => null); // אם הקישורים לא נטענו, ממשיכים עם השלמה לפי ציטוט בלבד

  const allP = Promise.all([textP, midP, linksP]).then(([verses, { segments: paras }, sefMap]) => {
    if (!paras.length) throw new Error("empty");
    const res = linkVerses(verses, paras, sefMap);

    // כפתור "שוחר טוב" ליד כל פסוק שיש לו פסקה
    for (const [vn, list] of res.byVerse) {
      const el = verseEls.get(vn);
      if (!el) continue;
      const sure = list.some((x) => x.source === "sefaria");
      const panel = h("div", { class: "verse-midrash", hidden: true },
        ...list.map((x) => h("div", { class: "vm-item" },
          h("div", { class: "vm-head" },
            `שוחר טוב, פסקה ${heb(x.n)}`,
            h("span", { class: "tag" + (x.source === "guess" ? " warn" : "") },
              x.source === "sefaria" ? "מקושר בספריא" : "משוער לפי ציטוט"),
            h("a", { class: "ext", href: sefariaPageUrl(`Midrash Tehillim ${ref.psalm}:${x.n}`), target: "_blank", rel: "noopener" }, "↗")),
          h("p", {}, x.text))));
      const btn = h("button", {
        class: "verse-btn" + (sure ? "" : " guess"), type: "button", "aria-expanded": "false",
        title: sure ? "פסקה מקושרת בספריא" : "פסקה משוערת לפי ציטוט",
        onclick: () => {
          panel.hidden = !panel.hidden;
          btn.setAttribute("aria-expanded", String(!panel.hidden));
        },
      }, "שוחר טוב" + (list.length > 1 ? ` (${list.length})` : ""));
      el.p.append(" ", btn);
      el.wrap.append(panel);
    }

    // המדרש המלא בתחתית. בטווח (למשל קיט א-לב) רק הפסקאות שמשויכות לפסוקים בטווח
    const shownParas = ref.verses ? paras.filter((p) => res.linkedParagraphs.has(p.n)) : paras;
    const nodes = shownParas.map((p) => h("p", {}, h("span", { class: "pnum" }, heb(p.n)), " ", p.text));
    if (!nodes.length) nodes.push(h("p", { class: "muted" }, "לא נמצאו פסקאות במדרש שמשויכות לפסוקים האלה."));
    mBody.replaceChildren(...nodes,
      h("a", { class: "ext", href: sefariaPageUrl(ref.midrash), target: "_blank", rel: "noopener" }, "המדרש המלא בספריא ↗"));

    if (DEBUG) {
      const s = res.stats;
      body.prepend(h("p", { class: "debug" },
        `בדיקה: ${s.verses} פסוקים · מקושרים בספריא ${s.versesSefaria} · משוערים ${s.versesGuess} · בלי פסקה ${s.versesNone}. ` +
        `${s.paragraphs} פסקאות · ספריא ${s.paragraphsSefaria} · משוערות ${s.paragraphsGuess} · לא שויכו ${s.paragraphsNone}` +
        (sefMap ? "" : " · (קישורי ספריא לא נטענו)")));
    }
  }).catch(() => {
    mBody.replaceChildren(h("p", { class: "muted" }, "לא נמצא קטע במדרש שוחר טוב למזמור זה. ",
      h("a", { href: sefariaPageUrl(ref.midrash), target: "_blank", rel: "noopener" }, "לבדוק בספריא")));
  });

  card._ready = allP;
  return card;
}

// ---------- דף לזכרו ----------
// הטקסט נטען מ-data/memorial.txt: שורה ראשונה = כותרת, שורה אחרונה = שם הכותבת והמקור,
// וכל שאר השורות הן פסקאות. כדי לעדכן את ההספד, עורכים את הקובץ הזה בלבד.
const ARTICLE_URL = ""; // קישור לכתבה במקור ראשון (להשלים)

async function renderMemorial() {
  const app = document.getElementById("app");
  const text = await fetch("data/memorial.txt").then((r) => r.text());
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const [title, ...rest] = lines;
  const credit = rest.pop();

  app.replaceChildren(h("section", { class: "memorial" },
    h("h2", {}, "דברי זיכרון"),
    h("figure", { class: "photo" },
      h("img", { src: "assets/rephael.jpg", alt: 'רפאל קאודרס ז"ל', width: 150, height: 190 }),
      h("figcaption", {}, 'רפאל קאודרס ז"ל')),
    h("article", { class: "eulogy" },
      h("h3", {}, title),
      ...rest.map((p) => h("p", {}, p)),
      h("p", { class: "credit" }, ARTICLE_URL
        ? h("a", { href: ARTICLE_URL, target: "_blank", rel: "noopener" }, credit)
        : credit)),
    h("div", { class: "master" },
      h("h3", {}, "העבודה"),
      h("p", {}, "רפאל קאודרס, ", h("q", {}, "מנהג אמירת מזמורי תהלים לפי פרשות השבוע"),
        ", עבודת מוסמך, המחלקה למחשבת ישראל, אוניברסיטת בן גוריון בנגב, חשוון תשע\"ז (2016). בהנחיית פרופ' אורי ארליך."),
      h("a", { class: "btn", href: "assets/kauders-thesis.pdf", target: "_blank", rel: "noopener" },
        "לקריאת העבודה המלאה (PDF)")),
  ));
}

// ---------- ניתוב ----------
async function route() {
  const { page, item, trad, idx } = parseHash();
  document.querySelectorAll(".tabs a").forEach((a) =>
    a.classList.toggle("active", a.dataset.tab === page));
  try {
    if (page === "memorial") renderMemorial();
    else await renderList(PAGES[page] ? page : "parasha", item, trad, idx);
  } catch (e) {
    console.error(e);
    document.getElementById("app").replaceChildren(h("p", { class: "error" }, "אירעה שגיאה בטעינת הנתונים."));
  }
}

window.addEventListener("hashchange", route);
renderToday();
route();
