# SquishDoku meadow surfaces: 8 tileable ground textures (procedural, numpy + PIL), packed into one atlas.
# Look: stylised animated-film ground (soft rounded forms, gentle gradients, chunky tufts with rounded tips,
# plump flowers, soft contact shadows), not flat comic, not photoreal. Light/AO of the patches comes from the
# board shader (src/meadow3d.mjs); the textures only carry their own small-scale soft shading.
# python3 tools/gen-meadow.py  -> src/img/meadow-atlas.webp: 4 x 2 tiles of 512 px (480 px seamless content
# + a 16 px wrapped gutter on every side, so mipmaps never bleed into the neighbour tile), plus
# /tmp/meadow-lineup.png (2 x repeat seam check). Tile order = KINDS in src/meadow3d.mjs.
import sys, math, numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageChops
C, G = 480, 16                # seamless content, gutter
S = 2                         # supersampling for drawn items
N = C * S
OUT = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].isdigit() else __file__.rsplit('/', 2)[0] + '/src/img'

def rng(seed): return np.random.default_rng(seed)
def hexc(h): return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], float)
def tup(c): return tuple(int(max(0, min(255, v))) for v in c)
def shade(c, k): return tup(np.array(c, float) * k)
def mix(a, b, t): return tup(np.array(a, float) * (1 - t) + np.array(b, float) * t)

def vnoise(n, f, seed):
    """periodic value noise n x n, f cells per tile, quintic interpolation"""
    r = rng(seed).random((f, f))
    t = np.arange(n) / n * f
    i0 = np.floor(t).astype(int); fr = t - i0; i1 = (i0 + 1) % f; i0 %= f
    u = fr * fr * fr * (fr * (fr * 6 - 15) + 10)
    a = r[np.ix_(i0, i0)]; b = r[np.ix_(i0, i1)]; c = r[np.ix_(i1, i0)]; d = r[np.ix_(i1, i1)]
    ux = u[None, :]; uy = u[:, None]
    return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy
def fbm(n, f, seed, oct=3):
    v = 0; a = 1; s = 0
    for o in range(oct): v = v + vnoise(n, f * 2 ** o, seed + o * 31) * a; s += a; a *= .45
    return v / s
def gradient_base(a, b, seed, f=2):
    k = fbm(N, f, seed)[..., None]; k = np.clip((k - .25) / .5, 0, 1)
    return Image.fromarray(np.clip(np.array(a, float) * (1 - k) + np.array(b, float) * k, 0, 255).astype(np.uint8), 'RGB')

def wrap_pts(x, y, r):
    out = []
    for dx in (-N, 0, N):
        for dy in (-N, 0, N):
            if -r < x + dx < N + r and -r < y + dy < N + r: out.append((x + dx, y + dy))
    return out
def blur_wrap(im, r):
    """gaussian blur that wraps around the tile edges"""
    p = int(r * 3) + 2; w, h = im.size
    big = Image.new(im.mode, (w + 2 * p, h + 2 * p))
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1): big.paste(im, (p + dx * w, p + dy * h))
    return big.filter(ImageFilter.GaussianBlur(r)).crop((p, p, p + w, p + h))
def roll(im, dx, dy):
    return Image.fromarray(np.roll(np.roll(np.asarray(im), dy, 0), dx, 1), im.mode)

def composite(base, layer, shadow=(3, 2, 4, .45), ao_col=(20, 40, 10)):
    """layer (RGBA) over base with a soft wrapped contact shadow under it (blur, dx, dy, strength)"""
    br, dx, dy, k = shadow
    a = layer.split()[3]
    sh = roll(blur_wrap(a, br * S), int(dx * S), int(dy * S))
    sha = np.asarray(sh, float)[..., None] / 255 * k
    b = np.asarray(base, float)
    b = b * (1 - sha) + np.array(ao_col, float) * sha
    out = Image.fromarray(np.clip(b, 0, 255).astype(np.uint8), 'RGB')
    out.paste(layer, (0, 0), layer)
    return out

