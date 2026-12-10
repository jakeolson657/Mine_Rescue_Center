"""Build the BG4 benching-trainer part images from the NIOSH instructor's guide.

The NIOSH "BG 4 Benching Trainer Instructor's Guide" (DHHS (NIOSH) Publication
No. 2015-189c, public domain) shows every flaw its trainer can introduce, as
renders of the trainer's 3D parts: usually the good part on the left and the
flawed part on the right, sometimes one render with a magnifier callout.

This script turns those figures into matched pairs of images for the trainer:
for each view of a part, one clean image and one image per flaw that shows in
that view, all with the same framing so the frame itself gives nothing away.
Callout circles and their leader lines are removed, and where NIOSH only drew
the flawed part, the flaw is painted out (OpenCV inpainting) to make the good
one.

Needs PyMuPDF and Pillow (in the site venv) plus numpy and OpenCV, which the
site does not install. Put them in a scratch folder and point PYTHONPATH at it:

    venv/Scripts/python -m pip install --target <scratch>/pylib numpy opencv-python-headless
    PYTHONPATH=<scratch>/pylib venv/Scripts/python bench_pipeline/build_bg4_images.py

Writes WebP files to pages/static/pages/bench/bg4/. Pass --debug to also write
a contact sheet of every output to bench_pipeline/_bg4_sheet.png.
"""
import io
import sys
from pathlib import Path

import cv2
import fitz
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
GUIDE = ROOT / 'media/training/benching/bg4-benching-trainer-instructors-guide.pdf'
OUT = ROOT / 'pages/static/pages/bench/bg4'
MAX_W = 1100
WHITE = (255, 255, 255)


# ---------------------------------------------------------------- sources

def figure(n):
    """NIOSH Figure n (6-39) as an RGB numpy array. Figure n is on PDF page n+12."""
    doc = fitz.open(GUIDE)
    page = doc[n + 11]
    best = max(page.get_images(full=True), key=lambda im: im[2] * im[3])
    data = doc.extract_image(best[0])['image']
    return np.array(Image.open(io.BytesIO(data)).convert('RGB'))


# ---------------------------------------------------------------- edits

def blank(img):
    return np.zeros(img.shape[:2], np.uint8)


def inpaint(img, mask, radius=6):
    bgr = cv2.cvtColor(img, cv2.COLOR_RGB2BGR)
    out = cv2.inpaint(bgr, mask, radius, cv2.INPAINT_TELEA)
    return cv2.cvtColor(out, cv2.COLOR_BGR2RGB)


def erase_line(img, p0, p1, width=9):
    """Paint out a callout leader line from p0 to p1."""
    m = blank(img)
    cv2.line(m, tuple(p0), tuple(p1), 255, width)
    return inpaint(img, m)


def erase_rect(img, x0, y0, x1, y1, radius=6):
    m = blank(img)
    m[y0:y1, x0:x1] = 255
    return inpaint(img, m, radius)


def erase_poly(img, pts, radius=6):
    m = blank(img)
    cv2.fillPoly(m, [np.array(pts, np.int32)], 255)
    return inpaint(img, m, radius)


def white_rect(img, x0, y0, x1, y1):
    img = img.copy()
    img[y0:y1, x0:x1] = WHITE
    return img


def white_circle(img, cx, cy, r):
    img = img.copy()
    m = blank(img)
    cv2.circle(m, (cx, cy), r, 255, -1)
    img[m > 0] = WHITE
    return img


def drop_specks(img, min_area=120):
    """White out small isolated marks (leftovers of an erased leader line)."""
    dark = np.any(img < 235, axis=2).astype(np.uint8)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(dark, connectivity=8)
    img = img.copy()
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] < min_area:
            img[labels == i] = WHITE
    return img


def copy_patch(img, src_box, dx, dy):
    """Copy the box src_box to the same box shifted by (dx, dy)."""
    x0, y0, x1, y1 = src_box
    img = img.copy()
    img[y0 + dy:y1 + dy, x0 + dx:x1 + dx] = img[y0:y1, x0:x1]
    return img


