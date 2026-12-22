"""Add the 2002-2011 contests from the shared "Mine Rescue Problems" Drive folder.

The PDFs come from build_drive_2002_2011.py. Dates for 2008-2011 are from the
packets and MSHA's archived local contest lists; 2007 from the "2007 Bench
Contest" list in the same folder. No date survives for Price 2002 and 2005, so
those two have no calendar event. Notes about pages missing from a scan go in
the problem description, which shows on the past-problems page.

Dugout Canyon 2008 is the mine's own contest (it is on none of MSHA's lists),
so it is company-only and its file only ever goes under private_media. The
mine now belongs to Wolverine Fuels, whose email domain unlocks it.

Idempotent: rows and files already present are skipped.

Run:  ingest_drive_2002_2011.py PDF_DIR     (--dry-run to preview)
"""
import argparse
import datetime
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
import django  # noqa: E402

django.setup()
from django.conf import settings  # noqa: E402
from django.db import transaction  # noqa: E402
from pages.models import (  # noqa: E402
    CalendarEvent, Competition, CompetitionProblem, ProblemDocument,
)

D = datetime.date
PRICE = "Rocky Mountain Association Mine Rescue Contest"
FOUR = "Four Corners Mine Rescue Contest"
COLO = "Colorado Coal Association Mine Rescue Contest"
NATL = "National Coal Mine Rescue Contest"

# name, year, (start, end) or None, location, description, company_only,
#   [(problem title, note, [(document title, pdf stem), ...]), ...]
CONTESTS = [
    ("Price, Utah Mine Rescue Contest", 2002, None, "", "Price, Utah, 2002", False, [
        ("Coal Field", "", [("Field", "2002_Price_Field")]),
    ]),
    ("Price, Utah Mine Rescue Contest", 2005, None, "", "Price, Utah, 2005", False, [
        ("Coal Field", "The first page of the problem statement is missing from the surviving copy.",
         [("Field", "2005_Price_Field")]),
    ]),
    (PRICE, 2007, (D(2007, 7, 30), D(2007, 8, 3)), "Price, Utah",
     "Price, Utah, July 30 - August 3, 2007", False, [
        ("Coal Field", "The first page of the problem statement is missing from the surviving copy.",
         [("Field", "2007_Price_Field")]),
    ]),
    (PRICE, 2008, (D(2008, 8, 5), D(2008, 8, 7)), "Price, Utah",
     "Price, Utah, August 5-7, 2008", False, [
        ("Coal Field", "", [("Field", "2008_Price_Field")]),
    ]),
    (FOUR, 2008, (D(2008, 9, 16), D(2008, 9, 18)), "Farmington, New Mexico",
     "Farmington, New Mexico, September 16-18, 2008", False, [
        ("Coal Field", "", [("Field", "2008_Four_Corners_Field")]),
    ]),
    ("Dugout Canyon Mine Rescue Contest", 2008, (D(2008, 10, 2), D(2008, 10, 2)), "",
     "October 2, 2008", True, [
        ("Coal Field", "", [("Field", "2008_Dugout_Canyon_Field")]),
    ]),
    (PRICE, 2009, (D(2009, 6, 2), D(2009, 6, 4)), "Price, Utah",
     "Price, Utah, June 2-4, 2009", False, [
        ("Coal Field", "", [("Field", "2009_Price_Field")]),
    ]),
    (COLO, 2009, (D(2009, 8, 4), D(2009, 8, 6)), "Craig, Colorado",
     "Craig, Colorado, August 4-6, 2009", False, [
        ("Coal Field", "", [("Field", "2009_Craig_Field")]),
    ]),
    (NATL, 2009, (D(2009, 8, 31), D(2009, 9, 3)), "Nashville, Tennessee",
     "Nashville, Tennessee, August 31 - September 3, 2009", False, [
        ("Coal Day 1 Field", "", [("Field", "2009_National_Day_1")]),
        ("Coal Day 2 Field", "", [("Field", "2009_National_Day_2")]),
    ]),
    ("Southwestern Regional Mine Rescue Contest", 2010, (D(2010, 4, 6), D(2010, 4, 8)),
     "Carlsbad, New Mexico", "Carlsbad, New Mexico, April 6-8, 2010", False, [
        ("MNM Field", "", [("Field", "2010_Southwestern_Regional_Field")]),
    ]),
    ("Nevada Mine Rescue Contest", 2010, (D(2010, 4, 8), D(2010, 4, 10)),
     "Winnemucca, Nevada", "Winnemucca, Nevada, April 8-10, 2010", False, [
        ("MNM Field", "", [("Field", "2010_Nevada_Field")]),
    ]),
    (FOUR, 2010, (D(2010, 4, 27), D(2010, 4, 29)), "Farmington, New Mexico",
     "Farmington, New Mexico, April 27-29, 2010", False, [
        ("Coal Field", "", [("Field", "2010_Four_Corners_Field")]),
        ("First Aid", "", [("Problem 1", "2010_Four_Corners_First_Aid_1"),
                           ("Problem 2", "2010_Four_Corners_First_Aid_2")]),
    ]),
    (PRICE, 2010, (D(2010, 6, 8), D(2010, 6, 10)), "Price, Utah",
     "Price, Utah, June 8-10, 2010", False, [
        ("Coal Field", "", [("Field", "2010_Price_Field")]),
        ("First Aid", "", [("Problem 1", "2010_Price_First_Aid_1"),
                           ("Problem 2", "2010_Price_First_Aid_2")]),
    ]),
    ("Southwestern Wyoming Mutual Aid Mine Rescue Contest", 2010, (D(2010, 6, 8), D(2010, 6, 10)),
     "Rock Springs, Wyoming", "Rock Springs, Wyoming, June 8-10, 2010", False, [
        ("MNM Field", "The maps are cut off along the bottom in the surviving scan. The briefing "
                      "statement is complete across its two pages, which overlap.",
         [("Field", "2010_SW_Wyoming_Field")]),
    ]),
    (COLO, 2010, (D(2010, 7, 20), D(2010, 7, 22)), "Delta, Colorado",
     "Delta, Colorado, July 20-22, 2010", False, [
        ("Coal Day 1 Field", "", [("Field", "2010_Delta_Day_1")]),
        ("Coal Day 2 Field", "", [("Field", "2010_Delta_Day_2")]),
    ]),
    (FOUR, 2011, (D(2011, 4, 26), D(2011, 4, 28)), "Farmington, New Mexico",
     "Farmington, New Mexico, April 26-28, 2011", False, [
        ("Coal Field", "Maps only. The written problem statements are not in the surviving copies.",
         [("Field Problem 1", "2011_Four_Corners_Field_1"),
          ("Field Problem 2", "2011_Four_Corners_Field_2")]),
        ("First Aid", "", [("Problem 2", "2011_Four_Corners_First_Aid_2")]),
    ]),
    (PRICE, 2011, (D(2011, 6, 14), D(2011, 6, 16)), "Price, Utah",
     "Price, Utah, June 14-16, 2011", False, [
        ("Coal Field", "", [("Field", "2011_Price_Field")]),
        ("Preshift", "", [("Problem", "2011_Price_Preshift")]),
    ]),
    (NATL, 2011, (D(2011, 10, 3), D(2011, 10, 6)), "Columbus, Ohio",
     "Columbus, Ohio, October 3-6, 2011", False, [
        ("Coal Day 1 Field", "", [("Field", "2011_National_Day_1")]),
        ("Coal Day 2 Field", "The problem statement and pages 2, 4 and 6 of the judge's instructions "
                             "are missing from the surviving copy.",
         [("Field", "2011_National_Day_2")]),
    ]),
]


