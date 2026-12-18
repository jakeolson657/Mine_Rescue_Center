"""Ingest the 2026 BioPak 240R bench files Brad Matheny (CSE Corporation) shared.

Source: OneDrive "Past Problems/2026 Bench Contest Files/2026", one numbered
folder per contest. The Word files were first converted to PDF (byte-checked)
into PDF_DIR with the same layout; this script only reads PDFs.

Brad copies every folder forward each year; per Brad (2026-12-18), a folder
he didn't modify in 2026 is a contest with no BioPak teams and is NOT posted.
That leaves out Post 6, Price UT, Harlan, Post 5, Kansas, Rolla, ACNR and
North MR Asso OH (all files dated 2024/2025). In the folders kept, the only
older files are the shared parts exams that go with a 2026 test.

Per contest it builds, all named 2026:
  * Written Tests -> "BioPak 240R Written Test": benchman test + parts exam
    merged into one PDF (same shape as the other bench written tests on the
    site), with the benchman key (+ parts key when separate) merged into the
    row's answer key.
  * Bench -> "BioPak 240R Judges' Check Sheet": the check sheet, plus the
    manual page 28 sheet when the folder has one.

Two existing rows are superseded by the merged test (user's call, 2026-12-18):
WKMI's scan of this same test (Brad's clean original is higher quality) and
Nevada's "BioMarine 240R Written Test" (directions/scantron/key only, no
questions) -- each takes the old row's place in the list. Nevada's version is
built like the contest's other written tests: one file of directions +
scantron instructions (from the organizer's PDF) + test + parts + answer
sheet, with no separate Key.

#13 New Mexico was an empty folder.

Idempotent: re-running rewrites the merged files and updates rows in place.

Run:  python local_2026_ingest/ingest_cse_biopak.py PDF_DIR [--dry-run]
"""
import argparse
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
import django  # noqa: E402

django.setup()
from django.conf import settings  # noqa: E402
from django.db.models import Max  # noqa: E402
from pypdf import PdfReader, PdfWriter  # noqa: E402

from pages.models import (  # noqa: E402
    CalendarEvent, Competition, CompetitionProblem, ProblemDocument,
)

MEDIA = settings.MEDIA_ROOT
YEAR = 2026
TEST_TITLE = "BioPak 240R Written Test"
CHECK_TITLE = "BioPak 240R Judges' Check Sheet"
P28 = "Page 2 Biopak Judges Check Sheet (Manual Page 28)"

