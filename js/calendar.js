// לוח שנה עברי: התאריך של היום, פרשת השבוע הקרובה והמועד הקרוב.
// התאריך העברי מחושב בדפדפן. הפרשה והמועדים נטענים מ-Hebcal (https://www.hebcal.com), לפי המנהג בארץ ישראל.
import { heb } from "./hebrew.js";

// היום, לפי השעון של המכשיר (YYYY-MM-DD)
export function todayISO(d = new Date()) {
  return d.toLocaleDateString("en-CA");
}

// ---------- שקיעה ----------
// היום העברי מתחיל בשקיעה. השקיעה מחושבת לירושלים (ההפרש בין ערי הארץ הוא דקות ספורות),
// לפי "משוואת הזריחה" המקובלת (דיוק של כדקה).
const LAT = 31.778, LON = 35.235;
const rad = Math.PI / 180;

export function sunset(day = new Date()) {
  const midnightUTC = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()); // חצות, כדי ש-n ייפול על אותו יום
  const jd = midnightUTC / 86400000 + 2440587.5;
  const n = Math.ceil(jd - 2451545.0 + 0.0008);
  const jStar = n - LON / 360;
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const jTransit = 2451545.0 + jStar + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * lambda * rad);
  const sinDecl = Math.sin(lambda * rad) * Math.sin(23.4397 * rad);
  const cosDecl = Math.cos(Math.asin(sinDecl));
  const cosW = (Math.sin(-0.833 * rad) - Math.sin(LAT * rad) * sinDecl) / (Math.cos(LAT * rad) * cosDecl);
  const jSet = jTransit + Math.acos(cosW) / rad / 360;
  return new Date((jSet - 2440587.5) * 86400000);
}

// היום העברי: אחרי השקיעה עוברים ליום הבא
export function hebrewDay(now = new Date()) {
  const afterSunset = now >= sunset(now);
  const d = new Date(now);
  if (afterSunset) d.setDate(d.getDate() + 1);
  return { date: d, afterSunset };
}

// מספר עם גרש/גרשיים: 19 -> י״ט, 5787 -> תשפ״ז
export function gim(n) {
  const s = heb(n % 1000);
  return s.length === 1 ? s + "׳" : s.slice(0, -1) + "״" + s.slice(-1);
}

export function hebrewDate(d = new Date(), withYear = true) {
  const parts = new Intl.DateTimeFormat("he-u-ca-hebrew", { day: "numeric", month: "long", year: "numeric" })
    .formatToParts(d);
  const get = (t) => (parts.find((p) => p.type === t) || {}).value;
  return `${gim(Number(get("day")))} ב${get("month")}` + (withYear ? ` ${gim(Number(get("year")))}` : "");
}

export function gregorianDate(d = new Date()) {
  return new Intl.DateTimeFormat("he-IL", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
}

// שמות הפרשות ב-Hebcal, לפי הסדר (1 = בראשית ... 54 = וזאת הברכה)
const PARASHOT_EN = ["Bereshit", "Noach", "Lech-Lecha", "Vayera", "Chayei Sara", "Toldot", "Vayetzei",
  "Vayishlach", "Vayeshev", "Miketz", "Vayigash", "Vayechi", "Shemot", "Vaera", "Bo", "Beshalach", "Yitro",
  "Mishpatim", "Terumah", "Tetzaveh", "Ki Tisa", "Vayakhel", "Pekudei", "Vayikra", "Tzav", "Shmini", "Tazria",
  "Metzora", "Achrei Mot", "Kedoshim", "Emor", "Behar", "Bechukotai", "Bamidbar", "Nasso", "Beha'alotcha",
  "Sh'lach", "Korach", "Chukat", "Balak", "Pinchas", "Matot", "Masei", "Devarim", "Vaetchanan", "Eikev",
  "Re'eh", "Shoftim", "Ki Teitzei", "Ki Tavo", "Nitzavim", "Vayeilech", "Ha'azinu", "Vezot Haberakhah"];
const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, "");

