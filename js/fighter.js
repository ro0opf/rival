'use strict';
// 사람과 봇이 함께 쓰는 캐릭터. 조종 의도(I)만 다르고 규칙은 똑같다.
const BODY_R = 0.42, BODY_H = 1.75, SLIDE_H = 1.0, STEP = 0.56, GRAV = 23, JUMP = 9, RUN = 7.2, HOOK_FLY = 0.14;

function rayCyl(ox, oy, oz, dx, dy, dz, cx, cz, r, y0, y1) {
  const px = ox - cx, pz = oz - cz, a = dx * dx + dz * dz, b = px * dx + pz * dz, c = px * px + pz * pz - r * r;
  let t0 = 0, t1 = 1e9;
  if (a < 1e-9) { if (c > 0) return -1; } else { const D = b * b - a * c; if (D < 0) return -1; const s = Math.sqrt(D); t0 = (-b - s) / a; t1 = (-b + s) / a; }
  if (Math.abs(dy) < 1e-9) { if (oy < y0 || oy > y1) return -1; } else { let u = (y0 - oy) / dy, v = (y1 - oy) / dy; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v); }
  return t1 < 0 || t0 > t1 ? -1 : Math.max(0, t0);
}
function raySph(ox, oy, oz, dx, dy, dz, x, y, z, r) {
  const px = ox - x, py = oy - y, pz = oz - z, b = px * dx + py * dy + pz * dz, D = b * b - (px * px + py * py + pz * pz - r * r);
  if (D < 0) return -1; const t = -b - Math.sqrt(D); return t < 0 ? (-b + Math.sqrt(D) > 0 ? 0 : -1) : t;
}

const drawBlock = (solid, glass, m, id) => { const b = BLOCKS[id] || BLOCKS[1]; R.push(b.a ? glass : solid, CUBE, m, 1, 1, 1, 0, hex(b.c), b.e || 0, 20 + (b.p || 0), 1, b.a ? 0.55 : 1, b.ps || 1); };

class Fighter {
  constructor(game, o) {
    this.g = game; this.name = o.name; this.team = o.team; this.animal = o.animal; this.color = o.color; this.isPlayer = !!o.isPlayer; this.dummy = o.dummy;
    // 사람(human)은 이 기기에서 조종하거나(isPlayer) 휴대폰에서 조종한다(remote). 도움과 난이도는 사람마다 다르다.
    this.remote = !!o.remote; this.human = this.isPlayer || this.remote; this.assist = o.assist ?? 1; this.diffId = o.diffId || 'normal'; this.kit = o.loadout.slice(); this.pending = null; this.ep = 0; this.blk = 1; this.inq = []; this.budget = 0.2; this.ack = -1;
    this.loadout = o.loadout.slice(); this.I = { mx: 0, mz: 0, jump: false, slide: false, fire: false, alt: false, reload: false, util: false, quick: false, slot: -1 };
    this.kos = 0; this.outs = 0; this.dealt = 0; this.relay = 0; this.nodes = { head: Aff.id(), fl: Aff.id(), fr: Aff.id(), key: Aff.id() };
    this.spawn(0, 0, 0, 0);
  }
  spawn(x, y, z, yaw) {
    this.ep++; // 몇 번째 등장인지. 이전 등장 때의 조작이 뒤늦게 와도 섞이지 않는다.
    Object.assign(this, { x, y, z, vx: 0, vy: 0, vz: 0, yaw, pitch: 0, hp: 100, alive: true, grounded: true, crouch: false, slideT: 0, sliding: false, slideCd: 0, coyote: 0, jbuf: 0, stepOff: 0,
      slot: 0, swapT: 0, quickBack: -1, ads: 0, bloom: 0, kickP: 0, kickZ: 0, utilCd: 0, healT: 0, hook: null, slowT: 0, slowK: 1, blindT: 0, shieldT: 0, blocking: false, dashCd: 0, dashT: 0, swingT: 9, swingHit: true,
      koT: 0, walk: 0, fly: false, hurtT: 9, flash: 0, h: BODY_H, lastFire: -9, lastHurtBy: null, sinceHurt: 9, squash: 0, slidP: false, streak: this.streak || 0 });
    this.arm();
  }
  arm() { if (this.g.mode !== 'build') this.blk = STACK[0]; this.w = this.loadout.map((id) => ({ id, mag: WEAPONS[id].mag || 0, cd: 0, reload: 0, charge: 0, spin: 0, spinA: 0, burst: 0, burstT: 0 })); }
  get W() { return WEAPONS[this.w[this.slot].id]; }
  get S() { return this.w[this.slot]; }
  get eye() { return this.y + (this.h > 1.4 ? 1.45 : 0.78 + (this.h - SLIDE_H) * 0.9) + this.stepOff; }
  center() { return this.y + this.h * 0.5; }

