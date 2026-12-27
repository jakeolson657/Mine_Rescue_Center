"""Remake the scanned 2026 KMI ProAir written test (ProblemDocument 1901) as a clean PDF.

Wording, order and choices are transcribed as issued, except that "Sacrifical" in
14B is corrected to "Sacrificial". The diagrams also change: the scan washed them out, so they come from the
same pages of the 2026 BG ProAir bench rules, with the faint lines darkened.

Usage: python build_kmi_proair_test.py OUT.pdf
       python build_kmi_proair_test.py --quiz KEY.pdf
         (writes quiz_pipeline/keyed_2026_12/1901.json and the quiz diagrams;
         each keyed letter must agree with the answer text beside it)
"""
import base64, io, json, os, re, subprocess, sys, tempfile
import fitz
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RULES = os.path.join(ROOT, 'media/training/rules/section-6-bg-proair-oxygen-dosage-bench-rules.pdf')
EDGE = r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
B = '<span class=b></span>'
S = '<span class="b s"></span>'

QS = [
 (f'The maximum temperature of the air used to dry parts should not go above {B}.', '40 degree C (104-degree F)', '50 degree C (122-degree F)', '60 degree C (140-degree F)'),
 (f'U.S. Department of Transportation requires hydro tests on composite cylinders every {B}.', '3 years', '5 years', '10 years'),
 (f'The O-ring under the speech diaphragm should be lubricated with {B}.', 'Krytox GPL 205', 'Dow Corning 111', 'Silicone spray lubricant'),
 (f'The BG-ProAir is approved for use at temperatures above {B}.', '-6 degree C (21-degree F)', '0 degree C (32-degree F)', '10 degree C (50-degree F)'),
 (f'A defective pressure reducer should be replaced {B}.', 'annually', 'as needed', 'every 5 years'),
 (f'Only oxygen (medical grade or better) with greater than {B} purity is to be used to fill the BG-ProAir oxygen cylinders.', '95%', '98%', '99.5%'),
 (f'Ice packs in the cooling system should only be used at ambient temperatures above {B}.', '-6 degree C (21-degree F)', '0 degree C (32-degree F)', '5 degree C (41-degree F)'),
 (f'Pressurized oxygen in contact with oil, grease, or other contamination can result in {B}.', 'corrosion', 'leakage', 'fire or explosion'),
 (f'It is safe to use the BG-ProAir for up to 4 hours with a yellow battery indicator with {B}.', '1 bar', '2 bars', 'no bars'),
 (f'The battery must be replaced if a {B} battery warning is indicated.', 'yellow', 'orange', 'red'),
]
# rules page, image width (in), table rows, choices
PARTS = [
 (37, 4.6, [('1', f'ECU {S} Aftersales (11)'), ('2', f'{S} UI Module Rubber Cover (12)'), ('3', f'Sacrificial Screen {S} (13)'),
       ('4', 'Tally Key'), ('4a', 'Split Ring'), ('5', f'{S} Screen LED (14)')],
  [(11, 'Adapter', 'Connect', 'Cradle'), (12, 'Adapter', 'Connect', 'Cradle'), (13, 'Display', 'Lens', 'Cover'), (14, 'Extra', 'Sacrificial', 'Spare')]),
 (24, 4.3, [('1', 'Snap-Fit'), ('2', f'Ice {S} Lid (15)'), ('3', f'Ice {S} Cartridge (16)')],
  [(15, 'Cooling', 'Cooler', 'Coolant'), (16, 'Cooling', 'Cooler', 'Coolant')]),
 (30, 6.3, [('1', f'Chest {S} (17)'), ('2', f'{S} With Loop Head (18)'), ('3', 'Harness Anchor'), ('4', f'Hose Loop ({S}) (19)'),
       ('5', f'Hose Loop ({S}) (20)'), ('1-5', 'Shoulder Harness, Comfort')],
  [(17, 'Band', 'Strap', 'Harness'), (18, 'Webbing', 'Mesh', 'Strap'), (19, '210 mm', '110 mm', '100 mm'), (20, '110 mm', '100 mm', '210 mm')]),
]

def diagram_image(doc, page):
    xref = doc[page - 1].get_images(full=True)[0][0]
    pix = fitz.Pixmap(fitz.csRGB, fitz.Pixmap(doc, xref))
    if pix.alpha:
        pix = fitz.Pixmap(pix, 0)
    im = Image.frombytes('RGB', (pix.width, pix.height), pix.samples).convert('L')
    im = im.resize((im.width * 4, im.height * 4), Image.LANCZOS)
    # near-white stays white; faint gray lines are pulled toward black
    im = im.point([255 if v >= 248 else round(255 * (v / 248) ** 2.6) for v in range(256)])
    return im

