"""Remake the scanned 2026 National coal written tests (documents 2059, 2060) as
clean papers, with answer keys and quizzes.

The scans have pencil marks on them. Wording, order, choices and the printed
Statement of Fact numbers are transcribed as issued. Every completed sentence
must match its Statement of Fact in the 2026 Coal rules or nothing is written.
The Day 2 scan has only one page (questions 1-7); Day 1 runs to 10, so its
second page is probably missing. Add the rest here if it turns up.

Writes OUT/<name>.docx + .pdf for each test and key (keys use the site owner's
KMI key as the Word template), copies the PDFs to media/problems and writes
quiz_pipeline/keyed_2026_12/<pk>.json. Needs Word.

Usage: python local_2026_ingest/build_national_coal_tests.py KMI_KEY.docx OUT_DIR
"""
import json, os, re, shutil, sys, zipfile
from xml.sax.saxutils import escape
import fitz
import win32com.client

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
B = '__________'
TESTS = {  # (SOF, correct letter, stem, choices)
 2059: (1, [
  (24, 'b', f'Specific {B} is the weight of a gas compared to an equal volume of normal air under the same temperature and pressure.', 'weight', 'gravity', 'mass'),
  (20, 'a', f'In potentially explosive atmospheres, nonsparking tools, nails, and {B} should be used.', 'spads', 'hammers', 'pipe'),
  (4, 'c', f'Under no circumstances should ventilation be altered without orders to do so from the {B} {B}.', 'briefing officer', 'mine manager', 'command center'),
  (50, 'b', f'Electrical fires are “{B} {B}” fires.', 'Class B', 'Class C', 'Class A'),
  (74, 'b', f'The {B}-{B} for Carbon Monoxide is 50 ppm.', 'TWA-TLV', 'TLV-TWA', 'TLV-TAW'),
  (198, 'c', f'After a fire has been sealed, it is recommended to wait {B} hours before making the initial visit to the seals.', '24', '48', '72'),
  (187, 'a', f'{B} foam is an effective sealant when used around the perimeter of a seal.', 'Urethane', 'Polyurethane', 'Ventilation'),
  (188, 'b', f'High volatile coal burns much {B} than low or medium volatile coal.', 'hotter', 'faster', 'longer'),
  (200, 'c', f'A team is a unit made up of {B} working toward a common goal.', 'people', 'miners', 'individuals'),
  (97, 'c', f'Nitrogen has no {B}.', 'smell', 'odor', 'taste'),
 ]),
 2060: (2, [
  (2, 'b', f'Permanent seals should be well hitched in the roof, floor, and ribs to make them as {B} as possible.', 'strong', 'airtight', 'substantial'),
  (7, 'c', f'The {B} priority of rescue and recovery operations is the rescue of survivors.', 'primary', 'first', 'second'),
  (34, 'a', f'Breathing air containing 10 percent {B} {B} causes violent panting and can lead to death.', 'carbon dioxide', 'carbon monoxide', 'sulfur dioxide'),
  (28, 'c', f'Continual exposure to {B} {B} may dull the sense of smell.', 'low oxygen', 'carbon dioxide', 'hydrogen sulfide'),
  (159, 'b', f'Only detectors and {B} {B} can positively identify a gas.', 'laboratory analysis', 'chemical analysis', 'gas chromatography'),
  (182, 'c', f'When survivors are located, their location, identities, and condition should be reported immediately to the {B} {B}.', 'briefing officer', 'mine manager', 'command center'),
  (196, 'b', f'The IDLH of Nitrogen Dioxide is {B} ppm.', '10', '20', '30'),
 ]),
}
FOOTERS = {2060: 'Incomplete: this copy only has questions 1 through 7.'}
BLANKS = re.compile(rf'{B}(?:[ -]{B})?')


def verify():
    text = ' '.join(p.get_text() for p in fitz.open(
        os.path.join(ROOT, 'media/training/rules/section-1-coal-mine-rescue-rules.pdf')))
    text = re.sub(r'\s+', ' ', text)
    facts = text[text.index('STATEMENTS OF FACT MINE RESCUE'):]
    for pk, (_, qs) in TESTS.items():
        for sof, letter, stem, *opts in qs:
            sentence = f"{sof}) {BLANKS.sub(opts['abc'.index(letter)], stem)}"
            assert facts.count(sentence) == 1, (pk, sentence)


def run(text, font, size, extra=''):
    return (f'<w:r><w:rPr><w:rFonts w:ascii="{font}" w:eastAsia="{font}" w:hAnsi="{font}" w:cs="{font}"/>{extra}'
            f'<w:sz w:val="{size}"/><w:szCs w:val="{size}"/></w:rPr>'
            + ''.join('<w:tab/>' if t == '\t' else f'<w:t xml:space="preserve">{escape(t)}</w:t>'
                      for t in re.split(r'(\t)', text) if t) + '</w:r>')


def para(props, *runs):
    return f'<w:p><w:pPr>{props}</w:pPr>{"".join(runs)}</w:p>'


