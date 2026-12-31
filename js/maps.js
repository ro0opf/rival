'use strict';
// 맵은 "거대한 집 안". 장난감 키 1.7이 기준이고 양 팀이 공평하도록 180도로 돌려 대칭을 만든다.
class MapBuilder {
  constructor(hx, hz) { this.hx = hx; this.hz = hz; this.vis = []; this.world = new World(); this.rng = seeded(7); }
  part(mesh, x, y, z, w, h, d, c, o = {}) {
    this.vis.push({ mesh, m: Aff.trs(Aff.id(), x, y, z, o.rx || 0, o.yaw || 0, o.rz || 0), w, h, d, b: o.b ?? 0.08, c, e: o.e || 0, p: o.p || 0, t: o.t ?? 1, a: o.a ?? 1, ps: o.ps ?? 1, bg: o.bg });
  }
  // y는 바닥 높이
  box(x, y, z, w, h, d, c, o = {}) {
    this.part(BOX, x, y + h / 2, z, w, h, d, c, o);
    if (o.col !== false) this.world.addBox(x, y, z, w, h, d, o.yaw || 0, o.meta);
  }
  cyl(x, y, z, r, h, c, o = {}) {
    this.part(CYL, x, y + h / 2, z, r * 2, h, r * 2, c, o);
    if (o.col !== false) this.world.addCyl(x, y, z, o.cr || r, h, o.meta);
  }
  sph(x, y, z, w, h, d, c, o = {}) { this.part(SPH, x, y, z, w, h, d, c, o); }
  tor(x, y, z, r, tube, c, o = {}) { this.part(TOR, x, y, z, r * 2, tube, r * 2, c, { b: tube, ...o }); }
  sym(fn) { fn((x) => x, (z) => z, 0, 1); fn((x) => -x, (z) => -z, Math.PI, -1); }
  // (x,z)에서 yaw 방향(앞 = -Z)으로 올라가는 계단
  stairs(x, z, yaw, n, rise, run, w, cols, y0 = 0) {
    for (let i = 0; i < n; i++) {
      const d = (i + 0.5) * run;
      this.box(x - Math.sin(yaw) * d, y0, z - Math.cos(yaw) * d, w, rise * (i + 1), run, cols[i % cols.length], { yaw, b: 0.06 });
    }
  }
  walls() {
    const { hx, hz } = this, m = { wall: true };
    this.world.addBox(hx + 2, -1, 0, 4, 60, hz * 2 + 8, 0, m); this.world.addBox(-hx - 2, -1, 0, 4, 60, hz * 2 + 8, 0, m);
    this.world.addBox(0, -1, hz + 2, hx * 2 + 8, 60, 4, 0, m); this.world.addBox(0, -1, -hz - 2, hx * 2 + 8, 60, 4, 0, m);
  }
  room(floorC, wallC, floorP) {
    const o = { bg: true, col: false };
    this.box(0, -46, 0, 420, 2, 420, floorC, { ...o, p: floorP, ps: 0.12 });
    for (const [x, z, w, d] of [[0, -150, 320, 4], [0, 150, 320, 4], [-150, 0, 4, 320], [150, 0, 4, 320]]) this.box(x, -46, z, w, 150, d, wallC, { ...o, p: PAT.wall });
    // 햇빛 드는 창문
    for (let i = -1; i <= 1; i += 2) for (let j = 0; j < 2; j++) this.box(i * 26, 14 + j * 34, -147, 46, 30, 2, '#dff4ff', { ...o, e: 1, b: 2 });
    this.box(0, 12, -146, 5, 68, 3, '#fffaf0', o); this.box(0, 9, -145, 104, 4, 6, '#fffaf0', o);
  }
}

