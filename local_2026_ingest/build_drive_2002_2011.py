"""Cut the 2002-2011 Drive scans down to clean, single-contest PDFs.

Pages are only selected, reordered and rotated, never altered. Left out:
blank pages, repeated copies of a page, judges' copies carrying a team's
scoring, and result sheets. Page numbers are 1-based; ("n", 90) also turns the
page clockwise by that much.

Run:  build_drive_2002_2011.py SRC_DIR OUT_DIR
"""
import os
import sys

import fitz


def r(a, b):
    return list(range(a, b + 1))


# output stem: (title, [(source file, pages), ...])
PACKETS = {
    "2002_Price_Field": ("2002 Price, Utah Mine Rescue Contest - Field", [
        # 9 = scored judges map (12 is clean); 11, 13, 14 repeat 10
        ("minerescue2002.pdf", r(1, 8) + [12, 10, 15])]),
    "2005_Price_Field": ("2005 Price, Utah Mine Rescue Contest - Field", [
        ("UTminerescue2005.pdf", r(1, 8))]),
    "2007_Price_Field": ("2007 Price, Utah Mine Rescue Contest - Field", [
        # 4, 9, 10, 12-14, 16-18 carry a team's scoring; 15, 19 repeat 11
        ("mine rescue 07.pdf", [1, 2, 3, 5, 6, 7, 8, 11])]),
    "2008_Price_Field": ("2008 Price, Utah Mine Rescue Contest - Field", [
        # 10, 12 repeat 9; 11 blank
        ("minerescue080001.pdf", r(1, 9) + [13])]),
    "2008_Four_Corners_Field": ("2008 Four Corners Mine Rescue Contest - Field", [
        ("minerescue08.pdf", [2, 5, 6, 3, 4, 7, 8, 9, 10, 11, 1])]),
    "2008_Dugout_Canyon_Field": ("2008 Dugout Canyon Mine Rescue Contest - Field", [
        ("COminerescue2008.pdf", r(1, 9))]),
    "2009_Price_Field": ("2009 Price, Utah Mine Rescue Contest - Field", [
        # 1-3, 21 are scored judges' maps; 8 has pencil marks, clean copy used
        ("UTminerescue2009.pdf", r(4, 7)),
        ("UTminerescue20090003.pdf", [1]),
        ("UTminerescue2009.pdf", r(9, 20))]),
    "2009_Craig_Field": ("2009 Craig, Colorado Mine Rescue Contest - Field", [
        ("minerescue09.pdf", r(1, 17))]),
    "2009_National_Day_1": ("2009 National Mine Rescue Contest - Day 1 Field", [
        # 11-14 repeat 10; 15 blank; 17 repeats 16
        ("2009ContestProblem1.pdf", r(1, 10) + [16] + r(18, 21))]),
    "2009_National_Day_2": ("2009 National Mine Rescue Contest - Day 2 Field", [
        # 14-18 blank; 19-23 repeat 1
        ("2009ContestProblem2.pdf", r(1, 13) + r(24, 28))]),
    "2010_Southwestern_Regional_Field": ("2010 Southwestern Regional Mine Rescue Contest - Field", [
        ("2010 MR Contest Problem NM.pdf", r(1, 18))]),
    "2010_Nevada_Field": ("2010 Nevada Mine Rescue Contest - Field", [
        ("2010 NV Judges Packes .pdf", r(1, 7) + r(9, 31))]),  # 8 blank
    "2010_SW_Wyoming_Field": ("2010 Southwestern Wyoming Mine Rescue Contest - Field", [
        # 1-4 are result sheets. The statement is cut off in each scan; the
        # second scan holds the rest of it.
        ("2010 MR Fiels Problem WY000.pdf", [(5, 90)]),
        ("2010 MR Fiels Problem WY.pdf", [(5, 270)]),
        ("2010 MR Fiels Problem WY000.pdf", [(6, 90), (7, 90), (8, 90), (9, 90), (10, 270)])]),
    "2010_Four_Corners_Field": ("2010 Four Corners Mine Rescue Contest - Field", [
        ("minerescue20100002.pdf", r(1, 15))]),
    "2010_Four_Corners_First_Aid_1": ("2010 Four Corners Mine Rescue Contest - First Aid Problem 1", [
        ("2010 MR contes farmington.pdf", r(1, 17))]),  # the other scan is a scored copy
    "2010_Four_Corners_First_Aid_2": ("2010 Four Corners Mine Rescue Contest - First Aid Problem 2", [
        ("2010ContestProblem2.pdf", r(1, 13))]),
    "2010_Price_Field": ("2010 Price, Utah Mine Rescue Contest - Field", [
        ("UTminerescue2010.pdf", r(1, 17))]),
    "2010_Price_First_Aid_1": ("2010 Price, Utah Mine Rescue Contest - First Aid Problem 1", [
        ("2010 Price MR Contest P1.pdf", r(1, 18))]),
    "2010_Price_First_Aid_2": ("2010 Price, Utah Mine Rescue Contest - First Aid Problem 2", [
        ("2010 Price MR Contest P2.pdf", r(1, 9))]),
    "2010_Delta_Day_1": ("2010 Delta, Colorado Mine Rescue Contest - Day 1 Field (Problem A)", [
        ("COminerescue20100001.pdf", r(1, 18))]),
    "2010_Delta_Day_2": ("2010 Delta, Colorado Mine Rescue Contest - Day 2 Field (Problem B)", [
        ("minerescue2010.pdf", r(1, 12))]),
    "2011_Four_Corners_Field_1": ("2011 Four Corners Mine Rescue Contest - Field Problem 1", [
        ("Farmington2011 P.1.pdf", r(1, 7))]),
    "2011_Four_Corners_Field_2": ("2011 Four Corners Mine Rescue Contest - Field Problem 2", [
        ("Farmington2011 P.2.pdf", r(1, 5))]),
    "2011_Four_Corners_First_Aid_2": ("2011 Four Corners Mine Rescue Contest - First Aid Problem 2", [
        ("2011 Mine Rescue.pdf", r(1, 13))]),
    "2011_Price_Field": ("2011 Price, Utah Mine Rescue Contest - Field", [
        ("minerescueprice.pdf", r(1, 13))]),
    "2011_Price_Preshift": ("2011 Price, Utah Mine Rescue Contest - Preshift", [
        ("scan.pdf", r(1, 10))]),  # 11-16 repeat 5-7
    "2011_National_Day_1": ("2011 National Mine Rescue Contest - Day 1 Field", [
        ("minerescue2011.pdf", r(1, 19))]),
    "2011_National_Day_2": ("2011 National Mine Rescue Contest - Day 2 Field", [
        # 7 blank; 9-15 repeat 8; 21 repeats 20; 23 repeats 22
        ("2011 mine rescue0001.pdf",
         [1, 24] + r(2, 6) + [8] + r(16, 19) + [(20, 90), (22, 90)])]),
}


def build(src_dir, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    for stem, (title, parts) in PACKETS.items():
        out = fitz.open()
        for fname, pages in parts:
            with fitz.open(os.path.join(src_dir, fname)) as src:
                for item in pages:
                    n, turn = item if isinstance(item, tuple) else (item, 0)
                    out.insert_pdf(src, from_page=n - 1, to_page=n - 1)
                    if turn:
                        page = out[-1]
                        page.set_rotation((page.rotation + turn) % 360)
        out.set_metadata({"title": title})
        path = os.path.join(out_dir, stem + ".pdf")
        out.save(path, garbage=4, deflate=True)
        print(f"{stem}: {len(out)} pages, {os.path.getsize(path) / 1e6:.1f} MB")


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
