'use strict';
// 봇: 보고 → 다가가고 → 겨누고 → 쏜다. 난이도는 반응 속도, 조준 오차, 연사 습관으로 조절한다.
class Bot {
  constructor(f, g, d) { this.f = f; this.g = g; this.d = d; f.spMul = d.sp; this.reset(); }
  reset() {
    Object.assign(this, { t: rand(0.2), path: null, pi: 0, target: null, vis: false, seenT: 0, last: null, lastT: -99, repath: 0, strafe: pick([-1, 1]), strafeT: 0, ex: 0, ey: 0, tx: 0, ty: 0, errT: 0, burstT: rand(0.4), burstOn: true, stuck: 0, px: 0, pz: 0, idle: rand(0.8), detour: 0, dash: 0, wall: null, wallT: 0 });
  }

  see(e) {
    const f = this.f, g = this.g; if (f.blindT > 0) return false;
    if (g.smoked(f.x, f.eye, f.z, e.x, e.center(), e.z)) return false;
    const w = g.map.world; return w.clear(f.x, f.eye, f.z, e.x, e.y + e.h - 0.35, e.z) || w.clear(f.x, f.eye, f.z, e.x, e.center(), e.z);
  }

  think(dt) {
    const f = this.f, g = this.g, d = this.d;
    let best = null, bs = 1e9, bv = false;
    for (const e of g.fighters) {
      if (e.team === f.team || !e.alive) continue;
      const dist = hyp(e.x - f.x, e.y - f.y, e.z - f.z), off = Math.abs(angDiff(f.yaw, yawTo(e.x - f.x, e.z - f.z)));
      const aware = e === this.target || off < 1.75 || dist < 5 || g.time - e.lastFire < 0.7 || f.lastHurtBy === e;
      const v = aware && this.see(e), s = dist - (v ? 40 : 0) - (e === this.target ? 4 : 0);
      if (s < bs) { bs = s; best = e; bv = v; }
    }
    if (best !== this.target) this.seenT = 0;
    this.target = best;
    if (bv) { this.last = { x: best.x, y: best.y, z: best.z }; this.lastT = g.time; } else if (g.time - this.lastT > 0.35) this.seenT = 0;
    this.vis = bv; this.dist = best ? hyp(best.x - f.x, best.y - f.y, best.z - f.z) : 99;
    if (!best) return;
    // 상대가 블록 뒤에 숨었으면 그 블록을 쏴서 부순다
    if (bv) this.wallT = 0; else if (this.wallT <= 0 && this.last && g.time - this.lastT < 6) this.block(this.last.x - f.x, this.last.y + 0.9 - f.eye, this.last.z - f.z, 24);

    // 무기 고르기
    const I = f.I, p = f.w[0], s = f.w[1]; I.slot = -1; I.reload = false; I.util = false;
    if (!g.lockSlots) {
      const near = this.dist < 2.6;
      if (bv && near && (f.slot === 2 || Math.random() < 0.1)) I.slot = 2;
      else if (bv && (p.mag <= 0 || p.reload > 0) && s.mag > 0 && this.dist < 16) I.slot = 1;
      else if (f.slot !== 0 && (!bv || p.mag > 0 || s.mag <= 0) && !(f.slot === 1 && bv && s.mag > 0 && p.mag <= 0)) I.slot = 0;
      if (!bv && f.slot < 2 && f.S.mag < f.W.mag * 0.5 && g.time - this.lastT > 0.8) I.reload = true;
    }
    if (f.utilCd <= 0) {
      const u = f.loadout[3];
      if (u === 'bandage') { if (f.hp < 55 && Math.random() < 0.3) I.util = true; }
      else if (bv && this.seenT > d.react + 0.4 && this.dist > 5 && this.dist < 17 && Math.random() < d.util * 0.1) I.util = true;
    }
    // 길 찾기
    this.repath -= dt;
    if (this.repath <= 0 && this.detour <= 0) {
      const fresh = this.last && g.time - this.lastT < 5, to = bv ? best : fresh ? this.last : best, j = bv || fresh ? 0 : 3.5;
      this.path = g.map.nav.path(f.x, f.y, f.z, clamp(to.x + rand(-j, j), -g.map.hx + 1, g.map.hx - 1), to.y, clamp(to.z + rand(-j, j), -g.map.hz + 1, g.map.hz - 1)); this.pi = 1; this.repath = bv ? 0.9 : 1.6 + rand(1);
    }
  }