// כותרת מועד ב-Hebcal -> שם המועד בטבלה שלנו
const MOADIM = [
  [/^Rosh Chodesh/, "ראש חודש"],
  [/^Leil Selichot/, "סליחות טרם ראש השנה"],
  [/^Erev Rosh Hashana/, "ערב ראש השנה"],
  [/^Rosh Hashana II$/, "יום שני של ראש השנה"],
  [/^Rosh Hashana \d+$/, "ראש השנה"],
  [/^Tzom Gedaliah/, "צום גדליה"],
  [/^Shabbat Shuva/, "שבת שובה"],
  [/^Erev Yom Kippur/, ["ערב יום כיפור", "כל נדרי"]],
  [/^Yom Kippur$/, "יום הכיפורים"],
  [/^Sukkot I$/, "סוכות"],
  [/^Sukkot .*Hoshana Raba/, "הושענא רבה"],
  [/^Sukkot .*CH''M/, "חול המועד סוכות"],
  [/^Shmini Atzeret/, ["שמיני עצרת", "שמחת תורה"]], // בארץ ישראל: אותו יום
  [/^Simchat Torah/, "שמחת תורה"],
  [/^Chanukah(?!: 1 Candle)/, "חנוכה"], // הנר הראשון הוא בערב כ"ד בכסלו; היום הראשון הוא כ"ה
  [/^Asara B.?Tevet/, "עשרה בטבת"],
  [/^Shabbat Shekalim/, "שבת שקלים"],
  [/^Shabbat Zachor/, "שבת זכור"],
  [/^Shabbat Parah/, "שבת פרה"],
  [/^Shabbat HaChodesh/, "שבת החדש"],
  [/^Shabbat HaGadol/, "שבת הגדול"],
  [/^Ta'anit Esther/, "תענית אסתר"],
  [/^Purim$/, "פורים"],
  [/^Shushan Purim/, "שושן פורים"],
  [/^Pesach I$/, "יום טוב ראשון של פסח"],
  [/^Pesach .*CH''M/, "חול המועד פסח"],
  [/^Pesach VII$/, "שביעי של פסח"],
  [/^Shavuot( I)?$/, "שבועות"],
  [/^Tzom Tammuz/, "יז בתמוז"],
  [/^Tish'a B'Av/, "ט' באב"],
];

function moedNames(title) {
  for (const [re, name] of MOADIM) if (re.test(title)) return [].concat(name);
  return [];
}

// ---------- מועדים שאין להם רשומה ב-Hebcal: לפי התאריך העברי ----------
function hebParts(d) {
  const parts = new Intl.DateTimeFormat("en-u-ca-hebrew", { day: "numeric", month: "long" }).formatToParts(d);
  return { day: Number(parts.find((p) => p.type === "day").value), month: parts.find((p) => p.type === "month").value };
}

// מחזיר [{date, names}] לכל יום בטווח
function computedMoadim(from, days) {
  const out = [];
  const behab = { Heshvan: 0, Iyar: 0 }; // כמה ימי תענית בה"ב כבר עברו בחודש
  const d = new Date(from);
  // אם הטווח מתחיל באמצע חשוון/אייר, צריך לספור את ימי בה"ב שכבר עברו מתחילת החודש
  const back = new Date(from); back.setDate(back.getDate() - 30);
  for (let x = new Date(back); x < from; x.setDate(x.getDate() + 1)) countBehab(x, behab, null);
  for (let i = 0; i < days; i++, d.setDate(d.getDate() + 1)) {
    const { day, month } = hebParts(d);
    const names = [];
    if (month === "Tishri" && day >= 3 && day <= 9) names.push("עשרת ימי תשובה");
    if (month === "Tishri" && day === 11) names.push("יום למחרת יום כיפור - יום שמחת כהן");
    if (month === "Tishri" && day === 23) names.push("אסרו חג סוכות");
    countBehab(d, behab, names);
    if (names.length) out.push({ date: todayISO(d), names });
  }
  return out;
}

// תענית בה"ב: שני, חמישי ושני הראשונים אחרי ראש חודש חשוון ואחרי ראש חודש אייר
function countBehab(d, behab, names) {
  const { day, month } = hebParts(d);
  if (!(month in behab)) { if (month === "Tishri" || month === "Nisan") { behab.Heshvan = 0; behab.Iyar = 0; } return; }
  if (day < 2 || behab[month] >= 3) return;
  const wd = d.getDay(); // 1 = שני, 4 = חמישי
  const want = behab[month] === 1 ? 4 : 1;
  if (wd === want) { behab[month]++; if (names) names.push('תענית בה"ב'); }
}

let calPromise = null;

// מחזיר { parasha: {name, date, full}, moed: {name, date, title} } (כל אחד יכול להיות null)
export function getCalendar() {
  if (!calPromise) calPromise = loadCalendar().catch(() => ({ parasha: null, moed: null }));
  return calPromise;
}

async function loadCalendar() {
  // מתחילים מהיום העברי: במוצאי שבת אחרי השקיעה כבר מחפשים את השבת הבאה
  const { date: from } = hebrewDay();
  const start = todayISO(from);
  const endD = new Date(from); endD.setDate(endD.getDate() + 70);
  const url = "https://www.hebcal.com/hebcal?v=1&cfg=json&maj=on&min=on&mod=on&nx=on&ss=on&s=on&i=on" +
    `&start=${start}&end=${todayISO(endD)}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Hebcal ${r.status}`);
  const items = ((await r.json()).items || []).sort((a, b) => a.date.localeCompare(b.date));

  // כל המועדים לפי תאריך: מ-Hebcal ומהחישוב לפי התאריך העברי
  const byDate = new Map();
  const addNames = (date, names) => {
    if (!byDate.has(date)) byDate.set(date, []);
    for (const n of names) if (!byDate.get(date).includes(n)) byDate.get(date).push(n);
  };
  for (const c of computedMoadim(from, 70)) addNames(c.date, c.names);

  let parasha = null;
  for (const it of items) {
    const title = it.title_orig || it.title || "";
    const day = it.date.slice(0, 10);
    if (!parasha && it.category === "parashat") {
      // "Parashat Vayakhel-Pekudei" -> הפרשה הראשונה מבין השתיים
      const names = title.replace(/^Parashat /, "");
      const first = PARASHOT_EN.findIndex((p) => norm(names).startsWith(norm(p)));
      if (first >= 0) parasha = { order: first + 1, date: day, full: it.hebrew || title, combined: /-/.test(names) && !/^Lech-Lecha$/.test(names) };
    }
    const names = moedNames(title);
    if (names.length) addNames(day, names);
  }

  // המועד הקרוב: היום הראשון שיש בו מועד. "עשרת ימי תשובה" רק כשאין באותו יום מועד אחר
  let moed = null;
  for (const date of [...byDate.keys()].sort()) {
    let names = byDate.get(date);
    if (names.length > 1) names = names.filter((n) => n !== "עשרת ימי תשובה");
    moed = { name: names[0], names, date };
    break;
  }
  return { parasha, moed };
}