const MAPS = {
  desk: {
    name: '책상 위', sub: '책과 연필로 만든 요새', color: '#e9a14b', hx: 23, hz: 15.5,
    env: { skyTop: '#9fd4e6', fog: '#f3e3c4', sun: '#fff0d2', sunK: 2.1, sunDir: [0.45, 0.95, 0.4], amb: '#cfe6f2', ambK: 0.95, ground: '#d8b98e', fogR: [70, 230], extent: 62 },
    spawns: [[-20.5, -3], [-20.5, 3], [-20.5, 0], [-20.5, -6], [-20.5, 6]],
    build(b) {
      const r = b.rng, bk = ['#c9473a', '#2c7f86', '#e8b23a', '#4d6a94', '#7a9b57', '#d97a3f', '#f1e6cf', '#8f4a5b'];
      b.room('#b98f63', '#f2dfb8', PAT.wood);
      b.box(0, -1.6, 0, 66, 1.6, 46, '#d59a5c', { col: false, p: PAT.wood, ps: 0.55, b: 0.3 });
      b.box(0, 0, 0, 30, 0.03, 20, '#3f8f7f', { col: false, p: PAT.mat, b: 0.3 });
      b.walls();
      // 벽 대신 세워 둔 책
      const book = (x, z, w, h, d, yaw, c) => {
        b.box(x, 0, z, w, h, d, c, { yaw, col: false, b: 0.12 });
        const o = { yaw, col: false, b: 0.02 };
        b.box(x, h * 0.72, z, w + 0.02, 0.22, d + 0.02, '#fff3d6', o); b.box(x, h * 0.2, z, w + 0.02, 0.1, d + 0.02, '#fff3d6', o);
      };
      for (const s of [-1, 1]) {
        for (let x = -b.hx - 1.5; x < b.hx + 1.5;) { const w = 1.1 + r() * 1.3; book(x + w / 2, s * (b.hz + 1.9), w - 0.06, 4 + r() * 2.6, 3.6, 0, bk[(r() * 8) | 0]); x += w; }
        for (let z = -b.hz; z < b.hz;) { const w = Math.min(1.1 + r() * 1.3, b.hz - z + 0.01); if (w < 0.3) break; book(s * (b.hx + 1.9), z + w / 2, 3.6, 4 + r() * 2.6, w - 0.06, 0, bk[(r() * 8) | 0]); z += w; }
      }
      // 가운데 책 탑
      b.box(0, 0, 0, 10, 0.8, 8, '#4d6a94', { yaw: 0.04 }); b.box(0, 0.8, 0, 8.8, 0.8, 7, '#e8b23a', { yaw: -0.05 }); b.box(0, 1.6, 0, 8, 0.8, 6, '#c9473a', { yaw: 0.03 });
      b.cyl(0, 2.4, 0, 1.35, 2.3, '#f7efe0', { b: 0.15 }); b.cyl(0, 4.55, 0, 1.18, 0.16, '#6b3f2a', { col: false, b: 0.02 });
      b.tor(1.55, 3.6, 0, 0.55, 0.16, '#f7efe0', { rx: Math.PI / 2 }); b.cyl(0, 3.1, 0, 1.37, 0.5, '#2c7f86', { col: false, b: 0.02 });
      b.sym((X, Z, a) => {
        b.stairs(X(-7.4), Z(1.4), a - Math.PI / 2, 4, 0.5, 0.85, 2.6, ['#ffd84d', '#ff8f6b', '#8ed1b2', '#ffc1cf']);
        // 접착 메모지 묶음 (출발 지점 가림막)
        b.box(X(-16.6), 0, Z(0), 1.8, 2.3, 5, '#ffd84d', { b: 0.05 }); b.box(X(-16.6), 2.3, Z(0), 1.8, 0.12, 5, '#fff0a6', { yaw: 0.06, col: false, b: 0.02 });
        // 필통 고지대 + 자 다리
        b.box(X(-12.3), 0, Z(-9.6), 8, 2.2, 3.8, '#2c7f86', { b: 0.35 }); b.box(X(-12.3), 1.05, Z(-9.6), 8.04, 0.14, 3.84, '#f1e6cf', { col: false, b: 0.02 });
        b.sph(X(-8.2), 1.12, Z(-9.6), 0.5, 0.35, 0.5, '#e8b23a');
        b.stairs(X(-19), Z(-9.6), a - Math.PI / 2, 4, 0.55, 0.72, 2.6, ['#f1e6cf', '#d97a3f']);
        b.box(X(-5.9), 2.22, Z(-5.6), 8.8, 0.18, 1.8, '#f4cf73', { yaw: a - 0.675, p: PAT.ruler, ps: 3, b: 0.04 });
        // 연필꽂이
        b.cyl(X(-9.6), 0, Z(7), 1.6, 3.4, '#7a9b57', { b: 0.12 }); b.cyl(X(-9.6), 3.28, Z(7), 1.42, 0.16, '#3c4b2d', { col: false, b: 0.02 });
        [['#ffcf3f', 0.12, 0.1], ['#e4572e', -0.14, 0.05], ['#3c8dbc', 0.03, -0.16]].forEach(([c, rx, rz], i) => {
          const px = X(-9.6 + (i - 1) * 0.7), pz = Z(7 + (i % 2) * 0.5 - 0.2);
          b.part(CYL, px, 4, pz, 0.5, 4.2, 0.5, c, { rx, rz, b: 0.03 }); b.part(CYL, px, 6.1, pz, 0.48, 0.05, 0.48, '#f2c79c', { rx, rz });
        });
        // 지우개
        b.box(X(-14), 0, Z(6.2), 3, 1.45, 1.6, '#f7f3ea', { yaw: a + 0.4, b: 0.25 }); b.box(X(-14), 0, Z(6.2), 1.7, 1.47, 1.63, '#3a6ea5', { yaw: a + 0.4, b: 0.06, col: false });
        b.box(X(-6), 0, Z(11.6), 1.7, 1.45, 3, '#ff9aa2', { yaw: a - 0.2, b: 0.3 });
        // 누운 연필: 낮은 엄폐물
        const yw = a + 0.16; b.part(CYL, X(-13.2), 0.45, Z(11.7), 0.9, 6.4, 0.9, '#ffcf3f', { yaw: yw, rz: Math.PI / 2, b: 0.03 });
        const ex = (d) => [X(-13.2 + Math.cos(0.16) * d), Z(11.7 - Math.sin(0.16) * d)];
        let [tx, tz] = ex(3.75); b.part(CYL, tx, 0.45, tz, 0.9, 1.1, 0.9, '#f2c79c', { yaw: yw, rz: -Math.PI / 2, t: 0.12, b: 0.01 });
        [tx, tz] = ex(-3.45); b.part(CYL, tx, 0.45, tz, 0.92, 0.5, 0.92, '#ff9aa2', { yaw: yw, rz: Math.PI / 2, b: 0.12 });
        b.world.addBox(X(-13.2), 0, Z(11.7), 7.4, 0.9, 0.9, yw);
        // 딱풀
        b.cyl(X(-4.6), 0, Z(-12), 0.9, 2.5, '#fffaf0', { b: 0.1 }); b.cyl(X(-4.6), 2.5, Z(-12), 0.95, 0.9, '#e4572e', { b: 0.12 }); b.cyl(X(-4.6), 0.8, Z(-12), 0.92, 0.9, '#ffd84d', { col: false, b: 0.02 });
        // 클립과 주사위
        b.box(X(-17.6), 0, Z(12.4), 1.5, 1.5, 1.5, '#fffaf0', { yaw: 0.5, b: 0.3, p: PAT.dots, ps: 1.3 });
        b.box(X(-1.5), 0, Z(-8.2), 1.5, 1.2, 1.5, '#d97a3f', { yaw: 0.3, b: 0.2 });
      });
    },
  },

  snack: {
    name: '간식 식탁', sub: '팬케이크 탑을 차지해요', color: '#e4572e', hx: 22, hz: 16,
    env: { skyTop: '#a8dcd9', fog: '#ffe6cf', sun: '#fff0d6', sunK: 1.75, sunDir: [-0.5, 0.95, 0.35], amb: '#d9eef0', ambK: 1, ground: '#e0b9a0', fogR: [70, 230], extent: 62 },
    spawns: [[-19.5, 0], [-19.5, 3], [-19.5, -3], [-19.5, 6], [-19.5, -6]],
    build(b) {
      const r = b.rng;
      b.room('#c79f7b', '#bfe3da', PAT.check);
      b.box(0, -1.4, 0, 64, 1.4, 48, '#d9594c', { col: false, p: PAT.check, ps: 0.5, b: 0.3 });
      b.walls();
      // 가장자리: 과자 울타리
      const cr = ['#e7b667', '#d99a4e', '#f0cf8d'];
      for (const s of [-1, 1]) {
        for (let i = 0; i < 17; i++) b.box(-b.hx - 1 + i * 2.88, 0, s * (b.hz + 1), 2.7, 2.6 + r() * 1.5, 1.7, cr[i % 3], { col: false, p: PAT.waffle, ps: 1.6, b: 0.2 });
        for (let i = 0; i < 12; i++) b.box(s * (b.hx + 1), 0, -b.hz + 0.2 + i * 2.88, 1.7, 2.6 + r() * 1.5, 2.7, cr[(i + 1) % 3], { col: false, p: PAT.waffle, ps: 1.6, b: 0.2 });
      }
      // 가운데 접시와 팬케이크 탑
      b.cyl(0, 0, 0, 6.6, 0.4, '#f7f7f2', { b: 0.18 }); b.tor(0, 0.42, 0, 6.2, 0.1, '#4aa3a2');
      b.cyl(0, 0.4, 0, 4.1, 0.75, '#d9964a', { b: 0.3 }); b.cyl(0.15, 1.15, 0.1, 3.8, 0.75, '#e2a558', { b: 0.3 }); b.cyl(-0.1, 1.9, 0, 3.6, 0.7, '#d9964a', { b: 0.3 });
      b.cyl(0, 2.57, 0, 2.7, 0.08, '#8a4a1f', { col: false, b: 0.03 }); b.box(0, 2.6, 0, 1.5, 1.1, 1.5, '#ffe27a', { yaw: 0.5, b: 0.18 });
      b.sym((X, Z, a) => {
        b.stairs(X(-7.4), Z(-1), a - Math.PI / 2, 5, 0.5, 0.85, 2.4, ['#6b3f2a', '#7d4b32']);
        // 우유갑
        const mk = (x, z, c, yw) => {
          b.box(X(x), 0, Z(z), 2.6, 3.6, 2.6, '#fffdf5', { yaw: a + yw, b: 0.08 }); b.box(X(x), 1, Z(z), 2.64, 1.3, 2.64, c, { yaw: a + yw, col: false, b: 0.04 });
          b.part(BOX, X(x), 4.2, Z(z), 2.6, 1.2, 2.6, c, { yaw: a + yw, t: 0.25, b: 0.04 }); b.part(BOX, X(x), 5, Z(z), 1.9, 0.6, 0.25, '#fffdf5', { yaw: a + yw, b: 0.04 });
        };
        mk(-15.4, 2.2, '#3c8dbc', 0.2); mk(-6.5, -11.6, '#e88aa0', -0.3);
        // 쿠키 더미
        b.cyl(X(-11.6), 0, Z(-3.4), 1.7, 0.5, '#d9a566', { p: PAT.cookie, b: 0.18 }); b.cyl(X(-11.4), 0.5, Z(-3.2), 1.6, 0.5, '#cf9a5a', { p: PAT.cookie, b: 0.18 }); b.cyl(X(-11.7), 1, Z(-3.5), 1.6, 0.5, '#d9a566', { p: PAT.cookie, b: 0.18 });
        // 도넛
        b.tor(X(-9.4), 0.75, Z(6.2), 1.5, 0.75, '#e0a45e'); b.tor(X(-9.4), 0.93, Z(6.2), 1.5, 0.68, '#f58fa8');
        for (let i = 0; i < 14; i++) { const t = i * 0.45, q = 1.5 + Math.sin(i * 7) * 0.35; b.box(X(-9.4) + Math.cos(t) * q, 1.5 - Math.abs(q - 1.5) * 0.3, Z(6.2) + Math.sin(t) * q, 0.24, 0.1, 0.1, ['#ffd84d', '#4aa3a2', '#fffdf5'][i % 3], { yaw: i, col: false, b: 0.04 }); }
        b.world.addCyl(X(-9.4), 0, Z(6.2), 2.2, 1.45);
        // 도시락 고지대 + 막대과자 다리
        b.box(X(-13.6), 0, Z(-11), 7, 2.3, 4.2, '#4aa3a2', { b: 0.3 }); b.box(X(-13.6), 2.3, Z(-13), 7, 1, 0.3, '#f6c453', { b: 0.08 });
        b.stairs(X(-20.1), Z(-10.8), a - Math.PI / 2, 5, 0.46, 0.6, 2.8, ['#e7b667', '#d99a4e']);
        b.box(X(-6.6), 2.28, Z(-6.2), 9.4, 0.22, 1.8, '#d99a4e', { yaw: a - 0.72, b: 0.09, p: PAT.waffle, ps: 1.5 });
        // 음료 캔
        b.cyl(X(-3), 0, Z(9.4), 1.3, 3.8, '#e4572e', { b: 0.2 }); b.cyl(X(-3), 1.3, Z(9.4), 1.32, 1.2, '#fffdf5', { col: false, b: 0.02 }); b.cyl(X(-3), 3.72, Z(9.4), 1.12, 0.14, '#c7ced4', { col: false, b: 0.04 });
        b.part(CYL, X(-2.7), 4.5, Z(9.4), 0.22, 1.9, 0.22, '#ffd84d', { rz: 0.2, b: 0.02 });
        // 초콜릿 벽과 블루베리
        b.box(X(-14.5), 0, Z(10), 5.4, 1.25, 1.5, '#6b3f2a', { yaw: a + 0.12, p: PAT.waffle, ps: 0.9, b: 0.1 });
        for (const [x, z, s] of [[-18, 12.2, 1.5], [-16.8, 13.4, 1.2], [-7.5, 12.8, 1.6]]) { b.sph(X(x), s / 2, Z(z), s, s, s, '#4a5fa5'); b.world.addCyl(X(x), 0, Z(z), s * 0.45, s * 0.9); }
      });
    },
  },

  bath: {
    name: '욕실 항구', sub: '스펀지를 밟으면 슈웅!', color: '#3f9fc4', hx: 22, hz: 15.5,
    env: { skyTop: '#8ecbe8', fog: '#dff3f2', sun: '#fff8e6', sunK: 1.7, sunDir: [0.4, 0.95, -0.45], amb: '#d5eef8', ambK: 1.05, ground: '#b9d6d8', fogR: [70, 230], extent: 60 },
    spawns: [[-19.5, 0], [-19.5, 3], [-19.5, -3], [-19.5, 5.5], [-19.5, -5.5]],
    build(b) {
      const r = b.rng;
      b.room('#7fb6bd', '#cfe9ee', PAT.tile);
      b.box(0, -1.4, 0, 64, 1.4, 48, '#bfd6d6', { col: false, p: PAT.tile, ps: 0.5, b: 0.3 });
      b.walls();
      // 가장자리: 둥글게 만 수건
      const tc = ['#f2856d', '#fff3df', '#4aa3a2', '#f6c453', '#7fb8d6'];
      for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
        for (let i = 0; i < 9; i++) b.part(CYL, -b.hx + 1.4 + i * 5.2, 0.95 + k * 1.75, s * (b.hz + 1.1), 1.9, 5, 1.9, tc[(i + k * 2) % 5], { rz: Math.PI / 2, p: PAT.fuzz, b: 0.3 });
        for (let i = 0; i < 7; i++) b.part(CYL, s * (b.hx + 1.1), 0.95 + k * 1.75, -b.hz + 1.2 + i * 5.2, 1.9, 5, 1.9, tc[(i + k + 2) % 5], { rx: Math.PI / 2, p: PAT.fuzz, b: 0.3 });
      }
      // 가운데 물웅덩이 (느려짐)
      b.world.water.push({ x: 0, z: 0, w: 12, d: 11, y: 0.35 });
      b.box(0, 0.02, 0, 12, 0.02, 11, '#2f86a8', { col: false, b: 0.01 }); b.box(0, 0.05, 0, 12, 0.27, 11, '#59c1dc', { col: false, a: 0.62, p: PAT.water, b: 0.02 });
      for (const s of [-1, 1]) { b.box(0, 0, s * 5.7, 12.8, 0.45, 0.45, '#ffffff', { b: 0.2 }); b.box(s * 6.2, 0, 0, 0.45, 0.45, 11.4, '#ffffff', { b: 0.2 }); }
      // 장난감 배
      b.box(0, 0, 0, 5.4, 1, 2.8, '#e4572e', { b: 0.4 }); b.box(0, 1, 0, 2.6, 1.2, 1.9, '#fff3df', { b: 0.15 }); b.cyl(0.4, 2.2, 0, 0.45, 1, '#f6c453', { b: 0.08 }); b.cyl(0.4, 2.9, 0, 0.47, 0.25, '#e4572e', { col: false, b: 0.03 });
      for (const s of [-1, 1]) for (let i = -1; i < 2; i++) b.part(CYL, i * 0.75, 1.6, s * 0.96, 0.42, 0.06, 0.42, '#2f86a8', { rx: Math.PI / 2, b: 0.02 });
      b.sym((X, Z, a) => {
        // 비누 계단과 욕조 선반, 칫솔 다리
        b.stairs(X(-18.5), Z(-10.6), a - Math.PI / 2, 5, 0.48, 0.7, 3, ['#ffc1cf', '#c9e8a8', '#ffe39a', '#bfe0f2']);
        b.box(X(-11.8), 0, Z(-10.6), 6.4, 2.4, 4.2, '#7fb8d6', { b: 0.35 }); b.box(X(-11.8), 2.4, Z(-12.6), 6.4, 0.9, 0.3, '#ffffff', { b: 0.1 });
        b.box(X(-2.4), 2.4, Z(-10.2), 12.8, 0.22, 1.7, '#4aa3a2', { b: 0.1 });
        for (let i = 0; i < 4; i++) b.box(X(2.1 + i * 0.6), 2.62, Z(-10.75), 0.42, 0.75, 0.42, i % 2 ? '#ffffff' : '#7fb8d6', { b: 0.06 });
        b.cyl(X(4.1), 0, Z(-10.2), 1.25, 2.4, '#fff3df', { b: 0.15 });
        // 통통 스펀지
        b.box(X(-8.7), 0, Z(-4.6), 2.8, 0.75, 2.2, '#ffd84d', { yaw: a + 0.3, b: 0.2, p: PAT.cookie, ps: 0.01, meta: { bounce: 13.2 } }); b.box(X(-8.7), 0, Z(-4.6), 2.84, 0.28, 2.24, '#58a65c', { yaw: a + 0.3, b: 0.12, col: false });
        // 샴푸 통
        const bt = (x, z, c, w) => { b.cyl(X(x), 0, Z(z), w, 3.1, c, { b: 0.45 }); b.cyl(X(x), 3.1, Z(z), w * 0.4, 0.6, '#ffffff', { b: 0.08 }); b.box(X(x) + 0.3, 3.7, Z(z), 1.3, 0.28, 0.5, '#ffffff', { col: false, b: 0.1 }); b.cyl(X(x), 1, Z(z), w * 1.01, 1.1, '#fff3df', { col: false, b: 0.02 }); };
        bt(-15.2, 1.4, '#f2856d', 1.3); bt(-7.2, 9.4, '#8ccf9b', 1.15);
        // 두루마리 휴지
        const tp = (x, z, y = 0) => { b.cyl(X(x), y, Z(z), 1.35, 1.35, '#fffdf8', { b: 0.12, p: PAT.fuzz, ps: 0.3 }); b.cyl(X(x), y + 1.3, Z(z), 0.45, 0.07, '#a88058', { col: false, b: 0.01 }); };
        tp(-11.6, 5.2); tp(-14, 6.5); tp(-16.6, 11.6); tp(-2.6, 12.6);
        // 접은 수건
        b.box(X(-12.4), 0, Z(11.4), 4, 0.55, 2.8, '#f2856d', { p: PAT.fuzz, b: 0.25 }); b.box(X(-12.4), 0.55, Z(11.4), 3.8, 0.55, 2.7, '#fff3df', { p: PAT.fuzz, b: 0.25 });
        // 오리 장난감
        b.sph(X(-9.4), 0.7, Z(0.4), 2.2, 1.5, 1.6, '#ffd23f', { yaw: a }); b.sph(X(-10.1), 1.75, Z(0.4), 1.15, 1.1, 1.1, '#ffd23f', { yaw: a }); b.sph(X(-10.75), 1.65, Z(0.4), 0.55, 0.22, 0.5, '#f28a2e', { yaw: a });
        for (const s of [-1, 1]) b.sph(X(-10.45), 1.95, Z(0.4 + s * 0.38), 0.16, 0.2, 0.12, '#2b2a33'); b.world.addCyl(X(-9.5), 0, Z(0.4), 0.95, 1.4);
      });
    },
  },

  range: {
    name: '연습장', sub: '모든 무기를 써 봐요', color: '#7a9b57', hx: 17, hz: 21, hidden: true,
    env: { skyTop: '#a5d8ef', fog: '#fbeed2', sun: '#ffefd2', sunK: 1.6, sunDir: [0.4, 0.95, 0.5], amb: '#d8ebf2', ambK: 1, ground: '#dcc39a', fogR: [70, 230], extent: 60 },
    spawns: [[0, 17]],
    build(b) {
      const cs = ['#e4572e', '#f6c453', '#4aa3a2', '#3c8dbc', '#7a9b57', '#ff9aa2'];
      b.room('#c39b6d', '#f6e3bd', PAT.wood);
      b.box(0, -1.4, 0, 60, 1.4, 60, '#9cc7a4', { col: false, p: PAT.dots, ps: 0.4, b: 0.3 }); b.walls();
      for (const s of [-1, 1]) {
        for (let i = 0; i < 12; i++) b.box(-b.hx - 0.4 + i * 3.16, 0, s * (b.hz + 1.3), 3, 3, 2.4, cs[(i + (s > 0 ? 2 : 0)) % 6], { col: false, b: 0.3 });
        for (let i = 0; i < 14; i++) b.box(s * (b.hx + 1.3), 0, -b.hz + 0.4 + i * 3.16, 2.4, 3, 3, cs[(i + 1) % 6], { col: false, b: 0.3 });
      }
      b.box(0, 0, 11.5, 12, 0.45, 1, '#d59a5c', { p: PAT.wood, b: 0.12 });
      for (const [i, z] of [6, 0, -6, -13].entries()) for (let k = 0; k < 3; k++) b.box(-14.8 + k * 0.01, 0.02 + k * 0.01, z, 1.6, 0.03, 0.3, cs[i], { col: false, b: 0.01 });
      b.box(-9, 0, -16.5, 7, 1.1, 4, '#4aa3a2', { b: 0.2 }); b.box(9, 0, -16.5, 7, 2.1, 4, '#e4572e', { b: 0.2 }); b.box(5, 0, -14, 2, 1.1, 2, '#f6c453', { b: 0.2 });
      b.stairs(13.5, 6, 0, 5, 0.5, 1, 3, cs); b.box(13.5, 0, -1.2, 3, 2.5, 4.4, '#7a9b57', { b: 0.2 });
      b.box(-13, 0, 9, 2.6, 0.75, 2.6, '#ffd84d', { b: 0.2, meta: { bounce: 13 } }); b.box(-13, 0, 9, 2.64, 0.28, 2.64, '#58a65c', { col: false, b: 0.12 });
    },
  },
};