  hitTest(ox, oy, oz, dx, dy, dz, max, grow = 1) {
    const hy = this.y + this.h - 0.42;
    const th = raySph(ox, oy, oz, dx, dy, dz, this.x, hy, this.z, 0.4 * (1 + (grow - 1) * 0.6));
    const tb = rayCyl(ox, oy, oz, dx, dy, dz, this.x, this.z, 0.4 * grow, this.y, hy - 0.22);
    if (th >= 0 && th < max && (tb < 0 || th <= tb + 0.15)) return { t: th, head: true };
    if (tb >= 0 && tb < max) return { t: tb, head: false };
    return null;
  }

  update(dt) {
    const I = this.I, g = this.g, w = g.map.world, W = this.W, S = this.S;
    if (!this.alive) { this.koT += dt; return; }
    this.sinceHurt += dt; this.hurtT += dt; this.slideCd -= dt; this.dashCd -= dt; this.utilCd = Math.max(0, this.utilCd - dt); this.shieldT -= dt; this.blindT = Math.max(0, this.blindT - dt); this.flash = Math.max(0, this.flash - dt * 6);
    this.slowT -= dt; if (this.slowT <= 0) this.slowK = 1;
    if (this.healT > 0) { this.healT -= dt; this.hp = Math.min(100, this.hp + 50 * dt); }
    if (this.human && this.diffId === 'easy' && this.sinceHurt > 5) this.hp = Math.min(100, this.hp + 9 * dt);
    this.stepOff = damp(this.stepOff, 0, 16, dt); this.squash = damp(this.squash, 0, 9, dt);

    // ── 이동 ──
    const water = w.inWater(this.x, this.y, this.z), adsOn = I.alt && this.slot < 2 && S.reload <= 0 && W.kind !== 'block';
    this.ads = damp(this.ads, adsOn ? 1 : 0, 14, dt); this.blocking = !!(W.block && I.alt && this.swingT > 0.3);
    let sp = RUN * (W.move || 1) * this.slowK * (water ? 0.72 : 1) * lerp(1, 0.62, this.ads) * (this.blocking ? 0.6 : 1) * (this.spMul || 1);
    if (W.fireMove && S.spin > 0.4) sp *= W.fireMove;
    let wx = -Math.sin(this.yaw) * I.mz + Math.cos(this.yaw) * I.mx, wz = -Math.cos(this.yaw) * I.mz - Math.sin(this.yaw) * I.mx;
    const wl = hyp(wx, wz); if (wl > 1) { wx /= wl; wz /= wl; }
    const hs = () => hyp(this.vx, this.vz);
    const make = g.mode === 'build'; if (make && I.quick && !this.quickHeld) { this.fly = !this.fly; this.sliding = false; if (this.fly) this.vy = 6; g.sfx(this.fly ? 'jump' : 'swap', this, 0.6); }
    const wantSlide = I.slide && !this.slidP && !this.fly; this.slidP = I.slide; if (wantSlide) this.slideBuf = 0.35; this.slideBuf = (this.slideBuf || 0) - dt;
    if (this.slideBuf > 0 && this.grounded && !this.sliding && this.slideCd <= 0 && (hs() > 3 || wl > 0.3)) {
      const d = wl > 0.3 ? [wx / Math.min(1, wl), wz / Math.min(1, wl)] : [this.vx / hs(), this.vz / hs()], v = Math.max(hs(), sp) + 4.4 * this.slowK;
      this.vx = d[0] * v; this.vz = d[1] * v; this.sliding = true; this.slideT = 0; this.slideBuf = 0; g.sfx('slide', this, 0.6);
      for (let i = 0; i < 6; i++) g.puff(this.x, this.y + 0.1, this.z, '#fff3df', 0.25, 0.5);
    }
    const hk = this.hook, pull = hk && !hk.miss && hk.age > HOOK_FLY;
    if (hk) { const a0 = hk.age; hk.age += dt; if (hk.miss) { if (hk.age > 0.5) this.hook = null; } else if (a0 <= HOOK_FLY && hk.age > HOOK_FLY) { g.burst(hk.x, hk.y, hk.z, '#ff8f6b', 10, 3.5, 0.13); g.sfx('tick', this, 0.8); } }
    if (this.fly) { // 날기: 점프로 올라가고 슬라이딩으로 내려간다
      const k = 1 - Math.exp(-9 * dt); this.vx += (wx * 11 - this.vx) * k; this.vz += (wz * 11 - this.vz) * k; this.vy += (((I.jump ? 1 : 0) - (I.slide ? 1 : 0)) * 8 - this.vy) * k; if (this.y > BH + 8) this.vy = Math.min(0, this.vy); this.grounded = false;
    } else if (this.sliding) {
      this.slideT += dt; const v = hs(), nv = Math.max(0, v - (7.5 + this.slideT * 5) * dt);
      if (v > 0) { this.vx *= nv / v; this.vz *= nv / v; }
      this.vx += wx * 7 * dt; this.vz += wz * 7 * dt;
      if (this.slideT > 0.95 || nv < 4.4 || (!I.slide && this.slideT > 0.3)) { this.sliding = false; this.slideCd = 0.3; }
    } else if (this.dashT > 0) this.dashT -= dt;
    else if (this.grounded) {
      if (this.crouch) sp *= 0.5;
      const k = 1 - Math.exp(-13 * dt); this.vx += (wx * sp - this.vx) * k; this.vz += (wz * sp - this.vz) * k;
    } else if (!pull) {
      const v0 = Math.max(hs(), sp); this.vx += wx * 26 * dt; this.vz += wz * 26 * dt; const v = hs();
      if (v > v0) { this.vx *= v0 / v; this.vz *= v0 / v; }
      if (wl < 0.1) { this.vx *= 1 - 0.8 * dt; this.vz *= 1 - 0.8 * dt; }
    }
    // 웅크리면 키가 작아진다. 머리 위가 막혀 있으면 일어나지 않는다.
    this.crouch = (I.slide && this.grounded) || this.sliding;
    const wantH = this.crouch ? SLIDE_H : BODY_H;
    if (wantH < this.h || w.ceilAt(this.x, this.z, BODY_R * 0.8, this.y + this.h - 0.05) > this.y + BODY_H) this.h = damp(this.h, wantH, 18, dt);
    if (Math.abs(this.h - wantH) < 0.02) this.h = wantH;

    this.coyote = this.grounded ? 0.12 : this.coyote - dt;
    if (I.jump && !this.jumpHeld) this.jbuf = 0.14; this.jumpHeld = I.jump; this.jbuf -= dt;
    if (this.jbuf > 0 && this.coyote > 0 && !this.fly) { this.vy = JUMP * (water ? 0.85 : 1); this.grounded = false; this.coyote = 0; this.jbuf = 0; if (this.sliding) { this.sliding = false; this.slideCd = 0.15; } g.sfx('jump', this, 0.6); this.squash = -0.15; }
    if (pull) {
      const h = hk, dx = h.x - this.x, dy = h.y - this.center(), dz = h.z - this.z, d = hyp(dx, dy, dz); h.t -= dt;
      if (d < 1.7 || h.t <= 0) { this.hook = null; this.vy = Math.max(this.vy, 6.5); }
      else { const k = 1 - Math.exp(-9 * dt); this.vx += (dx / d * 19 - this.vx) * k; this.vy += (dy / d * 19 + 2 - this.vy) * k; this.vz += (dz / d * 19 - this.vz) * k; this.grounded = false; }
    } else if (!this.grounded && !this.fly) this.vy -= GRAV * dt;
    this.move(dt, w);
    if (this.fly && this.grounded && I.slide) { this.fly = false; this.slidP = true; }
    if (!this.fly && this.grounded && this.bumped > 0.1 && wl > 0.5) { // 블록 한 칸은 걸어가기만 해도 폴짝 오른다
      const l = hyp(wx, wz), ax = this.x + wx / l * 0.75, az = this.z + wz / l * 0.75, fl = w.floorAt(ax, az, 0.1, this.y + 1.2), top = fl.y;
      if ((make || (fl.col && fl.col.zone && fl.col.zone.kind === 'block')) && top > this.y + STEP && w.ceilAt(ax, az, 0.2, top + 0.01) > top + BODY_H && w.ceilAt(this.x, this.z, 0.3, this.y + 1.5) > top + BODY_H) this.jbuf = 0.14;
    }

    // ── 무기 ──
    this.swapT = Math.max(0, this.swapT - dt); this.bloom = damp(this.bloom, 0, 6, dt); this.kickP = damp(this.kickP, 0, 9, dt); this.kickZ = damp(this.kickZ, 0, 12, dt); this.swingT += dt;
    for (const s of this.w) { s.cd -= dt; s.spinA += s.spin * 34 * dt; }
    if (I.slot >= 0 && I.slot < 3 && I.slot !== this.slot) this.select(I.slot);
    if (I.quick && !this.quickHeld && this.slot !== 2 && !make) { this.quickBack = this.slot; this.select(2); this.swapT = 0.06; this.quickFire = true; } this.quickHeld = I.quick;
    if (I.util && !this.utilHeld) this.useUtil(); this.utilHeld = I.util;
    if (g.canShoot) this.weapon(dt);
  }