def content_box(img, thresh=245, pad=0):
    """Bounding box of non-white pixels."""
    nonwhite = np.any(img < thresh, axis=2)
    ys, xs = np.nonzero(nonwhite)
    return (max(xs.min() - pad, 0), max(ys.min() - pad, 0),
            min(xs.max() + 1 + pad, img.shape[1]), min(ys.max() + 1 + pad, img.shape[0]))


def align(src, ref, ignore=()):
    """Warp src onto ref's frame with a similarity transform found by ORB
    feature matching. `ignore` lists boxes (in src) to leave out of matching."""
    orb = cv2.ORB_create(4000)
    g1 = cv2.cvtColor(src, cv2.COLOR_RGB2GRAY)
    g2 = cv2.cvtColor(ref, cv2.COLOR_RGB2GRAY)
    m1 = np.full(g1.shape, 255, np.uint8)
    for x0, y0, x1, y1 in ignore:
        m1[y0:y1, x0:x1] = 0
    k1, d1 = orb.detectAndCompute(g1, m1)
    k2, d2 = orb.detectAndCompute(g2, None)
    matches = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(d1, d2)
    matches = sorted(matches, key=lambda m: m.distance)[:600]
    a = np.float32([k1[m.queryIdx].pt for m in matches])
    b = np.float32([k2[m.trainIdx].pt for m in matches])
    M, _ = cv2.estimateAffinePartial2D(a, b, method=cv2.RANSAC, ransacReprojThreshold=3)
    return cv2.warpAffine(src, M, (ref.shape[1], ref.shape[0]),
                          flags=cv2.INTER_CUBIC, borderValue=WHITE)


def shift_to_match(src, ref, box):
    """Translate src so its content in `box` lines up with ref's (phase
    correlation; for left/right pairs of the same render)."""
    x0, y0, x1, y1 = box
    a = cv2.cvtColor(src[y0:y1, x0:x1], cv2.COLOR_RGB2GRAY).astype(np.float32)
    b = cv2.cvtColor(ref[y0:y1, x0:x1], cv2.COLOR_RGB2GRAY).astype(np.float32)
    (dx, dy), _ = cv2.phaseCorrelate(b, a)
    M = np.float32([[1, 0, -dx], [0, 1, -dy]])
    return cv2.warpAffine(src, M, (src.shape[1], src.shape[0]), borderValue=WHITE)


def halves(img, split=None):
    """Left and right halves of a side-by-side figure, as equal-size images
    with the right one shifted to line up with the left."""
    h, w = img.shape[:2]
    split = split or w // 2
    left = np.full((h, max(split, w - split), 3), 255, np.uint8)
    right = left.copy()
    left[:, :split] = img[:, :split]
    right[:, :w - split] = img[:, split:]
    return left, right


def center_pair(left, right):
    """Shift `right` so its content box centre matches `left`'s; good for pairs
    where the flawed part has a different outline (bent spring)."""
    lb, rb = content_box(left), content_box(right)
    dx = (lb[0] + lb[2]) // 2 - (rb[0] + rb[2]) // 2
    dy = lb[3] - rb[3]  # bottoms line up: parts sit on the same ground
    M = np.float32([[1, 0, dx], [0, 1, dy]])
    return cv2.warpAffine(right, M, (right.shape[1], right.shape[0]), borderValue=WHITE)


# ---------------------------------------------------------------- output

written = []


def save(name, images, pad=40):
    """Crop every image in `images` (dict suffix -> array) to one shared box
    (the union of their content) and write them as name[-suffix].webp."""
    boxes = [content_box(im) for im in images.values()]
    x0 = max(min(b[0] for b in boxes) - pad, 0)
    y0 = max(min(b[1] for b in boxes) - pad, 0)
    x1 = max(b[2] for b in boxes) + pad
    y1 = max(b[3] for b in boxes) + pad
    for suffix, im in images.items():
        h, w = im.shape[:2]
        canvas = np.full((y1 - y0, x1 - x0, 3), 255, np.uint8)
        part = im[y0:min(y1, h), x0:min(x1, w)]
        canvas[:part.shape[0], :part.shape[1]] = part
        pil = Image.fromarray(canvas)
        if pil.width > MAX_W:
            pil = pil.resize((MAX_W, round(pil.height * MAX_W / pil.width)), Image.LANCZOS)
        fname = f'{name}.webp' if suffix == 'good' else f'{name}-{suffix}.webp'
        OUT.mkdir(parents=True, exist_ok=True)
        pil.save(OUT / fname, 'WEBP', quality=86, method=6)
        written.append((fname, pil))


