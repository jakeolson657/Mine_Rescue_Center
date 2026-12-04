"""Make a clean, dark copy of a faint setup map from a darker copy of the same drawing.

Some packets scan the setup map very pale, while the vent pages (same drawing plus
vent marks) came out dark. This lines the dark page up with the pale one, keeps the
dark ink only where the pale setup map also has ink, and drops thick vent bars.
The result goes to timber_pipeline/clean/{doc}-{page}.png; mark that page with
"clean": true in pages/timbering_repository.json and run render_maps.py.

Needs numpy and opencv-python-headless (not part of the site's requirements):

    venv/Scripts/python timber_pipeline/merge_scans.py PDF SETUP_PAGE DARK_PAGE OUT.png

Used for 2065 page 4 (setup) with page 3 (Vent 4) as the dark copy.
"""
import sys

import cv2
import fitz
import numpy as np


def page(pdf, number):
    pg = pdf[number - 1]
    zoom = 6600 / max(pg.rect.width, pg.rect.height)
    pix = pg.get_pixmap(matrix=fitz.Matrix(zoom, zoom), colorspace=fitz.csGRAY, alpha=False)
    return np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width).copy()


def stretch(x):
    lo, hi = np.percentile(x, 0.5), np.percentile(x, 60)
    return np.clip((x.astype(np.float32) - lo) / max(hi - lo, 1) * 255, 0, 255).astype(np.uint8)


def line_up(dark, pale):
    """Warp the dark page onto the pale one: one overall fit, then a small fix per tile."""
    h, w = pale.shape
    warp = np.eye(2, 3, dtype=np.float32)
    for sc in (8, 4, 2):
        shrink = lambda im: cv2.GaussianBlur(cv2.resize(255 - im, None, fx=1 / sc, fy=1 / sc, interpolation=cv2.INTER_AREA).astype(np.float32), (0, 0), 2)
        guess = warp.copy(); guess[:, 2] /= sc
        _, guess = cv2.findTransformECC(shrink(pale), shrink(dark), guess, cv2.MOTION_AFFINE,
                                        (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), None, 5)
        guess[:, 2] *= sc; warp = guess
    dark = cv2.warpAffine(dark, warp, (w, h), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderValue=255)

    T = 300
    gy, gx = h // T, w // T
    dx = np.full((gy, gx), np.nan, np.float32); dy = dx.copy()
    fa = cv2.GaussianBlur(255 - dark, (0, 0), 3).astype(np.float32)
    fb = cv2.GaussianBlur(255 - pale, (0, 0), 3).astype(np.float32)
    win = cv2.createHanningWindow((2 * T, 2 * T), cv2.CV_32F)
    for i in range(gy):
        for j in range(gx):
            y0 = max(0, min(h - 2 * T, i * T + T // 2 - T)); x0 = max(0, min(w - 2 * T, j * T + T // 2 - T))
            a = fa[y0:y0 + 2 * T, x0:x0 + 2 * T]; b = fb[y0:y0 + 2 * T, x0:x0 + 2 * T]
            if (a > 40).mean() < 0.004 or (b > 40).mean() < 0.004:
                continue
            (sx, sy), r = cv2.phaseCorrelate(b, a, win)
            if r > 0.08 and abs(sx) < 25 and abs(sy) < 25:
                dx[i, j], dy[i, j] = sx, sy

    def fill(m):
        m = m.copy(); ok = np.isfinite(m); ys, xs = np.nonzero(ok); vals = m[ok]
        for i, j in zip(*np.nonzero(~ok)):
            d = (ys - i) ** 2 + (xs - j) ** 2; k = np.argsort(d)[:4]
            m[i, j] = np.average(vals[k], weights=1 / (d[k] + .5))
        return cv2.GaussianBlur(cv2.medianBlur(m, 3), (0, 0), 1)

    DX = cv2.resize(fill(dx), (w, h), interpolation=cv2.INTER_CUBIC)
    DY = cv2.resize(fill(dy), (w, h), interpolation=cv2.INTER_CUBIC)
    X, Y = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    return cv2.remap(dark, X + DX, Y + DY, cv2.INTER_LINEAR, borderValue=255)


def merge(dark, pale):
    disk = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    ink_pale = cv2.morphologyEx((pale < 170).astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    out = np.where(cv2.dilate(ink_pale, disk(5)) > 0, dark, 255).astype(np.uint8)
    # Marks only on the setup page: keep them from the pale copy.
    only_pale = (ink_pale > 0) & (cv2.dilate((dark < 150).astype(np.uint8), disk(6)) == 0)
    out = np.where(only_pale, np.minimum(out, pale), out).astype(np.uint8)
    # Thick bars (vent controls, shading) that the setup page doesn't have.
    sq = np.ones((9, 9), np.uint8)
    thick_dark = cv2.dilate(cv2.morphologyEx((dark < 150).astype(np.uint8), cv2.MORPH_OPEN, sq), disk(4))
    thick_pale = cv2.dilate(cv2.morphologyEx((pale < 200).astype(np.uint8), cv2.MORPH_OPEN, sq), disk(6))
    pale_dark = np.clip(255 - (255 - pale.astype(np.float32)) * 2.2, 0, 255).astype(np.uint8)
    bad = (thick_dark > 0) & (thick_pale == 0)
    return np.where(bad, np.maximum(out, pale_dark), out).astype(np.uint8)


if __name__ == '__main__':
    pdf_path, setup, darker, out_path = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
    pdf = fitz.open(pdf_path)
    pale, dark = stretch(page(pdf, setup)), stretch(page(pdf, darker))
    cv2.imwrite(out_path, merge(line_up(dark, pale), pale))