def key_body(day, qs):
    out = [para('', run(f'2026 National Mine Rescue Contest Coal Day {day} Written Test Key', 'Aptos', 24)),
           para('<w:spacing w:after="240"/>', run(
               'Meant to be used in conjunction with the rules document. The Statements of Fact (SOF) '
               'supporting each answer are referenced in parentheses.', 'Aptos', 16))]
    for sof, letter, _, *opts in qs:
        o = opts['abc'.index(letter)]
        out.append(para('<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'
                        '<w:spacing w:after="240"/>',
                        run(f'{letter.upper()}, {o[0].upper()}{o[1:]} (SOF #{sof})', 'Aptos', 22)))
    return ''.join(out)


def test_body(day, qs):
    F = 'Times New Roman'
    head = [('2026 National Mine Rescue Contest', ''), ('Coal Mine Rescue Written Examination', '<w:u w:val="single"/>'),
            (f'DAY {day}', '<w:u w:val="single"/>')]
    out = [para(f'<w:spacing w:before="0" w:after="{360 if i == 2 else 0}" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/>',
                run(t, F, 26, '<w:b/>').replace('<w:szCs w:val="26"/>', '<w:szCs w:val="26"/>' + u))
           for i, (t, u) in enumerate(head)]
    line = 'w:line="240" w:lineRule="auto"'
    for n, (sof, _, stem, *opts) in enumerate(qs, 1):
        out.append(para(f'<w:keepNext/><w:keepLines/><w:tabs><w:tab w:val="left" w:pos="540"/></w:tabs>'
                        f'<w:spacing w:before="0" w:after="0" {line}/><w:ind w:left="540" w:hanging="540"/>',
                        run(f'{n}.\t{stem}  ', F, 24), run(f'(#{sof})', F, 24, '<w:i/>')))
        for i, o in enumerate(opts):
            last = i == len(opts) - 1
            out.append(para(('' if last else '<w:keepNext/>') + '<w:tabs><w:tab w:val="left" w:pos="1440"/></w:tabs>'
                            f'<w:spacing w:before="0" w:after="{280 if last else 0}" {line}/><w:ind w:left="1440" w:hanging="540"/>',
                            run(f'{"abc"[i]}.\t{o}', F, 24)))
    return ''.join(out)


def footer_xml(text, font):
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            + para('<w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/>', run(text, font, 20)) + '</w:ftr>')


def write_docx(template, path, title, body, footer=None):
    with zipfile.ZipFile(template) as src, zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as dst:
        for name in src.namelist():
            data = src.read(name)
            if name == 'word/document.xml':
                x = data.decode('utf-8')
                start = x.index('<w:body>') + len('<w:body>')
                sect = x[x.rindex('<w:sectPr'):]
                if footer:
                    sect = sect.replace('>', '><w:footerReference w:type="default" r:id="rIdFooter"/>', 1)
                data = (x[:start] + body + sect).encode('utf-8')
            elif footer and name == 'word/_rels/document.xml.rels':
                data = data.replace(b'</Relationships>', b'<Relationship Id="rIdFooter" Type="http://schemas.openxmlformats.org/'
                                    b'officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>')
            elif footer and name == '[Content_Types].xml':
                data = data.replace(b'</Types>', b'<Override PartName="/word/footer1.xml" ContentType="application/vnd.'
                                    b'openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>')
            elif name == 'docProps/core.xml':
                data = data.replace(b'<dc:title></dc:title>', f'<dc:title>{title}</dc:title>'.encode())
            dst.writestr(name, data)
        if footer:
            dst.writestr('word/footer1.xml', footer)


def main(template, out):
    verify()
    os.makedirs(out, exist_ok=True)
    word = win32com.client.DispatchEx('Word.Application')  # its own instance, not one the user has open
    try:
        for pk, (day, qs) in TESTS.items():
            name = f'2026 National Mine Rescue Contest Coal Day {day} Written Test'
            for title, body, font in ((name, test_body(day, qs), 'Times New Roman'),
                                      (f'{name} Key', key_body(day, qs), 'Aptos')):
                path = os.path.abspath(os.path.join(out, title))
                write_docx(template, path + '.docx', title, body,
                           footer_xml(FOOTERS[pk], font) if pk in FOOTERS else None)
                doc = word.Documents.Open(path + '.docx', ReadOnly=True, AddToRecentFiles=False)
                doc.ExportAsFixedFormat(path + '.pdf', 17)
                doc.Close(False)
                shutil.copyfile(path + '.pdf', os.path.join(ROOT, 'media/problems', title.replace(' ', '_') + '.pdf'))
            quiz = [{'text': BLANKS.sub('______', stem),
                     'choices': [{'text': o, 'is_correct': l == letter} for l, o in zip('abc', opts, strict=True)]}
                    for _, letter, stem, *opts in qs]
            with open(os.path.join(ROOT, f'quiz_pipeline/keyed_2026_12/{pk}.json'), 'w', encoding='utf-8') as f:
                json.dump({'source_pk': pk, 'title': f'Coal Day {day} Written Test', 'questions': quiz},
                          f, indent=1, ensure_ascii=False)
            print(pk, name, len(qs), 'questions verified')
    finally:
        word.Quit(False)


if __name__ == '__main__':
    main(*sys.argv[1:3])