# comp: existing Competition pk, or (new name, CalendarEvent pk or None)
SPEC = [
    dict(folder="#1 Utah College Contest", anchor="UofU",
         comp=("University of Utah College Mine Rescue Contest", None),
         test=["2026 U of Utah BioPak Benchman Test", "UT Parts"],
         key=["Answer Key BioPak240R"],
         check=["BioPak240R Judges Check Sheet Final"]),
    dict(folder="#1 Winnemucca NV", anchor="WMRA", comp=366,
         test=["2026 NV BioPak Benchman Test", "NV Parts Exam"],
         key=["NV Answer Key BioPak240R"],
         check=["BioPak240R Judges Check Sheet Final"],
         replaces="BioMarine 240R Written Test",
         wrap=(r"C:\Users\Jacob\OneDrive - Colorado School of Mines\Documents\Mine Rescue Center"
               r"\Past Problems\2026\Western_Mine_Rescue_Association_Nevada_Underground_Mine_Rescue_Contest"
               r"\2026 WMRA BioMarine 240R With Answer Sheet.pdf", 2)),
    dict(folder="#2 TN Contest", anchor="SERMRC", comp=368,
         test=["TN BioPak 240R Benchman Test", "Parts Exam TN"],
         key=["TN Answer Key BioPak240R"],
         check=["2026 TN BioPak240R Judges Check Sheet"]),
    # Same test file as Post 11 / IL / Loveland / Nationals ("#3"); the MO
    # folder has no key, so the identical test's key is used.
    dict(folder="#3 MO Skills", anchor="MOSkills",
         comp=("Missouri Regional Skills Contest", 5),
         test=["2026 MO Skills 240R BenchmanTest", "2026 MO Skills Bench Test Parts"],
         key=["../#5 Post 11/2026 Answer Key 240R BenchmanTest"],
         check=["2026 MO Skills 240R Judges Check Sheet"]),
    dict(folder="#4 New Liberia", anchor="Southern", comp=364,
         test=["BioPak240R BenchmanTest", "Parts Exam New Liberia"],
         key=["Answer Key BioPak240R BenchmanTest"],
         check=["Bio New Liberia Judges Check Sheet"]),
    dict(folder="#5 Post 11", anchor="Post11",
         comp=("NMRA Post 11 Contest", None),
         test=["2026 240R BenchmanTest", "2026 Bench Test Parts"],
         key=["2026 Answer Key 240R BenchmanTest"],
         check=["2026 240R Judges Check Sheet"]),
    dict(folder="#7 Smoke Eaters", anchor="Smokeaters",
         comp=("NMRA Post 2 Smokeaters Bench Contest", None),
         test=["2026 Smoke Eaters BioPak240R Test", "2026 Smoke Eaters Parts Exam"],
         key=["2026 Smoke Eaters Answer Key"],
         check=["2026 Smoke EatersBioPak240R Judges Check Sheet"]),
    dict(folder="#8 Alabama", anchor="Alabama", comp=402,
         test=["BioPak240R Benchman Test", "Parts Exam"],
         key=["BioPak240R Answer Key"],
         check=["BioPak240R Judges Check Sheet"]),
    # WKMI: check sheet already on the site (identical); the scan of this same
    # test already there is replaced by Brad's clean original.
    dict(folder="#9 WKMI", anchor="WKMI", comp=401,
         test=["BioPak240R Benchman Test", "Parts Exam"],
         key=["BioPak240R Answer Key"],
         check=None, replaces="Benchman Written Test (BioPak 240R)"),
    dict(folder="#10 KMI", anchor="KMI", comp=371,
         test=["Test Page 1 and 2 BioPak240R Benchman", "Test Page 3 and 4 KMI Parts Exam"],
         key=["Test Answer Key"],
         check=["Page 1 KMI Bio Judges Check Sheet", "Page 2 Bio Judges Check Sheet (Manual Page 28)"]),
    dict(folder="#11 IN Contest", anchor="Indiana", comp=370,
         test=["Page 1 and 2 BioPak Bench Test", "Page 3 and 4 Biopak Bench Test"],
         key=["BioPak240R Answer Key"],
         check=["Page 1 BioPak Judges Check Sheet", P28]),
    dict(folder="#12 Abingdon VA", anchor="Post7",
         comp=("NMRA Post 7 Overmountain Mine Rescue Contest", 7),
         test=["BioPak240R Benchman Test", "Parts Exam"],
         key=["BioPak240R Answer Key"],
         check=["BioPak240R Judges Check Sheet"]),
    dict(folder="#16 IL Contest", anchor="Illinois",
         comp=("Illinois State Mine Rescue and Bench Contest", 17),
         test=["2026 240R BenchmanTest", "2026 Bench Test Parts"],
         key=["2026 Answer Key 240R BenchmanTest"],
         check=["Page 1 BioPak Judges Check Sheet"]),
    dict(folder="#18 Loveland CO", anchor="Loveland", comp=369,
         test=["2026 240R BenchmanTest", "2026 Bench Test Parts"],
         key=["2026 Answer Key 240R BenchmanTest"],
         check=["Page 1 BioPak Judges Check Sheet", P28]),
    dict(folder="#20 Fallen Heroes", anchor="FallenHeroes", comp=407,
         test=["BioPak240R Benchman Test", "Parts Exam"],
         key=["BioPak240R Answer Key"],
         check=["BioPak240R Judges Check Sheet", P28]),
    dict(folder="#22 Nationals", anchor="Nationals", comp=408,
         test=["2026 240R BenchmanTest", "2026 Bench Test Parts"],
         key=["2026 Answer Key 240R BenchmanTest"],
         check=["Page 1 BioPak240R Judges Check Sheet Final", P28]),
]


