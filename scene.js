"use strict";
/*
 * The setup window's room (installer/Scene.cs), drawn with the same pixels in the browser.
 * World coordinates are the installer's; `ox` centers its 216 columns on a wider wall.
 * The stage follows the page: 0 waiting, 1 watch, 2 multi-view, 3 chat, 4 podcast, 5 live.
 */
const ROOM = 112;
const C = {
  night: 0x070a10, wall: 0x263039, wallDark: 0x1f2830, line: 0x18202a, green: 0x53fc18, leaf: 0x2fa30f, moss: 0x175208,
  red: 0xff3b4e, wine: 0x7a1322, white: 0xf2f6f0, grey: 0x8c99a0, steel: 0x47535c, coal: 0x12181e, ink: 0x0a0e13,
  wood: 0x7b4c31, woodLight: 0x9c6440, woodDark: 0x4d2f20, gold: 0xffc53d, sky: 0x35c9ff, pink: 0xff7ab6,
};
const FONT = {
  K: "11121418141211", I: "0E04040404040E", C: "0E11101010110E", F: "1F10101E101010", L: "1010101010101F", E: "1F10101E10101F",
  X: "11110A040A1111", V: "11111111110A04", O: "0E11111111110E", N: "11191513111111", A: "0E11111F111111", P: "1E11111E101010",
};
const LOGO = [
  "ww.............", "www............", "wws............", "wws..lgl.......", "wws.lggggl.....", "wws.gggggggl...",
  "wwslggg.Dggggl.", "wwlgggl...Dgggg", "wlggggggl...ggD", "wgggggggggl....", "wwggwww.ggg....", "wws.swww.......",
  "wws..ws........", "wws............", "wws............", "ss.............",
];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const TALKERS = [C.green, C.sky, C.pink, C.gold, 0xb07cff];