# ---------------- grass: chunky rounded tufts ----------------
def blade(d, bx, by, a, L, w, col_base, col_tip, sheen):
    """one stylised blade: wide soft base, curved, tapering to a small round tip; lighter toward the tip,
    a soft sheen streak along its sunny side"""
    ca, sa = math.cos(a), math.sin(a); px, py = -sa, ca
    bend = (1 if a > -math.pi / 2 else -1) * .18
    def pt(t, off):
        # centre line bends away from the tuft centre; off = signed half width
        x = bx + ca * L * t + px * L * bend * t * t
        y = by + sa * L * t + py * L * bend * t * t
        return (x + px * off, y + py * off)
    def body(t0, t1, w0, w1, col, k=7):
        left = [pt(t0 + (t1 - t0) * i / k, (w0 + (w1 - w0) * (i / k) ** .8)) for i in range(k + 1)]
        right = [pt(t0 + (t1 - t0) * i / k, -(w0 + (w1 - w0) * (i / k) ** .8)) for i in range(k + 1)]
        d.polygon(left + right[::-1], fill=col)
        tx, ty = pt(t1, 0); d.ellipse([tx - w1, ty - w1, tx + w1, ty + w1], fill=col)
    body(0, 1, w, w * .3, col_base)
    body(.35, .985, w * .72, w * .22, mix(col_base, col_tip, .5))
    body(.6, .97, w * .48, w * .16, col_tip)
    # sheen streak on the lit side
    pts = [pt(.45 + .45 * i / 6, w * (.38 - .22 * i / 6)) for i in range(7)]
    d.line(pts, fill=sheen, width=max(1, int(w * .28)))

