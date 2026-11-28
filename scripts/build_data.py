"""
ממיר את קובצי ה-CSV שבתיקייה data-source לקובצי JSON נקיים בתיקייה data.

הרצה (מתוך תיקיית הפרויקט):
    python scripts/build_data.py

מה הסקריפט עושה:
1. מאחד עמודות ממוספרות של אותה מסורת (למשל "מנטובה 1".."מנטובה 4") לתא אחד.
   הפיצול בקובץ המקורי נוצר מפסיקים שבתוך סוגריים.
2. מחיל את התיקונים שאושרו (ראו CORRECTIONS ו-NOTES למטה, ו-data-decisions.md).
3. מפרק כל תא לרשימת הפניות: מזמור עיקרי / חלופה (מה שבסוגריים), סימני ספק,
   פרקים מספרים אחרים (ירמיהו, דניאל...), טווחי פסוקים ואותיות במזמור קיט.
"""
import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# ---------- תיקונים והערות שאושרו (26.11.2026) ----------
CORRECTIONS = {
    ("parashot", "פקודי", "עבודת ישראל"): "מה",
    ("parashot", "וזאת הברכה", "פריז"): "סט, קטז, קיז, קיח",
    ("parashot", "תצוה", "לונדון"): "כב?",
    ("parashot", "שמיני", "מנטובה"): "קכח (ו, ק, קיט ש')",
}
NOTES = {
    ("parashot", "תצוה", "לונדון"):
        "בעבודה התא ריק, ובהערה 104: שורת השלמה מטושטשת \"למנצח על אילת השחר\" (פתיחת מזמור כב).",
    ("moadim", "ט' באב", "מסכת סופרים"):
        "הערך \"שכו\" אינו מספר מזמור. מצריך בדיקה.",
}
for p in ["אחרי מות", "קדשים", "אמר", "בהר", "בחקתי"]:
    NOTES[("parashot", p, "אמסטרדם")] = (
        "בעבודה כתוב: \"קיט מחולק בין השבתות בין פסח לשבועות\". "
        "החלוקה לטווחי פסוקים אינה מופיעה במקור.")
for p in ["אחרי מות", "קדשים", "אמר", "בהר", "בחקתי", "במדבר"]:
    NOTES[("parashot", p, "לונדון")] = "במקור זה תא ממוזג אחד לפרשות אחרי מות עד במדבר."

# הערות השוליים לטבלה ד-1 בעבודה (עמ' 25-26), מוצגות ליד התא המתאים
FOOTNOTES = {
    ("וישב", "רומי"): 101, ("מקץ", "רומי"): 101,
    ("וארא", "לונדון"): 102,
    ("תרומה", "מנטובה"): 103, ("פקודי", "מנטובה"): 103,
    ("פקודי", "פירקוביץ' 1"): 105,
    ("שמיני", "לונדון"): 106, ("שמיני", "מנטובה"): 107,
    ("קרח", "מנטובה"): 108,
    ("נצבים", "רומי"): 109,
    ("וילך", "רומי"): 110, ("האזינו", "רומי"): 110,
    ("האזינו", "פירקוביץ' 1"): 111,
    ("וזאת הברכה", "פירקוביץ' 1"): 112,
}
FOOTNOTE_TEXT = {
    101: "אצל גולדשמידט, מנהג בני רומא: וישב – ל; מקץ – מ. סביר להניח שהשינוי נובע מקביעות השנה בה נערך הפרסום ממנו העתיק גולדשמידט.",
    102: "מצוין כג, אך הפסוק ממזמור יד.",
    103: "לפרשת זכור: קלב.",
    105: "מופיע רק בכתב יד 2242.",
    106: "המשך השורה לא ברור.",
    107: "מצוין כאן: \"יש חולקין תמני אפי לשבתות מפסח לשבועות\".",
    108: "מזמור ה מצוין פעמיים; ייתכן שמעיד על מגמת ליקוט של רשימה זו.",
    109: "אצל גולדשמידט: נ.",
    110: "אצל גולדשמידט: אין.",
    111: "בכתב יד 2242 רק קא.",
    112: "בכתב יד 2242 רק סז.",
}
for (item, trad), n in FOOTNOTES.items():
    text = f"הערה {n} בעבודה: {FOOTNOTE_TEXT[n]}"
    key = ("parashot", item, trad)
    NOTES[key] = (NOTES[key] + " " + text) if key in NOTES else text

