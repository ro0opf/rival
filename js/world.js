'use strict';
// 충돌(회전 상자 + 세로 원기둥)과 봇 길찾기 격자
class World {
  constructor() { this.cols = []; this.water = []; }
  // 경기마다 따로 쓰는 사본. 경기 중에 세운 벽이 다음 판에 남지 않는다.
  copy() { const w = new World(); w.cols = this.cols.slice(); w.water = this.water; return w; }

  addBox(x, y0, z, w, h, d, yaw = 0, meta = {}) {
    this.cols.push({ k: 0, x, z, y0, y1: y0 + h, hx: w / 2, hz: d / 2, c: Math.cos(yaw), s: Math.sin(yaw), rad: hyp(w, d) / 2, ...meta });
  }
  addCyl(x, y0, z, r, h, meta = {}) { this.cols.push({ k: 1, x, z, y0, y1: y0 + h, r, rad: r, ...meta }); }

  // 원(x,z,r)과 물체의 수평 거리 관계. 겹치면 밀어낼 방향과 깊이를 돌려준다.
  overlap(c, x, z, r) {
    const dx = x - c.x, dz = z - c.z;
    if (dx * dx + dz * dz > (c.rad + r) * (c.rad + r)) return null;
    if (c.k === 1) {
      const d = hyp(dx, dz) || 1e-5;
      return { nx: dx / d, nz: dz / d, pen: c.r + r - d };
    }
    const lx = c.c * dx - c.s * dz, lz = c.s * dx + c.c * dz;
    const qx = clamp(lx, -c.hx, c.hx), qz = clamp(lz, -c.hz, c.hz);
    let ex = lx - qx, ez = lz - qz, pen;
    const d = hyp(ex, ez);
    if (d > r) return null;
    if (d > 1e-5) { ex /= d; ez /= d; pen = r - d; }
    else {
      const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz);
      if (px < pz) { ex = Math.sign(lx) || 1; ez = 0; pen = px + r; } else { ex = 0; ez = Math.sign(lz) || 1; pen = pz + r; }
    }
    return { nx: c.c * ex + c.s * ez, nz: -c.s * ex + c.c * ez, pen };
  }

  pushOut(p, r, y0, y1) {
    let hit = null, l = this.cols.filter((c) => c.y1 > y0 && c.y0 < y1 && (c.x - p.x) ** 2 + (c.z - p.z) ** 2 < (c.rad + r + 0.5) ** 2);
    if (l.some((c) => c.zone)) { const d = (c) => (c.zone ? (c.x - p.x) ** 2 + (c.z - p.z) ** 2 : -1); l = l.sort((a, b) => d(a) - d(b)); } // 나란히 쌓은 블록은 가까운 것부터 밀어내야 걸리지 않는다
    for (let k = 0; k < 2; k++) for (const c of l) {
      const o = this.overlap(c, p.x, p.z, r);
      if (o && o.pen > 0) { p.x += o.nx * o.pen; p.z += o.nz * o.pen; hit = o; }
    }
    return hit;
  }
  // 발밑에서 가장 높은 바닥
  floorAt(x, z, r, yMax) {
    let y = 0, col = null;
    for (const c of this.cols) if (c.y1 > y && c.y1 <= yMax && !c.ghost) { const o = this.overlap(c, x, z, r); if (o && o.pen > 0) { y = c.y1; col = c; } }
    return { y, col };
  }
  ceilAt(x, z, r, yMin) {
    let y = 1e9;
    for (const c of this.cols) if (c.y0 >= yMin && c.y0 < y) { const o = this.overlap(c, x, z, r); if (o && o.pen > 0) y = c.y0; }
    return y;
  }
  inWater(x, y, z) { return this.water.some((w) => y < w.y && Math.abs(x - w.x) < w.w / 2 && Math.abs(z - w.z) < w.d / 2); }

  ray(ox, oy, oz, dx, dy, dz, max, forShots = true) {
    let best = max, nx = 0, ny = 0, nz = 0, col = null, hit = false;
    if (dy < -1e-6) { const t = -oy / dy; if (t >= 0 && t < best) { best = t; ny = 1; nx = nz = 0; hit = true; } }
    for (const c of this.cols) {
      if (forShots && c.wall) continue;
      const cx = c.x - ox, cz = c.z - oz, hl = dx * dx + dz * dz;
      const tc = hl > 1e-9 ? clamp((cx * dx + cz * dz) / hl, 0, best) : 0;
      const ex = cx - dx * tc, ez = cz - dz * tc;
      if (ex * ex + ez * ez > c.rad * c.rad) continue;
      let t0 = 0, t1 = best, ax = 0, ay = 0, az = 0, ok = true;
      const slab = (o, d, lo, hi, set) => {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) ok = false; return; }
        let a = (lo - o) / d, b = (hi - o) / d, sg = -1;
        if (a > b) { const t = a; a = b; b = t; sg = 1; }
        if (a > t0) { t0 = a; set(sg); }
        if (b < t1) t1 = b;
        if (t0 > t1) ok = false;
      };
      slab(oy, dy, c.y0, c.y1, (s) => { ax = 0; ay = s; az = 0; });
      if (!ok) continue;
      if (c.k === 0) {
        const lx = -(c.c * cx - c.s * cz), lz = -(c.s * cx + c.c * cz);
        const vx = c.c * dx - c.s * dz, vz = c.s * dx + c.c * dz;
        slab(lx, vx, -c.hx, c.hx, (s) => { ax = c.c * s; ay = 0; az = -c.s * s; });
        if (ok) slab(lz, vz, -c.hz, c.hz, (s) => { ax = c.s * s; ay = 0; az = c.c * s; });
      } else {
        const b = -(cx * dx + cz * dz), q = cx * cx + cz * cz - c.r * c.r;
        if (hl < 1e-9) { if (q > 0) ok = false; }
        else {
          const D = b * b - hl * q;
          if (D < 0) ok = false;
          else {
            const s = Math.sqrt(D), a = (-b - s) / hl, e = (-b + s) / hl;
            if (a > t0) { t0 = a; ax = (ox + dx * a - c.x) / c.r; ay = 0; az = (oz + dz * a - c.z) / c.r; }
            if (e < t1) t1 = e;
            if (t0 > t1) ok = false;
          }
        }
      }
      if (ok && t0 < best && t0 > 0) { best = t0; nx = ax; ny = ay; nz = az; col = c; hit = true; }
    }
    return hit ? { t: best, nx, ny, nz, col } : null;
  }
  clear(ax, ay, az, bx, by, bz) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, d = hyp(dx, dy, dz) || 1e-5;
    const h = this.ray(ax, ay, az, dx / d, dy / d, dz / d, d);
    return !h || h.t > d - 0.05;
  }
}