def tuft_layer(R, count, L, w, cols, lean=.3, k=(4, 7)):
    layer = Image.new('RGBA', (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    for _ in range(count):
        x0, y0 = R.random() * N, R.random() * N
        n = R.integers(*k); ang0 = R.normal(-math.pi / 2, lean)
        cb, ct, sh = cols[R.integers(len(cols))]
        var = .9 + R.random() * .2
        order = sorted(range(n), key=lambda j: -abs(j - (n - 1) / 2))   # outer blades first, centre on top
        for j in order:
            f = (j - (n - 1) / 2) / max(1, (n - 1) / 2)
            a = ang0 + f * .75 + R.normal(0, .1)
            Lj = L * (1.15 - .45 * abs(f)) * (.8 + R.random() * .4)
            wj = w * (.85 + R.random() * .3)
            for ox, oy in wrap_pts(x0, y0, Lj + wj * 2):
                blade(d, ox + f * wj * .8, oy, a, Lj, wj, shade(cb, var), shade(ct, var), sh)
    return layer

def grass(seed, ground_a, ground_b, back, front, density=1.0, L=38, w=6.6):
    R = rng(seed)
    img = gradient_base(ground_a, ground_b, seed)
    img = composite(img, tuft_layer(R, int(400 * density), L * S, w * S, back), (4, 1, 3, .5), shade(ground_a, .45))
    img = composite(img, tuft_layer(R, int(240 * density), L * .85 * S, w * .95 * S, front, k=(3, 5)), (3.5, 1, 3, .42), shade(ground_a, .5))
    return img

# ---------------- flowers: plump petals, domed centres ----------------
def flower(d, x, y, r, petal, centre, n_pet, rot):
    pr = r * .52; dist = r * .5
    light = mix(petal, (255, 255, 255), .35); deep = shade(petal, .78)
    for i in range(n_pet):
        a = rot + i / n_pet * 6.283; cx, cy = x + math.cos(a) * dist, y + math.sin(a) * dist
        d.ellipse([cx - pr, cy - pr, cx + pr, cy + pr], fill=deep)
    for i in range(n_pet):
        a = rot + i / n_pet * 6.283; cx, cy = x + math.cos(a) * dist * .92, y + math.sin(a) * dist * .92
        q = pr * .86; d.ellipse([cx - q, cy - q - pr * .06, cx + q, cy + q - pr * .06], fill=petal)
        q = pr * .5; hx_, hy_ = cx - pr * .12 + math.cos(a) * pr * .12, cy - pr * .28 + math.sin(a) * pr * .12
        d.ellipse([hx_ - q, hy_ - q, hx_ + q, hy_ + q], fill=light)
    cr = r * .34
    d.ellipse([x - cr, y - cr, x + cr, y + cr], fill=shade(centre, .75))
    q = cr * .82; d.ellipse([x - q, y - q - cr * .1, x + q, y + q - cr * .1], fill=centre)
    q = cr * .32; d.ellipse([x - cr * .35 - q, y - cr * .45 - q, x - cr * .35 + q, y - cr * .45 + q], fill=mix(centre, (255, 255, 255), .6))

def meadow(seed, petals, centre, n_pet, count, rmin, rmax, grass_kw):
    img = grass(seed, **grass_kw, density=.7)
    R = rng(seed + 99)
    layer = Image.new('RGBA', (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    leaves = Image.new('RGBA', (N, N), (0, 0, 0, 0)); dl = ImageDraw.Draw(leaves)
    centres = [(R.random() * N, R.random() * N) for _ in range(14)]
    pts = []
    for i in range(count):
        cx, cy = centres[R.integers(len(centres))] if R.random() < .75 else (R.random() * N, R.random() * N)
        x, y = (cx + R.normal(0, 56 * S)) % N, (cy + R.normal(0, 56 * S)) % N
        pts.append((y, x))
    for y, x in sorted(pts):                          # far ones first: near flowers overlap them
        r = (rmin + R.random() * (rmax - rmin)) * S; p = petals[R.integers(len(petals))]; rot = R.random() * 6.283
        lc = grass_kw['front'][0][1]
        for ox, oy in wrap_pts(x, y, r * 2):
            for side in (-1, 1):
                if R.random() < .6:
                    a = -1.57 + side * (.7 + R.random() * .5); lx, ly = ox + math.cos(a) * r * .95, oy + math.sin(a) * r * .95 + r * .3
                    dl.ellipse([lx - r * .5, ly - r * .26, lx + r * .5, ly + r * .26], fill=lc)
            flower(d, ox, oy, r, p, centre, n_pet, rot)
    img = composite(img, leaves, (2.5, 0, 2, .35), shade(grass_kw['ground_a'], .5))
    img = composite(img, layer, (3.5, 1, 4, .5), shade(grass_kw['ground_a'], .4))
    # a few tufts in front of the flowers: they sit IN the meadow
    img = composite(img, tuft_layer(R, 45, 28 * S, 5.6 * S, grass_kw['front'], k=(2, 4)), (3, 1, 3, .35), shade(grass_kw['ground_a'], .5))
    return img

# ---------------- sand: soft rounded ripples ----------------
def sand(seed, a, b, crest, trough, k=6, amp=.8, pebbles=0, peb_cols=(), shells=0):
    R = rng(seed)
    img = np.asarray(gradient_base(hexc(a), hexc(b), seed), float)
    y = np.arange(N)[:, None] / N; x = np.arange(N)[None, :] / N
    warp = fbm(N, 2, seed + 5) - .5
    s = np.sin(2 * np.pi * (k * y + x + amp * warp))
    lit = np.clip(s, 0, 1) ** 1.6; dark = np.clip(-s, 0, 1) ** 2.4   # soft rounded crest, softer trough
    img = img * (1 - lit[..., None] * .42) + hexc(crest) * (lit[..., None] * .42)
    img = img * (1 - dark[..., None] * .34) + hexc(trough) * (dark[..., None] * .34)
    g = blur_wrap(Image.fromarray((R.random((N, N)) * 255).astype(np.uint8)), 1.2)
    gv = (np.asarray(g, float) / 255 - .5)[..., None]
    img = img * (1 + gv * .16)                                         # gentle grain, not noisy
    out = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), 'RGB')
    layer = Image.new('RGBA', (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    for _ in range(pebbles):
        px, py = R.random() * N, R.random() * N; r = (5 + R.random() * 7) * S; col = peb_cols[R.integers(len(peb_cols))]
        for ox, oy in wrap_pts(px, py, r + 3):
            d.ellipse([ox - r, oy - r * .78, ox + r, oy + r * .78], fill=shade(col, .8))
            q = r * .82; d.ellipse([ox - q, oy - q * .78 - r * .08, ox + q, oy + q * .78 - r * .08], fill=col)
            q = r * .34; d.ellipse([ox - r * .35 - q, oy - r * .35 - q * .7, ox - r * .35 + q, oy - r * .35 + q * .7], fill=mix(col, (255, 255, 255), .5))
    for _ in range(shells):
        px, py = R.random() * N, R.random() * N; r = (6 + R.random() * 4) * S; rot = R.random() * 6.28
        for ox, oy in wrap_pts(px, py, r + 3):
            pts = [(ox + math.cos(rot - 1.25 + i / 10 * 2.5) * r, oy + math.sin(rot - 1.25 + i / 10 * 2.5) * r) for i in range(11)]
            pts.append((ox - math.cos(rot) * r * .45, oy - math.sin(rot) * r * .45))
            d.polygon(pts, fill=(250, 214, 200))
            q = [(ox + (px_ - ox) * .7, oy + (py_ - oy) * .7 - r * .06) for px_, py_ in pts]; d.polygon(q, fill=(255, 238, 228))
    return composite(out, layer, (2.5, 1, 2.5, .4), shade(hexc(a), .55))

# ---------------- gravel: rounded pebbles ----------------
def gravel(seed, gap_a, gap_b, cols, count=600, rmin=8, rmax=22):
    R = rng(seed)
    img = gradient_base(hexc(gap_a), hexc(gap_b), seed, 3)
    layer = Image.new('RGBA', (N, N), (0, 0, 0, 0)); d = ImageDraw.Draw(layer)
    placed = []; grid = {}
    def free(x, y, r):
        gx, gy = int(x // (40 * S)), int(y // (40 * S))
        for ix in range(gx - 1, gx + 2):
            for iy in range(gy - 1, gy + 2):
                for (px, py, pr) in grid.get((ix % (N // (40 * S)), iy % (N // (40 * S))), []):
                    dx = min(abs(x - px), N - abs(x - px)); dy = min(abs(y - py), N - abs(y - py))
                    if dx * dx + dy * dy < ((r + pr) * .82) ** 2: return False
        return True
    for t in range(count * 12):
        r = (rmin + (rmax - rmin) * max(.0, 1 - t / (count * 9)) * R.random() ** .5) * S
        x, y = R.random() * N, R.random() * N
        if not free(x, y, r): continue
        placed.append((y, x, r)); grid.setdefault((int(x // (40 * S)) % (N // (40 * S)), int(y // (40 * S)) % (N // (40 * S))), []).append((x, y, r))
    for y, x, r in sorted(placed):
        r = r * 1.0; e = .7 + R.random() * .28; rot = R.random() * math.pi
        col = np.array(cols[R.integers(len(cols))], float) * (.92 + R.random() * .16)
        def poly(sc, ox, oy, dx=0, dy=0):
            out = []
            for i in range(18):
                a = i / 18 * 6.283; px, py = math.cos(a) * sc, math.sin(a) * sc * e
                out.append((ox + dx + px * math.cos(rot) - py * math.sin(rot), oy + dy + px * math.sin(rot) + py * math.cos(rot)))
            return out
        for ox, oy in wrap_pts(x, y, r + 4):
            d.polygon(poly(r, ox, oy), fill=shade(col, .74))
            d.polygon(poly(r * .9, ox, oy, -r * .05, -r * .08), fill=shade(col, .9))
            d.polygon(poly(r * .7, ox, oy, -r * .12, -r * .18), fill=tup(col))
            d.polygon(poly(r * .38, ox, oy, -r * .26, -r * .32), fill=mix(col, (255, 255, 255), .32))
            d.ellipse([ox - r * .42 - r * .1, oy - r * .45 - r * .07, ox - r * .42 + r * .1, oy - r * .45 + r * .07], fill=mix(col, (255, 255, 255), .7))
    return composite(img, layer, (3.5, 1.5, 3, .55), shade(hexc(gap_a), .5))

GRASS_FLOWER = dict(ground_a=(46, 104, 40), ground_b=(70, 132, 50),
                    back=[((58, 124, 46), (110, 176, 70), (150, 206, 104))],
                    front=[((80, 150, 56), (140, 200, 86), (190, 228, 130))])
KINDS = [
    # 0 Rasen dunkel: deep, saturated green
    lambda: grass(11, (24, 78, 34), (38, 102, 42),
                  [((30, 92, 40), (62, 136, 56), (110, 176, 86)), ((26, 84, 38), (56, 126, 52), (98, 166, 80))],
                  [((42, 112, 48), (84, 160, 66), (140, 202, 108))], density=1.05),
    # 1 Rasen hell: sunny spring green
    lambda: grass(23, (112, 168, 52), (140, 192, 62),
                  [((118, 176, 54), (170, 214, 84), (214, 238, 140))],
                  [((140, 196, 64), (196, 230, 104), (236, 248, 170)), ((130, 188, 60), (186, 224, 98), (228, 246, 160))]),
    # 2 Sand dunkel: warm caramel
    lambda: sand(31, 0xc0844a, 0xd09a58, 0xf2c78c, 0x99602e, k=5, amp=.9, pebbles=26,
                 peb_cols=[(176, 136, 98), (204, 170, 130), (146, 116, 92)]),
    # 3 Sand hell: pale golden cream
    lambda: sand(43, 0xf0d8a2, 0xf8e6b8, 0xfffbec, 0xd0aa72, k=6, amp=.75, pebbles=10,
                 peb_cols=[(232, 214, 182), (214, 196, 168)], shells=7),
    # 4 Blumenwiese gelb (Butterblumen)
    lambda: meadow(53, [(255, 206, 36), (255, 190, 30), (255, 222, 70)], (236, 128, 24), 5, 165, 15, 24, GRASS_FLOWER),
    # 5 Blumenwiese rot (Mohn)
    lambda: meadow(61, [(232, 44, 44), (244, 70, 52), (214, 34, 48)], (52, 26, 40), 4, 105, 19, 29, GRASS_FLOWER),
    # 6 Blumenwiese lila (Veilchen)
    lambda: meadow(71, [(150, 90, 224), (126, 80, 214), (176, 120, 238), (110, 104, 232)], (255, 214, 70), 5, 160, 15, 23, GRASS_FLOWER),
    # 7 Kies: blue-grey river pebbles
    lambda: gravel(83, 0x5a5650, 0x6a655c, [(156, 168, 186), (182, 190, 202), (132, 146, 166), (204, 198, 186), (146, 160, 184)]),
]
NAMES = ['Rasen dunkel', 'Rasen hell', 'Sand dunkel', 'Sand hell', 'Blumenwiese gelb', 'Blumenwiese rot', 'Blumenwiese lila', 'Kies']

def tile(img):
    a = np.asarray(img.resize((C, C), Image.LANCZOS))
    return Image.fromarray(np.pad(a, ((G, G), (G, G), (0, 0)), mode='wrap'))

if __name__ == '__main__':
    only = [int(v) for v in sys.argv[1:] if v.isdigit()]
    T = C + 2 * G
    try: old = Image.open(OUT + '/meadow-atlas.webp').convert('RGB')
    except Exception: old = Image.new('RGB', (4 * T, 2 * T))
    atlas = old.copy()
    for i, f in enumerate(KINDS):
        if only and i not in only: continue
        atlas.paste(tile(f()), ((i % 4) * T, (i // 4) * T)); print('kind', i, NAMES[i], flush=True)
    atlas.save(OUT + '/meadow-atlas.webp', quality=86, method=6)
    L = Image.new('RGB', (4 * 2 * 256, 2 * 2 * 256 // 2), (30, 30, 40))
    zoom = Image.new('RGB', (4 * 256, 2 * 256))
    for i in range(8):
        c = atlas.crop(((i % 4) * T + G, (i // 4) * T + G, (i % 4) * T + G + C, (i // 4) * T + G + C))
        zoom.paste(c.crop((0, 0, 256, 256)), ((i % 4) * 256, (i // 4) * 256))
    zoom.save('/tmp/meadow-zoom-%d.png' % (sum(only) if only else 99))
    rep = Image.new('RGB', (8 * 200, 400))
    for i in range(8):
        c = atlas.crop(((i % 4) * T + G, (i // 4) * T + G, (i % 4) * T + G + C, (i // 4) * T + G + C)).resize((200, 200))
        rep.paste(c, (i * 200, 0)); rep.paste(c, (i * 200, 200))
    rep.save('/tmp/meadow-lineup.png')
