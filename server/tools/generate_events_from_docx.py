#!/usr/bin/env python3
"""Generate BELTRIP's historical 2024 event snapshot from the supplied 05.05.2024 DOCX.

The source document is authoritative for names, dates, locations, contacts and descriptions.
This generator never shifts dates to another year and keeps broad/uncertain date labels as text.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Iterable

DOCX_SHA256 = "e3ecef7f3e09c9ffaf72d5fde5a535e5be4aa60bf87898ecd1ea1568c55c6ff0"
SOURCE_DOCUMENT = "Календарь мероприятий 05.05.2024"
SOURCE_YEAR = 2024
NS = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
MONTHS = {
    "январь": 1,
    "февраль": 2,
    "март": 3,
    "апрель": 4,
    "май": 5,
    "июнь": 6,
    "июль": 7,
    "август": 8,
    "сентябрь": 9,
    "октябрь": 10,
    "ноябрь": 11,
    "декабрь": 12,
}
MONTH_FORMS = {
    "января": 1,
    "февраля": 2,
    "марта": 3,
    "апреля": 4,
    "мая": 5,
    "июня": 6,
    "июля": 7,
    "августа": 8,
    "сентября": 9,
    "октября": 10,
    "ноября": 11,
    "декабря": 12,
    **MONTHS,
}

VERIFIED_DATE_OVERRIDES: dict[int, tuple[str, str | None, str]] = {
    # 2024 dates confirmed during V9 content QA. sourceDateRaw always preserves the DOCX wording.
    61: ("2024-05-25", None, "25 мая"),
    62: ("2024-05-10", "2024-05-11", "10–11 мая"),
    87: ("2024-06-29", None, "29 июня"),
    88: ("2024-06-14", "2024-06-16", "14–16 июня"),
    109: ("2024-07-05", "2024-07-06", "5–6 июля"),
    110: ("2024-07-21", None, "21 июля"),
    111: ("2024-07-05", "2024-07-06", "5–6 июля"),
    113: ("2024-07-26", None, "26 июля"),
    135: ("2024-08-24", None, "24 августа"),
    149: ("2024-09-13", "2024-09-15", "13–15 сентября"),
    170: ("2024-11-20", "2024-11-24", "20–24 ноября"),
    173: ("2024-11-26", None, "26 ноября"),
    177: ("2024-12-07", None, "7 декабря"),
    178: ("2024-12-19", None, "19 декабря"),
}

CATEGORY_IMAGES = {
    "СОБЫТИЙНЫЙ": "/nochiskusstvnovember.webp",
    "РЕЛИГИОЗНЫЙ": "/budslavpolomnichestvojuly.webp",
    "АКТИВНЫЙ": "/braslavkoeozherelyavelo.webp",
    "ОХОТНИЧИЙ": "/deeroxota.webp",
    "ОБРАЗОВАТЕЛЬНЫЙ": "/lectoriyfebruary.webp",
    "ИСТОРИКО-КУЛЬТУРНЫЙ": "/mirskicastle.webp",
    "ЛЕЧЕБНО-ОЗДОРОВИТЕЛЬНЫЙ": "/plissa.webp",
    "АГРОЭКОТУРИЗМ": "/ecousadba.webp",
    "ГАСТРОНОМИЧЕСКИЙ": "/festivalsupov.webp",
    "ЭКОЛОГИЧЕСКИЙ": "/bolotoelnya.webp",
    "ПРОМЫШЛЕННЫЙ": "/belazfebruary.webp",
}


def clean(value: str) -> str:
    value = value.replace("\u00a0", " ").replace("\u00ad", "").replace("\ufffe", "-")
    value = re.sub(r"[ \t]+", " ", value)
    value = re.sub(r"\s*\n\s*", "\n", value)
    return value.strip()


def one_line(value: str) -> str:
    return re.sub(r"\s+", " ", clean(value)).strip()


def read_rows(path: Path) -> list[list[str]]:
    with zipfile.ZipFile(path) as zf:
        root = ET.fromstring(zf.read("word/document.xml"))
    rows: list[list[str]] = []
    for tr in root.findall(".//w:tbl/w:tr", NS):
        cells: list[str] = []
        for tc in tr.findall("./w:tc", NS):
            paragraphs = []
            for paragraph in tc.findall(".//w:p", NS):
                text = "".join(node.text or "" for node in paragraph.findall(".//w:t", NS)).strip()
                if text:
                    paragraphs.append(text)
            cells.append(clean("\n".join(paragraphs)))
        if cells:
            rows.append(cells)
    return rows


def slugify(value: str) -> str:
    value = value.lower().replace("ё", "е")
    translit = str.maketrans({
        "а":"a","б":"b","в":"v","г":"g","д":"d","е":"e","ж":"zh","з":"z","и":"i","й":"y","к":"k","л":"l","м":"m","н":"n","о":"o","п":"p","р":"r","с":"s","т":"t","у":"u","ф":"f","х":"h","ц":"c","ч":"ch","ш":"sh","щ":"sch","ы":"y","э":"e","ю":"yu","я":"ya","ь":"","ъ":"",
        "ў":"u","і":"i","’":"-","'":"-",
    })
    value = value.translate(translit)
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii")
    value = re.sub(r"[^a-z0-9]+", "-", value).strip("-")
    return value[:72] or "event"


def iso(month: int, day: int) -> str | None:
    import datetime as dt
    try:
        return dt.date(SOURCE_YEAR, month, day).isoformat()
    except ValueError:
        return None


def parse_date(raw: str, section_month: int) -> tuple[str | None, str | None]:
    """Return exact start/end when the document gives exact days; otherwise (None, None)."""
    text = one_line(raw).lower().replace("–", "-").replace("—", "-")
    text = re.sub(r"[^0-9а-яё\- ]+", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return None, None

    month_words = "|".join(sorted((re.escape(x) for x in MONTH_FORMS), key=len, reverse=True))

    # 31 октября-2 ноября / 28 июля-3 августа
    cross = re.search(rf"\b(\d{{1,2}})\s*({month_words})\s*-\s*(\d{{1,2}})\s*({month_words})\b", text)
    if cross:
        d1, m1, d2, m2 = cross.groups()
        return iso(MONTH_FORMS[m1], int(d1)), iso(MONTH_FORMS[m2], int(d2))

    # 28 февраля-1марта (space may be absent)
    cross2 = re.search(rf"\b(\d{{1,2}})\s*({month_words})\s*-\s*(\d{{1,2}})\s*({month_words})\b", text.replace("1марта", "1 марта"))
    if cross2:
        d1, m1, d2, m2 = cross2.groups()
        return iso(MONTH_FORMS[m1], int(d1)), iso(MONTH_FORMS[m2], int(d2))

    # 9-12 января / 7 -9 мая / 19 – 29 февраля
    same = re.search(rf"\b(\d{{1,2}})\s*-\s*(\d{{1,2}})\s*({month_words})\b", text)
    if same:
        d1, d2, mw = same.groups()
        month = MONTH_FORMS[mw]
        return iso(month, int(d1)), iso(month, int(d2))

    # 6 января / 5 май / 15 сентябрь
    exact = re.search(rf"\b(\d{{1,2}})\s*({month_words})\b", text)
    if exact:
        day, mw = exact.groups()
        parsed = iso(MONTH_FORMS[mw], int(day))
        return parsed, parsed

    # Exact day without month is not trusted; the source has broad labels too.
    return None, None


def classify(title: str, description: str, location: str) -> str:
    text = f"{title} {description} {location}".lower()
    rules: list[tuple[str, Iterable[str]]] = [
        ("РЕЛИГИОЗНЫЙ", ("православ", "пасх", "рождеств", "икон", "храм", "церк", "монастыр", "паломнич", "духовн", "епарх", "свят", "богослуж", "юрье", "юрье", "коляд")),
        ("ГАСТРОНОМИЧЕСКИЙ", ("гастроном", "кухн", "сыр", "уха", "хлеб", "каравай", "квас", "помидор", "огурц", "клубниц", "ягод", "варень", "мёд", "мед", "вишн", "присмак", "блюд")),
        ("ЭКОЛОГИЧЕСКИЙ", ("эколог", "журав", "сенокос", "болот", "природный парк", "заказник", "национальный парк", "национальн парк", "заповед")),
        ("АКТИВНЫЙ", ("марафон", "трофи", "вел", "спорт", "забег", "рыбал", "активн")),
        ("ОХОТНИЧИЙ", ("охот", "егер")),
        ("ПРОМЫШЛЕННЫЙ", ("белаз", "завод", "фабрик", "промышлен")),
        ("ОБРАЗОВАТЕЛЬНЫЙ", ("форум", "конкурс юных", "образователь", "школ", "колледж", "академ")),
        ("ИСТОРИКО-КУЛЬТУРНЫЙ", ("замок", "усадьб", "музей", "истор", "реконструк", "наслед", "ремес", "этно", "фольклор", "традиц", "обряд", "рушнік", "пояс")),
        ("АГРОЭКОТУРИЗМ", ("агроусад", "агротур", "ферм", "сельск")),
        ("ЛЕЧЕБНО-ОЗДОРОВИТЕЛЬНЫЙ", ("санатор", "оздоров", "лечеб")),
    ]
    for category, needles in rules:
        if any(n in text for n in needles):
            return category
    return "СОБЫТИЙНЫЙ"


def extract_contacts(raw: str) -> tuple[list[str], list[str], list[str]]:
    text = one_line(raw)
    emails = sorted(set(re.findall(r"[A-Z0-9._%+\-]+\s*@\s*[A-Z0-9.\-]+\.[A-Z]{2,}", text, re.I)))
    emails = [re.sub(r"\s+", "", x) for x in emails]
    urls = []
    for value in re.findall(r"https?\s*:\s*//[^\s,;]+|www\.[^\s,;]+", text, re.I):
        value = re.sub(r"\s+", "", value).rstrip(".)]")
        if value.lower().startswith("www."):
            value = "https://" + value
        if value.lower().startswith(("http://", "https://")):
            # Historical source links are preserved exactly; the public event page opens them
            # in a new tab with noreferrer. New CMS records should still prefer HTTPS.
            urls.append(value)
    urls = sorted(set(urls))
    phone_candidates = re.findall(r"(?:\+?375|8)\s*\(?\d{2,4}\)?(?:[\s\-]?\d){5,9}", text)
    phones = sorted(set(re.sub(r"\s+", " ", x).strip() for x in phone_candidates))
    return phones, emails, urls


def build_events(rows: list[list[str]]) -> list[dict]:
    current_month: int | None = None
    source_row = 0
    result: list[dict] = []
    for cells in rows[1:]:
        padded = (cells + [""] * 5)[:5]
        first = one_line(padded[0])
        header_month = MONTHS.get(first.lower())
        if header_month and not any(one_line(x) for x in padded[1:]):
            current_month = header_month
            continue
        if header_month and not first.replace(" ", ""):
            current_month = header_month
            continue
        if not any(one_line(x) for x in padded):
            continue
        if current_month is None:
            continue
        source_row += 1
        title, date_raw, location, organizer, description = [one_line(x) for x in padded]
        if not title:
            continue
        start, end = parse_date(date_raw, current_month)
        date_label = date_raw
        verified_override = VERIFIED_DATE_OVERRIDES.get(source_row)
        if verified_override:
            start, verified_end, date_label = verified_override
            end = verified_end or start
        category = classify(title, description, location)
        phones, emails, urls = extract_contacts(organizer)
        slug = f"event-2024-{source_row:03d}-{slugify(title)}"
        result.append({
            "id": slug,
            "slug": slug,
            "title": title,
            "category": category,
            "description": description,
            "image": CATEGORY_IMAGES[category],
            "location": location,
            "price": "",
            "monthIndex": current_month - 1,
            "eventDate": start,
            "eventEndDate": end if end != start else None,
            "dateLabel": date_label,
            "link": urls[0] if urls else "",
            "status": "archived",
            "verificationStatus": "historical",
            "organizer": organizer,
            "phone": phones[0] if phones else "",
            "email": emails[0] if emails else "",
            "contactInfo": organizer,
            "sourceDocument": SOURCE_DOCUMENT,
            "sourceRow": source_row,
            "sourceYear": SOURCE_YEAR,
            "sourceDateRaw": date_raw,
            "dateVerification": "confirmed-2024-research" if verified_override else None,
            "sourceKey": f"doc-2024-05-05:{source_row:03d}",
            "photoSourceType": "beltrip-fallback",
            "photoCatalogId": "",
            "photoAttribution": "BELTRIP category fallback",
            "photoLicenseCode": "internal",
        })
    return result


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("docx", type=Path)
    ap.add_argument("--out", type=Path, default=Path("data/events-2024-05-05.json"))
    ap.add_argument("--copy", type=Path, action="append", default=[])
    args = ap.parse_args()
    digest = hashlib.sha256(args.docx.read_bytes()).hexdigest()
    if digest != DOCX_SHA256:
        raise SystemExit(f"Unexpected DOCX SHA256: {digest}; expected {DOCX_SHA256}")
    events = build_events(read_rows(args.docx))
    if len(events) != 179:
        raise SystemExit(f"Expected 179 events, got {len(events)}")
    payload = {
        "sourceDocument": SOURCE_DOCUMENT,
        "sourceYear": SOURCE_YEAR,
        "sourceSha256": digest,
        "generatedEventCount": len(events),
        "events": events,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for dest in args.copy:
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(args.out, dest)
    print(f"Generated {len(events)} events -> {args.out}")
    exact = sum(1 for e in events if e["eventDate"])
    print(f"Exact/range dates: {exact}; broad/unknown labels: {len(events)-exact}")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
