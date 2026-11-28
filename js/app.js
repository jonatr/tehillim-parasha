import { heb } from "./hebrew.js";
import { getText, sefariaPageUrl } from "./sefaria.js";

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

const dataCache = {};
async function loadData(kind) {
  if (!dataCache[kind]) {
    dataCache[kind] = fetch(`data/${kind}.json`).then((r) => r.json());
  }
  return dataCache[kind];
}

function link(page, item, trad) {
  return "#/" + [page, item, trad].filter(Boolean).map(encodeURIComponent).join("/");
}

function parseHash() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  return { page: parts[0] || "parasha", item: parts[1], trad: parts[2] };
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

let scrollToReading = false;

// ---------- דף פרשות / מועדים ----------
async function renderList(page, itemName, tradName) {
  const cfg = PAGES[page];
  const data = await loadData(cfg.kind);
  const items = data.items;
  const idx = Math.max(0, items.findIndex((i) => i.name === itemName));
  const item = items[idx];
  let trad = item.cells[tradName] ? tradName : data.traditions.find((t) => item.cells[t]);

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

  // טבלת המסורות
  const rows = data.traditions.map((t) => {
    const cell = item.cells[t];
    const content = cell
      ? cell.refs.map((r) => h("span", {
          class: "chip" + (r.role === "alt" ? " alt" : "") + (r.uncertain ? " unsure" : ""),
        }, r.role === "alt" ? `(${r.label})` : r.label))
      : h("span", { class: "muted" }, "—");
    const attrs = { class: "trad-row" + (t === trad ? " active" : "") + (cell ? "" : " empty") };
    if (cell) {
      return h("a", { ...attrs, href: link(page, item.name, t), onclick: () => { scrollToReading = true; } },
        h("span", { class: "trad-name" }, t), h("span", { class: "trad-refs" }, content));
    }
    return h("div", attrs, h("span", { class: "trad-name" }, t), h("span", { class: "trad-refs" }, content));
  });
  app.append(h("section", { class: "traditions", "aria-label": "המסורות" },
    h("h2", {}, `${item.name}: המזמורים לפי המסורות`), ...rows,
    h("p", { class: "legend muted" }, "בסוגריים: מזמורים שמופיעים בסוגריים במקור. סימן שאלה: קריאה מסופקת."),
  ));

  // אזור הקריאה
  const reading = h("section", { class: "reading", id: "reading" });
  app.append(reading);
  if (!trad) {
    reading.append(h("p", { class: "muted" }, "אין מזמורים לפריט זה."));
    return;
  }
  const cell = item.cells[trad];
  reading.append(
    h("h2", {}, `${item.name} · ${trad}`),
    h("p", { class: "source" }, "במקור: ", h("span", { class: "raw" }, cell.raw)),
  );
  if (cell.note) reading.append(h("p", { class: "note" }, cell.note));
  for (const ref of cell.refs) reading.append(refCard(ref));

  if (scrollToReading) {
    scrollToReading = false;
    reading.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function refCard(ref) {
  const tags = [];
  if (ref.role === "alt") tags.push(h("span", { class: "tag" }, "בסוגריים במקור"));
  if (ref.uncertain) tags.push(h("span", { class: "tag warn" }, "מסופק"));
  const title = ref.book ? `${ref.book} ${ref.label}` : ref.label;
  const card = h("article", { class: "card" },
    h("header", {}, h("h3", {}, title), ...tags,
      ref.ref && h("a", { class: "ext", href: sefariaPageUrl(ref.ref), target: "_blank", rel: "noopener" }, "בספריא ↗")));

  if (!ref.ref) {
    card.append(h("p", { class: "muted" },
      ref.invalid ? "הערך אינו מספר מזמור תקין, ולכן לא ניתן להציג טקסט." : "המזמור אינו ידוע (במקור: סימן שאלה)."));
    return card;
  }

  const body = h("div", { class: "text" }, h("p", { class: "muted" }, "טוען טקסט..."));
  card.append(body);
  getText(ref.ref).then(({ lines, start }) => {
    body.replaceChildren(...lines.map((line, i) =>
      h("p", { class: "verse" }, h("span", { class: "vnum" }, heb(start + i)), " ", line)));
  }).catch(() => {
    body.replaceChildren(h("p", { class: "error" }, "לא הצלחתי לטעון את הטקסט מספריא. ",
      h("a", { href: sefariaPageUrl(ref.ref), target: "_blank", rel: "noopener" }, "לפתוח בספריא")));
  });

  if (ref.midrash) {
    const mBody = h("div", { class: "midrash-text" }, h("p", { class: "muted" }, "טוען..."));
    const details = h("details", { class: "midrash", open: true },
      h("summary", {}, `מדרש שוחר טוב על מזמור ${heb(ref.psalm)}`), mBody);
    card.append(details);
    getText(ref.midrash).then(({ lines }) => {
      if (!lines.length) throw new Error("empty");
      mBody.replaceChildren(...lines.map((l) => h("p", {}, l)),
        h("a", { class: "ext", href: sefariaPageUrl(ref.midrash), target: "_blank", rel: "noopener" }, "המדרש בספריא ↗"));
    }).catch(() => {
      mBody.replaceChildren(h("p", { class: "muted" }, "לא נמצא קטע במדרש שוחר טוב למזמור זה. ",
        h("a", { href: sefariaPageUrl(ref.midrash), target: "_blank", rel: "noopener" }, "לבדוק בספריא")));
    });
  }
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
  const { page, item, trad } = parseHash();
  document.querySelectorAll(".tabs a").forEach((a) =>
    a.classList.toggle("active", a.dataset.tab === page));
  try {
    if (page === "memorial") renderMemorial();
    else await renderList(PAGES[page] ? page : "parasha", item, trad);
  } catch (e) {
    console.error(e);
    document.getElementById("app").replaceChildren(h("p", { class: "error" }, "אירעה שגיאה בטעינת הנתונים."));
  }
}

window.addEventListener("hashchange", route);
route();
