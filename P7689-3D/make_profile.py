# -*- coding: utf-8 -*-
from PIL import Image
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
S = 0.14994; ZY = 121.0; CX = 175.0
im = Image.open(os.path.join(HERE, "refs", "front-studio.png")).convert("RGB")
w, h = im.size; px = im.load()
rows = []
for y in range(226, 990):
    xs = [x for x in range(w) if not (px[x, y][0] > 238 and px[x, y][1] > 238 and px[x, y][2] > 238)]
    if not xs: continue
    if y < 314:
        # antenna overlaps the right shoulder: mirror the visible left half
        hw = (CX - min(xs)) * S
    else:
        hw = (max(xs) - min(xs)) * 0.5 * S
    rows.append(((y - ZY) * S, hw))
out = []
for i, (z, hw) in enumerate(rows):
    seg = rows[max(0, i - 3): i + 4]
    avg = sum(s[1] for s in seg) / len(seg)
    out.append([round(z, 3), round(avg, 3)])
json.dump({"z": [o[0] for o in out], "hw": [o[1] for o in out]}, open(os.path.join(HERE, "profile_width.json"), "w"))
print("rows", len(out))
for k in [0, 100, 200, 300, 400, 500, 600, 700, 760]:
    print(out[min(k, len(out)-1)], "|", out[min(len(out)-1, k)])
print("z ~ 16..20:", out[0], out[10], out[20], out[30])
