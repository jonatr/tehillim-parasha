// טעינת טקסטים וקישורים מה-API הציבורי של ספריא (https://developers.sefaria.org)
// "Psalms 119:1-32" -> "Psalms.119.1-32",  "Midrash Tehillim 92" -> "Midrash_Tehillim.92"
export function toUrlRef(ref) {
  const m = ref.match(/^(.*) (\d.*)$/);
  return (m[1].replace(/ /g, "_") + "." + m[2].replace(":", ".")).replace(/ /g, "_");
}

export function sefariaPageUrl(ref) {
  return `https://www.sefaria.org.il/${toUrlRef(ref)}?lang=he`;
}

const API = "https://www.sefaria.org/api";
const cache = new Map();

function cached(key, fn) {
  if (!cache.has(key)) {
    const p = fn().catch((e) => { cache.delete(key); throw e; });
    cache.set(key, p);
  }
  return cache.get(key);
}

// מחזיר { segments: [{ n: מספר פסוק/פסקה, text }] }
export function getText(ref) {
  return cached("text:" + ref, () => loadText(ref));
}

async function loadText(ref) {
  const start = Number((ref.match(/:(\d+)/) || [0, 1])[1]);
  const u = toUrlRef(ref);
  let raw;
  try {
    const r = await fetch(`${API}/v3/texts/${encodeURIComponent(u)}?version=hebrew&return_format=text_only`);
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    raw = d.versions && d.versions[0] && d.versions[0].text;
    if (raw == null) throw new Error("no text");
  } catch {
    // גיבוי: ה-API הישן
    const r = await fetch(`${API}/texts/${encodeURIComponent(u)}?context=0&commentary=0&pad=0`);
    if (!r.ok) throw new Error(`Sefaria ${r.status}`);
    raw = (await r.json()).he;
  }
  const items = Array.isArray(raw) ? raw : [raw];
  // המספור נשמר גם כשיש פסקה ריקה, כדי שיתאים להפניות של ספריא
  const segments = items
    .map((x, i) => ({ n: start + i, text: flatten(x).map(stripHtml).join(" ").trim() }))
    .filter((s) => s.text);
  return { segments };
}

// קישורי ספריא מפסקאות המדרש לפסוקים של אותו מזמור.
// מחזיר Map: מספר פסקה במדרש -> Set של מספרי פסוקים
export function getMidrashLinks(psalm) {
  return cached("links:" + psalm, async () => {
    const r = await fetch(`${API}/links/${encodeURIComponent(`Midrash_Tehillim.${psalm}`)}?with_text=0`);
    if (!r.ok) throw new Error(`Sefaria ${r.status}`);
    const links = await r.json();
    const map = new Map();
    for (const l of Array.isArray(links) ? links : []) {
      const a = String(l.anchorRef || "").match(/^Midrash Tehillim (\d+):(\d+)(?:-(\d+))?$/);
      const p = String(l.ref || "").match(/^Psalms (\d+):(\d+)(?:-(\d+))?$/);
      if (!a || !p || Number(a[1]) !== psalm || Number(p[1]) !== psalm) continue;
      for (let seg = Number(a[2]); seg <= Number(a[3] || a[2]); seg++) {
        if (!map.has(seg)) map.set(seg, new Set());
        for (let v = Number(p[2]); v <= Number(p[3] || p[2]); v++) map.get(seg).add(v);
      }
    }
    return map;
  });
}

function flatten(x) {
  if (x == null) return [];
  if (Array.isArray(x)) return x.flatMap(flatten);
  return [String(x)];
}

// הטקסט מוצג כטקסט בלבד, בלי HTML מבחוץ
function stripHtml(s) {
  const doc = new DOMParser().parseFromString(s, "text/html");
  return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
}