// ── 블록 짓기 ──
// p: 무늬, ps: 무늬 크기, e: 빛나는 정도, a: 투명한 정도, bounce: 밟으면 튀어 오르는 힘
const BLOCKS = [null,
  { name: '잔디', c: '#7ecb6f', p: 16 }, { name: '흙', c: '#b98a5e', p: 13 }, { name: '돌', c: '#b4bac2', p: 17 }, { name: '모래', c: '#f3dc9c', p: 13 }, { name: '눈', c: '#fdfeff', p: 13 }, { name: '나무', c: '#d59a5c', p: 1, ps: 3 }, { name: '벽돌', c: '#d9694c', p: 15 }, { name: '나뭇잎', c: '#4fa35a', p: 13 },
  { name: '빨강', c: '#ef4b3f' }, { name: '주황', c: '#ff9a3c' }, { name: '노랑', c: '#ffd93b' }, { name: '초록', c: '#4cbf6b' }, { name: '하늘', c: '#5cc0f0' }, { name: '파랑', c: '#3d74d9' }, { name: '보라', c: '#9a6be0' }, { name: '분홍', c: '#ff9cc2' },
  { name: '까망', c: '#3b3a47' }, { name: '유리', c: '#9fdcfb', a: 0.45 }, { name: '무지개', c: '#ff9f3f', p: 18, e: 0.35 }, { name: '불빛', c: '#ffe58a', e: 0.95 }, { name: '통통이', c: '#ff7fb0', p: 5, ps: 2, bounce: 14.5 }, { name: '쿠키', c: '#dca968', p: 7, ps: 1.3 }, { name: '초콜릿', c: '#75452f', p: 11, ps: 2 }, { name: '물방울', c: '#3fb8b0', p: 5, ps: 2 },
];
const BN = 40, BH = 24, REACH = 7; // 가로세로 칸 수, 높이, 손이 닿는 거리
// 경기에서 쌓는 블록(무기 '척척 블록'): 장전할 때마다 바뀌는 모양, 튼튼함, 한 사람이 쌓을 수 있는 수, 닿는 거리
const STACK = [7, 6, 22, 19, 24, 11, 13, 16], BLK_HP = 60, BLK_MAX = 40, BLK_REACH = 6;
const DEFAULT_BAR = [1, 6, 7, 18, 9, 11, 19, 21];

