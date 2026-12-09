// SquishDoku soap looks – adapted from Sascha's Soap Shop (saschahoffmannsh-gif/seifen-schneiden:
// src/soapLooks.js and src/luxuryLooks.js, same owner). Each sort is a colour function colorAt(x, z, y, out)
// on the soap's top face (design raster 15 × 15, depth y 0..6). Like a real cut soap the pattern is a
// cross-section that runs (almost) unchanged through the whole piece: the painted top texture and the
// colour of every small cube the soap falls apart into come from the same function.
// Palettes are pushed toward the game's region colours so every soap clearly reads as its region.
export const GRID = 15;
const hx = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = t => t < 0 ? 0 : t > 1 ? 1 : t;
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function set(o, c) { o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; return o; }
function mixc(o, a, b, t) { const k = clamp01(t); o[0] = lerp(a[0], b[0], k); o[1] = lerp(a[1], b[1], k); o[2] = lerp(a[2], b[2], k); return o; }
function shade(o, k) { o[0] = Math.min(1, o[0] * k); o[1] = Math.min(1, o[1] * k); o[2] = Math.min(1, o[2] * k); return o; }
function hash(i, j, k, s = 0) {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647 + s * 1274126177) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967295;
}
function noise(x, y, z, s = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  let v = 0;
  for (let c = 0; c < 8; c++) { const dx = c & 1, dy = (c >> 1) & 1, dz = (c >> 2) & 1;
    v += hash(ix + dx, iy + dy, iz + dz, s) * (dx ? ux : 1 - ux) * (dy ? uy : 1 - uy) * (dz ? uz : 1 - uz); }
  return v;
}
const fbm = (x, y, z, s) => noise(x, y, z, s) * .55 + noise(x * 2.13, y * 2.13, z * 2.13, s + 7) * .3 + noise(x * 4.3, y * 4.3, z * 4.3, s + 13) * .15;
const speck = (x, y, z, s) => hash(Math.floor(x), Math.floor(y), Math.floor(z), s);

