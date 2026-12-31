'use strict';
// 공통 수학 도구. 각도는 라디안, 앞쪽은 -Z, 위쪽은 +Y.
const TAU = Math.PI * 2, DEG = Math.PI / 180;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const angDiff = (from, to) => {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
const ease = (t) => t * t * (3 - 2 * t);
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// 맵 모양이 매번 같도록 씨앗이 있는 난수
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _hex = new Map();
function hex(h) {
  if (typeof h !== 'string') return h;
  let c = _hex.get(h);
  if (!c) {
    const n = parseInt(h.slice(1), 16);
    c = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    _hex.set(h, c);
  }
  return c;
}

// 3x4 아핀 행렬 (행 우선)
const Aff = {
  id: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]),
  // 회전 순서: Ry * Rx * Rz
  trs(o, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    const cy = Math.cos(ry), sY = Math.sin(ry), cx = Math.cos(rx), sX = Math.sin(rx), cz = Math.cos(rz), sZ = Math.sin(rz);
    o[0] = (cy * cz + sY * sX * sZ) * sx; o[1] = (-cy * sZ + sY * sX * cz) * sy; o[2] = sY * cx * sz; o[3] = x;
    o[4] = cx * sZ * sx; o[5] = cx * cz * sy; o[6] = -sX * sz; o[7] = y;
    o[8] = (-sY * cz + cy * sX * sZ) * sx; o[9] = (sY * sZ + cy * sX * cz) * sy; o[10] = cy * cx * sz; o[11] = z;
    return o;
  },
  mul(o, a, b) {
    for (let r = 0; r < 12; r += 4) {
      const a0 = a[r], a1 = a[r + 1], a2 = a[r + 2], a3 = a[r + 3];
      o[r] = a0 * b[0] + a1 * b[4] + a2 * b[8];
      o[r + 1] = a0 * b[1] + a1 * b[5] + a2 * b[9];
      o[r + 2] = a0 * b[2] + a1 * b[6] + a2 * b[10];
      o[r + 3] = a0 * b[3] + a1 * b[7] + a2 * b[11] + a3;
    }
    return o;
  },
  pt(a, x, y, z) {
    return {
      x: a[0] * x + a[1] * y + a[2] * z + a[3],
      y: a[4] * x + a[5] * y + a[6] * z + a[7],
      z: a[8] * x + a[9] * y + a[10] * z + a[11],
    };
  },
};

// 4x4 행렬 (열 우선, GL용)
const Mat4 = {
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
  persp(fovy, asp, n, f) {
    const t = 1 / Math.tan(fovy / 2), d = 1 / (n - f);
    return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * d, -1, 0, 0, 2 * f * n * d, 0]);
  },
  ortho(w, h, n, f) {
    return new Float32Array([2 / w, 0, 0, 0, 0, 2 / h, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]);
  },
  // 강체 아핀의 역행렬 = 보기 행렬
  view(a) {
    const x = a[3], y = a[7], z = a[11];
    return new Float32Array([
      a[0], a[1], a[2], 0, a[4], a[5], a[6], 0, a[8], a[9], a[10], 0,
      -(a[0] * x + a[4] * y + a[8] * z), -(a[1] * x + a[5] * y + a[9] * z), -(a[2] * x + a[6] * y + a[10] * z), 1,
    ]);
  },
};

const dirFrom = (yaw, pitch) => ({
  x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch),
});
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const hyp = Math.hypot;