// 한 칸이 1인 블록으로 된 세계. 둘레의 고정된 물체는 World가, 블록은 가까운 칸만 찾아서 처리한다.
class BlockWorld extends World {
  constructor(base) { super(); this.cols = base.cols.slice(); this.water = base.water; this.data = new Uint8Array(BN * BN * BH); this.box = new Map(); }
  inside(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < BN && y < BH && z < BN; }
  at(x, y, z) { return this.inside(x, y, z) ? this.data[(y * BN + z) * BN + x] : 0; }
  set(x, y, z, id) { if (this.inside(x, y, z)) this.data[(y * BN + z) * BN + x] = id; }
  col(x, y, z) {
    const id = this.at(x, y, z); if (!id) return null; const k = (y * BN + z) * BN + x; let c = this.box.get(k);
    if (!c) { c = { k: 0, x: x - BN / 2 + 0.5, z: z - BN / 2 + 0.5, y0: y, y1: y + 1, hx: 0.5, hz: 0.5, c: 1, s: 0, rad: 0.7072, cell: [x, y, z] }; this.box.set(k, c); }
    c.bounce = BLOCKS[id].bounce || 0; return c;
  }
  // (x,z) 둘레 r 안에서 y0~y1에 걸친 블록들. 가까운 것부터 밀어내야 이어진 벽을 매끄럽게 탄다.
  near(x, z, r, y0, y1) {
    const h = BN / 2, l = []; for (let i = Math.floor(x - r + h); i <= x + r + h; i++) for (let k = Math.floor(z - r + h); k <= z + r + h; k++) for (let j = Math.max(0, Math.floor(y0)); j < y1 && j < BH; j++) { const c = this.col(i, j, k); if (c) l.push(c); }
    return l.sort((a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - (b.x - x) ** 2 - (b.z - z) ** 2);
  }
  mix(list, fn) { const b = this.cols; this.cols = b.concat(list); const r = fn(); this.cols = b; return r; }
  pushOut(p, r, y0, y1) { return this.mix(this.near(p.x, p.z, r + 0.3, y0, y1), () => super.pushOut(p, r, y0, y1)); }
  floorAt(x, z, r, yMax) { return this.mix(this.near(x, z, r, 0, yMax), () => super.floorAt(x, z, r, yMax)); }
  ceilAt(x, z, r, yMin) { return this.mix(this.near(x, z, r, yMin, BH), () => super.ceilAt(x, z, r, yMin)); }
  ray(ox, oy, oz, dx, dy, dz, max, forShots) {
    const far = super.ray(ox, oy, oz, dx, dy, dz, max, forShots), lim = far ? far.t : max, p = [ox + BN / 2, oy, oz + BN / 2], d = [dx, dy, dz], c = p.map(Math.floor), st = d.map(Math.sign), dt = d.map((v) => (v ? Math.abs(1 / v) : 1e9)), nx = p.map((v, i) => (d[i] > 0 ? c[i] + 1 - v : d[i] < 0 ? v - c[i] : 1e9) * dt[i]);
    for (let n = 0; n < 160; n++) { // 빛이 지나는 칸을 하나씩 따라간다
      const a = nx[0] < nx[1] ? (nx[0] < nx[2] ? 0 : 2) : nx[1] < nx[2] ? 1 : 2, t = nx[a]; if (t > lim) break; c[a] += st[a]; nx[a] += dt[a];
      if (this.at(c[0], c[1], c[2])) { const m = [0, 0, 0]; m[a] = -st[a]; return { t, nx: m[0], ny: m[1], nz: m[2], col: this.col(c[0], c[1], c[2]) }; }
    }
    return far;
  }
  count() { let n = 0; for (const v of this.data) if (v) n++; return n; }
  // 저장과 전송용 글자. 블록 종류가 a~z, 뒤의 숫자는 이어진 개수. 아무리 복잡해도 칸 수(38400자)를 넘지 않는다.
  pack() {
    const D = this.data; let s = '', end = D.length; while (end && !D[end - 1]) end--;
    for (let i = 0; i < end;) { let n = 1; while (i + n < end && D[i + n] === D[i]) n++; const c = String.fromCharCode(97 + D[i]); s += n < 3 ? c.repeat(n) : c + n; i += n; }
    return s;
  }
  load(s) {
    const D = this.data; D.fill(0); let i = 0;
    for (const m of String(s || '').matchAll(/([a-z])(\d{0,5})/g)) { const id = m[1].charCodeAt(0) - 97, n = Math.min(+m[2] || 1, D.length - i); D.fill(BLOCKS[id] ? id : 0, i, i + n); i += n; if (i >= D.length) break; }
  }
}
// 처음 열면 보이는 본보기: 집, 나무, 무지개 문, 통통이 길
function sampleBlocks() {
  const w = new BlockWorld(new World()), B = (x, y, z, id) => w.set(x, y, z, id), box = (x0, y0, z0, x1, y1, z1, id) => { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) B(x, y, z, id); };
  box(16, 0, 13, 22, 3, 18, 7); box(17, 0, 14, 21, 3, 17, 0); for (const x of [16, 22]) for (const z of [13, 18]) box(x, 0, z, x, 3, z, 6);
  box(19, 0, 18, 19, 1, 18, 0); for (const x of [17, 21]) box(x, 1, 18, x, 2, 18, 18); for (const x of [16, 22]) box(x, 1, 15, x, 2, 16, 18); box(18, 1, 13, 20, 2, 13, 18);
  for (let i = 0; i < 4; i++) box(15 + i, 4 + i, 12 + i, 23 - i, 4 + i, 19 - i, i % 2 ? 10 : 9); box(16, 4, 13, 22, 4, 18, 0); box(17, 5, 14, 21, 5, 17, 0); box(16, 4, 13, 22, 4, 18, 6); B(19, 3, 15, 20);
  for (let z = 19; z < 30; z++) B(19, 0, z, 0); for (const x of [17, 21]) { box(x, 0, 21, x, 1, 21, 6); B(x, 2, 21, 20); }
  for (const [x, z] of [[9, 16], [12, 25]]) { box(x, 0, z, x, 3, z, 6); box(x - 1, 4, z - 1, x + 1, 4, z + 1, 8); box(x - 2, 3, z - 1, x + 2, 3, z + 1, 8); box(x - 1, 3, z - 2, x + 1, 3, z + 2, 8); box(x, 0, z, x, 3, z, 6); box(x, 5, z, x, 5, z, 8); }
  for (let x = 24; x < 40; x++) for (let y = 0; y < 12; y++) { const r = Math.hypot(x - 31.5, y + 0.5); if (r >= 3 && r < 8.5) { const k = Math.floor((8.5 - r) / 0.92); B(x, y, 14, [9, 10, 11, 12, 13, 15][Math.min(5, k)]); } }
  [[27, 22], [30, 22], [33, 22]].forEach(([x, z], i) => { B(x, 0, z, 21); box(x - 1, 0, z - 3, x + 1, i, z - 2, 24); });
  return w.pack();
}

