"""Takes a snapshot of HadeethEnc.com (Encyclopedia of Translated Prophetic Hadiths) for the build.

Run by hand, never by the build:

    python3 -I scripts/hadith-snapshot.py --files DIR [--api DIR]

--files  a folder holding HadeethEnc's own Excel files, as downloaded from
         https://hadeethenc.com/en/home#downloads: HadeethEnc.com_ar-vX.xlsx and _en-vX.xlsx.
--api    a folder keeping the answers of HadeethEnc's public API (no key) for what the Excel files
         leave out: the topics and, per Hadith, its topics, its opening (chain) and its references.
         What is already there isn't asked for again. Default: DIR/api.

Writes content/hadith/: ar.json, en.json, topics.json, source.json. Every text is copied exactly as
the source has it (its terms, and ours: architecture §3). Only the container changes: Excel cells
and API fields become JSON strings, one Hadith to a line, so that a new version can be read as a
diff. The version block of each file ("PLEASE DON'T REMOVE THIS IMPORTANT INFORMATION!") is kept.
Standard library only.
"""

import argparse
import hashlib
import json
import re
import sys
import time
import urllib.request
import zipfile
from pathlib import Path
from xml.etree import ElementTree

API = 'https://hadeethenc.com/api/v1'
OUT = Path(__file__).resolve().parent.parent / 'content' / 'hadith'
BATCH = 40
PAUSE = 1.0  # seconds between requests: one at a time, and seldom
MAIN = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'

# The columns kept, and the heading each has in the Excel file.
AR = ['id', 'title', 'hadith_text', 'explanation', 'word_meanings', 'benefits', 'grade', 'takhrij']
EN = ['id', 'title', 'hadith_text', 'explanation', 'benefits', 'grade', 'takhrij']


def text_of(node):
    """A cell's or a shared string's text: every run, joined; phonetic hints aside."""
    return ''.join(t.text or '' for t in node.iter(MAIN + 't'))


def unescape(value):
    """Excel writes control characters as _xHHHH_ (a carriage return is _x000D_)."""
    return re.sub(r'_x([0-9A-Fa-f]{4})_', lambda m: chr(int(m[1], 16)), value)


def read_xlsx(path):
    with zipfile.ZipFile(path) as book:
        names = book.namelist()
        shared = []
        if 'xl/sharedStrings.xml' in names:
            root = ElementTree.fromstring(book.read('xl/sharedStrings.xml'))
            shared = [text_of(si) for si in root.findall(MAIN + 'si')]
        sheet = sorted(n for n in names if re.fullmatch(r'xl/worksheets/sheet\d+\.xml', n))[0]
        rows = []
        for row in ElementTree.fromstring(book.read(sheet)).iter(MAIN + 'row'):
            cells = {}
            for cell in row.findall(MAIN + 'c'):
                column = 0
                for letter in re.match('[A-Z]+', cell.get('r'))[0]:
                    column = column * 26 + ord(letter) - 64
                kind = cell.get('t')
                if kind == 'inlineStr':
                    value = text_of(cell)
                else:
                    found = cell.find(MAIN + 'v')
                    value = (found.text or '') if found is not None else ''
                    if kind == 's':
                        value = shared[int(value)]
                cells[column - 1] = unescape(value)
            rows.append([cells.get(i, '') for i in range(max(cells, default=-1) + 1)])
        return rows


def read_language(folder, code):
    paths = sorted(folder.glob(f'HadeethEnc.com_{code}-v*.xlsx'))
    if len(paths) != 1:
        sys.exit(f'{folder}: expected one HadeethEnc.com_{code}-v*.xlsx, found {len(paths)}')
    path = paths[0]
    rows = read_xlsx(path)
    head = next(i for i, row in enumerate(rows) if row and row[0] == 'id')
    info = '\n'.join(cell for row in rows[:head] for cell in row if cell)
    version = re.search(r'Last update: ([^(\n]+?) \(v([\d.]+)\)', info)
    if not version or "PLEASE DON'T REMOVE" not in info:
        sys.exit(f'{path.name}: no version block at its top')
    named = path.name.removesuffix('.xlsx').rsplit('-v', 1)[1]
    if version[2] != named:
        sys.exit(f'{path.name}: its version block says v{version[2]}')
    columns = rows[head]
    keep = AR if code == 'ar' else EN
    missing = [name for name in keep if name not in columns]
    if missing:
        sys.exit(f'{path.name}: no column {missing}')
    table = []
    for row in rows[head + 1 :]:
        cells = dict(zip(columns, row + [''] * (len(columns) - len(row))))
        if any(cells.values()):
            table.append(cells)
    return {
        'file': path.name,
        'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
        'info': info,
        'version': version[2],
        'updated': version[1],
    }, table


