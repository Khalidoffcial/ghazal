import numpy as np
from PIL import Image, ImageDraw, ImageFilter
rng = np.random.default_rng(11)
SS = 2  # supersample

def grad(w, h, top, bottom):
    y = np.linspace(0, 1, h)[:, None]
    top = np.array(top, float); bottom = np.array(bottom, float)
    arr = top[None, None, :] + (bottom - top)[None, None, :] * y[:, :, None]
    return np.repeat(arr, w, axis=1)

def grain(img, amount=6):
    a = np.array(img, float)
    a += rng.normal(0, amount, a.shape)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

def soft_glow(base, draw_fn, blur, strength=1.0):
    layer = Image.new('RGBA', base.size, (0, 0, 0, 0))
    draw_fn(ImageDraw.Draw(layer))
    glow = layer.filter(ImageFilter.GaussianBlur(blur))
    out = base.convert('RGBA')
    out = Image.alpha_composite(out, glow)
    return Image.alpha_composite(out, layer)

def night(w=900, h=1200):
    W, H = w*SS, h*SS
    img = Image.fromarray(grad(W, H, (38, 24, 44), (112, 54, 78)).astype(np.uint8))
    # stars
    def stars(d):
        for _ in range(160):
            x = rng.uniform(0, W); y = rng.uniform(0, H*0.62)
            r = rng.uniform(0.6, 2.0)*SS
            a = int(rng.uniform(70, 210))
            d.ellipse([x-r, y-r, x+r, y+r], fill=(255, 246, 228, a))
    img = soft_glow(img, stars, 3*SS)
    # moon + halo
    mx, my, mr = W*0.66, H*0.26, 62*SS
    def halo(d):
        for i in range(26, 0, -1):
            r = mr + i*3.2*SS
            d.ellipse([mx-r, my-r, mx+r, my+r], fill=(255, 240, 214, int(3.2*i)))
    img = soft_glow(img, halo, 18*SS)
    d = ImageDraw.Draw(img)
    d.ellipse([mx-mr, my-mr, mx+mr, my+mr], fill=(250, 238, 214, 255))
    d.ellipse([mx-mr*0.32, my-mr*0.3, mx+mr*0.42, my+mr*0.36], fill=(238, 222, 196, 90))
    # hills
    hill = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    dh = ImageDraw.Draw(hill)
    xs = np.arange(W)
    y1 = H*0.72 + 42*SS*np.sin(xs/W*3.1) + 18*SS*np.sin(xs/W*7.3)
    dh.polygon([(0, H)] + [(int(x), int(y)) for x, y in zip(xs[::4], y1[::4])] + [(W, H)], fill=(34, 18, 34, 255))
    y2 = H*0.84 + 30*SS*np.sin(xs/W*2.2 + 1.7)
    dh.polygon([(0, H)] + [(int(x), int(y)) for x, y in zip(xs[::4], y2[::4])] + [(W, H)], fill=(20, 10, 22, 255))
    img = Image.alpha_composite(img, hill)
    # couple silhouette
    d = ImageDraw.Draw(img)
    cx, cy = W*0.36, H*0.815
    for dx, hh, rr in [(-14*SS, 92*SS, 15*SS), (12*SS, 100*SS, 16*SS)]:
        d.rounded_rectangle([cx+dx-13*SS, cy-hh+rr, cx+dx+13*SS, cy], radius=11*SS, fill=(12, 6, 14, 255))
        d.ellipse([cx+dx-rr, cy-hh, cx+dx+rr, cy-hh+2*rr], fill=(12, 6, 14, 255))
    return grain(img.resize((w, h), Image.LANCZOS), 4)

def paper_base(w, h):
    W, H = w*SS, h*SS
    img = Image.fromarray(grad(W, H, (247, 239, 224), (232, 217, 194)).astype(np.uint8))
    return img