  move(dt, w) {
    const n = Math.max(1, Math.ceil(Math.max(hyp(this.vx, this.vz), Math.abs(this.vy)) * dt / 0.22)), h = dt / n;
    for (let i = 0; i < n; i++) {
      const st = this.grounded ? STEP : 0.28, py = this.y;
      this.x += this.vx * h; this.z += this.vz * h;
      const hit = w.pushOut(this, BODY_R, this.y + st, this.y + this.h);
      if (hit) { const d = this.vx * hit.nx + this.vz * hit.nz; if (d < 0) { this.vx -= hit.nx * d; this.vz -= hit.nz * d; } this.bumped = 0.2; }
      this.y += this.vy * h;
      if (this.vy > 0) { const c = w.ceilAt(this.x, this.z, BODY_R * 0.8, py + this.h - 0.3); if (this.y + this.h > c) { this.y = c - this.h; this.vy = 0; } }
      const f = w.floorAt(this.x, this.z, BODY_R * 0.72, py + st + 0.001);
      if (this.vy <= 0 && this.y <= f.y + (this.grounded ? 0.3 : 0)) {
        const fall = -this.vy;
        if (f.col && f.col.bounce) { this.y = f.y; this.vy = f.col.bounce; this.grounded = false; this.squash = -0.25; this.g.sfx('spring', this); return; }
        if (!this.grounded) { if (fall > 5) { this.squash = Math.min(0.3, fall * 0.02); this.g.sfx('land', this, clamp(fall / 14, 0.2, 1)); } }
        const lift = f.y - this.y; if (Math.abs(lift) < 0.7 && this.grounded) this.stepOff -= lift;
        this.y = f.y; this.vy = 0; this.grounded = true;
      } else this.grounded = false;
    }
    this.bumped = (this.bumped || 0) - dt;
    if (this.grounded && !this.sliding) { const o = this.walk; this.walk += hyp(this.vx, this.vz) * dt; if (((o / 1.7) | 0) !== ((this.walk / 1.7) | 0)) this.g.sfx('step', this, this.isPlayer ? 0.35 : 0.9); }
  }

