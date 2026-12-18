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

2024 and 2025 sets (OneDrive "Past Problems/<year> Bench Contest Files",
ingested 2026-12-18) follow the same rules; see SPEC_2024 / SPEC_2025 for the
per-folder notes. Their OneDrive file dates are all the sync date, so "was the
folder modified that year" was read from each Word file's own last-modified
stamp (docProps/core.xml).

Run:  python local_2026_ingest/ingest_cse_biopak.py PDF_DIR [--year 2026] [--dry-run]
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
from django.core.files.storage import default_storage  # noqa: E402
from django.db.models import Max  # noqa: E402
from pypdf import PdfReader, PdfWriter  # noqa: E402

from pages.models import (  # noqa: E402
    CalendarEvent, Competition, CompetitionProblem, ProblemDocument,
)

MEDIA = settings.MEDIA_ROOT
YEAR = 2026  # set from --year
TEST_TITLE = "BioPak 240R Written Test"
CHECK_TITLE = "BioPak 240R Judges' Check Sheet"
P28 = "Page 2 Biopak Judges Check Sheet (Manual Page 28)"

# comp: existing Competition pk, or (new name, CalendarEvent pk or None)
SPEC_2026 = [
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


SPECS = {2026: SPEC_2026}  # 2024 / 2025 added below

ACNR_DOMAINS = "acnrinc.com, foresight.com"


def std(folder, anchor, comp, test, key, check, **kw):
    return dict(folder=folder, anchor=anchor, comp=comp, test=test, key=key, check=check, **kw)


# 2024: every folder was edited in 2024 except the empty #6 North MR Asso OH.
#  * #1 TN / #2 Post 11 "Test/Parts Answers Sheet(s)" are the keys (answers in red).
#  * #4 KMI used the Post 6-named test in its own folder; its check sheet was a
#    shortcut to Smoke Eaters' sheet, which Brad edited again in July 2025 for
#    KMI 2025, so the 2024 version no longer exists: no check sheet for 2024
#    KMI or 2024 Smoke Eaters.
#  * #10 Price UT = the Rocky Mountain contest held at USU Eastern, Price, from
#    June 24, 2024 (ETV News); the site had no 2024 Price contest.
#  * #14 Loveland: the site's 2024 BioPak test/key/checklist are scans of these
#    same papers (same questions); Brad's clean originals replace them.
SPECS[2024] = [
    std("#1 TN Contest", "SERMRC", 73,
        ["2024 TN Bench Contest 240R Test", "2024 TN Bench Test Parts"],
        ["Test Answers Sheet", "Parts Answers Sheets"],
        ["2024 TN BioPak 240 R Judges Check List"]),
    std("#2 Post 11", "Post11", ("NMRA Post 11 Contest", None),
        ["2024 Post 11 Bench Contest 240R Test", "2024 Post 11 Bench Test Parts"],
        ["Test Answers Sheet", "Parts Answers Sheets"],
        ["2024 Post 11 BioPak 240 R Judges Check List"]),
    std("#3 Smoke Eaters", "Smokeaters", ("NMRA Post 2 Smokeaters Bench Contest", None),
        ["2024 Smoke Eaters Bench Contest 240R Test", "Smoke Eaters Parts Exam"],
        ["2024 Smoke Eaters Bench test ANSEWER KEY", "Smoke Eaters Parts Exam ANSWER KEY"],
        None),
    std("#4 KMI", "KMI", 71,
        ["2024 Post 6 Bench Contest 240R Test", "2024 Post 6 Bench Test Parts"],
        ["2024 Post 6 Bench test ANSEWER KEY", "2024 Post 6 Parts Answers Key"],
        None),
    std("#5 WKMI", "WKMI", ("Western Kentucky Mine Institute Safety Days Mine Rescue Contest", 53),
        ["2024 WKMI 240R Test", "Parts Exam WKMI"],
        ["2024 WKMI 240R Answer Key", "Parts Exam Answer Key WKMI"],
        ["2024 WKMI Judges Check List"]),
    std("#7 IN Contest", "Indiana", ("Indiana State Mine Rescue Contest", 55),
        ["2024 IN Bench Contest 240R Test", "Parts Exam IN"],
        ["2024 IN Bench test ANSEWER KEY", "Parts Exam Answer Key IN"],
        ["2024 IN 240 R Judges Check List"]),
    std("#8 Post 6 OH", "Post6", 76,
        ["2024 Post 6 Bench Contest 240R Test", "2024 Post 6 Bench Test Parts"],
        ["2024 Post 6 Bench test ANSEWER KEY", "2024 Post 6 Parts Answers Key"],
        ["2024 Post 6 BioPak 240 R Judges Check List"]),
    std("#9 MO Skills", "MOSkills", ("Missouri Regional Skills Contest", None),
        ["2024 MO Skills Bench Contest 240R Test", "2024 MO Skills Bench Test Parts"],
        ["2024 MO Skills Bench test ANSEWER KEY", "2024 MO Skills Parts Answers Key"],
        ["2024 MO Skills Judges Check List"]),
    std("#10 Price UT", "RMMRA", ("Rocky Mountain Mine Rescue Contest (Price, Utah)", None),
        ["2024 Price UT Bench Contest 240R Test", "2024 Parts Exam Price UT"],
        ["2024 Price UT Bench test ANSEWER KEY", "Parts Exam Answer Key Price UT"],
        ["2024 Price UT 240 R Judges Check List"]),
    std("#11 Abingdon VA", "Post7", 77,
        ["2024 Abington 240R Test", "Parts Exam Abington"],
        ["2024 Abington 240R Answer Key", "Parts Exam Answer Key Abington"],
        ["2024 Abington Judges Check List"]),
    std("#12 Harlen", "Harlan", 78,
        ["2024 Harlen Bench Contest 240R Test", "2024 Harlen Parts Exam"],
        ["2024 Harlen Bench test ANSEWER KEY", "2024 Harlen Parts Exam Answer Key"],
        ["2024 Harlen 240 R Judges Check List"]),
    std("#13 IL Contest", "Illinois", ("Illinois State Mine Rescue and Bench Contest", 62),
        ["2024 IL Bench Contest 240R Test", "2024 IL Bench Test Parts"],
        ["2024 IL Bench Contest 240R Test Answer Key", "2024 IL Parts Answers Key"],
        ["2024 IL 240 R Judges Check List"]),
    std("#14 Loveland CO", "Loveland", 1,
        ["2024 Loveland Bench Contest 240R Test", "2024 Loveland CO Parts Exam"],
        ["2024 Loveland CO Bench Contest 240R Test Answer Key", "2024 Loveland CO Parts Exam Answer Key"],
        ["2024 Loveland 240 R Judges Check List"],
        replaces_check="BioPak 240R Judges' Checklist"),
    std("#15 Nationals", "Nationals", 69,
        ["2024 Nationals Bench Contest 240R Test", "2024 Nationals Parts Exam"],
        ["2024 Nationals Bench Contest 240R Test Answer Key", "2024 Nationals Parts Exam Answer Key"],
        ["2024 Nationals 240 R Judges Check List"]),
    std("#16 Fallen Heroes", "FallenHeroes", 79,
        ["2024 Fallen Heroes 240R Test", "2024 Fallen Heroes Parts Exam"],
        ["2024 Fallen Heroes 240R Test Answer key", "2024 Fallen Heroes Parts Exam Answer Key"],
        ["2024 Fallen Heroes 240 R Judges Check List"]),
    std("#17 Rolla MO", "Rolla", ("Missouri Regional Mine Rescue Contest", 66),
        ["2024 Rolla MO 240R Test", "2024 Rolla MO Parts Exam"],
        ["2024 Rolla MO 240R Test Answer key", "2024 Rolla MO Parts Exam Answer Key"],
        ["2024 Rolla MO 240 R Judges Check List"]),
    std("#18 ACNR", "ACNR", ("ACNR Company Mine Rescue Contest", None),
        ["2024 ACNR MO 240R Test", "2024 ACNR MO Parts Exam"],
        ["2024 ACNR MO 240R Test Answer key", "2024 ACNR MO Parts Exam Answer Key"],
        ["2024 ACNR 240 R Judges Check List"], company=ACNR_DOMAINS),
]

# 2025, by Brad's rule (folder not edited in 2025 = not posted): skipped
# #3 MO Skills, #10 Post 6 OH, #12 Abingdon VA and #23 ACNR (all files dated
# 2024 inside, even where renamed "2025"); #13 New Mexico was empty.
#  * #1 UT warmup: papers say only "UT Bench Contest" (edited Mar 24 - Apr 5,
#    2025). Per the user, the spring warm-up bench event RMMRA holds with USU
#    Eastern in Price; named after the 2026 one ("Draeger BG4 Bench
#    Icebreaker", Apr 7, 2026). Its 2025 date isn't known.
#  * #1 CO College = the intercollegiate MERD competition at Colorado School of
#    Mines, Feb 17-21, 2025 (papers edited Feb 13).
#  * #6 North MR Asso OH: Post 5-named papers edited Apr 28, 2025, a different
#    test from #15 Post 5's.
#  * #8 Alabama has no blank parts exam; its parts key is word for word the
#    Indiana / Price 2025 one, so Indiana's blank exam is used.
#  * #19 KMI's check sheet is a shortcut to the Smoke Eaters 2024 file Brad
#    edited on Jul 29, 2025, the same day as the KMI 2025 test.
#  * #22 Alliance Coal: check sheet only; a company contest.
D25 = "../../pdf2024"  # cross-year source for KMI's check sheet
SPECS[2025] = [
    std("#1 UT warmup", "Icebreaker", ("BioPak 240R Bench Icebreaker", None),
        ["2025 UT 240R Test", "Parts Exam UT"],
        ["2025 UT 240R Answer Key", "Parts Exam Answer Key UT"],
        ["2025 UT BioPak 240 R Judges Check List"]),
    std("#1 CO College Contest", "CSM", ("Colorado School of Mines Intercollegiate MERD Competition", None),
        ["2025 CO College 240R Test", "Parts Exam CO"],
        ["2025 CO College 240R Answer Key", "Parts Exam Answer Key CO"],
        ["2025 CO College BioPak 240 R Judges Check List"]),
    std("#2 TN Contest", "SERMRC", ("Southeast Regional Mine Rescue Competition", 69),
        ["2025 TN 240R Test", "Parts Exam TN"],
        ["2025 TN 240R Answer Key", "Parts Exam Answer Key TN"],
        ["2025 TN BioPak 240 R Judges Check List"]),
    std("#4 New Liberia", "Southern", ("Southern Regional Mine Rescue Contest", 72),
        ["2025 New Liberia Bench Contest 240R Test", "Parts Exam New Liberia"],
        ["2025 New Liberia Bench test ANSEWER KEY", "Parts Exam Answer Key New Liberia"],
        ["2025 New Liberia 240 R Judges Check List"]),
    std("#5 Post 11", "Post11", ("NMRA Post 11 Contest", None),
        ["2025 Post 11 Bench Contest 240R Test", "2025 Post 11 Bench Test Parts"],
        ["2025 Post 11 Bench test ANSEWER KEY", "2025 Post 11 Parts Answers Key"],
        ["2025 Post 11 BioPak 240 R Judges Check List"]),
    std("#6 North MR Asso OH", "Northern", ("Northern Mine Rescue Association Competition", None),
        ["2025 Post 5 Bench Contest 240R Test", "2025 Post 5 Parts Exam"],
        ["2025 Post 5 Bench Contest 240R Test Answer Key", "2025 Post 5 Parts Exam Answer Key"],
        ["2025 Post 5 240 R Judges Check List"]),
    std("#7 Smoke Eaters", "Smokeaters", ("NMRA Post 2 Smokeaters Bench Contest", None),
        ["2025 Smoke Eaters Bench Contest 240R Test", "Smoke Eaters Parts Exam"],
        ["2025 Smoke Eaters Bench test ANSEWER KEY", "Smoke Eaters Parts Exam ANSWER KEY"],
        ["2025 Smoke Eaters 240 R Judges Check List"]),
    std("#8 Alabama", "Alabama", ("Alabama State Mine Rescue Contest", 73),
        ["2025 AL Bench Contest 240R Test", "../#11 IN Contest/IN Parts Exam"],
        ["2025 AL Bench test ANSEWER KEY", "AL Parts Exam ANSWER KEY"],
        ["2025 AL 240 R Judges Check List"]),
    std("#9 WKMI", "WKMI", ("Western Kentucky Mine Institute Safety Days Mine Rescue Contest", 74),
        ["2025 WKMI Bench Contest 240R Test", "Parts Exam WKMI"],
        ["2025 WKMI Bench Contest 240R Test Answer Key", "Parts Exam Answer Key WKMI"],
        ["2025 WKMI Judges Check List"]),
    std("#11 IN Contest", "Indiana", ("Indiana State Mine Rescue Contest", 76),
        ["2025 IN Bench Contest 240R Test", "IN Parts Exam"],
        ["2025 IN Bench test ANSEWER KEY", "IN Parts Exam ANSWER KEY"],
        ["2025 IN 240 R Judges Check List"]),
    std("#14 Price UT", "RMMRA", ("49th Annual Rocky Mountain Mine Rescue Association Contest", 80),
        ["2025 Price UT Bench Contest 240R Test", "Price UT Parts Exam"],
        ["2025 Price UT Bench test ANSEWER KEY", "Price UT Parts Exam ANSWER KEY"],
        ["2025 Price UT 240 R Judges Check List"]),
    std("#15 Harlan", "Harlan", ("Harlan County Safety Days Competition", 82),
        ["2025 Harlan Bench Contest 240R Test", "2025 Harlan Parts Exam"],
        ["2025 Harlan Bench test ANSEWER KEY", "2025 Harlan Parts Exam Answer Key"],
        ["2025 Harlan 240 R Judges Check List"]),
    std("#15 post 5", "Post5", ("NMRA Post 5 Mine Rescue Contest", None),
        ["2025 Post 5 Bench Contest 240R Test", "2025 Post 5 Parts Exam"],
        ["2025 Post 5 Bench test ANSEWER KEY", "2025 Post 5 Parts Exam Answer Key"],
        ["2025 Post 5 240 R Judges Check List"]),
    std("#16 IL Contest", "Illinois", ("Illinois State Mine Rescue and Bench Contest", None),
        ["2025 IL Bench Contest 240R Test", "2025 IL Bench Test Parts"],
        ["2025 IL Bench Contest 240R Test Answer Key", "2025 IL Parts Answers Key"],
        ["2025 IL 240 R Judges Check List"]),
    std("#17 Kansas", "Kansas", ("Kansas Regional Mine Rescue Competition", 83),
        ["2025 Kansas Bench Contest 240R Test", "2025 Kansas Parts Exam"],
        ["2025 Kansas Bench test ANSEWER KEY", "2025 Kansas Parts Exam Answer Key"],
        ["2025 Kansas 240 R Judges Check List"]),
    std("#18 Loveland CO", "Loveland", ("Colorado Regional Mine Rescue Contest", 84),
        ["2025 Loveland Bench Contest 240R Test", "2025 Loveland CO Parts Exam"],
        ["2025 Loveland Bench test ANSEWER KEY", "2025 Loveland CO Parts Exam Answer Key"],
        ["2025 Loveland 240 R Judges Check List"]),
    std("#19 KMI", "KMI", ("Kentucky Mining Institute Mine Rescue Contest", 85),
        ["2025 KMI Bench Contest 240R Test", "2025 KMI Parts Exam"],
        ["2025 KMI Bench test ANSEWER KEY", "2025 KMI Parts Exam Answer Key"],
        [D25 + "/#3 Smoke Eaters/2024 Smoke Eaters 240 R Judges Check List"]),
    std("#20 Fallen Heroes", "FallenHeroes", 406,
        ["2025 Fallen Heroes 240R Test", "2025 Fallen Heroes Parts Exam"],
        ["2025 Fallen Heroes 240R Test Answer key", "2025 Fallen Heroes Parts Exam Answer Key"],
        ["2025 Fallen Heroes 240 R Judges Check List"]),
    std("#21 Rolla MO", "Rolla", ("Missouri Regional Mine Rescue Contest", 86),
        ["2025 Rolla 240R Test", "2025 Rolla Parts Exam"],
        ["2025 Rolla 240R Test Answer key", "2025 Rolla Parts Exam Answer Key"],
        ["2025 Rolla 240 R Judges Check List"]),
    std("#22 Alliance Coal", "AllianceCoal", ("Alliance Coal Mine Rescue Contest", None),
        None, None, ["2025 Alliance Coal 240 R Judges Check List"], company="arlp.com"),
]


def merge(pdf_dir, folder, names, out_rel, write, head=None):
    """head=(pdf, n): put that PDF's first n pages before `names` and the
    rest after them. out_rel may be private/... (company contests)."""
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
        dst = default_storage.path(out_rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        with open(dst, "wb") as fh:
            w.write(fh)
        assert open(dst, "rb").read(5) == b"%PDF-", dst
    return out_rel


def get_comp(spec, write):
    c = spec["comp"]
    if isinstance(c, int):
        comp = Competition.objects.get(pk=c)
        assert comp.year == YEAR, (comp, YEAR)
        return comp, False
    name, ev_pk = c
    existing = Competition.objects.filter(name=name, year=YEAR).first()
    if existing or not write:
        return existing, existing is None
    ev = CalendarEvent.objects.get(pk=ev_pk) if ev_pk else None
    if ev:
        assert ev.start_date.year == YEAR, (ev, YEAR)
    comp = Competition(name=name, year=YEAR, calendar_event=ev,
                       company_only=bool(spec.get("company")),
                       company_domains=spec.get("company", ""))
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


def _drop_file(name, keep):
    """Delete a superseded stored file unless it's one of ours or another
    row still uses it."""
    if not name or name in keep:
        return
    from django.db.models import Q
    if ProblemDocument.objects.filter(Q(file=name) | Q(answer_key=name)).exists():
        return
    if default_storage.exists(name):
        default_storage.delete(name)
        print(f"   removed old file {name}")


def upsert_doc(prob, title, file_rel, key_rel=None):
    d = prob.documents.filter(title=title).first()
    old = []
    if d is None:
        order = (prob.documents.aggregate(m=Max("sort_order"))["m"] or 0) + 10
        d = ProblemDocument(problem=prob, title=title, sort_order=order)
    else:
        old = [d.file.name, d.answer_key.name]
    d.file.name = file_rel
    d.answer_key.name = key_rel or ""
    d.save()
    for name in old:  # a row updated in place keeps no stale copies
        _drop_file(name, {file_rel, key_rel})
    return d


def replace_doc(prob, old_title, new_doc):
    old = prob.documents.filter(title=old_title).first()
    if not old:
        return
    new_doc.sort_order = old.sort_order
    new_doc.save(update_fields=["sort_order"])
    for f in ("file", "answer_key"):  # never let the delete signal take ours
        if getattr(old, f).name in (new_doc.file.name, new_doc.answer_key.name):
            getattr(old, f).name = ""
    old.save()
    old.delete()  # post_delete removes the superseded PDF
    print(f"   replaced {old_title!r}")


def main():
    global YEAR
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf_dir")
    ap.add_argument("--year", type=int, default=2026)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--only", help="just this folder, e.g. '#1 UT warmup'")
    a = ap.parse_args()
    YEAR = a.year
    write = not a.dry_run

    for s in SPECS[YEAR]:
        if a.only and s["folder"] != a.only:
            continue
        comp, new = get_comp(s, write)
        label = s["comp"][0] if isinstance(s["comp"], tuple) else comp.name
        print(f"\n### {s['folder']} -> {'NEW ' if new else ''}{label}"
              f"{f' (#{comp.pk})' if comp else ''}{' [company]' if s.get('company') else ''}")
        private = bool(s.get("company")) or bool(comp and comp.company_only)
        base = f"{'private/' if private else ''}problems/{YEAR}_{s['anchor']}"
        if s.get("test"):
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
                if s.get("replaces"):
                    replace_doc(wt, s["replaces"], doc)
        if s.get("check"):
            chk_rel = merge(a.pdf_dir, s["folder"], s["check"],
                            f"{base}_Bench_{YEAR}_BioPak_240R_Judges_Check_Sheet.pdf", write)
            print(f"   check {s['check']}")
            if write:
                bench = get_problem(comp, "Bench", before="Written Tests")
                doc = upsert_doc(bench, CHECK_TITLE, chk_rel)
                if s.get("replaces_check"):
                    replace_doc(bench, s["replaces_check"], doc)
    print("\nDONE" if write else "\n(dry run)")


if __name__ == "__main__":
    main()