def wreath(w=900, h=900):
    W, H = w*SS, h*SS
    img = paper_base(w, h).convert('RGBA')
    gold = (168, 128, 66, 255); soft = (168, 128, 66, 120)
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy, R = W/2, H/2, min(W, H)*0.31
    for i in range(72):
        a = i/72*2*np.pi
        x, y = cx+np.cos(a)*R, cy+np.sin(a)*R
        lw = max(1, int(1.6*SS))
        if i % 6 == 0:
            d.ellipse([x-4*SS, y-4*SS, x+4*SS, y+4*SS], fill=gold)
        elif i % 3 == 0:
            d.ellipse([x-2.2*SS, y-2.2*SS, x+2.2*SS, y+2.2*SS], fill=soft)
    # leaves along the arc
    for i in range(18):
        a = i/18*2*np.pi + 0.12
        x, y = cx+np.cos(a)*R, cy+np.sin(a)*R
        for side in (-1, 1):
            ang = a + side*0.55
            ex, ey = x+np.cos(ang)*26*SS, y+np.sin(ang)*26*SS
            d.line([x, y, ex, ey], fill=gold, width=max(1, int(1.4*SS)))
            d.ellipse([ex-7*SS, ey-4*SS, ex+7*SS, ey+4*SS], fill=soft)
    # inner sprig
    for k in range(3):
        bx, by = cx + (k-1)*34*SS, cy + 40*SS
        d.line([bx, by, bx, by-70*SS], fill=gold, width=max(1, int(1.3*SS)))
        for j in range(4):
            ly = by - 16*SS - j*15*SS
            for side in (-1, 1):
                d.ellipse([bx+side*4*SS-7*SS, ly-4*SS, bx+side*4*SS+7*SS, ly+4*SS], fill=soft)
    img = Image.alpha_composite(img, layer)
    return grain(img.resize((w, h), Image.LANCZOS), 3)

def heart(w=900, h=900):
    W, H = w*SS, h*SS
    img = paper_base(w, h).convert('RGBA')
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy, s = W/2, H*0.46, min(W, H)*0.014
    pts = []
    for t in np.linspace(0, 2*np.pi, 600):
        x = 16*np.sin(t)**3
        y = 13*np.cos(t) - 5*np.cos(2*t) - 2*np.cos(3*t) - np.cos(4*t)
        pts.append((cx + x*s*1.35, cy - y*s*1.35))
    d.line(pts + [pts[0]], fill=(168, 120, 62, 255), width=max(2, int(2.2*SS)), joint='curve')
    d.line(pts + [pts[0]], fill=(168, 120, 62, 70), width=max(4, int(7*SS)), joint='curve')
    for _ in range(26):
        a = rng.uniform(0, 2*np.pi); r = rng.uniform(0.62, 0.9)*min(W, H)*0.4
        x, y = cx+np.cos(a)*r, cy+np.sin(a)*r
        d.ellipse([x-2*SS, y-2*SS, x+2*SS, y+2*SS], fill=(168, 128, 66, 150))
    img = Image.alpha_composite(img, layer)
    return grain(img.resize((w, h), Image.LANCZOS), 3)

def stars_wide(w=1400, h=933):
    W, H = w*SS, h*SS
    img = Image.fromarray(grad(W, H, (18, 14, 32), (72, 40, 66)).astype(np.uint8))
    def dots(d):
        for _ in range(420):
            x = rng.uniform(0, W); y = rng.uniform(0, H)
            r = rng.uniform(0.5, 1.9)*SS
            d.ellipse([x-r, y-r, x+r, y+r], fill=(255, 250, 240, int(rng.uniform(50, 230))))
    img = soft_glow(img, dots, 2*SS)
    d = ImageDraw.Draw(img)
    x0, y0 = W*0.18, H*0.2
    for i in range(160):
        f = i/160
        x = x0 + f*W*0.34; y = y0 + f*H*0.22
        r = (1-f)*5*SS + 0.6*SS
        a = int((1-f)*230)
        d.ellipse([x-r, y-r, x+r, y+r], fill=(255, 244, 224, a))
    return grain(img.resize((w, h), Image.LANCZOS), 4)

night(900, 1125).convert("RGB").save("/tmp/ghazal/img/night.jpg", quality=86, optimize=True)
wreath(900, 900).convert("RGB").save("/tmp/ghazal/img/wreath.jpg", quality=86, optimize=True)
heart(900, 900).convert("RGB").save("/tmp/ghazal/img/heart.jpg", quality=86, optimize=True)
stars_wide(1400, 933).convert("RGB").save("/tmp/ghazal/img/stars.jpg", quality=86, optimize=True)
print('ok')