# ---------------------------------------------------------------- parts

def breathing_bag():
    # View A, from above and behind (Fig 6: tear on the back side).
    f6 = figure(6)
    f6 = white_rect(f6, 1030, 0, f6.shape[1], f6.shape[0])       # magnifier
    tear_a = erase_line(f6, (333, 466), (1040, 370), 11)
    good_a = erase_rect(tear_a, 290, 440, 326, 492)
    peg = erase_rect(good_a, 852, 478, 914, 510, radius=8)       # one of the four pegs
    save('bag-a', {'good': good_a, 'tear-back': tear_a, 'missing-peg': peg})

    # View B, the left side (Fig 7: tear on the left side).
    f7 = figure(7)
    f7 = white_rect(f7, 1050, 0, f7.shape[1], f7.shape[0])
    tear_b = erase_line(f7, (661, 616), (1060, 405), 11)
    good_b = erase_poly(tear_b, [(640, 580), (668, 580), (668, 660), (640, 660)])
    save('bag-b', {'good': good_b, 'tear-left': tear_b})


def air_cooler():
    # Lid from above (Fig 9: broken locking tab on the right one).
    good, bad = halves(figure(9))
    save('cooler-lid', {'good': good, 'broken-tab': center_pair(good, bad)})

    # Lid edge-on (Fig 11: cracked lid).
    f11 = white_rect(figure(11), 1000, 100, 1500, 560)
    cracked = erase_line(f11, (440, 495), (1010, 368), 9)
    good = erase_rect(cracked, 335, 494, 505, 510, radius=4)
    save('cooler-edge', {'good': good, 'cracked-lid': cracked})

    # Body at an angle (Fig 10: broken seal where the lid fits).
    f10 = white_rect(figure(10), 730, 50, 1199, 360)
    broken = erase_line(f10, (322, 268), (740, 222), 7)
    good = erase_rect(broken, 280, 248, 340, 270, radius=8)
    save('cooler-body', {'good': good, 'broken-seal': broken})

    # Exploded (Fig 12: O-ring missing on the right).
    good, bad = halves(figure(12))
    save('cooler-exploded', {'good': good, 'missing-oring': shift_to_match(bad, good, (0, 0, good.shape[1], 300))})


def co2_absorber():
    imgs = {}
    for fig, flaw in ((13, 'missing-oring'), (14, 'missing-latch'), (15, 'missing-filter')):
        good, bad = halves(figure(fig))
        if 'good' not in imgs:
            imgs['good'] = good
        imgs[flaw] = align(bad, imgs['good'])
    save('co2', imgs)


def drain_valve():
    imgs = {}
    for fig, flaw in ((16, 'bent-spring'), (17, 'broken-cap'), (18, 'missing-pin')):
        good, bad = halves(figure(fig))
        if 'good' not in imgs:
            imgs['good'] = good
        imgs[flaw] = align(bad, imgs['good'])
    save('drain', imgs)


def breathing_hoses():
    crushed = figure(21)                       # O-ring present, one hose crushed
    # Rebuild the crushed stretch from the corrugations just left of it.
    good = copy_patch(crushed, (1032, 276, 1112, 384), 100, 0)
    good = copy_patch(good, (1062, 276, 1112, 384), 140, 0)
    missing = align(figure(19), good)          # same render, no O-ring
    # Fig 20 is drawn smaller and further right: scale its hoses onto Fig 21's.
    f20 = white_circle(figure(20), 205, 285, 212)
    f20 = erase_line(f20, (300, 462), (488, 522), 9)
    s = 1.206
    M = np.float32([[s, 0, 135 - 432 * s], [0, s, 282 - 480 * s]])
    torn = cv2.warpAffine(f20, M, (good.shape[1], good.shape[0]), flags=cv2.INTER_CUBIC, borderValue=WHITE)
    save('hoses', {'good': good, 'crushed': crushed, 'missing-oring': missing, 'torn': torn})