const mod = (n, m) => ((n % m) + m) % m;
const fold = (n, span) => ((n %= span * 2), n < span ? n : span * 2 - n);
function hash(n) {
  n = (n ^ 61) ^ (n >> 16);
  n = (n * 9) | 0;
  n ^= n >> 4;
  n = Math.imul(n, 0x27d4eb2d);
  n ^= n >> 15;
  return n & 0x7fffffff;
}
function mix(a, b, t) {
  const c = (s) => (((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) | 0;
  return (c(16) << 16) | (c(8) << 8) | c(0);
}
const wide = (s, k) => s.length * 6 * k - k;

class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d", { alpha: false });
    this.stage = 0;
    this.tick = 0;
    this.since = 0;
    this.arrive = 0;
    this.screen = 0.45;
    this.still = false;
    this.turkish = false;
  }

  /** Columns and rows of the picture; `oy` is the first row of the room that shows. */
  resize(w, h, oy = 0) {
    this.w = w;
    this.h = h;
    this.oy = oy;
    this.ox = Math.floor((w - 216) / 2);
    this.canvas.width = w;
    this.canvas.height = h;
    this.image = this.context.createImageData(w, h);
    this.out = new Uint32Array(this.image.data.buffer);
    this.pixels = new Int32Array(w * h);
    this.glows = new Uint8Array(w * h);
    this.glow = 0;
    // Distances never change, so each lamp's reach is worked out once.
    const lamp = (cx, cy, reach, squash = 1) => {
      const map = new Float32Array(w * h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const d = Math.hypot(x - this.ox - cx, (y + oy) * squash - cy) / reach;
          map[y * w + x] = d >= 1 ? 0 : 1 - d;
        }
      return map;
    };
    this.lamps = { screen: lamp(108, 56, 88), tube: lamp(108, 24, 80, 1.4), moon: lamp(30, 66, 46), sign: lamp(186, 56, 40), tower: lamp(50, 68, 34), corner: lamp(259, 50, 62) };
  }

  go(stage) {
    if (stage === this.stage) return;
    this.stage = stage;
    this.since = 0;
  }

  advance() {
    this.tick++;
    this.since++;
    this.arrive = Math.max(0, Math.min(14, this.arrive + (this.stage ? 1 : -1)));
    const goal = [0.45, 1, 1, 1, 0.3, 1][this.stage];
    this.screen += Math.max(-0.08, Math.min(0.08, goal - this.screen));
    if (this.still) {
      this.tick = 40;
      this.since = 99;
      this.arrive = this.stage ? 14 : 0;
      this.screen = goal;
    }
    this.draw();
  }

  // ------------------------------------------------------------ tools

  p(x, y, c) {
    x += this.ox;
    y -= this.oy;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const at = y * this.w + x;
    this.pixels[at] = c;
    this.glows[at] = this.glow;
  }
  r(x, y, w, h, c) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.p(i, j, c);
  }
  /** A box without its corner pixels: the round corner of this grid. */
  b(x, y, w, h, c) {
    this.r(x + 1, y, w - 2, h, c);
    this.r(x, y + 1, w, h - 2, c);
  }
  sprite(x, y, rows, colors) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] in colors) this.p(x + i, y + j, colors[row[i]]);
    });
  }
  text(x, y, s, c, k = 1) {
    for (const ch of s) {
      for (let j = 0; j < 7; j++) {
        const bits = parseInt(FONT[ch].substr(j * 2, 2), 16);
        for (let i = 0; i < 5; i++) if ((bits >> (4 - i)) & 1) this.r(x + i * k, y + j * k, k, k, c);
      }
      x += 6 * k;
    }
  }

  // ------------------------------------------------------------ the picture

  draw() {
    this.glow = 0;
    this.glows.fill(0);
    this.backdrop();
    this.sides();
    this.window();
    this.shelf();
    this.neon();
    this.sign();
    this.desk();
    this.tower();
    this.television();
    this.chat();
    this.cat(14, 75);
    if (this.arrive) this.streamer();
    this.plant();
    this.light();
    if (this.stage === 3) this.hearts();
    if (this.stage === 5) this.party();
    this.edge();
    this.show();
  }
  /** The end of the page: only the floor, the plant and the cat, whose person has gone to bed. */
  drawFloor(awake) {
    this.glow = 0;
    this.glows.fill(0);
    this.tick++;
    this.backdrop();
    this.plant();
    this.cat(100, 98, awake);
    this.light();
    this.show();
  }
  show() {
    const { pixels, out } = this;
    for (let i = 0; i < out.length; i++) {
      const c = pixels[i];
      out[i] = 0xff000000 | ((c & 255) << 16) | (c & 0xff00) | (c >> 16);
    }
    this.context.putImageData(this.image, 0, 0);
  }

  backdrop() {
    const left = -this.ox, right = this.w - this.ox;
    for (let y = this.oy; y < 98; y++)
      for (let x = left; x < right; x++) this.p(x, y, y % 8 === 0 || mod(x + ((y >> 3) % 2) * 8, 16) === 0 ? C.wallDark : C.wall);
    this.r(left, 98, this.w, 2, 0x151b21);
    for (let y = 100; y < ROOM; y++)
      for (let x = left; x < right; x++) this.p(x, y, (y - 100) % 4 === 0 || mod(x + (y >> 2) * 23, 40) === 0 ? 0x2b1c16 : 0x3a261c);
    for (let y = 104; y < 111; y++) {
      const in_ = Math.abs(107 - y);
      this.r(62 + in_, y, 92 - 2 * in_, 1, y % 3 === 0 ? C.moss : 0x1f6b0c);
    }
  }

  /** What the setup window has no room for. */
  sides() {
    const { ox } = this;
    if (ox < 28) return;
    // Poster
    this.r(-31, 26, 23, 30, C.woodDark);
    this.r(-30, 27, 21, 28, 0x241a4a);
    this.r(-30, 46, 21, 9, 0x33216e);
    this.sprite(-27, 31, LOGO, { w: C.white, s: 0xa9bdd0, g: C.green, l: 0xb6f51a, D: C.leaf });
    this.r(-26, 50, 13, 1, C.grey);
    this.r(-24, 52, 9, 1, C.steel);
    // Beanbag
    [[8, 8], [5, 14], [3, 18], [2, 21], [1, 23], [0, 25], [0, 26], [0, 27], [0, 27], [0, 27], [1, 26], [2, 24]].forEach(([x, w], j) => {
      this.r(-35 + x, 95 + j, w, 1, j < 3 ? 0x8a5fd0 : j > 9 ? 0x3d2670 : 0x6a45ad);
    });
    this.r(-26, 99, 6, 1, 0x4c3188);
    this.r(-21, 100, 5, 1, 0x4c3188);
    // Bookcase
    this.r(214, 46, 30, 62, C.woodDark);
    for (let s = 0; s < 4; s++) {
      const top = 48 + s * 15;
      this.r(216, top, 26, 13, 0x1c120d);
      for (let i = 0, x = 217; x < 239; i++) {
        const n = hash(s * 41 + i * 7), tall = 7 + (n % 5), thick = 2 + (n % 2);
        if (n % 6) this.r(x, top + 13 - tall, thick, tall, [0xb23a48, 0x3e7cb1, 0xe0b040, 0x5b8c3a, 0x8c5ba8][(n >> 4) % 5]);
        x += thick + (n % 6 ? 0 : 2);
      }
      this.r(214, top + 13, 30, 2, C.wood);
    }
    if (ox < 54) return;
    // Guitar on the wall
    this.r(-47, 32, 4, 5, C.woodDark);
    this.r(-46, 37, 2, 20, C.woodLight);
    this.b(-50, 57, 10, 9, 0xb2382f);
    this.b(-52, 64, 14, 12, 0xb2382f);
    this.r(-48, 66, 6, 2, C.white);
    this.r(-46, 57, 2, 13, C.ink);
    // Floor lamp
    this.r(258, 52, 2, 53, C.steel);
    this.r(253, 105, 12, 2, C.steel);
    this.glow = 1;
    for (let j = 0; j < 11; j++) this.r(255 - (j >> 1), 41 + j, 8 + (j >> 1) * 2, 1, j > 8 ? 0xfff0b8 : 0xf0b65a);
    this.glow = 0;
  }

  window() {
    const x = 10, y = 24, w = 44, h = 42, { tick } = this;
    this.r(x - 2, y - 2, w + 4, h + 4, C.woodDark);
    this.glow = 1;
    for (let j = 0; j < h; j++) this.r(x, y + j, w, 1, j < 12 ? 0x120f33 : j < 22 ? 0x1d1750 : j < 31 ? 0x33216e : 0x58307f);
    for (let i = 0; i < 16; i++)
      if ((((tick / 6) | 0) + i) % 7) this.p(x + (hash(i * 7) % w), y + (hash(i * 13 + 1) % 20), i % 3 ? 0x8e86c8 : C.white);
    this.b(x + 31, y + 4, 8, 8, 0xf6f0c4);
    for (const [i, j] of [[34, 6], [36, 9], [33, 9]]) this.p(x + i, y + j, 0xd8cf98);
    const cx = x + (((tick / 9) | 0) % (w + 20)) - 14;
    for (let i = 0; i < 14; i++)
      for (let j = 0; j < 3; j++)
        if (cx + i >= x && cx + i < x + w && !(j === 0 && (i < 3 || i > 9)) && !(j === 2 && i > 11)) this.p(cx + i, y + 13 + j, 0x3a3278);
    for (let b = 0; b < 7; b++) {
      const bx = x + b * 7 - 2, bh = 9 + (hash(b * 31 + 5) % 16);
      for (let j = 0; j < bh; j++)
        for (let i = 0; i < 6; i++) {
          const px = bx + i;
          if (px < x || px >= x + w) continue;
          const lit = i % 2 === 1 && j % 3 === 1 && j < bh - 1 && hash(b * 100 + i * 10 + j + ((tick / 40) | 0)) % 3;
          this.p(px, y + h - 1 - j, lit ? (hash(b + i + j) % 4 ? 0xffc85a : C.green) : 0x0d0b24);
        }
    }
    this.glow = 0;
    this.r(x + w / 2 - 1, y, 2, h, C.woodDark);
    this.r(x, y + 20, w, 1, C.woodDark);
    this.r(x - 4, y + h + 2, w + 8, 3, C.wood);
    this.r(x - 4, y + h + 2, w + 8, 1, C.woodLight);
  }

  shelf() {
    this.r(164, 40, 44, 2, C.woodLight);
    this.r(164, 42, 44, 1, C.woodDark);
    [0xb23a48, 0x3e7cb1, 0xe0b040, 0x5b8c3a, 0x8c5ba8].forEach((c, i) => this.r(167 + i * 3, 30 + (i % 2), 2, 10 - (i % 2), c));
    this.r(187, 32, 5, 4, 0xf0c24a);
    this.p(186, 33, 0xf0c24a);
    this.p(192, 33, 0xf0c24a);
    this.r(189, 36, 1, 2, 0xb98a20);
    this.r(187, 38, 5, 2, 0xb98a20);
    this.r(197, 34, 7, 6, C.leaf);
    this.r(197, 34, 7, 1, C.green);
    this.r(199, 36, 1, 2, C.ink);
    this.r(201, 36, 1, 2, C.ink);
  }

  get lit() {
    const { tick } = this;
    if (this.stage === 4) return false;
    return this.still || tick > 14 || tick === 4 || tick === 5 || (tick > 8 && tick < 11);
  }
  neon() {
    const on = this.lit, name = "KICKFLEX", long = wide(name, 2), x = (216 - long) / 2, y = 10;
    this.glow = on ? 1 : 0;
    if (on) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 2; dx++) this.text(x + dx, y + dy, name, C.moss, 2);
    else this.text(x + 1, y + 1, name, C.line, 2);
    this.text(x + 1, y, name, on ? C.green : C.steel, 2);
    this.text(x, y, name, on ? C.green : C.steel, 2);
    if (on) for (let i = x; i < x + long; i++) if (this.pixels[(y - this.oy) * this.w + i + this.ox] === C.green) this.p(i, y, 0xc4ff9e);
    this.glow = 0;
    this.r(x - 6, y + 18, long + 12, 1, on ? C.moss : C.line);
  }

  sign() {
    const live = this.stage === 5;
    const s = live ? (this.turkish ? "CANLI" : "LIVE") : this.turkish ? "KAPALI" : "OFFLINE";
    const w = wide(s, 1) + 8, x = 186 - (w >> 1), y = 50;
    this.r(x + 3, y - 4, 1, 4, C.steel);
    this.r(x + w - 4, y - 4, 1, 4, C.steel);
    this.glow = live ? 1 : 0;
    this.b(x, y, w, 13, live ? C.red : 0x5a6771);
    this.b(x + 1, y + 1, w - 2, 11, live ? (this.tick % 12 < 9 ? 0xc81f35 : C.wine) : 0x161c21);
    this.text(x + 4, y + 3, s, live ? C.white : C.grey);
    this.glow = 0;
  }

  desk() {
    const { tick } = this, on = this.stage > 0;
    this.r(6, 82, 178, 3, C.woodLight);
    this.r(6, 85, 178, 3, C.wood);
    this.r(6, 88, 178, 1, C.woodDark);
    this.r(12, 89, 5, 19, C.woodDark);
    this.r(172, 89, 5, 19, C.woodDark);
    this.r(144, 89, 26, 14, C.wood);
    this.r(144, 89, 26, 1, C.woodDark);
    this.r(145, 95, 24, 1, C.woodDark);
    this.r(155, 92, 4, 1, 0xc79a6a);
    this.r(155, 98, 4, 1, 0xc79a6a);
    if (on) {
      this.glow = 1;
      for (let i = 18; i < 142; i++) if ((i + (tick >> 1)) % 9 < 7) this.p(i, 89, i % 9 < 4 ? C.green : C.leaf);
      this.glow = 0;
    }
    this.r(91, 80, 34, 2, 0x20282f);
    for (let i = 0; i < 16; i++) this.p(92 + i * 2, 80, on && (i + tick) % 8 === 0 ? C.green : C.steel);
    this.r(130, 79, 4, 3, C.grey);
    this.r(176, 76, 6, 6, 0xd9e0da);
    this.p(182, 78, 0xd9e0da);
    this.p(182, 79, 0xd9e0da);
    this.r(177, 78, 3, 2, C.leaf);
    const steam = tick % 16 < 8 ? [[178, 73, C.grey], [179, 72, C.grey], [178, 70, C.steel]] : [[179, 74, C.grey], [178, 72, C.grey], [179, 71, C.steel]];
    for (const [x, y, c] of steam) this.p(x, y, c);
  }

  tower() {
    const on = this.stage > 0, x = 41, y = 54;
    this.r(x, y, 19, 28, C.coal);
    this.r(x, y, 19, 1, C.steel);
    this.r(x + 18, y, 1, 28, 0x232c33);
    this.r(x + 2, y + 2, 14, 24, C.ink);
    for (let f = 0; f < 2; f++) {
      const fx = x + 4, fy = y + 3 + f * 12, ring = on ? (f ? C.sky : C.green) : 0x232c33;
      this.glow = on ? 1 : 0;
      this.r(fx + 2, fy, 6, 1, ring);
      this.r(fx + 2, fy + 9, 6, 1, ring);
      this.r(fx, fy + 2, 1, 6, ring);
      this.r(fx + 9, fy + 2, 1, 6, ring);
      for (const [i, j] of [[1, 1], [8, 1], [1, 8], [8, 8]]) this.p(fx + i, fy + j, ring);
      const blade = on ? mix(ring, C.night, 0.45) : 0x1a2127;
      if (on && (this.tick + f) % 2 === 0) {
        this.r(fx + 4, fy + 2, 2, 6, blade);
        this.r(fx + 2, fy + 4, 6, 2, blade);
      } else
        for (let i = 0; i < 6; i++) {
          this.p(fx + 2 + i, fy + 2 + i, blade);
          this.p(fx + 7 - i, fy + 2 + i, blade);
        }
      this.p(fx + 4, fy + 4, on ? C.white : C.steel);
      this.p(fx + 5, fy + 5, on ? C.white : C.steel);
      this.glow = 0;
    }
  }

  // ------------------------------------------------------------ what is on

  television() {
    const x = 68, y = 34, w = 80, h = 42, { tick, since } = this;
    this.r(x + 34, y + h, 12, 4, C.steel);
    this.r(x + 26, y + h + 4, 28, 2, C.steel);
    this.b(x - 2, y - 2, w + 4, h + 4, 0x2a333b);
    this.r(x - 1, y - 1, w + 2, h + 2, C.ink);
    this.glow = 1;
    this.r(x, y, w, h, 0x05080b);
    if (this.stage === 0) {
      // The bouncing sign every old screen knew.
      this.sprite(x + fold(tick, w - 15), y + fold((tick * 2 / 3) | 0, h - 16), LOGO, { w: C.white, s: 0xa9bdd0, g: C.green, l: 0xb6f51a, D: C.leaf });
    } else if (this.stage === 1) this.app(x, y, w, h);
    else if (this.stage === 2) this.multi(x, y);
    else if (this.stage === 3) this.talk(x, y, w, h);
    else if (this.stage === 4) this.podcast(x, y, w);
    else this.studio(x, y, w, h);
    // Each change of channel passes like one on an old set.
    if (since < 4 && !this.still) for (let j = 0; j < h; j++) if ((j + since * 3) % 4 < 2) this.r(x, y + j, w, 1, j % 3 ? 0x101a16 : C.moss);
    this.glow = 0;
  }
  bar(x, y, w) {
    this.r(x, y, w, 4, 0x14191e);
    this.r(x + 2, y + 1, 7, 2, C.green);
    this.r(x + 28, y + 1, 22, 2, 0x2a333b);
  }
  /** A runner jumping over blocks, in whatever space it is given. */
  runner(gx, gy, w, h) {
    const { tick } = this, floor = h - 4;
    this.r(gx, gy, w, h, 0x1d1750);
    this.r(gx, gy + (h >> 1), w, h >> 1, 0x3a1f66);
    for (let i = 0; i < 9; i++) this.p(gx + mod(hash(i * 5) - tick, w), gy + 1 + (hash(i) % Math.max(3, h - 12)), C.white);
    this.r(gx, gy + floor, w, 4, C.leaf);
    this.r(gx, gy + floor, w, 1, C.green);
    const at = w >> 2, block = w - 1 - ((tick * 2) % (w + 15));
    if (block >= 0 && block < w - 3) this.r(gx + block, gy + floor - 4, 4, 4, C.red);
    const near = block - at + 11, jump = near > 0 && near < 24 ? [3, 6, 8, 8, 6, 3][Math.min(5, ((23 - near) / 4) | 0)] : 0;
    const px = gx + at, py = gy + floor - 6 - jump;
    this.r(px, py, 5, 4, C.gold);
    this.r(px, py + 4, 2, 2, 0xe08a20);
    this.r(px + 3, py + 4, 2, 2, 0xe08a20);
    this.p(px + 3, py + 1, C.ink);
  }
  app(x, y, w, h) {
    this.r(x, y, w, h, 0x0b0e11);
    this.bar(x, y, w);
    for (let i = 0; i < 6; i++) {
      this.r(x + 2, y + 7 + i * 6, 3, 3, i % 2 ? C.grey : C.red);
      this.r(x + 6, y + 8 + i * 6, 5, 1, C.steel);
    }
    this.runner(x + 13, y + 6, 65, 28);
    this.r(x + 13, y + 36, 65, 1, 0x2a333b);
    this.r(x + 13, y + 36, 10 + (((this.tick / 3) | 0) % 50), 1, C.green);
    this.b(x + 42, y + 38, 7, 3, C.green);
    this.r(x + 14, y + 39, 8, 1, C.steel);
    this.r(x + 66, y + 39, 11, 1, C.steel);
  }
  multi(x, y) {
    const { tick } = this, tw = 25, th = 19, main = ((this.since / 26) | 0) % 6;
    this.r(x, y, 80, 42, 0x0b0e11);
    for (let i = 0; i < 6; i++) {
      const tx = x + 1 + (i % 3) * 26 + (i % 3 === 2 ? 1 : 0), ty = y + 1 + (i > 2 ? 21 : 0);
      if (i === 0) this.runner(tx, ty, tw, th);
      else if (i === 1) {
        // A road at dusk
        this.r(tx, ty, tw, 8, 0xe8734a);
        this.r(tx, ty + 5, tw, 3, 0xffc53d);
        this.r(tx, ty + 8, tw, 11, 0x2c5a34);
        for (let j = 0; j < 11; j++) {
          const half = 2 + j;
          this.r(tx + 12 - half, ty + 8 + j, half * 2 + 1, 1, 0x3a4048);
          if ((j + tick) % 5 < 2) this.p(tx + 12, ty + 8 + j, C.white);
        }
        this.r(tx + 9 + (fold(tick >> 2, 4)), ty + 14, 5, 3, C.red);
      } else if (i === 2) {
        // Chess
        this.r(tx, ty, tw, th, 0x23303a);
        for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) this.r(tx + 4 + a * 2, ty + 1 + b * 2, 2, 2, (a + b) % 2 ? 0x769656 : 0xeeeed2);
        for (let k = 0; k < 7; k++) this.p(tx + 4 + (hash(k * 3 + ((tick / 30) | 0) * (k === 2 ? 1 : 0)) % 16), ty + 1 + (hash(k * 11) % 16), k % 2 ? C.ink : 0xb23a48);
      } else if (i === 3) {
        // Space
        this.r(tx, ty, tw, th, 0x080b1c);
        for (let k = 0; k < 12; k++) this.p(tx + (hash(k * 9) % tw), ty + mod(hash(k) + tick, th), k % 3 ? 0x5a5f8c : C.white);
        const sx = tx + 9 + fold(tick >> 1, 6);
        this.r(sx + 1, ty + 13, 1, 1, C.white);
        this.r(sx, ty + 14, 3, 2, C.sky);
        this.p(sx + 1, ty + 12 - (tick % 11), C.gold);
      } else if (i === 4) {
        // Someone talking
        this.r(tx, ty, tw, th, 0x4a2a5e);
        this.r(tx + 9, ty + 4, 7, 7, 0xe3a578);
        this.r(tx + 8, ty + 3, 9, 3, 0x2a1a12);
        this.r(tx + 6, ty + 12, 13, 7, 0x2a6f97);
      } else {
        // The sea
        this.r(tx, ty, tw, th, 0x7cc7e8);
        this.r(tx + 17, ty + 3, 4, 4, 0xfff0b8);
        this.r(tx, ty + 10, tw, 9, 0x1f6fa8);
        for (let k = 0; k < 8; k++) this.r(tx + mod(hash(k * 5) + (tick >> 2), tw - 3), ty + 11 + k, 3, 1, 0x6fb8dc);
        this.r(tx + 5, ty + 5, 1, 5, C.white);
        this.r(tx + 6, ty + 6, 3, 3, C.white);
        this.r(tx + 2, ty + 10, 8, 2, C.wine);
      }
      if (i === main) {
        this.r(tx, ty, tw, 1, C.green);
        this.r(tx, ty + th - 1, tw, 1, C.green);
        this.r(tx, ty, 1, th, C.green);
        this.r(tx + tw - 1, ty, 1, th, C.green);
      }
    }
  }
  lines(x, y, w, rows, pace) {
    for (let i = 0; i < rows; i++) {
      const n = ((this.tick / pace) | 0) + i, row = y + i * 4, long = 3 + (hash(n * 7) % (w - 11));
      this.r(x, row, 2, 2, TALKERS[hash(n * 3) % 5]);
      this.r(x + 3, row, 4, 1, TALKERS[hash(n) % 5]);
      this.r(x + 8, row, long, 1, C.grey);
      if (hash(n * 5) % 3 === 0) this.r(x + 9 + long, row - 1, 3, 3, C.gold);
      else if (hash(n * 5) % 7 === 1) this.r(x - 1, row + 2, w + 2, 1, C.moss);
    }
  }
  talk(x, y, w, h) {
    this.r(x, y, w, h, 0x0b0e11);
    this.bar(x, y, w);
    this.runner(x + 1, y + 6, 42, 24);
    // The wave rises where chat got busy.
    for (let i = 0; i < 42; i++) {
      const tall = 1 + ((Math.exp(-(((i - 27) / 5) ** 2)) * 5 + (hash(i) % 2)) | 0);
      this.r(x + 1 + i, y + 38 - tall, 1, tall, i < 33 ? C.leaf : 0x2a333b);
    }
    this.r(x + 1, y + 38, 42, 1, 0x2a333b);
    this.r(x + 1, y + 38, 33, 1, C.green);
    this.sprite(x + 26, y + 29, ["..x..", "xxxxx", ".xxx.", ".x.x."], { x: C.gold });
    this.r(x + 45, y + 4, 35, 38, 0x10161b);
    this.lines(x + 47, y + 6, 31, 9, 3);
  }
  podcast(x, y, w) {
    this.b(x + 6, y + 3, w - 12, 19, 0x182028);
    this.r(x + 9, y + 6, 9, 9, 0x33216e);
    this.r(x + 11, y + 8, 5, 5, C.gold);
    for (let i = 0; i < 24; i++) {
      const tall = this.still ? 2 + (hash(i) % 7) : 1 + ((Math.abs(Math.sin(this.tick / 3 + i * 0.7) * Math.sin(this.tick / 7 + i * 0.31)) * 9) | 0);
      this.r(x + 22 + i * 2, y + 11 - (tall >> 1), 1, tall, i < 15 ? C.green : C.steel);
    }
    this.r(x + 9, y + 18, w - 18, 1, 0x2a333b);
    this.r(x + 9, y + 18, 38, 1, C.green);
  }
  studio(x, y, w, h) {
    this.r(x, y, w, h, 0x0b0e11);
    this.r(x, y, w, 4, 0x14191e);
    this.r(x + 2, y + 1, 9, 2, C.red);
    for (let i = 0; i < 4; i++) this.r(x + 30 + i * 6, y + 1, 4, 2, [C.pink, C.gold, C.green, C.sky][i]);
    this.r(x + 1, y + 6, 36, 35, 0x10161b);
    this.lines(x + 3, y + 8, 32, 8, 2);
    this.runner(x + 39, y + 6, 40, 20);
    this.r(x + 39, y + 28, 40, 13, 0x10161b);
    for (let i = 0; i < 12; i++) {
      const tall = 2 + (hash(i * 3 + ((this.tick / 12) | 0)) % 8);
      this.r(x + 42 + i * 3, y + 40 - tall, 2, tall, i === 8 ? C.green : C.leaf);
    }
  }

  /** A small screen of its own, on the desk beside the big one. */
  chat() {
    const x = 153, y = 66, w = 18, h = 12, on = this.stage > 0;
    this.r(x + 7, y + h, 4, 3, C.steel);
    this.r(x + 4, y + h + 3, 10, 1, C.steel);
    this.b(x - 1, y - 1, w + 2, h + 2, 0x2a333b);
    this.glow = on ? 1 : 0;
    this.r(x, y, w, h, on ? 0x0e1317 : 0x05080b);
    if (on)
      for (let i = 0; i < 6; i++) {
        const n = ((this.tick / (this.stage === 5 || this.stage === 3 ? 2 : 5)) | 0) + i;
        this.r(x + 1, y + i * 2 + 1, 3, 1, TALKERS[hash(n) % 5]);
        this.r(x + 5, y + i * 2 + 1, 3 + (hash(n * 7) % 10), 1, C.grey);
      }
    this.glow = 0;
  }

  cat(x, y, awake = this.stage > 0 && this.stage !== 4) {
    const { tick } = this, fur = 0xe8893a, dark = 0xb65e1e, e = awake ? "g" : "-";
    if (this.stage === 5 && tick % 10 < 4) y -= 2;
    this.sprite(x, y, [
      "..........o...o.", "..........oo.oo.", ".oooooooooooooo.", `ooOooOooOoo${e}o${e}o.`, "ooOooOooOooopoo.", "oooooooooooowwo.", ".oooooooooooooo.",
    ], { o: fur, O: dark, "-": C.ink, g: tick % 30 === 0 ? fur : 0x9dff6e, p: 0xff9fb0, w: 0xfbe3c8 });
    const beat = ((tick / 3) | 0) % 4, sway = awake ? [1, 1, 2, 1][beat] : 1;
    this.p(x - 1, y + 4, dark);
    this.p(x - 2, y + 3, dark);
    this.p(x - 3 + (sway >> 1), y + 2, dark);
    this.p(x - 3 + sway, y + 1, fur);
    if (!awake)
      for (let i = 0; i < 2; i++) {
        const up = ((tick >> 1) + i * 7) % 14, zx = x + 17 + i * 2 + ((up / 5) | 0), zy = y - 1 - up;
        if (up > 10) continue;
        this.r(zx, zy, 3, 1, C.grey);
        this.p(zx + 1, zy + 1, C.grey);
        this.r(zx, zy + 2, 3, 1, C.grey);
      }
  }

  streamer() {
    // Rolls in from the right on the chair.
    const { tick } = this, t = this.arrive / 14, cx = 108 + Math.round((118 + Math.max(0, this.ox)) * (1 - t) * (1 - t));
    const cheer = this.stage === 5 && this.since < 60, bob = cheer ? (tick % 6 < 3 ? -2 : 0) : tick % 24 < 12 ? 0 : 1;
    const hoodie = 0x2c8f16, shade = 0x1c640c, skin = 0xe3a578, hair = 0x4a2c1a, lock = 0x643e26;
    this.r(cx - 1, 100, 3, 6, C.steel);
    this.r(cx - 9, 106, 19, 2, C.coal);
    for (const i of [-9, 0, 9]) this.p(cx + i, 108, C.grey);
    this.b(cx - 15, 73 + bob, 31, 14, hoodie);
    this.r(cx - 15, 80 + bob, 2, 7, shade);
    this.r(cx + 14, 80 + bob, 2, 7, shade);
    if (cheer)
      for (const s of [-1, 1]) {
        const ax = cx + s * 16;
        this.r(ax - 2, 60 + bob, 4, 15, hoodie);
        this.r(ax - 2, 60 + bob, 1, 15, shade);
        this.b(ax - 2, 55 + bob, 5, 5, skin);
      }
    else {
      const tap = this.stage !== 4 && tick % 4 > 1 ? 1 : 0;
      this.b(cx - 18, 76 + bob, 5, 6, hoodie);
      this.b(cx + 14, 76 + bob, 5, 6, hoodie);
      this.r(cx - 17, 79 + tap, 4, 2, skin);
      this.r(cx + 14, 80 - tap, 4, 2, skin);
    }
    this.b(cx - 11, 76, 23, 25, 0x1a2128);
    this.b(cx - 9, 78, 19, 21, 0x242d35);
    this.r(cx - 7, 79, 2, 19, C.leaf);
    this.r(cx + 6, 79, 2, 19, C.leaf);
    for (const j of [83, 88, 93]) this.r(cx - 3, j, 7, 1, 0x1a2128);
    const hy = 57 + bob;
    this.r(cx - 3, hy + 14, 7, 4, skin);
    this.r(cx - 5, hy, 11, 1, hair);
    this.r(cx - 7, hy + 1, 15, 3, hair);
    this.r(cx - 8, hy + 4, 17, 8, hair);
    this.r(cx - 7, hy + 12, 15, 2, hair);
    this.r(cx - 4, hy + 14, 9, 1, hair);
    this.r(cx - 4, hy + 3, 2, 5, lock);
    this.r(cx + 1, hy + 4, 2, 6, lock);
    this.p(cx - 6, hy + 7, lock);
    this.r(cx - 6, hy - 2, 13, 1, C.white);
    this.r(cx - 8, hy - 1, 3, 1, C.white);
    this.r(cx + 6, hy - 1, 3, 1, C.white);
    this.r(cx - 9, hy, 2, 5, C.white);
    this.r(cx + 8, hy, 2, 5, C.white);
    this.glow = 1;
    this.b(cx - 11, hy + 4, 4, 8, C.green);
    this.b(cx + 8, hy + 4, 4, 8, C.green);
    this.glow = 0;
  }

  plant() {
    this.b(191, 95, 15, 12, 0xc4683e);
    this.r(190, 94, 17, 3, 0xde8355);
    this.r(193, 107, 11, 1, 0x7e3f22);
    const s = ((this.tick / 10) | 0) % 2;
    [80, 72, 68, 73, 81].forEach((top, i) => {
      const x = 192 + i * 3, lean = i < 2 ? -1 : i > 2 ? 1 : 0;
      for (let y = top; y < 95; y++) {
        const bend = (((lean * (95 - y)) / 6) | 0) + (y < top + 6 ? s * (i % 2) : 0);
        this.r(x + bend, y, 3, 1, i % 2 ? 0x46b84a : 0x2f8f3a);
        this.p(x + bend + 1, y, 0x7be07a);
      }
    });
  }

  /** Night falls on everything that doesn't shine, in four steps mixed by a dither. */
  light() {
    const { w, h, pixels, glows, lamps } = this, tube = this.lit ? 0.55 : 0.055, live = this.stage === 5 ? 0.5 : 0, pc = this.stage ? 0.4 : 0;
    const screen = this.screen * 0.85;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const at = y * w + x;
        if (glows[at]) continue;
        const l = 0.3 + lamps.screen[at] * screen + lamps.tube[at] * tube + lamps.moon[at] * 0.6 + lamps.sign[at] * live + lamps.tower[at] * pc + lamps.corner[at] * 0.7;
        const n = Math.max(0, Math.min(4, Math.round(l * 4 + (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16 - 0.5)));
        if (n < 4) pixels[at] = mix(mix(pixels[at], C.night, 0.8), pixels[at], n / 4);
      }
  }

  hearts() {
    this.glow = 1;
    for (let i = 0; i < 4; i++) {
      const up = (this.since + i * 9) % 36;
      this.sprite(158 + i * 5 + (((up / 6) | 0) % 2), 62 - up, ["x.x", "xxx", ".x."], { x: i % 2 ? C.pink : C.red });
    }
    this.glow = 0;
  }
  party() {
    const { since } = this, paper = [C.green, C.gold, C.sky, C.pink, C.white];
    this.hearts();
    // One shower, not endless rain.
    const many = Math.round((this.w / 216) * 90);
    for (let i = 0; i < many; i++) {
      const fall = this.still ? 6 + (hash(i) % 98) : since * (1 + (i % 2)) + (hash(i) % 90) - 90;
      if (fall < 2 || fall > ROOM - 3) continue;
      this.r((hash(i * 17) % (this.w - 8)) - this.ox + 4 + ((((since / 3) | 0) + i) % 3), fall, 1 + ((((since >> 1) + i) % 2)), 1 + (i % 2), paper[i % 5]);
    }
  }

  /** The setup window's green line, between the room and the words. */
  edge() {
    this.r(-this.ox, ROOM, this.w, 1, C.green);
    this.r(-this.ox, ROOM + 1, this.w, 1, C.moss);
    for (let x = 0; x < this.w; x += 4) this.p(x - this.ox + ((this.tick >> 2) % 4), ROOM + 1, C.leaf);
  }
}