def ask(url, path):
    if not path.exists():
        request = urllib.request.Request(url, headers={'User-Agent': 'content-snapshot/1.0'})
        with urllib.request.urlopen(request, timeout=60) as answer:
            body = answer.read()
        json.loads(body)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body)
        time.sleep(PAUSE)
    return json.loads(path.read_bytes())


def write(name, head, rows):
    """One row to a line, so that a new version of the source reads as a diff."""
    top = json.dumps(head, ensure_ascii=False, indent=2)[:-2]
    lines = ',\n'.join(json.dumps(row, ensure_ascii=False, separators=(',', ':')) for row in rows)
    body = f'{top},\n  "rows": [\n{lines}\n]}}\n'.encode()
    json.loads(body)
    (OUT / name).write_bytes(body)
    return hashlib.sha256(body).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--files', type=Path, required=True)
    parser.add_argument('--api', type=Path)
    args = parser.parse_args()
    api = args.api or args.files / 'api'
    OUT.mkdir(parents=True, exist_ok=True)

    arabic, ar = read_language(args.files, 'ar')
    english, en = read_language(args.files, 'en')
    ids = [row['id'] for row in ar]
    if len(set(ids)) != len(ids) or not all(re.fullmatch(r'\d+', i) for i in ids):
        sys.exit('ar: ids repeat, or are not numbers')
    unknown = [row['id'] for row in en if row['id'] not in set(ids)]
    if unknown:
        sys.exit(f'en: not in the Arabic file: {unknown[:5]}')

    details = {}
    for at in range(0, len(ids), BATCH):
        some = ids[at : at + BATCH]
        url = f'{API}/hadeeths/multiple/?language=ar&ids={",".join(some)}'
        for one in ask(url, api / 'ar' / f'{some[0]}-{some[-1]}.json'):
            details[one['id']] = one
    lost = [i for i in ids if i not in details]
    if lost:
        print(f'{len(lost)} Hadiths the API does not know (no references or topics): {lost[:8]}')

    topics = {}
    for code in ('ar', 'en'):
        for one in ask(f'{API}/categories/list/?language={code}', api / f'categories-{code}.json'):
            topic = topics.setdefault(one['id'], {'parent': one['parent_id'], 'ar': '', 'en': ''})
            topic[code] = one['title']

    note = 'Generated by scripts/hadith-snapshot.py from HadeethEnc.com. Do not edit by hand.'
    rows_ar = []
    for row in ar:
        more = details.get(row['id'], {})
        rows_ar.append(
            [row[name] for name in AR]
            + [more.get('hadeeth_intro') or '', more.get('reference') or '', more.get('categories') or []]
        )
    fields_ar = AR + ['intro', 'references', 'topics']
    sums = {
        'ar.json': write('ar.json', {'$comment': note, 'info': arabic['info'], 'fields': fields_ar}, rows_ar),
        'en.json': write(
            'en.json',
            {'$comment': note, 'info': english['info'], 'fields': EN},
            [[row[name] for name in EN] for row in en],
        ),
        'topics.json': write(
            'topics.json',
            {'$comment': note, 'fields': ['id', 'parent', 'ar', 'en']},
            [[i, t['parent'], t['ar'], t['en']] for i, t in sorted(topics.items(), key=lambda x: int(x[0]))],
        ),
    }
    source = {
        '$comment': note,
        'name': 'HadeethEnc.com',
        'url': 'https://hadeethenc.com',
        'terms': 'https://hadeethenc.com/en/home#downloads',
        'api': API,
        'languages': {
            'ar': {**arabic, 'count': len(ar)},
            'en': {**english, 'count': len(en)},
        },
        'sha256': sums,
    }
    (OUT / 'source.json').write_text(json.dumps(source, ensure_ascii=False, indent=2) + '\n', 'utf-8')
    print(f"Arabic v{arabic['version']}: {len(ar)}; English v{english['version']}: {len(en)}; topics: {len(topics)}")


main()