def face_mask():
    for fig, view, flaw in ((22, 'front', 'cracked-lens'), (23, 'side', 'missing-wiper'), (24, 'top', 'broken-strap')):
        good, bad = halves(figure(fig))
        save(f'mask-{view}', {'good': good, flaw: center_pair(good, bad)})


def oxygen_cylinder():
    empty = align(figure(25), figure(26))       # needle on 0
    no_needle = figure(26)
    # Good gauge: NIOSH never drew a full cylinder, so draw a needle at about
    # 3000 psi (just short of the red mark) on the Fig 26 dial.
    full = no_needle.copy()
    hub = np.array([686.0, 437.0])              # centre dot of the dial
    toward = np.array([716.0, 320.0])           # a little before the red 3000 mark
    u = (toward - hub) / np.linalg.norm(toward - hub)
    n = np.array([-u[1], u[0]])
    tip = hub + u * 112
    tail = hub - u * 28
    poly = np.array([tail + n * 7, tip + n * 1.5, tip - n * 1.5, tail - n * 7], np.int32)
    color = (52, 52, 56)
    cv2.fillPoly(full, [poly], color, lineType=cv2.LINE_AA)
    cv2.circle(full, tuple(hub.astype(int)), 15, color, -1, lineType=cv2.LINE_AA)
    cv2.circle(full, tuple(hub.astype(int)), 4, (150, 150, 150), -1, lineType=cv2.LINE_AA)
    save('cyl-gauge', {'good': full, 'empty': empty, 'missing-needle': no_needle})

    # Body (Fig 27: dent on the back side).
    dented = figure(27)
    good = copy_patch(dented, (556, 600, 684, 700), 0, 105)  # plain cylinder from just above
    save('cyl-body', {'good': good, 'dent': dented})


def relief_valve():
    torn = figure(29)
    # Fig 29: magnifier below the tube, leader up to the tear.
    circle = _big_circle(torn)
    torn = white_circle(torn, circle[0], circle[1], circle[2] + 8)
    torn = _erase_leader(torn, circle)
    torn = white_rect(torn, 850, 292, 900, 340)  # last stub of the leader
    good = _repair_tube(torn)
    bent = align(figure(28), good)
    missing = align(figure(30), good)
    save('relief', {'good': good, 'torn-tubing': torn, 'bent-spring': bent, 'missing-oring': missing})


def _big_circle(img):
    g = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    circles = cv2.HoughCircles(cv2.medianBlur(g, 5), cv2.HOUGH_GRADIENT, 1.2, 300,
                               param1=80, param2=80, minRadius=140, maxRadius=260)
    x, y, r = max(circles[0], key=lambda c: c[2])
    return int(x), int(y), int(r)


def _erase_leader(img, circle):
    """Remove the straight leader running from a magnifier circle to the part:
    the longest straight dark line touching the circle."""
    cx, cy, r = circle
    g = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    edges = (g < 60).astype(np.uint8) * 255
    lines = cv2.HoughLinesP(edges, 1, np.pi / 360, 60, minLineLength=80, maxLineGap=4)
    best = None
    for x0, y0, x1, y1 in lines.reshape(-1, 4):
        for (ax, ay), (bx, by) in (((x0, y0), (x1, y1)), ((x1, y1), (x0, y0))):
            if abs(np.hypot(ax - cx, ay - cy) - r) < 30:
                length = np.hypot(bx - ax, by - ay)
                if best is None or length > best[0]:
                    best = (length, (ax, ay), (bx, by))
    _, a, b = best
    return erase_line(img, tuple(map(int, a)), tuple(map(int, b)), 9)


def _repair_tube(img):
    """Fill the torn end of the tubing (Fig 29, right of the dark connector)
    with the plain tubing just to its right."""
    return copy_patch(img, (906, 244, 940, 294), -50, 0)


