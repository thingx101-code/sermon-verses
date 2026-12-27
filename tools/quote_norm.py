"""Word normalisation shared by the quote index builder and its tests.

index.html has a JavaScript copy of exactly these rules (QN_* in the "quotes" section);
tools/check_quote_norm.py checks that both give the same result on every Bible verse.
"""
import re

# old and new ways of saying the same word, so KJV, NIV and ESV wording meet
SYN = {
    'thee': 'you', 'thou': 'you', 'ye': 'you', 'thy': 'your', 'thine': 'your',
    'hath': 'has', 'hast': 'have', 'doth': 'does', 'dost': 'do', 'art': 'are',
    'unto': 'to', 'saith': 'says', 'shalt': 'shall', 'wilt': 'will', 'didst': 'did',
    'canst': 'can', 'couldest': 'could', 'shouldest': 'should', 'wouldest': 'would',
    'whosoever': 'whoever', 'everlasting': 'eternal', 'spake': 'spoke', 'sware': 'swore',
    'hearken': 'listen', 'brethren': 'brothers', 'gotten': 'got', 'shew': 'show',
    'shewed': 'showed', 'wherefore': 'therefore', 'whither': 'where', 'thither': 'there',
    'hither': 'here', 'abide': 'remain', 'abideth': 'remain', 'abides': 'remain',
    'lest': 'or', 'yea': 'yes', 'nay': 'no', 'aught': 'anything', 'naught': 'nothing',
    'mine': 'my', 'ought': 'should', 'everyone': 'whoever', 'anyone': 'whoever',
}

# little words that every translation (and every preacher) uses differently; dropped
STOP = set('''
a an the and or but nor so yet for of to in on at by from with without into onto upon over under
about above after before against among around as through throughout toward towards within
i me my myself we us our ours you your yours yourself yourselves he him his himself she her hers
herself it its itself they them their theirs themselves this that these those who whom whose
which what whoever whatever when where why how there here then than thus therefore
is am are was were be been being has have had having do does did done shall will would should
may might must can could let not no nor yes also even now indeed very only just all any each
every some such own same other another more most much many both either neither
o oh lo behold verily truly surely wherein whereby thereof therein hereby
one begotten if because unless though although while until till whether
up out off down away again ever never always
'''.split())

_suffix = re.compile(r'(?:eth|est|ing|ed|es|s)$')


def stem(w):
    if len(w) > 3 and not w.endswith('ss'):
        if w.endswith('ies') and len(w) > 4:
            w = w[:-3] + 'y'
        else:
            m = _suffix.search(w)
            if m and len(w) - len(m.group()) >= 3 and not (m.group() == 'est' and len(w) < 6):
                w = w[:m.start()]
    if len(w) > 3 and w.endswith('e'):
        w = w[:-1]
    return w


def words(text):
    """text -> list of normalised content words (stopwords dropped)."""
    t = text.lower().replace('\u2019', '').replace("'", '')
    out = []
    for w in re.split(r'[^a-z]+', t):
        if not w:
            continue
        w = SYN.get(w, w)
        if w in STOP:
            continue
        out.append(stem(w))
    return out


def fnv(s):
    h = 0x811c9dc5
    for ch in s.encode():
        h ^= ch
        h = (h * 0x01000193) & 0xffffffff
    return h


def grams(ws, pats=((0, 1, 2),)):
    """content-word trigrams -> hashes; pats (0, 1, 3) and (0, 2, 3) skip a word"""
    return [fnv(' '.join(ws[i + d] for d in p)) for i in range(len(ws)) for p in pats if i + p[2] < len(ws)]