# ---------- גימטריה ----------
VAL = {"א": 1, "ב": 2, "ג": 3, "ד": 4, "ה": 5, "ו": 6, "ז": 7, "ח": 8, "ט": 9,
       "י": 10, "כ": 20, "ך": 20, "ל": 30, "מ": 40, "ם": 40, "נ": 50, "ן": 50,
       "ס": 60, "ע": 70, "פ": 80, "ף": 80, "צ": 90, "ץ": 90,
       "ק": 100, "ר": 200, "ש": 300, "ת": 400}
STANZAS = "אבגדהוזחטיכלמנסעפצקרשת"  # 22 אותיות מזמור קיט, 8 פסוקים לכל אות


def gematria(s):
    s = re.sub(r"[\"'״׳\s]", "", s)
    if not s or any(c not in VAL for c in s):
        return None
    return sum(VAL[c] for c in s)


def heb(n):
    """מספר -> אותיות עבריות (טו/טז במקום יה/יו)."""
    out = ""
    for v, c in [(400, "ת"), (300, "ש"), (200, "ר"), (100, "ק")]:
        while n >= v:
            out += c
            n -= v
    if n == 15:
        return out + "טו"
    if n == 16:
        return out + "טז"
    for v, c in [(90, "צ"), (80, "פ"), (70, "ע"), (60, "ס"), (50, "נ"), (40, "מ"),
                 (30, "ל"), (20, "כ"), (10, "י"), (9, "ט"), (8, "ח"), (7, "ז"),
                 (6, "ו"), (5, "ה"), (4, "ד"), (3, "ג"), (2, "ב"), (1, "א")]:
        while n >= v:
            out += c
            n -= v
    return out


BOOKS = [  # (קידומת בעברית, שם בספריא, שם לתצוגה)
    ("שמו\"א", "I Samuel", "שמואל א"),
    ("ירמיהו", "Jeremiah", "ירמיהו"), ("ירמיה", "Jeremiah", "ירמיהו"),
    ("ישעיהו", "Isaiah", "ישעיהו"), ("ישעיה", "Isaiah", "ישעיהו"),
    ("דניאל", "Daniel", "דניאל"), ("שמות", "Exodus", "שמות"),
]


# מספר העמוד באתר 929 (www.929.org.il/page/N): הפרקים ממוספרים ברצף לפי סדר התנ"ך.
# נבדק מול האתר: תהלים א = 568, שמואל א ב = 234, דניאל ב = 831.
OFFSET_929 = {"Exodus": 50, "I Samuel": 232, "Isaiah": 334, "Jeremiah": 400,
              "Psalms": 567, "Daniel": 829}


def page929(book_en, chapter):
    return OFFSET_929[book_en] + chapter


def psalm_ref(n, uncertain, role, label=None):
    if n < 1 or n > 150:
        return {"label": label or heb(n), "role": role, "uncertain": True,
                "invalid": True}
    return {"label": label or heb(n), "role": role, "uncertain": uncertain,
            "book": "תהילים", "ref": f"Psalms {n}", "psalm": n, "page929": page929("Psalms", n),
            "midrash": f"Midrash Tehillim {n}"}