def breathing_bag_springs():
    imgs = {}
    for fig, flaw in ((31, 'bent'), (32, 'wrong-size'), (33, 'cut-short')):
        good, bad = halves(figure(fig))
        if 'good' not in imgs:
            imgs['good'] = good
        imgs[flaw] = center_pair(imgs['good'], bad)
    save('spring', imgs)


def minimum_valve():
    good, bad = halves(figure(34))
    save('minvalve-side', {'good': good, 'bent-pin': center_pair(good, bad)})
    good, bad = halves(figure(35))
    save('minvalve-top', {'good': good, 'gummed-tube': center_pair(good, bad)})


def motion_arm():
    f37 = figure(37)
    h = f37.shape[0]
    top = np.full_like(f37, 255)
    top[:h // 2] = f37[:h // 2]
    bottom = np.full_like(f37, 255)
    bottom[:h - h // 2] = f37[h // 2:]
    good = bottom
    bent = _match_left_end(top, good)

    f38 = figure(38)
    circle = _big_circle(f38)
    f38 = white_circle(f38, circle[0], circle[1], circle[2] + 8)
    cracked = drop_specks(_erase_leader(f38, circle))
    cracked = _match_scale(cracked, good)

    f36 = figure(36)                             # black background
    fh = f36.shape[0]
    broken = f36[:fh // 2].copy()
    bg = broken.astype(int).sum(axis=2) < 45
    broken[bg] = WHITE
    broken = _match_scale(_pad_like(broken, good), good)
    save('arm', {'good': good, 'bent': bent, 'cracked': cracked, 'broken': broken})


def _pad_like(img, ref):
    out = np.full_like(ref, 255)
    h, w = min(img.shape[0], ref.shape[0]), min(img.shape[1], ref.shape[1])
    out[:h, :w] = img[:h, :w]
    return out


def _match_left_end(img, ref):
    """Translate img so its content's left/bottom-left lines up with ref's."""
    a, b = content_box(img), content_box(ref)
    M = np.float32([[1, 0, b[0] - a[0]], [0, 1, b[3] - a[3]]])
    return cv2.warpAffine(img, M, (ref.shape[1], ref.shape[0]), borderValue=WHITE)


def _match_scale(img, ref):
    """Scale and move img so its content box has ref's content width and
    left/vertical-centre position."""
    a, b = content_box(img), content_box(ref)
    s = (b[2] - b[0]) / (a[2] - a[0])
    acy, bcy = (a[1] + a[3]) / 2, (b[1] + b[3]) / 2
    M = np.float32([[s, 0, b[0] - a[0] * s], [0, s, bcy - acy * s]])
    return cv2.warpAffine(img, M, (ref.shape[1], ref.shape[0]), flags=cv2.INTER_AREA, borderValue=WHITE)


def clip():
    good, bad = halves(figure(39))
    save('clip', {'good': good, 'broken': center_pair(good, bad)})


def contact_sheet():
    cell_w, cell_h = 360, 260
    cols = 5
    rows = (len(written) + cols - 1) // cols
    sheet = Image.new('RGB', (cell_w * cols, cell_h * rows), 'white')
    d = ImageDraw.Draw(sheet)
    for k, (name, pil) in enumerate(written):
        t = pil.copy()
        t.thumbnail((cell_w - 10, cell_h - 24))
        x, y = (k % cols) * cell_w, (k // cols) * cell_h
        sheet.paste(t, (x + 5, y + 20))
        d.text((x + 5, y + 4), name, fill='red')
        d.rectangle([x, y, x + cell_w - 1, y + cell_h - 1], outline='gray')
    sheet.save(Path(__file__).with_name('_bg4_sheet.png'))


STEPS = [breathing_bag, air_cooler, co2_absorber, drain_valve, breathing_hoses,
         face_mask, oxygen_cylinder, relief_valve, breathing_bag_springs,
         minimum_valve, motion_arm, clip]

if __name__ == '__main__':
    only = [a for a in sys.argv[1:] if not a.startswith('--')]
    for step in STEPS:
        if not only or step.__name__ in only:
            step()
    if '--debug' in sys.argv:
        contact_sheet()
    print(f'{len(written)} images written to {OUT}')
