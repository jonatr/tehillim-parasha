// טעינת טקסטים מה-API הציבורי של ספריא (https://developers.sefaria.org)
// "Psalms 119:1-32" -> "Psalms.119.1-32",  "Midrash Tehillim 92" -> "Midrash_Tehillim.92"
export function toUrlRef(ref) {
  const m = ref.match(/^(.*) (\d.*)$/);
  return (m[1].replace(/ /g, "_") + "." + m[2].replace(":", ".")).replace(/ /g, "_");
}

export function sefariaPageUrl(ref) {
  return `https://www.sefaria.org.il/${toUrlRef(ref)}?lang=he`;
}

const cache = new Map();

// מחזיר { lines: [טקסט...], start: מספר הפסוק הראשון }
export function getText(ref) {
  if (!cache.has(ref)) {
    const p = load(ref).catch((e) => { cache.delete(ref); throw e; });
    cache.set(ref, p);
  }
  return cache.get(ref);
}

async function load(ref) {
  const start = Number((ref.match(/:(\d+)/) || [0, 1])[1]);
  const u = toUrlRef(ref);
  let raw;
  try {
    const r = await fetch(`https://www.sefaria.org/api/v3/texts/${encodeURIComponent(u)}?version=hebrew&return_format=text_only`);
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    raw = d.versions && d.versions[0] && d.versions[0].text;
    if (raw == null) throw new Error("no text");
  } catch {
    // גיבוי: ה-API הישן
    const r = await fetch(`https://www.sefaria.org/api/texts/${encodeURIComponent(u)}?context=0&commentary=0&pad=0`);
    if (!r.ok) throw new Error(`Sefaria ${r.status}`);
    raw = (await r.json()).he;
  }
  const lines = flatten(raw).map(stripHtml).filter((s) => s.trim());
  return { lines, start };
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