  block(dx, dy, dz, max) { const f = this.f, l = hyp(dx, dy, dz) || 1, h = this.g.map.world.ray(f.x, f.eye, f.z, dx / l, dy / l, dz / l, Math.min(max, l)); if (h && h.col && h.col.zone) { this.wall = h.col.zone; this.wallT = 1.2; } }
  open(dx, dz, r = 1.5) {
    const f = this.f, x = f.x + dx * r, z = f.z + dz * r, n = this.g.map.nav.near(x, f.y, z);
    return n && hyp(n.x - x, n.z - z) < 0.95 && Math.abs(n.y - f.y) < 0.8;
  }

  update(dt) {
    const f = this.f, g = this.g, d = this.d, I = f.I;
    I.jump = false; I.slide = this.dash > 0; this.dash -= dt; I.fire = false; I.alt = false; I.mx = I.mz = 0; I.quick = false;
    if (!f.alive || !g.canMove) return;
    this.t -= dt; if (this.t <= 0) { this.t = 0.11 + rand(0.05); this.think(0.135); }
    const e = this.target; if (this.vis) this.seenT += dt;
    let wx = 0, wz = 0, faceX = null, faceY = 0;
    this.strafeT -= dt; if (this.strafeT <= 0) { this.strafeT = rand(0.55, 1.5); if (Math.random() < 0.65) this.strafe *= -1; if (d.sp < 0.9 && Math.random() < 0.3) this.strafe *= 0.01; else this.strafe = Math.sign(this.strafe); }

    const pref = f.W.pref || 10, follow = () => {
      const P2 = this.path; if (!P2 || this.pi >= P2.length) return false;
      let n = P2[this.pi];
      while (n && hyp(n.x - f.x, n.z - f.z) < 0.6 && Math.abs(n.y - f.y) < 1) n = P2[++this.pi];
      if (!n) return false;
      const dx = n.x - f.x, dz = n.z - f.z, l = hyp(dx, dz) || 1; wx = dx / l; wz = dz / l;
      if (n.y > f.y + STEP && l < 1.5 && f.grounded) I.jump = true;
      return true;
    };
    if (e && this.vis) {
      const dx = (e.x - f.x), dz = (e.z - f.z), l = hyp(dx, dz) || 1, ux = dx / l, uz = dz / l;
      if (this.dist > pref * 1.3 && follow()) { wx += -uz * this.strafe * 0.45; wz += ux * this.strafe * 0.45; }
      else {
        const rad = f.slot === 2 ? 1 : this.dist < pref * 0.55 ? -0.8 : this.dist > pref ? 0.4 : 0;
        wx = ux * rad - uz * this.strafe; wz = uz * rad + ux * this.strafe;
        const wl = hyp(wx, wz); if (wl > 0.2 && !this.open(wx / wl, wz / wl)) { this.strafe *= -1; wx = wz = 0; }
      }
      if (f.grounded && Math.random() < d.jump * dt) I.jump = true;
      if (f.grounded && Math.random() < d.slide * dt) this.dash = 0.5;
    } else if (this.idle > 0) this.idle -= dt;
    else if (!follow()) this.repath = Math.min(this.repath, 0.1);
    else if (Math.random() < d.slide * dt * 0.7) this.dash = 0.5;

    // 막혔을 때 빠져나오기
    if (hyp(wx, wz) > 0.3) {
      this.stuck += dt;
      if (this.stuck > 0.7) { if (hyp(f.x - this.px, f.z - this.pz) < 0.45) { this.block(wx, -0.75, wz, 2.6); I.jump = true; this.detour = 0.5; this.dx = rand(-1, 1); this.dz = rand(-1, 1); this.repath = 0; } this.stuck = 0; this.px = f.x; this.pz = f.z; }
    }
    if (this.detour > 0) { this.detour -= dt; wx = this.dx; wz = this.dz; }

    // 겨누기
    this.errT -= dt;
    if (this.errT <= 0) { this.errT = rand(0.25, 0.55); const k = d.err * lerp(1.5, 0.75, clamp(this.seenT / 2.5, 0, 1)) * DEG, a = rand(TAU), r = Math.sqrt(Math.random()) * k; this.tx = Math.cos(a) * r; this.ty = Math.sin(a) * r * 0.6; this.aimHead = Math.random() < d.head; }
    this.ex = damp(this.ex, this.tx, 7, dt); this.ey = damp(this.ey, this.ty, 7, dt);
    let off = 9; this.wallT -= dt; const wall = !this.vis && this.wallT > 0 && this.wall.hp > 0 ? this.wall : null;
    if (wall) { const dx = wall.x - f.x, dy = wall.y + 0.5 - f.eye, dz = wall.z - f.z; faceX = yawTo(dx, dz); faceY = Math.atan2(dy, hyp(dx, dz)); off = Math.abs(angDiff(f.yaw, faceX)) + Math.abs(f.pitch - faceY); if (off < 0.2 && !(f.W.splash && hyp(dx, dz) < 3.2)) I.fire = f.W.charge ? f.S.charge < 0.96 : this.burstOn; }
    else if (e && (this.vis || g.time - this.lastT < 1.5)) {
      const W = f.W, q = this.vis ? e : this.last; let ax = q.x, ay = q.y + (this.aimHead ? e.h - 0.4 : e.h * 0.5), az = q.z;
      if (W.kind === 'proj' && this.vis) {
        const v = PROJ[W.proj].v, tt = this.dist / v; ax += e.vx * tt * 0.8; az += e.vz * tt * 0.8;
        if (W.proj === 'arrow') ay += 6 * tt * tt; if (W.proj === 'ice') ay += 4.5 * tt * tt; if (W.proj === 'firework') ay += 2 * tt * tt; if (W.proj === 'rocket') ay = e.y + 0.4;
      }
      const dx = ax - f.x, dy = ay - f.eye, dz = az - f.z, Y = yawTo(dx, dz), Pp = Math.atan2(dy, hyp(dx, dz));
      faceX = Y + this.ex; faceY = Pp + this.ey; off = Math.abs(angDiff(f.yaw, Y)) * Math.cos(Pp) + Math.abs(f.pitch - Pp);
    } else if (hyp(wx, wz) > 0.2) { faceX = yawTo(wx, wz) + Math.sin(g.time * 1.3 + f.x) * 0.25; faceY = 0; }
    if (faceX !== null) { const mx = d.turn * DEG * dt; f.yaw += clamp(angDiff(f.yaw, faceX) * Math.min(1, 11 * dt), -mx, mx); f.pitch += clamp((faceY - f.pitch) * Math.min(1, 11 * dt), -mx, mx); }

    // 쏘기
    this.burstT -= dt; if (this.burstT <= 0) { this.burstOn = !this.burstOn; this.burstT = (this.burstOn ? d.on : d.off) * rand(0.7, 1.3); }
    if (e && this.vis && this.seenT > d.react) {
      const W = f.W, tol = Math.atan(1 / Math.max(1, this.dist)) + d.err * DEG;
      if (f.slot === 2) I.fire = this.dist < W.reach + 0.4;
      else if (W.charge) I.fire = f.S.charge < 0.96;
      else if (off < tol && (this.burstOn || W.rate < 2.6) && !(W.splash && this.dist < 3.2) && !(W.proj === 'paint' && this.dist > 10)) I.fire = true;
      if (W.scope || (this.dist > 14 && W.zoom > 1.2)) I.alt = true;
    }
    const wl = hyp(wx, wz); if (wl > 1) { wx /= wl; wz /= wl; }
    I.mz = -Math.sin(f.yaw) * wx - Math.cos(f.yaw) * wz; I.mx = Math.cos(f.yaw) * wx - Math.sin(f.yaw) * wz;
  }
}

// 연습장 표적: 쏘지 않고, 몇몇은 좌우로 왔다 갔다 한다
class Dummy {
  constructor(f, g, o) { this.f = f; this.g = g; this.o = o; }
  reset() {}
  update() { const I = this.f.I, o = this.o; I.mx = I.mz = 0; if (!this.f.alive) return; this.f.yaw = Math.PI; if (o.move) I.mx = clamp((o.x + Math.sin(this.g.time * o.sp) * o.move - this.f.x) * -1.2, -1, 1); if (o.hop && Math.sin(this.g.time * 2 + o.x) > 0.97) I.jump = true; else I.jump = false; }
}