def ingest(pdf_dir, write):
    for name, year, dates, location, desc, company, problems in CONTESTS:
        comp = Competition.objects.filter(name=name, year=year).first()
        print("=" if comp else "+", year, name, dates or "(no date)")
        if comp is None and write:
            event = None
            if dates:
                event, _ = CalendarEvent.objects.get_or_create(
                    title=name, start_date=dates[0],
                    defaults={"end_date": dates[1], "location": location})
            comp = Competition(name=name, year=year, calendar_event=event,
                               description=desc, company_only=company,
                               company_name="Wolverine Fuels" if company else "",
                               company_domains="wolverinefuels.com" if company else "")
            comp.save()
            if comp.calendar_event != event:
                raise SystemExit(f"{comp} was linked to the wrong event")
        for i, (ptitle, note, docs) in enumerate(problems, 1):
            prob = None
            if write:
                prob, _ = CompetitionProblem.objects.get_or_create(
                    competition=comp, title=ptitle,
                    defaults={"sort_order": i * 10, "description": note})
            for j, (dtitle, stem) in enumerate(docs, 1):
                src = os.path.join(pdf_dir, stem + ".pdf")
                if not os.path.exists(src):
                    raise SystemExit(f"missing {src}")
                assert re.fullmatch(r"\w+", stem)
                rel = f"problems/{stem}.pdf"
                root = settings.PRIVATE_MEDIA_ROOT if company else settings.MEDIA_ROOT
                stored = f"private/{rel}" if company else rel
                print(f"    {ptitle} / {dtitle} -> {stored}")
                if write:
                    dst = os.path.join(root, rel)
                    os.makedirs(os.path.dirname(dst), exist_ok=True)
                    if not os.path.exists(dst):
                        shutil.copyfile(src, dst)
                    ProblemDocument.objects.get_or_create(
                        problem=prob, file=stored,
                        defaults={"title": dtitle, "sort_order": j * 10})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf_dir")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    with transaction.atomic():
        ingest(a.pdf_dir, not a.dry_run)