  select(s) {
    if (s === this.slot || !this.w[s]) return;
    this.S.reload = 0; this.S.charge = 0; this.S.burst = 0; this.S.spin = 0; this.slot = s; this.swapT = 0.26; this.swingT = 9; this.swingHit = true; this.ads = 0; this.g.sfx('swap', this, 0.6);
  }
  reload() { const W = this.W, S = this.S; if (this.slot > 1 || S.reload > 0 || (S.mag >= W.mag && W.kind !== 'block') || S.burst > 0) return; S.reload = W.reload; S.charge = 0; this.g.sfx('reload', this, 0.7); }

  weapon(dt) {
    const I = this.I, W = this.W, S = this.S, g = this.g;
    if (S.reload > 0) { S.reload -= dt; if (S.reload <= 0) { S.mag = W.mag; g.sfx('ready', this, 0.6); if (W.kind === 'block' && g.net !== 'guest') this.blk = STACK[(STACK.indexOf(this.blk) + 1) % STACK.length]; } }
    if (I.reload) this.reload();
    if (W.spin) S.spin = clamp(S.spin + ((I.fire || I.alt) && S.reload <= 0 ? dt / W.spin : -dt * 1.6), 0, 1);
    const ready = this.swapT <= 0 && S.reload <= 0;
    if (W.kind === 'block') { // 발사는 놓기, 조준은 부수기
      if (I.alt && ready && S.cd <= 0) { S.cd = 0.4; this.swingT = 0; this.swingHit = false; this.lastFire = g.time; this.shieldT = 0; g.sfx('swish', this, 0.5); }
      else if (S.mag <= 0) this.reload();
      else if (I.fire && ready && S.cd <= 0) {
        const q = g.blockSpot(this, this.fireHeld);
        if (q) { S.mag--; S.cd = 1 / W.rate; this.swingT = 0; this.swingHit = true; this.lastFire = g.time; this.shieldT = 0; g.putBlock(this, q); } else if (!this.fireHeld && this.isPlayer) g.sfx('no', null, 0.4);
      }
      if (!this.swingHit && this.swingT > 0.09) { if (g.meleeHit(this, W) || this.swingT > 0.24) this.swingHit = true; }
      this.altHeld = I.alt; this.fireHeld = I.fire; return;
    }
    if (W.kind === 'melee') {
      if (W.dash && I.alt && !this.altHeld && this.dashCd <= 0) { const d = dirFrom(this.yaw, clamp(this.pitch, -0.2, 0.35)); this.vx = d.x * 17; this.vz = d.z * 17; this.vy = Math.max(this.vy, 2 + d.y * 9); this.grounded = false; this.dashT = 0.2; this.dashCd = W.dash; g.sfx('swish', this); if (S.cd <= 0.1) { S.cd = 1 / W.rate; this.swingT = 0; this.swingHit = false; } }
      this.altHeld = I.alt;
      if ((I.fire || this.quickFire) && ready && S.cd <= 0 && !this.blocking) { S.cd = 1 / W.rate; this.swingT = 0; this.swingHit = false; this.lastFire = g.time; this.quickFire = false; g.sfx('swish', this, 0.5); if (W.fx) g.swingFx(this); }
      if (!this.swingHit && this.swingT > 0.09) { if (g.meleeHit(this, W) || this.swingT > 0.24) this.swingHit = true; }
      if (this.quickBack >= 0 && !this.quickFire && this.swingT > 0.34) { const b = this.quickBack; this.quickBack = -1; this.select(b); }
      return;
    }
    this.altHeld = I.alt;
    if (S.burst > 0) { S.burstT -= dt; if (S.burstT <= 0 && S.mag > 0) { S.burst--; S.burstT = W.burstGap; this.shoot(1); } else if (S.mag <= 0) S.burst = 0; return; }
    if (S.mag <= 0) { if (S.reload <= 0) { if (I.fire && !this.fireHeld) g.sfx('empty', this, 0.5); this.reload(); } this.fireHeld = I.fire; return; }
    if (W.charge) {
      if (I.fire && ready && S.cd <= 0) S.charge = Math.min(1, S.charge + dt / W.charge);
      else if (S.charge > 0) { const c = S.charge; S.charge = 0; if (ready && c > 0.12) { S.cd = 1 / W.rate; this.shoot(c); } }
      return;
    }
    if (I.fire && ready && S.cd <= 0 && (!W.spin || S.spin >= 1)) {
      S.cd = 1 / W.rate;
      if (W.burst) { S.burst = W.burst - 1; S.burstT = W.burstGap; }
      this.shoot(1);
    }
    this.fireHeld = I.fire;
  }