def diagram(doc, page):
    im = diagram_image(doc, page)
    buf = io.BytesIO(); im.save(buf, 'PNG', optimize=True)
    return 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode()

def choices(c):
    return ''.join(f'<div>{l}. {t}</div>' for l, t in zip('ABC', c))

def main(out):
    rules = fitz.open(RULES)
    pages = []
    for start in (0, 5):
        pages.append(''.join(f'<div class=q><div class=n>{i+1}.</div><div>{QS[i][0]}{choices(QS[i][1:])}</div></div>'
                             for i in range(start, start + 5)))
    for page, width, rows, qs in PARTS:
        body = ''.join(f'<tr><td>{a}</td><td>{b}</td></tr>' for a, b in rows)
        cs = ''.join(f'<div class=q><div class=n>{n}.</div><div>{choices(c)}</div></div>' for n, *c in qs)
        pages.append(f'<img style="width:{width}in" src="{diagram(rules, page)}">'
                     f'<table><tr><th>Cons. No.</th><th>Designation</th></tr>{body}</table><div class=row>{cs}</div>')
    html = '''<!DOCTYPE html><meta charset=utf-8><title>2026 KMI ProAir Written Test</title><style>
@page{size:letter;margin:0} body{margin:0;font:13.5pt/1.4 "Times New Roman",serif;color:#000}
section{box-sizing:border-box;width:8.5in;height:10.98in;padding:.6in .95in;position:relative;break-after:page}
section:last-child{break-after:auto} h1{font-size:19pt;text-align:center;margin:0 0 .3in}
.q{display:flex;margin-bottom:.27in}.n{flex:0 0 .36in}
.b{display:inline-block;width:1.2in;border-bottom:1px solid #000}.s{width:.6in}
img{display:block;margin:0 auto .3in} table{border-collapse:collapse;margin:0 auto .3in;width:5in;border:1.3px solid #000}
th{font-weight:normal;text-align:left;border-bottom:1.3px solid #000} td,th{padding:.04in .15in} td:first-child,th:first-child{width:1in}
.row{display:flex;justify-content:space-around;font-weight:bold}
</style>''' + ''.join(f'<section><h1>ProAir Test</h1>{p}</section>' for p in pages)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
        src = os.path.join(t, 'test.html')
        open(src, 'w', encoding='utf-8').write(html)
        subprocess.run([EDGE, '--headless', '--disable-gpu', f'--user-data-dir={t}/p', '--no-pdf-header-footer',
                        f'--print-to-pdf={os.path.abspath(out)}', 'file:///' + src.replace('\\', '/')], check=True, timeout=60)
    assert len(fitz.open(out)) == 5

def quiz(key_pdf):
    text = ' '.join(p.get_text() for p in fitz.open(key_pdf))
    key = {int(n): (l, re.sub(r'\s+', ' ', a).strip()) for n, l, a in
           re.findall(r'(\d+)\.\s+([ABC]),\s+(.+?)\s+\((?:SOF #\d+|Connect ECU|Ice Cooler, Complete|Shoulder Harness)\)', text, re.S)}
    assert sorted(key) == list(range(1, 21)), key
    rules, out = fitz.open(RULES), []
    def add(n, stem, opts, image=None):
        letter, answer = key[n]
        assert opts['ABC'.index(letter)] == answer, (n, opts, key[n])
        q = {'text': re.sub(r'<span[^>]*></span>', '______', stem),
             'choices': [{'text': o, 'is_correct': l == letter} for l, o in zip('ABC', opts)]}
        if image:
            q['image_rel'] = image
        out.append(q)
    for n, (stem, *opts) in enumerate(QS, 1):
        add(n, stem, opts)
    for (page, _, rows, qs), name in zip(PARTS, ('connect_ecu', 'ice_cooler', 'shoulder_harness')):
        rel = f'quiz_images/2026_kmi_proair_{name}.png'
        im = diagram_image(rules, page)
        box = im.point([255 if v < 240 else 0 for v in range(256)]).getbbox()
        im.crop(box).resize(((box[2] - box[0]) // 2, (box[3] - box[1]) // 2), Image.LANCZOS).save(
            os.path.join(ROOT, 'media', rel), optimize=True)
        for n, *opts in qs:
            part, stem = next((a, b) for a, b in rows if f'({n})' in b)
            add(n, f'Part {part}: ' + stem.replace(f' ({n})', ''), opts, rel)
    path = os.path.join(ROOT, 'quiz_pipeline/keyed_2026_12/1901.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump({'source_pk': 1901, 'title': 'ProAir Written Test', 'questions': out}, f, indent=1, ensure_ascii=False)

if sys.argv[1] == '--quiz':
    quiz(sys.argv[2])
else:
    main(sys.argv[1])