// 블록 짓기 마당. 블록은 BlockWorld가 따로 들고 있다.
MAPS.build = {
  name: '블록 마당', sub: '마음껏 쌓고 만들어요', color: '#7ecb6f', hx: BN / 2, hz: BN / 2, hidden: true,
  env: { skyTop: '#8fd0f2', fog: '#e4f3f2', sun: '#fff3da', sunK: 1.5, sunDir: [0.5, 0.95, 0.55], amb: '#d2e6f2', ambK: 0.92, ground: '#c9dcb4', fogR: [80, 240], extent: 66 },
  spawns: [[0, 14]],
  build(b) {
    const cs = ['#ef4b3f', '#ff9a3c', '#ffd93b', '#4cbf6b', '#5cc0f0', '#9a6be0'], r = b.rng, h = BN / 2;
    b.room('#c39b6d', '#c4e2ea', PAT.wood); b.box(0, -1.4, 0, 72, 1.4, 72, '#5f9c5d', { col: false, p: PAT.fuzz, ps: 0.3, b: 0.3 }); b.box(0, -0.3, 0, BN, 0.32, BN, '#6cab62', { col: false, p: PAT.mat, b: 0.01 }); b.walls();
    // 울타리: 커다란 장난감 블록
    let i = 0; for (const s of [-1, 1]) for (let k = -h - 1; k <= h + 1; k += 2) { const t = 1 + ((r() * 3) | 0) * 0.5; b.box(k, 0, s * (h + 1.1), 1.94, t, 1.94, cs[i++ % 6], { col: false, b: 0.16 }); if (Math.abs(k) < h) b.box(s * (h + 1.1), 0, k, 1.94, t, 1.94, cs[(i + 3) % 6], { col: false, b: 0.16 }); }
    for (const [x, z, s] of [[-30, -27, 7], [29, -30, 6], [31, 26, 5], [-29, 28, 6]]) { b.box(x, 0, z, s, s, s, cs[i++ % 6], { col: false, b: 0.5, yaw: 0.3 }); b.box(x + 1, s, z, s * 0.6, s * 0.6, s * 0.6, cs[i++ % 6], { col: false, b: 0.4, yaw: 0.8 }); }
  },
};

const MapCache = {};
function loadMap(id) {
  if (!MapCache[id]) {
    const d = MAPS[id], b = new MapBuilder(d.hx, d.hz); d.build(b);
    MapCache[id] = { id, def: d, vis: b.vis, world: b.world, nav: new Nav(b.world, d.hx - 0.6, d.hz - 0.6), hx: d.hx, hz: d.hz, env: d.env };
  }
  return MapCache[id];
}