def merge(pdf_dir, folder, names, out_rel, write, head=None):
    """head=(pdf, n): put that PDF's first n pages before `names` and the
    rest after them."""
    srcs = [os.path.normpath(os.path.join(pdf_dir, folder, n + ".pdf")) for n in names]
    for s in srcs + ([head[0]] if head else []):
        if not os.path.exists(s):
            raise FileNotFoundError(s)
    if write:
        w = PdfWriter()
        if head:
            w.append(head[0], pages=(0, head[1]))
        for s in srcs:
            w.append(s)
        if head:
            w.append(head[0], pages=(head[1], len(PdfReader(head[0]).pages)))
        dst = os.path.join(MEDIA, out_rel)
        with open(dst, "wb") as fh:
            w.write(fh)
        assert open(dst, "rb").read(5) == b"%PDF-", dst
    return out_rel


def get_comp(spec, write):
    c = spec["comp"]
    if isinstance(c, int):
        return Competition.objects.get(pk=c), False
    name, ev_pk = c
    existing = Competition.objects.filter(name=name, year=YEAR).first()
    if existing or not write:
        return existing, existing is None
    ev = CalendarEvent.objects.get(pk=ev_pk) if ev_pk else None
    comp = Competition(name=name, year=YEAR, calendar_event=ev)
    comp.save()
    if comp.calendar_event_id != ev_pk:  # don't let the name matcher guess
        Competition.objects.filter(pk=comp.pk).update(calendar_event=ev)
    return comp, True


def get_problem(comp, title, before=None):
    prob = comp.problems.filter(title=title).first()
    if prob:
        return prob
    if before and comp.problems.filter(title=before).exists():
        order = comp.problems.get(title=before).sort_order - 5
    else:
        order = (comp.problems.aggregate(m=Max("sort_order"))["m"] or 0) + 10
    return CompetitionProblem.objects.create(competition=comp, title=title, sort_order=order)


def upsert_doc(prob, title, file_rel, key_rel=None):
    d = prob.documents.filter(title=title).first()
    if d is None:
        order = (prob.documents.aggregate(m=Max("sort_order"))["m"] or 0) + 10
        d = ProblemDocument(problem=prob, title=title, sort_order=order)
    d.file.name = file_rel
    d.answer_key.name = key_rel or ""
    d.save()
    return d


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf_dir")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    write = not a.dry_run
    os.makedirs(os.path.join(MEDIA, "problems"), exist_ok=True)

    for s in SPEC:
        comp, new = get_comp(s, write)
        label = s["comp"][0] if isinstance(s["comp"], tuple) else comp.name
        print(f"\n### {s['folder']} -> {'NEW ' if new else ''}{label}"
              f"{f' (#{comp.pk})' if comp else ''}")
        base = f"problems/{YEAR}_{s['anchor']}"
        if s.get("wrap"):  # one self-contained file, key inside
            test_rel = merge(a.pdf_dir, s["folder"], s["test"],
                             f"{base}_Written_Tests_{YEAR}_BioPak_240R_Written_Test_with_Answer_Sheet.pdf",
                             write, head=s["wrap"])
            key_rel = None
        else:
            test_rel = merge(a.pdf_dir, s["folder"], s["test"],
                             f"{base}_Written_Tests_{YEAR}_BioPak_240R_Written_Test.pdf", write)
            key_rel = merge(a.pdf_dir, s["folder"], s["key"],
                            f"{base}_Written_Tests_{YEAR}_BioPak_240R_Written_Test_Answer_Key.pdf", write)
        print(f"   test  {s['test']}\n   key   {s['key']}")
        if write:
            wt = get_problem(comp, "Written Tests")
            doc = upsert_doc(wt, TEST_TITLE, test_rel, key_rel)
            old = wt.documents.filter(title=s.get("replaces") or "\0").first()
            if old:
                doc.sort_order = old.sort_order
                doc.save(update_fields=["sort_order"])
                for f in ("file", "answer_key"):  # never let the delete signal
                    if getattr(old, f).name in (test_rel, key_rel):  # take ours
                        getattr(old, f).name = ""
                old.save()
                old.delete()  # post_delete removes the superseded PDF
                print(f"   replaced {s['replaces']!r}")
        if s["check"]:
            chk_rel = merge(a.pdf_dir, s["folder"], s["check"],
                            f"{base}_Bench_{YEAR}_BioPak_240R_Judges_Check_Sheet.pdf", write)
            print(f"   check {s['check']}")
            if write:
                upsert_doc(get_problem(comp, "Bench", before="Written Tests"), CHECK_TITLE, chk_rel)
    print("\nDONE" if write else "\n(dry run)")


if __name__ == "__main__":
    main()
