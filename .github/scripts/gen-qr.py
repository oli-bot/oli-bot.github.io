#!/usr/bin/env python3
"""Regenerate _data/qr.yml: locally generated QR codes for every post.

Requires: pip install segno
Run after adding a post so its share QR code is generated locally
instead of via a third-party API.
"""
import glob
import os
import re

import segno

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
os.chdir(ROOT)

out = ["# 本地生成的文章二维码（构建期数据，不请求第三方 API）。新文章后运行 .github/scripts/gen-qr.py 更新。"]
for f in sorted(glob.glob("_posts/*.md")):
    m = re.match(r"_posts/(\d{4})-(\d{2})-(\d{2})-(.+)\.md", f)
    y, mo, d, slug = m.groups()
    url = f"https://oli-bot.github.io/posts/{y}/{mo}/{d}/{slug}/"
    q = segno.make(url, error="m")
    matrix = [list(row) for row in q.matrix]
    n = len(matrix)
    border = 2
    size = n + border * 2
    parts = []
    for r, row in enumerate(matrix):
        c = 0
        while c < n:
            if row[c]:
                start = c
                while c < n and row[c]:
                    c += 1
                parts.append(f"M{start + border} {r + border}h{c - start}v1h{start - c}z")
            else:
                c += 1
    out.append(f'"/posts/{y}/{mo}/{d}/{slug}/":')
    out.append(f"  size: {size}")
    out.append(f'  path: "{"".join(parts)}"')

with open("_data/qr.yml", "w") as fh:
    fh.write("\n".join(out) + "\n")
print(f"wrote _data/qr.yml ({os.path.getsize('_data/qr.yml')} bytes)")
