#!/usr/bin/env python3
"""Builds bible/quotes-en.bin: the index the app uses to recognise a verse quoted without its reference.

    python3 tools/build_quote_index.py /path/to/ebible        (a checkout of github.com/BibleNLP/ebible
                                                              with metadata/ and the corpus files below)

Only public-domain English translations are read: KJV and ASV (KJV-style wording),
World English Bible, Berean Standard Bible and Open English Bible US (modern wording, close to NIV/ESV).
The index holds no Bible text, only hashes of three-word phrases and the verses they occur in.

Each verse is cut into its content words (little words dropped, KJV forms like "believeth" folded into
"believe", see quote_norm.py), and every run of three content words is hashed, also with one word
skipped (a b _ d, a _ c d), so a quote still matches when a word is misheard, left out or said
differently. A phrase found in more than DFMAX verses ("the lord your god") is too common to point at
one verse and is left out.

File layout (all little-endian), made to be searched as it is, without unpacking:
  'SVQ2'  u32 nRows  u32 nVerses  u32 bucketBits (16)
  u16 x 2^16        how many rows each bucket has; a phrase's hash h = fnv1a(phrase), bucket = h >> 16
  u16 x nRows       h & 0xffff, sorted within the bucket (one row per phrase and verse)
  u16 x nRows       the verse id of that row
  u8  x nVerses     how many indexed phrases the verse has (the fewest any one translation gives it)
Verse id = position of the verse counting through the books in order, using the verse counts
(BOOKS[].vc, from the KJV) in index.html.
"""
import os, re, struct, sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from quote_norm import words, grams  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TRANSLATIONS = ['eng-eng_kjv', 'eng-eng_asv', 'eng-eng_web', 'eng-engbsb', 'eng-engoebus']
DFMAX = 8
PATS = ((0, 1, 2), (0, 1, 3), (0, 2, 3))  # three words in a row, or with one word skipped (a word misheard or left out)
BUCKET_BITS = 16  # the 32-bit phrase hash: the top 16 bits pick a bucket, the low 16 are stored


def books():
    html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    codes = re.findall(r'\["[^"]+",\d+,"([0-9A-Z]{3})"', html.split('const BOOKS=')[1].split('\n')[0])
    vc = re.search(r"'([0-9,;]+)'\.split\(';'\)\.forEach\(\(s,i\)=>BOOKS\[i\]\.vc", html).group(1)
    vc = [list(map(int, s.split(','))) for s in vc.split(';')]
    assert len(codes) == 66 == len(vc)
    ids, n = {}, 0
    for code, chs in zip(codes, vc):
        for c, nv in enumerate(chs, 1):
            for v in range(1, nv + 1):
                ids[(code, c, v)] = n
                n += 1
    return ids, n


def org2eng(ebible):
    """metadata/eng.vrs lists where English verse numbers differ from the original-language ones
    ("PSA 51:1-19 = PSA 51:3-21"); returns {(book, ch, v) original: (book, ch, v) English}"""
    out = {}
    def rng(s):
        m = re.match(r'(\w+) (\d+):(\d+)(?:-(\d+))?$', s.strip())
        b, c, a = m.group(1), int(m.group(2)), int(m.group(3))
        return [(b, c, v) for v in range(a, int(m.group(4) or a) + 1)]
    for line in open(os.path.join(ebible, 'metadata', 'eng.vrs')):
        if '=' not in line or line.startswith('#') or not re.match(r'^\w+ \d+:\d+(-\d+)? = \w+ \d+:\d+(-\d+)?\s*$', line):
            continue
        e, o = line.split('=')
        e, o = rng(e), rng(o)
        if len(e) == len(o):
            out.update(zip(o, e))
        elif len(e) == 1:  # an English title verse 0 = original verses 1-2: no English verse
            for x in o:
                out[x] = None
    return out


def verses(ebible):
    """yields (translation, verse id, text)"""
    ids, _ = books()
    vref = open(os.path.join(ebible, 'metadata', 'vref.txt')).read().split('\n')
    o2e = org2eng(ebible)
    for tr in TRANSLATIONS:
        lines = open(os.path.join(ebible, 'corpus', tr + '.txt'), encoding='utf-8').read().split('\n')
        # some files in the corpus are numbered the original-language way (Psalm titles counted as verses), some the English way
        org = 'clean heart' in lines[vref.index('PSA 51:12')]
        for ref, text in zip(vref, lines):
            m = re.match(r'(\w+) (\d+):(\d+)$', ref)
            if not m or not text.strip() or text.strip() == '<range>':
                continue
            k = (m.group(1), int(m.group(2)), int(m.group(3)))
            if org and k in o2e:
                k = o2e[k]
                if k is None:
                    continue
            vid = ids.get(k)
            if vid is not None:
                yield tr, vid, text


def build(ebible):
    _, nv = books()
    post = defaultdict(set)
    per = defaultdict(set)  # (translation, verse) -> its phrases
    for tr, vid, text in verses(ebible):
        for g in grams(words(text), PATS):
            post[g].add(vid)
            per[(tr, vid)].add(g)
    keep = {g: sorted(v) for g, v in post.items() if len(v) <= DFMAX}
    count = [0] * nv
    for (tr, vid), gs in per.items():
        k = sum(1 for g in gs if g in keep)
        if k and (not count[vid] or k < count[vid]):
            count[vid] = k
    return keep, count, nv


def write(keep, count, nv, path):
    assert nv < 0x8000
    rows = sorted((h >> 16, h & 0xffff, v) for h, vs in keep.items() for v in vs)
    size = [0] * (1 << BUCKET_BITS)
    for b, _, _ in rows:
        size[b] += 1
    assert max(size) < 0x10000
    with open(path, 'wb') as f:
        f.write(b'SVQ2' + struct.pack('<III', len(rows), nv, BUCKET_BITS))
        f.write(struct.pack('<%dH' % len(size), *size))
        f.write(struct.pack('<%dH' % len(rows), *[r[1] for r in rows]))
        f.write(struct.pack('<%dH' % len(rows), *[r[2] for r in rows]))
        f.write(bytes(min(255, c) for c in count))
    return len(keep), len(rows)


if __name__ == '__main__':
    out = os.path.join(ROOT, 'bible', 'quotes-en.bin')
    keep, count, nv = build(sys.argv[1])
    n, p = write(keep, count, nv, out)
    print('%d phrases, %d verse links, %d verses -> %s (%d bytes)' % (n, p, nv, out, os.path.getsize(out)))
    # the site keeps it as two halves (quotes-en.1.bin, quotes-en.2.bin), each small enough for GitHub's upload page; the app joins them
    data = open(out, 'rb').read(); os.remove(out); h = (len(data) + 1) // 2
    for i, part in enumerate((data[:h], data[h:]), 1):
        open(out.replace('.bin', '.%d.bin' % i), 'wb').write(part)