def parse_token(tok, role):
    """תא בודד (אחרי פיצול בפסיקים) -> רשימת הפניות."""
    tok = tok.strip()
    uncertain = "?" in tok
    tok = tok.replace("?", "").strip()
    if not tok or tok == "--":
        return [{"label": "?", "role": role, "uncertain": True}] if uncertain else []

    for prefix, en, he in BOOKS:
        if tok.startswith(prefix):
            ch = gematria(tok[len(prefix):])
            return [{"label": f"{he} {heb(ch)}", "role": role, "uncertain": uncertain,
                     "book": he, "ref": f"{en} {ch}", "page929": page929(en, ch)}]

    m = re.match(r"^קיט\s+(.+)$", tok)
    if m:  # חלק ממזמור קיט
        part = m.group(1).strip()
        if "-" in part:
            a, b = [gematria(x) for x in part.split("-")]
            vs = (a, b)
        else:
            letter = re.sub(r"[\"'׳]", "", part)
            i = STANZAS.index(letter)
            vs = (8 * i + 1, 8 * i + 8)
        r = psalm_ref(119, uncertain, role, label=f"קיט {part}")
        r["ref"] = f"Psalms 119:{vs[0]}-{vs[1]}"
        r["verses"] = list(vs)
        r["midrash"] = "Midrash Tehillim 119"
        return [r]

    # "עה-פד": שני מזמורים, לא טווח. אושר 26.11.2026 על סמך טבלה ד-5 בעבודה
    # (מספר המזמורים בכל רשימה) ועל סמך התיאור של רשימת רומי כ"מזמור אחד לכל פרשה".
    if "-" in tok:
        a, b = tok.split("-")
        na, nb = gematria(a), gematria(b)
        if na is not None and nb is not None and na > 100 and nb < 100 < nb + 100:
            nb += 100  # "קא-נ" = קא, קנ (המאה מושמטת במספר השני)
        return [psalm_ref(na, uncertain, role), psalm_ref(nb, uncertain, role)]

    n = gematria(tok)
    if n is None:
        return [{"label": tok, "role": role, "uncertain": True, "invalid": True}]
    return [psalm_ref(n, uncertain, role)]


def parse_cell(text):
    text = text.replace("/", ",")
    refs = []
    # חלופות בסוגריים
    alts = re.findall(r"\(([^)]*)\)", text)
    main = re.sub(r"\([^)]*\)", ",", text)
    for t in main.split(","):
        refs += parse_token(t, "main")
    for group in alts:
        for t in group.split(","):
            refs += parse_token(t, "alt")
    seen, unique = set(), []  # הסרת כפילויות (למשל "כב, כב")
    for r in refs:
        key = (r["label"], r["role"])
        if key not in seen:
            seen.add(key)
            unique.append(r)
    return unique


def tradition_of(col):
    col = col.strip()
    if col.startswith("פירקוביץ'"):
        return col  # שתי רשימות נפרדות
    return re.sub(r"\s*\d+$", "", col)


def build(kind, path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.reader(f))
    header = [h.replace('""', '"').strip() for h in rows[0]]
    trad_cols = {}
    for i, h in enumerate(header[2:], start=2):
        trad_cols.setdefault(tradition_of(h), []).append(i)
    traditions = list(trad_cols)

    items = []
    for row in rows[1:]:
        if not row or not row[0].strip():
            continue
        row = row + [""] * (len(header) - len(row))
        name = row[0].strip()
        cells = {}
        for t, idxs in trad_cols.items():
            raw = ", ".join(row[i].strip() for i in idxs if row[i].strip())
            raw = raw.replace("( ", "(").replace("(", " (").replace("  ", " ").strip()
            raw = CORRECTIONS.get((kind, name, t), raw)
            if raw in ("", "--"):
                continue
            cell = {"raw": raw, "refs": parse_cell(raw)}
            note = NOTES.get((kind, name, t))
            if note:
                cell["note"] = note
            cells[t] = cell
        items.append({"name": name, "order": int(row[1]), "cells": cells})
    return {"traditions": traditions, "items": items}


def main():
    out = ROOT / "data"
    for kind in ("parashot", "moadim"):
        data = build(kind, ROOT / "data-source" / f"{kind}.csv")
        (out / f"{kind}.json").write_text(
            json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
        bad = [(it["name"], t, r["label"]) for it in data["items"]
               for t, c in it["cells"].items() for r in c["refs"] if r.get("invalid")]
        print(f"{kind}: {len(data['items'])} שורות, {len(data['traditions'])} מסורות; "
              f"ערכים לא תקינים: {bad}")


if __name__ == "__main__":
    sys.exit(main())