  shoot(charge) {
    const W = this.W, S = this.S, g = this.g; S.mag--; this.lastFire = g.time; this.shieldT = 0;
    const mv = hyp(this.vx, this.vz) / RUN, sd = (lerp(W.spread, W.ads, this.ads) + this.bloom * (1 - this.ads * 0.6) + (this.grounded ? mv * 0.5 : 1.1) * (1 - this.ads) * (W.pellets ? 0 : 1)) * DEG;
    const o = { x: this.x, y: this.eye, z: this.z }, rnd = this.seed ? seeded(this.seed * 131 + S.mag) : Math.random; // 같이 하기에서는 두 기기의 탄 퍼짐이 같도록 씨앗을 맞춘다
    for (let i = 0; i < (W.pellets || 1); i++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd()) * sd; const d = dirFrom(this.yaw + Math.cos(a) * r, this.pitch + Math.sin(a) * r);
      if (W.kind === 'hitscan') g.hitscan(this, W, o, d, i); else g.launch(this, W, o, d, charge);
    }
    this.bloom = Math.min(2.2, this.bloom + (W.pellets ? 0 : 0.28)); this.kickP += W.kick * (1 - this.ads * 0.35); this.kickZ = Math.min(0.16, this.kickZ + 0.03 + W.kick * 0.025);
    g.sfx(W.sfx, this, this.isPlayer ? 0.8 : 1);
    if (this.isPlayer) { this.pitch = clamp(this.pitch + W.kick * 0.22 * DEG, -1.5, 1.5); g.shake(W.kick * 0.012); }
    if (S.mag <= 0 && !W.charge) S.autoT = 0.1;
  }

  useUtil() {
    if (this.utilCd > 0 || !this.g.canShoot) { if (this.isPlayer && this.g.canShoot) this.g.sfx('no', null, 0.5); return; }
    const ok = this.g.utility(this, WEAPONS[this.loadout[3]]); if (ok) { this.utilCd = ok === 'miss' ? 1 : WEAPONS[this.loadout[3]].cd * (this.g.mode === 'range' ? 0.25 : 1); this.throwT = this.g.time; this.shieldT = 0; }
  }

  // ── 그리기 ──
  muzzle() {
    const m = MODELS[this.W.id]?.muzzle || [0, 0, -0.4], c = Math.cos(this.yaw), s = Math.sin(this.yaw), z = m[2] - 0.35;
    return { x: this.x + c * 0.34 + s * z, y: this.y + this.h * 0.52 + m[1] - Math.sin(this.pitch) * z, z: this.z - s * 0.34 + c * z };
  }
  draw(time, teamColor) {
    let sc = 1, sy = 1 - this.squash, lift = 0, spin = 0, alpha = 1;
    if (!this.alive) { // 태엽이 다 풀려 빙글빙글 돌다가 작아진다
      const t = this.koT / 0.9; if (t >= 1) return;
      spin = t * t * 22; sc = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4; sy = 1 - Math.sin(t * Math.PI) * 0.25; lift = Math.sin(Math.min(1, t * 1.4) * Math.PI) * 0.5;
    }
    const sq = 1 / Math.sqrt(Math.max(0.3, sy)), low = 1 - clamp((this.h - SLIDE_H) / (BODY_H - SLIDE_H), 0, 1);
    const base = Aff.trs(this.base || (this.base = Aff.id()), this.x, this.y + this.stepOff * 0.7 + lift, this.z, this.sliding ? 0.55 * low : -low * 0.1, this.yaw + spin, 0, sc * sq, sc * sy * lerp(1, 0.66, low), sc * sq);
    const v = hyp(this.vx, this.vz), wk = this.walk * 3.1, sw = Math.min(1, v / 5) * (this.grounded && !this.sliding ? 1 : 0), N = this.nodes, bob = Math.abs(Math.sin(wk)) * 0.05 * sw;
    Aff.trs(N.head, 0, 0.92 + bob, 0, this.pitch * 0.55, 0, Math.sin(wk) * 0.05 * sw);
    const air = this.grounded ? 0 : 0.25;
    Aff.trs(N.fl, -0.18, 0.11 + Math.max(0, Math.sin(wk)) * 0.2 * sw, Math.cos(wk) * 0.24 * sw + air, air, 0, 0); Aff.trs(N.fr, 0.18, 0.11 + Math.max(0, -Math.sin(wk)) * 0.2 * sw, -Math.cos(wk) * 0.24 * sw - air * 0.5, -air, 0, 0);
    Aff.trs(N.key, 0, 0.6, 0.34, 0, 0, this.alive ? time * (1 + v * 0.9) : -this.koT * 40);
    const model = charModel(this.animal, COLORS[this.color].c, teamColor);
    drawParts(alpha < 1 ? L_GLASS : L_SOLID, model, base, N, this.flash * 0.6, alpha);
    if (this.g.mode === 'build' || this.W.kind === 'block') { // 손에 블록을 들고 있다
      const s = Math.sin(clamp(this.swingT / 0.25, 0, 1) * Math.PI), q = this.hold || (this.hold = Aff.id()), hc = hex(COLORS[this.color].c), at = (x, y, z, sc = 1) => Aff.mul(q, base, Aff.trs(TC, x, y, z, -s * 0.9 + this.pitch * 0.5, 0, 0, sc));
      drawBlock(L_SOLID, L_GLASS, at(0.32, 0.74 + s * 0.2, -0.52 - s * 0.16, 0.36), this.blk); R.push(L_SOLID, SPH, at(0.36, 0.6 + s * 0.2, -0.34 - s * 0.12), 0.2, 0.2, 0.2, 0, hc); R.push(L_SOLID, SPH, at(-0.42, 0.6, -0.1), 0.2, 0.2, 0.2, 0, hc);
    } else this.drawGun(time, base);
    if (this.hook) this.g.rope(this.muzzle(), this.hook);
    if (this.slowT > 0) R.push(L_GLASS, SPH, Aff.trs(TC, this.x, this.y + 0.75, this.z), 1.15, 1.6, 1.15, 0, hex(this.slowC || '#8fd9f2'), 0.2, 0, 1, 0.22);
  }
  drawGun(time, base) {
    // 손과 무기
    const id = this.W.id, m = MODELS[id], hold = this.hold || (this.hold = Aff.id()), tmp = this.tmp || (this.tmp = Aff.id());
    let rx = this.pitch * 0.9, ry = 0, rz = 0, hx = 0.36, hy = 0.72, hz = -0.42;
    if (this.slot === 2) { const t = clamp(this.swingT / 0.34, 0, 1), sw2 = Math.sin(t * Math.PI); rx += -0.5 - sw2 * 1.6 + (t < 1 ? t * 0.3 : 0); hz -= sw2 * 0.25; if (id === 'lid') { rx = this.pitch * 0.6; hx = 0.05; hz = this.blocking ? -0.62 : -0.5; hy = 0.66; } }
    if (this.S.reload > 0) { rx -= 0.5; rz = Math.sin(time * 14) * 0.12; }
    Aff.trs(tmp, hx, hy, hz + this.kickZ, rx, ry, rz, id === 'lid' ? 1.15 : 1.05); Aff.mul(hold, base, tmp);
    drawParts(L_SOLID, m, hold, this.gunNodes(id), this.flash * 0.6);
    const hc = hex(COLORS[this.color].c); R.push(L_SOLID, SPH, Aff.mul(tmp, hold, Aff.trs(TC, 0, -0.1, 0.05)), 0.2, 0.2, 0.2, 0, hc);
    if (this.slot < 2) R.push(L_SOLID, SPH, Aff.mul(tmp, hold, Aff.trs(TC, -0.1, -0.03, -0.24)), 0.18, 0.18, 0.18, 0, hc);
    else R.push(L_SOLID, SPH, Aff.mul(tmp, base, Aff.trs(TC, -0.44, 0.6, -0.1)), 0.2, 0.2, 0.2, 0, hc);
  }
  gunNodes(id) {
    const S = this.S;
    if (id === 'whisk') return { spin: Aff.trs(this.gn || (this.gn = Aff.id()), 0, 0.02, -0.36, 0, 0, S.spinA) };
    if (id === 'cap') return { drum: Aff.trs(this.gn || (this.gn = Aff.id()), 0, 0.05, -0.04, 0, 0, (WEAPONS.cap.mag - S.mag) * TAU / 6) };
    if (id === 'bow') { const p = S.charge * 0.26; return { arrow: Aff.trs(this.gn || (this.gn = Aff.id()), 0, S.mag > 0 ? 0 : -9, p), string: Aff.trs(this.gn2 || (this.gn2 = Aff.id()), 0, 0, p * 0.45) }; }
    return null;
  }
}
