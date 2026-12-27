#!/usr/bin/env python3
"""Checks that index.html cuts words exactly as quote_norm.py does (otherwise quotes silently stop matching).

    python3 tools/check_quote_norm.py /path/to/ebible     (needs node)

Runs the QT_SYN / QT_STOP / qtStem / qtWords / qtHash lines from index.html in node over every verse of
the translations the index is built from, and compares words and phrase hashes with the Python version.
"""
import json, os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from quote_norm import words, grams  # noqa: E402
from build_quote_index import TRANSLATIONS, ROOT  # noqa: E402

html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
a = html.index('const QT_SYN=')
b = html.index('const QT={')
js = html[a:b] + r'''
const grams=w=>{const o=[];for(let i=0;i+2<w.length;i++)o.push(qtHash(w[i]+' '+w[i+1]+' '+w[i+2]));return o};
let buf='';process.stdin.on('data',d=>buf+=d);process.stdin.on('end',()=>{
 const out=buf.split('\n').map(t=>{const w=qtWords(t);return[w,grams(w)]});process.stdout.write(JSON.stringify(out))});
'''
lines = []
for tr in TRANSLATIONS:
    lines += open(os.path.join(sys.argv[1], 'corpus', tr + '.txt'), encoding='utf-8').read().split('\n')
lines += ["Thou lovest me? Don't be afraid — only-begotten, whosoever believeth; it’s the LORD’s", 'ÉCOLE naïve 123 abc']
res = json.loads(subprocess.run(['node', '-e', js], input='\n'.join(lines), capture_output=True, text=True, check=True).stdout)
bad = 0
for t, (w, g) in zip(lines, res):
    if w != words(t) or g != grams(words(t)):
        bad += 1
        if bad <= 5:
            print('DIFF', t[:80], w[:8], words(t)[:8])
print('%d lines compared, %d differ' % (len(lines), bad))
sys.exit(1 if bad else 0)