class Nav {
  constructor(world, hx, hz) {
    this.w = world; this.nx = Math.floor(hx) * 2 + 1; this.nz = Math.floor(hz) * 2 + 1;
    this.ox = -Math.floor(hx); this.oz = -Math.floor(hz);
    this.nodes = []; this.cells = [];
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
      const x = this.ox + i, z = this.oz + j, list = [];
      const tops = [0]; let bouncy = false;
      for (const c of world.cols) { const o = world.overlap(c, x, z, 0.05); if (o && o.pen > 0 && !c.wall) { if (c.bounce) bouncy = true; tops.push(c.y1); } }
      if (!bouncy) for (const y of new Set(tops)) {
        if (y > 6) continue;
        let free = true;
        for (const c of world.cols) if (c.y1 > y + 0.5 && c.y0 < y + 1.7) { const o = world.overlap(c, x, z, 0.45); if (o && o.pen > 0) { free = false; break; } }
        if (free) { const n = { i: this.nodes.length, x, y, z, ci: i, cj: j, out: [] }; this.nodes.push(n); list.push(n); }
      }
      this.cells.push(list);
    }
    const at = (i, j) => (i < 0 || j < 0 || i >= this.nx || j >= this.nz ? [] : this.cells[j * this.nx + i]);
    for (const n of this.nodes) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      if (di && dj) { // 모서리 끼임 방지
        const f = (m) => m.some((q) => Math.abs(q.y - n.y) < 0.6);
        if (!f(at(n.ci + di, n.cj)) || !f(at(n.ci, n.cj + dj))) continue;
      }
      for (const m of at(n.ci + di, n.cj + dj)) {
        const up = m.y - n.y, len = di && dj ? 1.41 : 1;
        if (up <= 0.55 && up >= -0.55) n.out.push({ to: m, c: len, jump: false });
        else if (di && dj) continue;
        else if (up > 0.55 && up <= 1.3) n.out.push({ to: m, c: len + 2.2, jump: true });
        else if (up < 0 && up > -6) n.out.push({ to: m, c: len + 0.6, jump: false });
      }
    }
    // 시작점에서 갈 수 없는 칸은 버린다
    const start = this.near(hx - 3, 0, 0), seen = new Set([start]), q = [start];
    while (q.length) for (const e of q.pop().out) if (!seen.has(e.to)) { seen.add(e.to); q.push(e.to); }
    this.reach = [...seen];
    this.ok = seen;
    this.g = new Float32Array(this.nodes.length); this.from = new Int32Array(this.nodes.length); this.mark = new Int32Array(this.nodes.length); this.run = 0;
  }
  near(x, y, z) {
    const ci = Math.round(x) - this.ox, cj = Math.round(z) - this.oz;
    let best = null, bd = 1e9;
    for (let r = 0; r < 5 && (!best || r < 2); r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
      const a = ci + i, b = cj + j; if (a < 0 || b < 0 || a >= this.nx || b >= this.nz) continue;
      for (const n of this.cells[b * this.nx + a]) {
        if (this.ok && !this.ok.has(n)) continue;
        const d = hyp(n.x - x, n.z - z) + Math.abs(n.y - y) * 2; if (d < bd) { bd = d; best = n; }
      }
    }
    return best;
  }
  path(ax, ay, az, bx, by, bz) {
    const s = this.near(ax, ay, az), e = this.near(bx, by, bz); if (!s || !e) return null;
    const run = ++this.run, g = this.g, from = this.from, mark = this.mark;
    const heap = [], put = (n, f) => {
      let i = heap.length; heap.push([f, n]);
      while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    const take = () => {
      const t = heap[0], l = heap.pop();
      if (heap.length) {
        heap[0] = l; let i = 0;
        for (;;) { let m = i; const a = 2 * i + 1, b = a + 1; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; }
      }
      return t;
    };
    const H = (n) => hyp(n.x - e.x, n.z - e.z);
    g[s.i] = 0; from[s.i] = -1; mark[s.i] = run; put(s, H(s));
    while (heap.length) {
      const [f, n] = take();
      if (n === e) break;
      if (f > g[n.i] + H(n) + 0.001) continue;
      for (const l of n.out) {
        const c = g[n.i] + l.c, i = l.to.i;
        if (mark[i] !== run || c < g[i]) { mark[i] = run; g[i] = c; from[i] = n.i; put(l.to, c + H(l.to)); }
      }
    }
    if (mark[e.i] !== run) return null;
    const out = []; for (let i = e.i; i >= 0; i = from[i]) out.push(this.nodes[i]);
    return out.reverse();
  }
}
