# -*- coding: utf-8 -*-
from PIL import Image
import os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
STUDIO = os.path.join(HERE, "refs", "front-studio.png")

def bbox(mask, w, h):
    xs=[]; ys=[]
    px = mask.load()
    for y in range(h):
        for x in range(w):
            if px[x, y] > 127: xs.append(x); ys.append(y)
    return min(xs), min(ys), max(xs)+1, max(ys)+1

def load_ref():
    im = Image.open(STUDIO).convert("RGB")
    w, h = im.size
    m = Image.new("L", (w, h), 0); mp = m.load(); ip = im.load()
    for y in range(h):
        for x in range(w):
            r, g, b = ip[x, y]
            if not (r > 238 and g > 238 and b > 238): mp[x, y] = 255
    return m

def load_alpha(path):
    im = Image.open(path).convert("RGBA")
    w, h = im.size
    a = im.split()[3]
    return a

def iou(m1, m2):
    a = m1.load(); b = m2.load(); w, h = m1.size
    inter = uni = 0
    for y in range(h):
        for x in range(w):
            p = a[x, y] > 127; q = b[x, y] > 127
            if p or q: uni += 1
            if p and q: inter += 1
    return inter / max(1, uni)

def compare(render_path, out_diff):
    ref = load_ref()
    rb = bbox(ref, *ref.size)
    refc = ref.crop(rb)
    mod = load_alpha(render_path)
    mb = bbox(mod, *mod.size)
    modc = mod.crop(mb).resize(refc.size, Image.LANCZOS)
    val = iou(refc, modc)
    # diff image
    W, H = refc.size
    out = Image.new("RGB", (W, H), (255, 255, 255)); op = out.load()
    rp = refc.load(); mp = modc.load()
    for y in range(H):
        for x in range(W):
            a = rp[x, y] > 127; b = mp[x, y] > 127
            if a and b: op[x, y] = (150, 150, 150)
            elif a: op[x, y] = (230, 40, 40)     # reference only (missing in model)
            elif b: op[x, y] = (40, 90, 230)     # model only (extra)
    out.save(out_diff)
    print("IoU", round(val, 4), "ref bbox", rb, "model bbox", mb, "sizes", refc.size, W, H)

if __name__ == "__main__":
    compare(os.path.join(HERE, "ortho-front.png"), os.path.join(HERE, "diff-front.png"))
