// שיוך פסקאות של מדרש שוחר טוב לפסוקים במזמור.
// 1. קישורי ספריא (ודאי): פסקה שספריא מקשרת לפסוק במזמור.
// 2. השלמה לפי ציטוט (משוער): לפסקה בלי קישור מספריא, מחפשים בה רצף של 3 מילים
//    מתוך פסוק במזמור. רצפים שמופיעים ביותר מפסוק אחד (פזמונים חוזרים) לא נספרים.

const FINALS = { "ך": "כ", "ם": "מ", "ן": "נ", "ף": "פ", "ץ": "צ" };

function words(text) {
  return text
    .replace(/־/g, " ")                 // מקף
    .replace(/[֑-ׇ]/g, "")         // ניקוד וטעמים
    .replace(/יהוה|יי(?=\s|$)|ה'/g, "ה")     // שם השם בכתיבים השונים
    .replace(/אלקים/g, "אלהים")
    .replace(/[^א-ת\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      // כתיב מלא/חסר: מתעלמים מ-ו ו-י שאינן בתחילת המילה
      const t = (w[0] + w.slice(1).replace(/[וי]/g, "")).replace(/[ךםןףץ]/g, (c) => FINALS[c]);
      return t;
    });
}

function shingles(ws, n = 3) {
  const out = new Set();
  if (ws.length < n) { if (ws.length >= 2) out.add(ws.join(" ")); return out; }
  for (let i = 0; i + n <= ws.length; i++) out.add(ws.slice(i, i + n).join(" "));
  return out;
}

/**
 * verses: [{n, text}] — הפסוקים המוצגים
 * paragraphs: [{n, text}] — פסקאות המדרש על המזמור
 * sefariaMap: Map(מספר פסקה -> Set(מספרי פסוקים)) או null
 * מחזיר { byVerse: Map(פסוק -> [{n, text, source}]), linkedParagraphs: Set, stats }
 */
export function linkVerses(verses, paragraphs, sefariaMap) {
  const shown = new Set(verses.map((v) => v.n));

  // רצפי מילים לכל פסוק, בלי רצפים שחוזרים בכמה פסוקים
  const verseSh = verses.map((v) => ({ n: v.n, sh: shingles(words(v.text)) }));
  const count = new Map();
  for (const { sh } of verseSh) for (const s of sh) count.set(s, (count.get(s) || 0) + 1);
  for (const v of verseSh) v.sh = new Set([...v.sh].filter((s) => count.get(s) === 1));

  const byVerse = new Map();
  const add = (vn, p, source) => {
    if (!byVerse.has(vn)) byVerse.set(vn, []);
    byVerse.get(vn).push({ n: p.n, text: p.text, source });
  };
  const linkedParagraphs = new Set();
  let fromSefaria = 0, guessed = 0;

  for (const p of paragraphs) {
    const sef = sefariaMap && sefariaMap.get(p.n);
    const sefShown = sef ? [...sef].filter((v) => shown.has(v)) : [];
    if (sef && sef.size) {
      // לספריא יש קישור לפסקה הזו; מציגים רק אם הפסוק מוצג (למשל בטווח של קיט)
      for (const v of sefShown) add(v, p, "sefaria");
      if (sefShown.length) { linkedParagraphs.add(p.n); fromSefaria++; }
      continue;
    }
    const psh = shingles(words(p.text));
    let hit = false;
    for (const v of verseSh) {
      for (const s of v.sh) if (psh.has(s)) { add(v.n, p, "guess"); hit = true; break; }
    }
    if (hit) { linkedParagraphs.add(p.n); guessed++; }
  }

  for (const list of byVerse.values()) list.sort((a, b) => a.n - b.n);
  const versesWith = (src) => verses.filter((v) => (byVerse.get(v.n) || []).some((x) => x.source === src)).length;
  return {
    byVerse,
    linkedParagraphs,
    stats: {
      verses: verses.length,
      versesSefaria: versesWith("sefaria"),
      versesGuess: verses.filter((v) => { const l = byVerse.get(v.n) || []; return l.length && l.every((x) => x.source === "guess"); }).length,
      versesNone: verses.filter((v) => !byVerse.has(v.n)).length,
      paragraphs: paragraphs.length,
      paragraphsSefaria: fromSefaria,
      paragraphsGuess: guessed,
      paragraphsNone: paragraphs.length - fromSefaria - guessed,
    },
  };
}