const C = {
  // Blau · Diamantstaub (Luxus): eisblaue Facetten, scharfe Glitzerpunkte
  ice0: hx(0x1fa2f2), ice1: hx(0x8fd6ff), ice2: hx(0x0b6fc8), ice3: hx(0xd8f2ff), iceSpark: hx(0xffffff),
  // Rot · Erdbeere: Fruchtfleisch mit hellem Herz, Streifen und goldenen Kernchen
  berry: hx(0xe2283c), berryDk: hx(0xa5122a), berryCore: hx(0xff9aa6), berryStreak: hx(0xff6273), seed: hx(0xffd84a),
  // Grün · Aloe Vera (Luxus): Gel-Adern, helle Gelblasen, goldgrüne Gleißpunkte
  aloe0: hx(0x35b84a), aloe1: hx(0x8fe07a), aloe2: hx(0x157a2c), aloeGel: hx(0xb8f29a), goldVeil: hx(0xe8e070),
  // Orange · Orange: große Orangenscheibe, Schale mit Sprenkeln
  orangeBg: hx(0xff9636), orangeRind: hx(0xe25e06), orangePith: hx(0xffe3bf), orange: hx(0xff8a12), orangeDk: hx(0xe86f08),
  // Lila · Lavendel: Blütensprenkel
  lav: hx(0x9a5ce6), lavBud: hx(0x4a2394), lavMid: hx(0x7a43cc), lavLt: hx(0xc9a6f5),
  // Pink · Rose: Wirbel aus Pink und Hellrosa mit dunkler Linie
  rose: hx(0xf24db8), roseLt: hx(0xffb0e0), roseDk: hx(0xb0247c),
  // Türkis · Minze: Marmor mit weißen und dunklen Adern
  mint: hx(0x22d0c4), mintVein: hx(0xeafffb), mintDk: hx(0x0b8f86),
  // Weiß · Perle (Luxus): Perlmutt-Bänder und kleine Perlen
  pearl0: hx(0xf4f1ea), pearl1: hx(0xffffff), pearlPink: hx(0xf4dcd8), pearlAqua: hx(0xd8ece8), pearlCore: hx(0xfff8f0),
};
function citrus(o, x, y, z, cx, cy, R, P) {
  const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
  if (d > R) return null;
  if (d > R - .95) return set(o, P.rind);
  if (d > R - 1.8) return set(o, P.pith);
  const a = Math.atan2(dy, dx) / (Math.PI * 2) + .5, seg = (a * 9) % 1;
  if (d < 1 || seg < .09 || seg > .95) return set(o, P.pith);
  return mixc(o, P.flesh, P.fleshDk, speck(x * 1.7, y * 1.7, z, 21) * .8);
}
function pearlOrb(x, y, z, scale, seed, dens) {
  const fx = x * scale, fy = y * scale * .85, fz = z * .6, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
  if (hash(ix, iy, iz, seed) >= dens) return 0;
  const cx = ix + .35 + hash(ix, iy, iz, seed + 1) * .3, cy = iy + .35 + hash(ix, iy, iz, seed + 2) * .3, r = .22 + hash(ix, iy, iz, seed + 3) * .12;
  const d = Math.hypot(fx - cx, fy - cy); if (d > r) return 0;
  const t = 1 - d / r, hi = Math.hypot(fx - cx + r * .35, fy - cy + r * .4);
  return t * t * (hi < r * .45 ? 1.15 : .75);
}
const ORANGE = { rind: C.orangeRind, pith: C.orangePith, flesh: C.orange, fleshDk: C.orangeDk };
// x, y = position on the face (0..15), z = depth (0..6)
const LOOKS = {
  diamant(x, y, z, o) {
    const n = fbm(x * .2, y * .18, z * .3, 120);
    mixc(o, C.ice0, C.ice1, .15 + n * .45);
    const facet = Math.abs(Math.sin(x * .95 + y * .4) * Math.cos(y * .7 - x * .2 + n * 2));
    if (facet > .55) mixc(o, o, C.ice2, (facet - .55) * 1.3);
    const gx = x * 2.8, gy = y * 2.8, ix = Math.floor(gx), iy = Math.floor(gy);
    if (hash(ix, iy, Math.floor(z), 121) < .12) { const d = Math.abs(gx - ix - .5) + Math.abs(gy - iy - .5); if (d < .22) mixc(o, o, d < .08 ? C.iceSpark : C.ice3, 1 - d / .22); }
    if (speck(x * 4.2, y * 4.2, z, 122) < .04) set(o, C.ice3);
    return shade(o, .98 + facet * .06);
  },
  erdbeere(x, y, z, o) {
    const dx = (x - 7.5) / 7.5, dy = (y - 7.5) / 7.5, r = Math.hypot(dx, dy * 1.1);
    if (r < .22) return mixc(o, C.berryCore, C.berryStreak, speck(x, y, z, 5) * .4);
    const ang = Math.atan2(dy, dx) / (Math.PI * 2) + .5;
    if (r < .55) return mixc(o, C.berryCore, C.berryStreak, smooth(.22, .5, r) * ((ang * 10) % 1 < .35 ? .55 : 1));
    if (speck(x * 2, y * 2, z, 1) < .16 && (Math.floor(x * 2) + Math.floor(y * 2) + Math.floor(z)) % 2 === 0) return set(o, C.seed);
    return mixc(o, C.berry, C.berryDk, smooth(.8, 1.25, r) + fbm(x * .3, y * .3, z, 2) * .25);
  },
  aloevera(x, y, z, o) {
    const n = fbm(x * .18, y * .16, z * .3, 60);
    const vein = Math.abs(Math.sin((x * .55 + fbm(x * .3, y * .4, z, 61) * 2.2) * 1.2) + (y - 7.5) * .04);
    mixc(o, C.aloe0, C.aloe1, .1 + n * .45);
    if (vein < .18) mixc(o, o, C.aloe2, (1 - vein / .18) * .6);
    const gel = fbm(x * .5, y * .45, z * .5, 62);
    if (gel > .62) mixc(o, o, C.aloeGel, (gel - .62) * 1.6);
    if (speck(x * 2.4, y * 2.4, z, 63) < .06) mixc(o, o, C.goldVeil, .55);
    if (speck(x * 3.1, y * 3.1, z, 64) < .03) mixc(o, o, C.aloe1, .8);
    return shade(o, .96 + n * .1);
  },
  orange(x, y, z, o) {
    return citrus(o, x, y, z, 7.5, 7.5, 6.4, ORANGE) || mixc(o, C.orangeBg, C.orangeRind, speck(x, y, z, 11) < .14 ? .6 : 0);
  },
  lavendel(x, y, z, o) {
    const h = speck(x * 2.2, y * 2.2, z, 2), n = fbm(x * .2, y * .2, z * .3, 3);
    return shade(set(o, h < .1 ? C.lavBud : h < .18 ? C.lavMid : h < .22 ? C.lavLt : C.lav), .95 + n * .1);
  },
  rose(x, y, z, o) {
    const dx = x - 7.5, dy = y - 7.5, r = Math.hypot(dx, dy);
    const s = ((Math.atan2(dy, dx) / (Math.PI * 2) + r * .13 + z * .01) % 1 + 1) % 1;
    if (Math.abs(s - .5) < .05) return set(o, C.roseDk);
    return set(o, s < .5 ? C.rose : C.roseLt);
  },
  minze(x, y, z, o) {
    const n = fbm(x * .16, y * .16, z * .16, 31);
    const v = Math.abs(Math.sin(x * .32 + y * .2 + n * 7)), w = Math.abs(Math.sin(x * .12 - y * .27 + n * 5 + 1.7));
    set(o, C.mint);
    if (v < .2) mixc(o, o, C.mintVein, 1 - v / .2);
    if (w < .08) mixc(o, o, C.mintDk, .8);
    return o;
  },
  perle(x, y, z, o) {
    const band = .5 + .5 * Math.sin(y * .42 + x * .12 + fbm(x * .2, y * .2, z, 80) * 2.4);
    mixc(o, C.pearl0, C.pearlPink, smooth(.15, .55, band) * .8);
    mixc(o, o, C.pearlAqua, smooth(.5, .9, band) * .5);
    mixc(o, o, C.pearl1, fbm(x * .3, y * .25, z, 81) * .35);
    const orb = pearlOrb(x, y, z, 1.15, 82, .28);
    if (orb) mixc(o, o, orb > 1 ? C.pearl1 : C.pearlCore, Math.min(1, orb));
    if (speck(x * 2.8, y * 2.8, z, 83) < .04) mixc(o, o, C.pearl1, .7);
    return shade(o, .98 + band * .05);
  },
};
// game region value → soap sort (yellow 6 is the glow colour, never a region)
export const SOAP_SORTS = {
  1: { key: 'diamant', name: 'Diamantstaub', colour: 'Blau', rough: .2, metal: .15, lux: true },
  2: { key: 'erdbeere', name: 'Erdbeere', colour: 'Rot', rough: .38, metal: 0 },
  3: { key: 'aloevera', name: 'Aloe Vera', colour: 'Grün', rough: .3, metal: .05, lux: true },
  4: { key: 'orange', name: 'Orange', colour: 'Orange', rough: .36, metal: 0 },
  5: { key: 'lavendel', name: 'Lavendel', colour: 'Lila', rough: .44, metal: 0 },
  7: { key: 'rose', name: 'Rose', colour: 'Pink', rough: .3, metal: 0 },
  8: { key: 'minze', name: 'Minze', colour: 'Türkis', rough: .32, metal: 0 },
  9: { key: 'perle', name: 'Perle', colour: 'Weiß', rough: .24, metal: .12, lux: true },
};
export const sortOf = v => SOAP_SORTS[v] || SOAP_SORTS[(v - 1) % 8 + 1] || SOAP_SORTS[1];
export function soapColorAt(key, x, y, z, out) { return (LOOKS[key] || LOOKS.diamant)(x, y, z, out); }
