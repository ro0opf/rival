'use strict';
const TEAL = '#1fa39a', CORAL = '#f2583e';
const BOT_NAMES = ['통통이', '뽀글이', '콩이', '두부', '모찌', '까꿍', '호떡', '감자', '만두', '땅콩', '보리', '몽실이', '단추', '꼬물이', '빵빵이', '도토리'];
const PROJ = {
  // v: 날아가는 빠르기
  arrow: { grav: 12, r: 0.1, life: 5, v: 66 }, rocket: { grav: 0, r: 0.16, life: 4, splash: true, v: 27 }, ice: { grav: 9, r: 0.18, life: 4, splash: true, v: 38 }, paint: { grav: 5, r: 0.3, life: 0.42, v: 23 }, bubble: { grav: 0, r: 0.24, life: 2.8, homing: 3.4, v: 12 },
  candy: { grav: 0, r: 0.17, life: 1.8, v: 36 }, firework: { grav: 4, r: 0.18, life: 1.5, splash: true, v: 31 }, meteor: { grav: 0, r: 0.35, life: 4, splash: true },
  ball: { grav: 18, r: 0.2, life: 1.7, bounce: 0.6, splash: true, fuse: true }, flour: { grav: 18, r: 0.2, life: 5 }, glitter: { grav: 16, r: 0.15, life: 0.75, bounce: 0.4, fuse: true }, jelly: { grav: 18, r: 0.2, life: 5 },
};
// 터지는 자리를 방장이 정해 주는 것들
const WAITS = new Set(['rocket', 'ice', 'firework', 'meteor', 'ball', 'flour', 'glitter', 'jelly']);
const RAIN = ['#ff5a5a', '#ff9f3f', '#ffe14a', '#5fd68a', '#4fb8ff', '#a77bff'];
const projColor = (kind, W) => (kind === 'paint' ? pick(PAINTS) : kind === 'candy' || kind === 'firework' || kind === 'meteor' ? pick(RAIN) : W.color);
// 불꽃놀이 모양: 가운데에서 퍼져 나갈 방향들
const SHAPES = {
  heart: (u) => { const t = u * TAU; return [Math.sin(t) ** 3, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16]; },
  star: (u) => { const q = u * 10, i = Math.floor(q), at = (n) => { const r = n % 2 ? 0.45 : 1.1, a = Math.PI / 2 + n * TAU / 10; return [Math.cos(a) * r, Math.sin(a) * r]; }, a = at(i), b = at(i + 1); return [lerp(a[0], b[0], q - i), lerp(a[1], b[1], q - i)]; },
  ring: (u) => [Math.cos(u * TAU), Math.sin(u * TAU)],
};
const PAINTS = ['#e65a9c', '#3c8dbc', '#ffcf3f', '#7a9b57', '#f2583e'];
// 사람끼리 겨룰 때 받는 피해. 쉬움을 고른 사람이 덜 아프다.
const HUMAN_DMG = { easy: 0.55, normal: 0.8, hard: 1 };
const ASSIST = [{ grow: 1.05, fric: 1, pull: 0, cone: 0 }, { grow: 1.25, fric: 0.68, pull: 2, cone: 5 }, { grow: 1.55, fric: 0.5, pull: 4.5, cone: 9 }];

class Game {
  // o: {mode:'duel'|'relay'|'range'|'build', blocks, map, size, diff, target, save, ui, net:'host'|'guest', friends:[{이름과 무기, seat, team}], versus, ffa}  ffa: 개인전이면 겨루는 사람 수(3~6)
  constructor(o) {
    Object.assign(this, { mode: o.mode, size: o.size || 1, diffId: o.diff, diff: DIFF[o.diff], target: o.target || 5, save: o.save, ui: o.ui, time: 0, fighters: [], bots: [], projs: [], zones: [], parts: [], tracers: [], beams: [], arcs: [], nums: [], feed: [], score: Array(o.ffa || 2).fill(0), ffa: o.ffa || 0, teams: Array.from({ length: o.ffa || 2 }, (_, i) => i), friends: [], round: 0, state: 'intro', stT: 0, clock: 0, canMove: false, canShoot: false, lockSlots: o.mode === 'relay', shakeV: 0, hitT: 9, hitHead: false, hurtDirs: [], flashV: 0, scale: 1, headshots: 0, bestStreak: 0, usedUtil: 0, slides: 0, over: false, net: o.net || null, pid: 0, past: [] });
    this.def = o.map; this.free = o.mode === 'range' || o.mode === 'build'; // free: 점수도 시계도 없는 놀이
    const m = loadMap(this.free ? o.mode : o.map); this.map = { ...m, world: o.mode === 'build' ? new BlockWorld(m.world) : m.world.copy() }; R.setStatic(m.vis);
    if (o.mode === 'build') { this.map.world.load(o.blocks); Object.assign(this, { sel: 0, act: {}, actT: 0, actN: 0, aim: {}, remesh: true, dirty: false, wiped: null }); }
    this.cam = { x: 0, y: 2, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 1.3 };
    this.build(o);
  }
  add(o) { const f = new Fighter(this, o); f.idx = this.fighters.length; this.fighters.push(f); return f; }

  build(o) {
    const s = o.save, names = shuffle(BOT_NAMES), fr = !!o.friends;
    this.player = this.add({ name: s.name || (fr ? '방장' : '나'), team: 0, animal: s.animal, color: s.color, loadout: fr ? s.togLoadout : s.loadout, isPlayer: true, assist: s.assist, diffId: fr ? s.level : s.diff });
    if (fr) for (const d of o.friends) { const f = this.add({ ...d, team: o.mode === 'relay' ? this.fighters.length : d.team, remote: true }); f.seat = d.seat; this.friends.push(f); }
    const mk = (team) => {
      const easy = o.diff === 'easy', ld = [pick(bySlot(0).filter((w) => !(easy && w.scope))).id, pick(bySlot(1).filter((w) => w.kind !== 'block')).id, pick(bySlot(2).filter((w) => w.id !== 'lid')).id, pick(['ball', 'ball', 'bandage', 'jelly', 'glitter', 'tornado', 'meteor'])];
      const f = this.add({ name: names.pop(), team, animal: pick(Object.keys(ANIMALS)), color: pick(Object.keys(COLORS)), loadout: ld });
      this.bots.push(new Bot(f, this, team === 0 && easy && !o.versus ? DIFF.normal : this.diff));
    };
    if (o.mode === 'duel') { for (const t of this.teams) for (let i = this.fighters.filter((f) => f.team === t).length; i < this.size; i++) mk(t); this.startRound(); }
    else if (o.mode === 'relay') {
      for (let i = this.fighters.length; i <= 5; i++) mk(i);
      for (const f of this.fighters) { f.relay = 0; this.relayArm(f); this.respawn(f); }
      this.clock = 300; this.state = 'intro'; this.stT = 3; this.countN = 4;
    } else if (o.mode === 'build') {
      for (const f of this.fighters) this.home(f); this.round = 1; this.state = 'fight'; this.canMove = true;
    } else {
      const T = [[-6, 1, 0, 0, 0], [0, -2, 0, 0, 0], [6, 1, 0, 0, 0], [-4, -8, 3, 1, 0], [6, -9, 4, 1.5, 0], [-9, -16.5, 0, 0, 1], [9, -16.5, 2, 1, 1], [0, -18.5, 0, 0, 0]];
      T.forEach(([x, z, move, sp, hop]) => { const f = this.add({ name: '연습 인형', team: 1, animal: pick(['bear', 'chick', 'cat']), color: 'lemon', loadout: ['marble', 'pea', 'hammer', 'ball'], dummy: true }); f.home = { x, z }; this.bots.push(new Dummy(f, this, { x, move, sp, hop })); this.placeDummy(f); });
      this.player.spawn(0, 0, 17, 0); this.state = 'fight'; this.canMove = this.canShoot = true;
    }
  }

  // 휴대폰에게 알려 줄 일. 같이 하기 방장일 때만 쌓인다.
  emit(...a) { if (this.net === 'host') Net.ev.push(a); }
  // 내 팀 점수가 앞에 오게
  rel(s = this.score) { const m = this.player.team; return this.ffa ? [s[m], ...s.filter((_, i) => i !== m)] : this.mode === 'duel' && this.player.team === 1 ? [s[1], s[0]] : s; }

  // ── 라운드 ──
  startRound() {
    this.round++; this.state = 'intro'; this.stT = 3.2; this.countN = 4; this.canMove = this.canShoot = false; this.projs = []; this.zones = []; this.dropWalls(); this.tracers = []; this.clock = 100; this.flashV = 0; this.scale = 1; this.hurtDirs = [];
    // 개인전에서는 셋째부터 다른 모두에게서 가장 먼 자리를 하나씩 고르고, 라운드마다 자리가 돌아간다
    const n = [0, 0], S = this.map.def.spawns, u = Math.random() < 0.5 ? 1 : -1, all = [{ x: S[0][0], z: S[0][1] }, { x: -S[0][0], z: -S[0][1] }], far = (p) => Math.min(...all.map((q) => hyp(p.x - q.x, p.z - q.z)));
    while (all.length < this.ffa) all.push(this.map.nav.reach.filter((p) => p.y < 0.1 && (all.length > 2 || p.z * u > 0)).reduce((a, b) => (far(b) > far(a) ? b : a)));
    const more = all.slice(2);
    for (const f of this.fighters) {
      if (f.pending) { f.loadout = f.pending; f.pending = null; } f.streak = 0;
      const t = this.ffa ? (f.team + this.round) % this.ffa : f.team; if (t > 1) { const p = more[t - 2]; f.spawn(p.x, 0, p.z, yawTo(-p.x, -p.z)); continue; }
      const [x, z] = S[n[t]++], s = t ? -1 : 1; f.spawn(x * s, 0, z * s, t ? Math.PI / 2 : -Math.PI / 2);
    }
    for (const b of this.bots) b.reset();
    this.emit('r', this.round, this.score.slice(), this.fighters.map((f) => [f.x, f.y, f.z, f.yaw, f.loadout, f.ep]));
    this.ui.round(this.round, this.rel());
  }
  endRound(team) {
    if (this.state !== 'fight') return;
    this.state = 'end'; this.stT = 2.9; this.scale = 0.35; this.canShoot = false;
    if (team >= 0) this.score[team]++;
    this.emit('R', team, this.score.slice()); this.roundFx(team);
  }
  roundFx(team) { const w = team < 0 ? -1 : team === this.player.team ? 0 : 1; this.sfx(w === 0 ? 'round' : 'lose', null); this.ui.roundEnd(w, this.rel(), this.ffa && w === 1 ? this.fighters.find((f) => f.team === team).name : ''); }
  finish(team) { if (this.over) return; const won = team === this.player.team; this.emit('o', team, this.fighters.map((f) => f.relay)); this.over = true; this.state = 'over'; this.canMove = this.canShoot = false; this.sfx(won ? 'win' : 'lose', null); this.ui.matchEnd(won, this); }

  alive(team) { return this.fighters.filter((f) => f.team === team && f.alive).length; }

  relayArm(f) { const W = WEAPONS[RELAY[Math.min(f.relay, RELAY.length - 1)]]; f.loadout = ['marble', 'pea', 'hammer', f.human ? f.kit[3] : 'ball']; f.loadout[W.slot] = W.id; f.relaySlot = W.slot; }
  respawn(f) {
    let best = null, bs = -1;
    for (let i = 0; i < 14; i++) { const n = pick(this.map.nav.reach); if (n.y > 0.1) continue; let d = 99; for (const e of this.fighters) if (e !== f && e.alive) d = Math.min(d, hyp(e.x - n.x, e.z - n.z)); if (d > bs) { bs = d; best = n; } }
    best = best || { x: 0, z: 12 }; f.spawn(best.x, 0, best.z, yawTo(-best.x, -best.z)); f.shieldT = 2;
    if (this.mode === 'relay') f.slot = f.relaySlot;
    this.emit('p', f.idx, f.x, f.y, f.z, f.yaw, f.loadout, f.slot, f.ep, f.relay);
  }
  placeDummy(f) { const h = f.home, y = this.map.world.floorAt(h.x, h.z, 0.3, 5).y; f.spawn(h.x, y, h.z, Math.PI); }

  update(real) {
    const dt = real * this.scale; this.time += dt; this.stT -= real;
    if (this.state === 'intro') {
      const n = Math.ceil(this.stT); if (n < this.countN) { this.countN = n; if (n > 0) { this.ui.count(n); this.sfx('count', null); } }
      if (this.stT <= 0) { this.state = 'fight'; this.canMove = this.canShoot = true; this.ui.count(0); this.sfx('go', null); }
    } else if (this.state === 'fight' && !this.free) {
      this.clock -= dt;
      if (this.mode === 'duel') {
        const L = this.teams.filter((t) => this.alive(t));
        if (L.length < 2) this.endRound(L.length ? L[0] : -1);
        else if (this.clock <= 0) { const hp = (t) => this.fighters.reduce((s, f) => s + (f.team === t && f.alive ? f.hp : 0), 0), q = L.map((t) => [hp(t), t]).sort((a, b) => b[0] - a[0]); this.endRound(q[0][0] - q[1][0] < 1 ? -1 : q[0][1]); }
      } else if (this.clock <= 0) { const top = this.fighters.reduce((m, f) => (f.relay > m.relay ? f : m)); this.finish(top.team); }
    } else if (this.state === 'end') {
      if (this.stT < 2) this.scale = 1;
      if (this.stT <= 0) { const top = Math.max(...this.score); if (top >= this.target) this.finish(this.score.indexOf(top)); else this.startRound(); }
    }
    for (const b of this.bots) b.update(dt);
    const P1 = this.player, sl = P1.sliding;
    for (const f of this.fighters) if (f.remote && f.alive) this.remoteStep(f, real); else f.update(dt);
    if (this.net === 'host') this.remember();
    if (P1.sliding && !sl) this.slides++;
    // 서로 겹치지 않게
    for (let i = 0; i < this.fighters.length; i++) for (let j = i + 1; j < this.fighters.length; j++) {
      const a = this.fighters[i], b = this.fighters[j]; if (!a.alive || !b.alive || Math.abs(a.y - b.y) > 1.5) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz) || 0.01; if (d < 0.84) { const k = (0.84 - d) / 2 / d; a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k; }
    }
    for (const f of this.fighters) if (!f.alive && f.koT > (f.dummy ? 1.4 : 2.2)) { if (f.dummy) this.placeDummy(f); else if (this.mode === 'relay' && !this.over) { this.relayArm(f); this.respawn(f); } else if (this.mode === 'range') f.spawn(0, 0, 17, 0); }
    if (this.mode === 'build') this.buildStep(dt);
    this.updateProjs(dt); this.updateZones(dt); this.updateFx(dt, real);
  }

  // ── 블록 짓기 ──
  // 마당 앞쪽에서 집을 바라보고 선다. 그 자리에 블록이 있으면 그 위에 선다.
  home(f) { const x = f.idx * 1.6; f.spawn(x, this.map.world.floorAt(x, 14, 0.4, 99).y, 14, 0); }
  buildStep(dt) {
    const f = this.player, a = this.act; f.blk = this.save.bar[this.sel]; if (this.net === 'guest' && f.blk !== this.told) { this.told = f.blk; Net.send({ t: 'h', g: this.gid, id: f.blk }); }
    this.actT -= dt; const on = a.put || a.dig;
    if (!on) { this.actT = 0; this.actN = 0; } else if (this.actT <= 0) { // 누르고 있으면 계속 놓거나 부순다
      const q = this.pickCell(f), c = a.put ? q.put : q.dig; if (c) this.edit(c, a.put ? f.blk : 0); else if (!this.actN) f.swingT = 0; this.actT = this.actN++ ? 0.17 : 0.3;
    }
    this.aim = this.pickCell(f);
  }
  // 바라보는 곳에서 부술 칸(dig)과 놓을 칸(put)
  pickCell(f) {
    const w = this.map.world, d = dirFrom(f.yaw, f.pitch), h = w.ray(f.x, f.eye, f.z, d.x, d.y, d.z, REACH); if (!h) return {};
    const c = h.col && h.col.cell, p = c ? [c[0] + h.nx, c[1] + h.ny, c[2] + h.nz] : h.ny > 0 && !h.col ? [Math.floor(f.x + d.x * h.t + BN / 2), 0, Math.floor(f.z + d.z * h.t + BN / 2)] : null;
    return { dig: c, put: p && this.roomy(p) ? p : null };
  }
  // 비어 있고, 누구의 몸과도 겹치지 않는 칸인가
  roomy([x, y, z]) {
    const w = this.map.world; if (!w.inside(x, y, z) || w.at(x, y, z)) return false; const c = { k: 0, x: x - BN / 2 + 0.5, z: z - BN / 2 + 0.5, hx: 0.5, hz: 0.5, c: 1, s: 0, rad: 0.7072 };
    return !this.bodies(c, y);
  }
  bodies(c, y) { return this.fighters.some((f) => { if (!f.alive || y + 0.98 <= f.y || y + 0.02 >= f.y + f.h) return false; const o = this.map.world.overlap(c, f.x, f.z, BODY_R - 0.02); return !!o && o.pen > 0; }); }
  edit([x, y, z], id) {
    const old = this.map.world.at(x, y, z); if (this.net === 'guest') Net.send({ t: 'b', g: this.gid, q: [x, y, z, id, old] });
    this.setBlock(x, y, z, id, this.player); this.emit('B', this.player.idx, x, y, z, id);
  }
  setBlock(x, y, z, id, f) {
    const w = this.map.world, old = w.at(x, y, z); if (old === id) return; w.set(x, y, z, id); this.remesh = this.dirty = true; if (!f) return;
    const p = { x: x - BN / 2 + 0.5, y: y + 0.5, z: z - BN / 2 + 0.5 }, q = this.quiet; f.swingT = 0; this.quiet = true; this.sfx(id ? 'place' : 'crack', p, 0.7); this.quiet = q;
    if (id) for (let i = 0; i < 4; i++) this.puff(p.x + rand(-0.5, 0.5), y + 0.1, p.z + rand(-0.5, 0.5), '#fffaf0', 0.2, 0.3); else this.burst(p.x, p.y, p.z, BLOCKS[old].c, 12, 3.4, 0.2);
    if (id === 19 || id === 20) for (let i = 0; i < 10; i++) this.spark(p.x, p.y + 0.5, p.z, rand(-3, 3), rand(1, 5), rand(-3, 3), id === 19 ? pick(RAIN) : '#ffe58a', 0.1, rand(0.4, 0.8));
  }
  // 휴대폰이 보낸 놓기와 부수기. 값, 거리, 빠르기를 확인하고, 안 되는 것은 원래 모습을 돌려보낸다.
  guestEdit(f, q) {
    if (!Array.isArray(q) || q.length !== 5 || !q.every(Number.isInteger)) return; const [x, y, z, id, old] = q, w = this.map.world, t = nowS(); if (!w.inside(x, y, z) || id < 0 || id >= BLOCKS.length) return;
    f.tokens = Math.min(14, (f.tokens ?? 14) + (t - (f.tokT ?? t)) * 12); f.tokT = t; const cur = w.at(x, y, z), far = hyp(x - BN / 2 + 0.5 - f.x, y + 0.5 - f.eye, z - BN / 2 + 0.5 - f.z);
    if (f.alive && f.tokens >= 1 && far < REACH + 3 && cur === old && (id ? !old && this.roomy([x, y, z]) : old)) { f.tokens--; this.setBlock(x, y, z, id, f); this.emit('B', f.idx, x, y, z, id); } else this.emit('B', -1, x, y, z, cur);
  }
  // 세계를 통째로 바꾼다 (모두 지우기, 되살리기)
  swapWorld(s) {
    const w = this.map.world; w.load(s); this.remesh = this.dirty = true;
    for (const f of this.fighters) if (w.near(f.x, f.z, 0.3, f.y + 0.3, f.y + f.h).length) { f.y = w.floorAt(f.x, f.z, 0.4, 99).y; f.vy = 0; }
    if (this.net === 'host') for (const f of Net.mates(this)) Net.send({ t: 'world', g: f.gid, blocks: s }, f.seat);
  }
  // ── 무기 '척척 블록' ──
  // 바라보는 곳에서 블록이 놓일 자리. 닿는 곳이 없으면 앞쪽 바닥이나 쌓아 둔 블록 위에 놓는다.
  // 꾹 누르고 있으면(held) 내 쪽으로 다가오지 않고 위로 쌓여서 세 칸 높이 벽이 된다.
  blockSpot(f, held = false) {
    const w = this.map.world, d = dirFrom(f.yaw, f.pitch), h = w.ray(f.x, f.eye, f.z, d.x, d.y, d.z, BLK_REACH, false), b = h && h.col && h.col.zone, cell = (v) => Math.floor(v) + 0.5; let x, y, z;
    if (b && b.kind === 'block' && held && Math.abs(h.ny) < 0.5) { x = b.x; z = b.z; y = b.y; }
    else if (b && b.kind === 'block') { x = b.x + Math.round(h.nx); y = b.y + Math.round(h.ny); z = b.z + Math.round(h.nz); }
    else if (h) {
      const hy = f.eye + d.y * h.t; x = cell(f.x + d.x * h.t + h.nx * 0.5); z = cell(f.z + d.z * h.t + h.nz * 0.5);
      if (h.ny > 0.5) y = Math.max(0, hy); else if (h.ny < -0.5) y = hy - 1; else { const q = w.floorAt(x, z, 0.3, hy + 0.01).y; y = q + Math.floor(hy - q); }
    } else { x = cell(f.x - Math.sin(f.yaw) * 3.4); z = cell(f.z - Math.cos(f.yaw) * 3.4); y = w.floorAt(x, z, 0.3, f.y + 2.3).y; }
    for (let q; (q = this.zones.find((o) => o.kind === 'block' && o.hp > 0 && o.x === x && o.z === z && Math.abs(o.y - y) < 0.9));) { y = q.y + 1; if (y > f.y + 2.3) return null; } // 이미 찬 칸이면 그 위에
    if (Math.abs(x) > this.map.hx - 0.4 || Math.abs(z) > this.map.hz - 0.4 || y < -0.01 || y > 10) return null;
    if (w.cols.some((c) => { if (c.ghost || c.y0 >= y + 0.9 || c.y1 <= y + 0.1) return false; const o = w.overlap(c, x, z, 0.3); return !!o && o.pen > 0; })) return null;
    return this.bodies({ k: 0, x, z, hx: 0.5, hz: 0.5, c: 1, s: 0, rad: 0.7072 }, y) ? null : { x, y, z };
  }
  // 놓는 것은 방장만 정하고, 휴대폰은 알려 준 대로 놓는다
  putBlock(f, q) {
    if (this.net === 'guest') return; this.addBlock(q.x, q.y, q.z, f, f.blk);
    const mine = this.zones.filter((z) => z.kind === 'block' && z.f === f && z.hp > 0); if (mine.length > BLK_MAX) this.hitWall(mine[0], 1e9);
  }
  addBlock(x, y, z, f, b, id = ++this.pid, old = false) {
    const zn = { id, kind: 'block', x, y, z, b, f, team: f.team, t: old ? 1 : 0, life: 1e9, hp: BLK_HP, hit: 0 }; this.zones.push(zn); this.map.world.addBox(x, y, z, 1, 1, 1, 0, { zone: zn }); if (old) return zn;
    const q = this.quiet; this.quiet = true; this.sfx('place', { x, y, z }, 0.7); this.quiet = q; if (f !== this.player) f.swingT = 0; for (let i = 0; i < 4; i++) this.puff(x + rand(-0.5, 0.5), y + 0.1, z + rand(-0.5, 0.5), '#fffaf0', 0.2, 0.3);
    this.emit('c', x, y, z, f.idx, b, id); return zn;
  }
  drawSpot(f, t) {
    if (!this.canShoot || f.S.reload > 0) return; const q = this.blockSpot(f, f.fireHeld), d = dirFrom(f.yaw, f.pitch), h = this.map.world.ray(f.x, f.eye, f.z, d.x, d.y, d.z, f.W.reach + 0.35), b = h && h.col && h.col.zone;
    if (b && b.kind === 'block') this.boxLines(b.x, b.y + 0.5, b.z); if (q) this.ghost(q.x, q.y + 0.5, q.z, f.blk, t);
  }
  boxLines(x, y, z) { const m = TC, c = hex('#ffffff'), L = 1.03, k = 0.515; for (const a of [-k, k]) for (const b of [-k, k]) { R.push(L_GLASS, CUBE, Aff.trs(m, x, y + a, z + b), L, 0.03, 0.03, 0, c, 1, 0, 1, 0.9); R.push(L_GLASS, CUBE, Aff.trs(m, x + a, y, z + b), 0.03, L, 0.03, 0, c, 1, 0, 1, 0.9); R.push(L_GLASS, CUBE, Aff.trs(m, x + a, y + b, z), 0.03, 0.03, L, 0, c, 1, 0, 1, 0.9); } }
  ghost(x, y, z, id, t) { const b = BLOCKS[id]; R.push(L_GLASS, CUBE, Aff.trs(TC, x, y, z), 0.98, 0.98, 0.98, 0, hex(b.c), 0.3, 20 + (b.p || 0), 1, 0.36 + Math.sin(t * 4) * 0.06, b.ps || 1); }
  drawAim(t) {
    const { dig, put } = this.aim, at = (c) => [c[0] - BN / 2 + 0.5, c[1] + 0.5, c[2] - BN / 2 + 0.5];
    if (dig) this.boxLines(...at(dig)); if (put) this.ghost(...at(put), this.player.blk, t);
  }
  drawHeld(f, c, real) {
    const v = Math.min(1, hyp(f.vx, f.vz) / 7) * (f.grounded ? 1 : 0.15), k = f.walk * 3.1, s = Math.sin(clamp(f.swingT / 0.24, 0, 1) * Math.PI); this.swayX = damp(this.swayX || 0, clamp(angDiff(this.lastYaw ?? f.yaw, f.yaw) * 3, -0.09, 0.09), 14, real); this.lastYaw = f.yaw;
    const cam = Aff.trs(Aff.id(), c.x, c.y, c.z, c.pitch, c.yaw, c.roll), h = Aff.mul(Aff.id(), cam, Aff.trs(Aff.id(), 0.36 - s * 0.14 + Math.sin(k * 0.5) * 0.012 * v + this.swayX, -0.27 + s * 0.09 - Math.abs(Math.cos(k * 0.5)) * 0.014 * v - f.swapT / 0.26 * 0.35 - Math.sin(clamp(f.S.reload, 0, 1) * Math.PI) * 0.35, -0.82 - s * 0.2, 0.12 - s * 0.7, 0.55, 0, 0.17));
    drawBlock(L_VIEW, L_VGLASS, h, f.blk); R.push(L_VIEW, SPH, Aff.mul(TB, h, Aff.trs(TC, 0.25, -0.62, 0.25)), 0.62, 0.56, 0.66, 0, hex(COLORS[f.color].c)); R.push(L_VIEW, TOR, Aff.mul(TB, h, Aff.trs(TC, 0.4, -0.85, 0.5, 1.1, 0, 0)), 0.5, 0.16, 0.5, 0.15, hex(TEAL));
  }

  // ── 같이 하기(방장 쪽) ──
  // 친구가 나가면 로봇이 대신 뛰고, 돌아오면 다시 넘겨준다
  sub(f) {
    f.remote = f.human = false; f.inq = []; f.pending = null;
    if (this.mode === 'duel') { const [a, b, c] = f.loadout; f.loadout = [a, WEAPONS[b].kind === 'block' ? 'pea' : b, c === 'lid' ? 'hammer' : c, 'ball']; f.arm(); }
    Object.assign(f.I, { mx: 0, mz: 0, jump: false, slide: false, fire: false, alt: false, reload: false, util: false, quick: false, slot: -1 }); this.bots.push(new Bot(f, this, this.diff)); this.turned(f, 0);
  }
  welcome(f, p) {
    const back = !f.remote || f.away, named = f.name !== p.name; Object.assign(f, { name: p.name, assist: p.assist, diffId: p.diffId, kit: p.loadout.slice() }); if (this.mode === 'duel') f.pending = p.loadout.slice();
    if (this.mode === 'build') { f.animal = p.animal; f.color = p.color; if (!f.alive) { this.home(f); this.emit('p', f.idx, f.x, f.y, f.z, f.yaw, f.loadout, f.slot, f.ep, f.relay); } }
    if (back) { f.remote = f.human = true; f.away = false; f.spMul = 1; f.inq = []; f.budget = 0.2; this.bots = this.bots.filter((b) => b.f !== f); } if (back || named) this.turned(f, back ? 1 : 2);
  }
  join(d) { const f = this.add({ ...d, team: 0, remote: true }); f.seat = d.seat; this.friends.push(f); this.home(f); this.swapFx(f, 1); return f; }
  bye(f) { f.alive = false; f.koT = 9; f.away = true; this.turned(f, -1); }
  // s: 0 로봇이 대신함, 1 돌아옴, 2 이름만 바뀜, -1 나감
  turned(f, s) { this.emit('H', f.idx, s, f.name, f.animal, f.color, f.loadout); this.swapFx(f, s); }
  swapFx(f, s) { if (s === 2 || f.isPlayer) return; this.ui.toast(s === 0 ? `${esc(f.name)} 대신 로봇이 뛰어요!` : s === 1 ? `${esc(f.name)} 들어왔어요!` : `${esc(f.name)} 나갔어요. 계속 지어도 돼요!`, 3000); }
  // 휴대폰이 보낸 조작을 받은 순서대로, 휴대폰이 쓴 시간만큼 그대로 돌린다. 그래서 두 기기의 계산이 거의 같다.
  remoteStep(f, real) {
    f.budget = Math.min(0.4, f.budget + real * 1.05);
    if (f.inq.length > 60) f.inq.splice(0, f.inq.length - 60);
    while (f.inq.length && f.budget > 0) {
      const m = f.inq.shift(); if (m.ep !== f.ep) continue;
      Object.assign(f.I, m.I); if (!this.canMove) { f.I.mx = f.I.mz = 0; f.I.jump = f.I.slide = false; }
      f.yaw = m.yaw; f.pitch = m.pitch; f.viewT = m.view; f.budget -= m.dt; f.seed = m.n; f.update(m.dt); f.ack = m.n; if (!f.alive) return;
    }
  }
  remember() { const t = performance.now() / 1000; this.past.push({ t, f: this.fighters.map((f) => [f.x, f.y, f.z, f.h]) }); while (this.past.length && t - this.past[0].t > 0.6) this.past.shift(); }
  // 휴대폰 조작은 조금씩 몰려서 도착한다. 그 때문에 친구가 끊겨 보이지 않도록 그릴 때만 살짝 메운다.
  smooth(f, real) {
    const s = f.sm || (f.sm = { x: 0, y: 0, z: 0 }), p = f.seen;
    if (p && p.ep === f.ep && f.alive) for (const a of ['x', 'y', 'z']) s[a] = clamp(damp(s[a] + p[a] + f['v' + a] * real * this.scale - f[a], 0, 14, real), -0.5, 0.5); else s.x = s.y = s.z = 0;
    f.seen = { ep: f.ep, x: f.x, y: f.y, z: f.z }; return s;
  }
  // 휴대폰에서 본 순간의 위치로 상대를 잠깐 되돌려 놓고 맞았는지 판정한다
  rewind(f, fn) {
    if (!f.remote || !f.viewT || !this.past.length) return fn();
    let a = this.past[0]; for (const q of this.past) if (q.t <= f.viewT) a = q; else break;
    const keep = this.fighters.map((e) => [e.x, e.y, e.z, e.h]), put = (l) => this.fighters.forEach((e, i) => { if (e !== f && l[i]) [e.x, e.y, e.z, e.h] = l[i]; });
    put(a.f); const now = this.fighters.map((e) => [e.x, e.y, e.z]); const r = fn();
    this.fighters.forEach((e, i) => { if (e !== f && e.x === now[i][0] && e.y === now[i][1] && e.z === now[i][2]) [e.x, e.y, e.z, e.h] = keep[i]; }); return r;
  }

  // ── 공격 ──
  grow(f) { return f.human ? ASSIST[f.isPlayer ? this.save.assist : f.assist].grow : 1; }
  enemies(f) { return this.fighters.filter((e) => e.team !== f.team && e.alive); }
  gunPoint(f) {
    if (!f.isPlayer || this.third) return f.muzzle();
    const d = dirFrom(f.yaw, f.pitch), c = Math.cos(f.yaw), s = Math.sin(f.yaw), k = 1 - f.ads * 0.85; return { x: f.x + d.x * 0.7 + c * 0.24 * k, y: f.eye + d.y * 0.7 - 0.17, z: f.z + d.z * 0.7 - s * 0.24 * k };
  }
  hitscan(f, W, o, d, idx) { return this.rewind(f, () => this.ray1(f, W, o, d, idx)); }
  ray1(f, W, o, d, idx) {
    const wall = this.map.world.ray(o.x, o.y, o.z, d.x, d.y, d.z, W.range || 95), max = wall ? wall.t : W.range || 95; let hit = null, who = null;
    for (const e of this.enemies(f)) { const h = e.hitTest(o.x, o.y, o.z, d.x, d.y, d.z, max, this.grow(f) * (W.fat || 1)); if (h && (!hit || h.t < hit.t)) { hit = h; who = e; } }
    const t = hit ? hit.t : max, p = { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t }, m = this.gunPoint(f);
    if (idx < 7) this.shotFx(f, W, m, p);
    if (idx < 7) this.emit('t', f.idx, W.id, p.x, p.y, p.z, !hit && !!wall);
    if (hit) {
      let q = hit.head ? W.head : W.dmg; if (W.fall) q *= lerp(1, W.fall[2], clamp((t - W.fall[0]) / (W.fall[1] - W.fall[0]), 0, 1));
      this.damage(who, q, f, { head: hit.head, p, dir: d, w: W.id, multi: W.pellets });
      if (W.chain && this.net !== 'guest') this.spread(f, W, who, q * 0.6);
    } else if (wall) { if (wall.col && wall.col.zone) this.hitWall(wall.col.zone, W.dmg); this.burst(p.x + wall.nx * 0.05, p.y + wall.ny * 0.05, p.z + wall.nz * 0.05, W.fx === 'bow' ? pick(RAIN) : W.color, W.pellets ? 2 : 4, 2.2, 0.07); if (idx === 0) this.sfx('empty', p, 0.4); }
  }
  // 번개는 가까이 있는 다른 상대에게 옮겨 간다
  spread(f, W, from, q) {
    const done = [from];
    for (let n = 0; n < W.chain; n++) {
      let e = null, bd = 7; for (const x of this.enemies(f)) { const d = hyp(x.x - from.x, x.center() - from.center(), x.z - from.z); if (!done.includes(x) && d < bd && this.map.world.clear(from.x, from.center(), from.z, x.x, x.center(), x.z)) { bd = d; e = x; } }
      if (!e) return; const a = { x: from.x, y: from.center(), z: from.z }, b = { x: e.x, y: e.center(), z: e.z }; this.zap(a, b); this.emit('b', a.x, a.y, a.z, b.x, b.y, b.z);
      this.damage(e, q, f, { p: { x: e.x, y: e.eye, z: e.z }, dir: null, w: W.id, multi: 1 }); done.push(e); from = e;
    }
  }
  // 쏜 자리에서 맞은 자리까지 보이는 것
  shotFx(f, W, a, b) {
    if (W.fx === 'bow') { this.beams.push({ k: 'bow', f, a, b, t: 0, life: 0.12 }); if (Math.random() < 0.6) this.spark(b.x, b.y, b.z, rand(-3, 3), rand(1, 4), rand(-3, 3), pick(RAIN), 0.1, 0.5); }
    else if (W.fx === 'zap') this.zap(a, b);
    else this.tracers.push({ a, b, t: 0, d: hyp(b.x - a.x, b.y - a.y, b.z - a.z), c: W.color, big: W.id === 'marble' || W.id === 'rubber' });
  }
  zap(a, b) {
    const d = hyp(b.x - a.x, b.y - a.y, b.z - a.z), n = clamp(Math.round(d / 1.1), 3, 16), at = (u, j) => ({ x: lerp(a.x, b.x, u) + rand(-j, j), y: lerp(a.y, b.y, u) + rand(-j, j), z: lerp(a.z, b.z, u) + rand(-j, j) });
    const line = () => Array.from({ length: n + 1 }, (_, i) => (i === 0 ? a : i === n ? b : at(i / n, 0.34))), twigs = []; for (let i = 0; i < 3; i++) { const s = at(rand(0.3, 1), 0.2); twigs.push([s, { x: s.x + rand(-1.3, 1.3), y: s.y + rand(-1, 1), z: s.z + rand(-1.3, 1.3) }]); }
    this.beams.push({ k: 'zap', a, b, t: 0, life: 0.26, pts: line(), pts2: line(), twigs });
    for (let i = 0; i < 9; i++) this.spark(b.x, b.y, b.z, rand(-6, 6), rand(0, 6), rand(-6, 6), pick(['#ffffff', '#8fe3ff', '#ffe14a']), 0.09, rand(0.25, 0.5));
  }
  swingFx(f) { if (f.W.fx === 'glow') { this.arcs.push({ f, t: 0, up: Math.random() < 0.5 ? 1 : -1 }); this.sfx('saber', f, 0.6); } }
  launch(f, W, o, d, charge) {
    const m = this.gunPoint(f), sp = W.proj === 'arrow' ? 28 + 40 * charge : PROJ[W.proj].v;
    // 화면 가운데를 향해 날아가도록 보정하되, 벽 속에서 시작하지 않게 한다
    const w = this.map.world, st = w.clear(o.x, o.y, o.z, m.x, m.y, m.z) ? m : o, far = w.ray(o.x, o.y, o.z, d.x, d.y, d.z, 40), L = Math.max(6, far ? far.t : 40);
    const ax = o.x + d.x * L - st.x, ay = o.y + d.y * L - st.y, az = o.z + d.z * L - st.z, l = hyp(ax, ay, az);
    this.addProj(W.proj, f, W, st, { x: ax / l * sp, y: ay / l * sp, z: az / l * sp }, { dmg: W.charge ? lerp(28, W.dmg, charge) : W.dmg, head: W.head && lerp(40, W.head, charge) });
  }
  addProj(kind, f, W, o, v, ex = {}) {
    const id = ++this.pid, own = WEAPONS[W.id].kind === 'proj' && (f.remote || this.net === 'guest'); // 휴대폰 주인의 총알은 그 휴대폰이 스스로 그린다
    this.emit('l', id, f.idx, kind, W.id, o.x, o.y, o.z, v.x, v.y, v.z, own ? 1 : 0);
    this.projs.push({ id: own && this.net === 'guest' ? 0 : id, kind, f, team: f.team, W, x: o.x, y: o.y, z: o.z, vx: v.x, vy: v.y, vz: v.z, t: 0, c: projColor(kind, W), spin: rand(TAU), ...ex });
  }

  // 날아가는 것들은 휴대폰도 똑같이 그리므로 소리를 따로 보내지 않는다
  updateProjs(dt) { this.quiet = true; this.flyProjs(dt); this.quiet = false; }
  flyProjs(dt) {
    const w = this.map.world, keep = [];
    for (const p of this.projs) {
      const C = PROJ[p.kind]; p.t += dt;
      if (p.stuck) { if (p.t < p.stuck) keep.push(p); continue; }
      if (p.t > C.life || (p.kind === 'firework' && (Math.abs(p.x) > this.map.hx - 1 || Math.abs(p.z) > this.map.hz - 1))) { this.expire(p, 0, 1, 0); continue; }
      p.vy -= C.grav * dt;
      if (C.homing) {
        let best = null, ba = 0.9; const v = hyp(p.vx, p.vy, p.vz);
        for (const e of this.fighters) if (e.team !== p.team && e.alive) { const dx = e.x - p.x, dy = e.center() - p.y, dz = e.z - p.z, d = hyp(dx, dy, dz), a = (dx * p.vx + dy * p.vy + dz * p.vz) / d / v; if (d < 18 && a > ba - 0.45) { ba = a + 0.45; best = [dx / d, dy / d, dz / d]; } }
        if (best) { const k = C.homing * dt; p.vx += best[0] * v * k; p.vy += best[1] * v * k; p.vz += best[2] * v * k; const n = hyp(p.vx, p.vy, p.vz) / v; p.vx /= n; p.vy /= n; p.vz /= n; }
      }
      const v = hyp(p.vx, p.vy, p.vz) || 1e-4, dx = p.vx / v, dy = p.vy / v, dz = p.vz / v, L = v * dt, wall = w.ray(p.x, p.y, p.z, dx, dy, dz, L + C.r * 0.5), max = wall ? wall.t : L; let hit = null, who = null;
      if (!(p.id && this.net === 'guest')) for (const e of this.fighters) { if (e.team === p.team || !e.alive) continue; const h = e.hitTest(p.x, p.y, p.z, dx, dy, dz, max + 0.01, (1 + C.r * 1.6) * (p.f.human ? 1 + (this.grow(p.f) - 1) * 0.5 : 1)); if (h && (!hit || h.t < hit.t)) { hit = h; who = e; } }
      if (hit) {
        p.x += dx * hit.t; p.y += dy * hit.t; p.z += dz * hit.t;
        if (p.kind === 'ball' || p.kind === 'flour' || p.kind === 'glitter' || p.kind === 'jelly') { this.expire(p, 0, 1, 0); continue; }
        if (C.splash) { this.expire(p, -dx, -dy, -dz, who); continue; }
        this.damage(who, hit.head && p.head ? p.head : p.dmg, p.f, { head: hit.head && !!p.head, p, dir: { x: dx, y: dy, z: dz }, w: p.W.id });
        if (p.id) this.emit('e', p.id, p.x, p.y, p.z);
        this.burst(p.x, p.y, p.z, p.c, 6, 2.5, 0.1); this.sfx(p.kind === 'paint' ? 'splat' : p.kind === 'bubble' ? 'pop' : 'hit', p, 0.5); continue;
      }
      if (wall) {
        if (wall.col && wall.col.zone && !C.splash && !C.bounce) this.hitWall(wall.col.zone, p.dmg);
        p.x += dx * Math.max(0, wall.t - C.r * 0.5); p.y += dy * Math.max(0, wall.t - C.r * 0.5); p.z += dz * Math.max(0, wall.t - C.r * 0.5);
        if (C.bounce && !(p.kind === 'glitter' && p.t > C.life)) { const n = p.vx * wall.nx + p.vy * wall.ny + p.vz * wall.nz, k = 1 + C.bounce; p.vx = (p.vx - n * wall.nx * k) * 0.82; p.vy -= n * wall.ny * k; p.vz = (p.vz - n * wall.nz * k) * 0.82; if (Math.abs(n) > 2) this.sfx('bounce', p, 0.7); keep.push(p); continue; }
        if (p.kind === 'arrow') { p.stuck = p.t + 3.5; p.x += dx * 0.05; p.y += dy * 0.05; p.z += dz * 0.05; this.sfx('tick', p, 0.6); keep.push(p); continue; }
        this.expire(p, wall.nx, wall.ny, wall.nz); continue;
      }
      p.x += dx * L; p.y += dy * L; p.z += dz * L; keep.push(p);
      if (p.kind === 'rocket' && Math.random() < dt * 60) this.puff(p.x, p.y, p.z, pick(['#ffb199', '#fff3df']), 0.22, 0.45);
      if (p.kind === 'candy' || p.kind === 'firework' || p.kind === 'meteor') { // 반짝이 꼬리
        const big = p.kind === 'meteor'; p.tail = (p.tail || 0) + dt * (big ? 70 : 48);
        while (p.tail > 1) { p.tail--; const q = Math.random() * L; this.spark(p.x - dx * q, p.y - dy * q, p.z - dz * q, rand(-0.7, 0.7) - dx * 2, rand(-0.7, 0.7) - dy * 2, rand(-0.7, 0.7) - dz * 2, p.kind === 'candy' ? RAIN[(p.hue = ((p.hue || 0) + 1) % 6)] : pick(['#ffe14a', '#ff9f3f', p.c]), big ? 0.24 : 0.12, big ? 0.6 : 0.42); }
      }
    }
    this.projs = keep;
  }
  expire(p, nx, ny, nz, direct) {
    const x = p.x + nx * 0.12, y = Math.max(0.05, p.y + ny * 0.12), z = p.z + nz * 0.12;
    if (p.id && WAITS.has(p.kind)) this.emit('e', p.id, x, y, z);
    if (PROJ[p.kind].splash) this.explode(x, y, z, p, direct);
    else if (p.kind === 'flour') { this.zones.push({ kind: 'smoke', x, y: y + 1.2, z, r: 4.2, t: 0, life: 8, seeds: Array.from({ length: 26 }, () => { const a = rand(TAU), q = Math.sqrt(Math.random()) * 3.1; return [Math.cos(a) * q, rand(-1, 1.9), Math.sin(a) * q, rand(2, 3.4), rand(TAU)]; }) }); this.sfx('puff', p); }
    else if (p.kind === 'jelly') { const fy = this.map.world.floorAt(x, z, 0.2, y + 0.4).y; this.zones.push({ kind: 'jelly', x, y: fy, z, r: 3, t: 0, life: 8, team: p.team, f: p.f }); this.sfx('splat', p); this.burst(x, fy + 0.2, z, '#8ccf9b', 14, 4, 0.16); }
    else if (p.kind === 'glitter') {
      this.sfx('glitter', p); for (let i = 0; i < 40; i++) this.bit(x, y, z, pick(['#f6c453', '#e88aa0', '#7fc3e0', '#ffffff']), 7, 0.1, 1.1, 0.8);
      for (const e of this.fighters) if (e.team !== p.team && e.alive && hyp(e.x - x, e.center() - y, e.z - z) < 13 && this.map.world.clear(x, y + 0.1, z, e.x, e.eye, e.z)) { const facing = Math.abs(angDiff(e.yaw, yawTo(x - e.x, z - e.z))) < 1.5; if (facing) { e.blindT = 2.2; if (e.isPlayer) this.flashV = 0.8; } }
    } else { this.burst(x, y, z, p.c, 6, 2.4, 0.12); if (Math.random() < 0.4 || p.kind === 'bubble') this.sfx(p.kind === 'bubble' ? 'pop' : 'splat', p, 0.35); }
  }
  explode(x, y, z, p, direct) {
    const R0 = p.W.splash, ice = p.kind === 'ice', w = this.map.world;
    this.sfx(ice ? 'ice' : p.kind === 'firework' ? 'firework' : 'boom', { x, y, z }, ice ? 1 : p.kind === 'meteor' ? 0.7 : 1.1);
    if (p.kind === 'firework' || p.kind === 'meteor') this.skyFx(x, y, z, p); else this.ringFx(x, y + 0.1, z, ice ? '#c9f0fb' : '#ffd84d', R0 * 0.9, 0.4);
    const cs = ice ? ['#c9f0fb', '#8fd9f2', '#ffffff'] : p.kind === 'rocket' ? ['#f2583e', '#ffb199', '#fff3df'] : ['#f2583e', '#ffd84d', '#fff3df'];
    for (let i = 0; i < (ice ? 14 : p.kind === 'firework' ? 6 : p.kind === 'meteor' ? 9 : 26); i++) this.bit(x, y, z, pick(cs), ice ? 4.5 : 8, rand(0.1, 0.24), rand(0.4, 0.9), 0.1);
    for (let i = 0; i < (ice || p.kind === 'firework' ? 3 : p.kind === 'meteor' ? 4 : 9); i++) this.puff(x + rand(-1, 1) * R0 * 0.25, y + rand(0.8), z + rand(-1, 1) * R0 * 0.25, pick(cs), R0 * rand(0.18, 0.34), rand(0.3, 0.55));
    for (const q of this.zones) if (q.kind === 'block' && hyp(q.x - x, q.y + 0.5 - y, q.z - z) < R0 + 0.4) this.hitWall(q, p.dmg); else if (q.kind === 'brick' && hyp(q.x - x, q.y + 1 - y, q.z - z) < R0 + 1) this.hitWall(q, p.dmg);
    for (const e of this.fighters) {
      if (!e.alive || (e.team === p.team && e !== p.f)) continue;
      if (this.net === 'guest' && !(e === p.f && e.isPlayer)) continue; // 휴대폰은 자기 로켓 점프만 미리 계산한다
      const dx = e.x - x, dy = e.center() - y, dz = e.z - z, d = Math.max(0, hyp(dx, dy, dz) - 0.55); if (d > R0) continue;
      if (e !== direct && !w.clear(x, y, z, e.x, e.center(), e.z) && !w.clear(x, y, z, e.x, e.eye, e.z)) continue;
      const k = e === direct ? 1 : 1 - (d / R0) * 0.7, l = hyp(dx, dy, dz) || 1, self = e === p.f;
      if (!ice) { const kn = self ? 13.5 : 8; e.vx += dx / l * kn * k * (self ? 0.8 : 1); e.vz += dz / l * kn * k * (self ? 0.8 : 1); e.vy = Math.max(e.vy, 0) + (self ? 12.5 : 6) * k; e.grounded = false; }
      if (!self && ice) { e.slowT = 1.7; e.slowK = 0.5; e.slowC = '#8fd9f2'; }
      if (self && ice) continue;
      this.damage(e, p.dmg * k * (self ? 0.2 : 1), p.f, { p: { x: e.x, y: e.eye, z: e.z }, dir: { x: dx / l, y: dy / l, z: dz / l }, w: p.W.id, self });
    }
    const P1 = this.player; if (!ice) this.shake(clamp(0.5 - hyp(P1.x - x, P1.z - z) * 0.03, 0, 0.35));
  }
  // 불꽃놀이: 하트, 별, 동그라미가 활짝 퍼진다
  skyFx(x, y, z, p) {
    const small = p.kind === 'meteor', c = p.c, yaw = p.f ? p.f.yaw : 0, rx = Math.cos(yaw), rz = -Math.sin(yaw), q0 = this.player, big = small ? 1 : clamp(0.9 + hyp(q0.x - x, q0.z - z) * 0.045, 1, 2.4), up = Math.max(y, small ? 0.4 : 1.2 + 1.5 * big); // 멀리서 터질수록 크게 퍼진다
    this.ringFx(x, y + 0.1, z, c, p.W.splash * 0.95, 0.5);
    if (!small) { const s = SHAPES[pick(['heart', 'star', 'ring', 'heart', 'star'])], n = 48; for (let i = 0; i < n; i++) { const [a, b] = s(i / n), v = 13 * big; this.spark(x, up, z, rx * a * v, b * v + 0.8, rz * a * v, c, 0.17, rand(0.95, 1.25), 1); } }
    for (let i = 0; i < (small ? 14 : 30); i++) { const a = rand(TAU), u = rand(-0.5, 1), q = Math.sqrt(1 - u * u), v = small ? 6 : 7 * big; this.spark(x, up, z, Math.cos(a) * q * v, u * v + 1, Math.sin(a) * q * v, pick(RAIN), 0.12, rand(0.5, 1), 1); }
  }
  meleeHit(f, W) { return this.rewind(f, () => this.swing(f, W)); }
  swing(f, W) {
    const d = dirFrom(f.yaw, f.pitch); let any = false;
    if (W.deflect) for (const p of this.projs) if (p.team !== f.team && !p.stuck && p.kind !== 'paint') { const dx = p.x - f.x, dy = p.y - f.eye, dz = p.z - f.z, l = hyp(dx, dy, dz); if (l < 4 && (dx * d.x + dy * d.y + dz * d.z) / l > 0.4) { const v = hyp(p.vx, p.vy, p.vz) * 1.25; p.vx = d.x * v; p.vy = d.y * v + 1; p.vz = d.z * v; p.team = f.team; p.f = f; p.t = 0; if (p.id) this.emit('e', p.id, p.x, p.y, p.z, 1); p.id = ++this.pid; this.emit('l', p.id, f.idx, p.kind, p.W.id, p.x, p.y, p.z, p.vx, p.vy, p.vz); this.sfx('clang', f); any = true; } }
    const reach = W.reach + (f.human ? 0.35 : 0), bw = this.map.world.ray(f.x, f.eye, f.z, d.x, d.y, d.z, reach); if (bw && bw.col && bw.col.zone) { this.hitWall(bw.col.zone, W.smash || W.dmg); any = true; }
    for (const e of this.enemies(f)) {
      const dx = e.x - f.x, dy = e.center() - f.eye, dz = e.z - f.z, l = hyp(dx, dz) || 0.01; if (l > reach || Math.abs(dy) > 2) continue;
      if (l > 0.9 && Math.abs(angDiff(f.yaw, yawTo(dx, dz))) > W.arc * DEG) continue; if (!this.map.world.clear(f.x, f.eye, f.z, e.x, e.center(), e.z)) continue;
      const u = { x: dx / l, y: 0, z: dz / l }; if (this.damage(e, W.dmg, f, { p: { x: e.x, y: e.eye, z: e.z }, dir: u, w: W.id })) { e.vx += u.x * W.knock; e.vz += u.z * W.knock; e.vy += W.knock * 0.4; e.grounded = false; }
      this.sfx(W.sfx === 'swish' ? 'hit' : W.sfx, e); this.burst(e.x, e.y + 1.1, e.z, '#ffd84d', 9, 4, 0.13); any = true; if (f.isPlayer) this.shake(0.1);
    }
    return any;
  }
  utility(f, W) {
    const d = dirFrom(f.yaw, f.pitch), o = { x: f.x + d.x * 0.5, y: f.eye - 0.1, z: f.z + d.z * 0.5 }; if (f.isPlayer) this.usedUtil++;
    if (W.id === 'bandage') { if (f.hp >= 99.5) { if (f.isPlayer) this.sfx('no', null, 0.5); return false; } f.healT = 1; this.sfx('heal', f); for (let i = 0; i < 10; i++) this.bit(f.x + rand(-0.5, 0.5), f.y + rand(1.4), f.z + rand(-0.5, 0.5), '#8ccf9b', 1.2, 0.12, 0.9, -0.3); return true; }
    if (W.id === 'spring') { const x = f.x + d.x * 1.1, z = f.z + d.z * 1.1, y = this.map.world.floorAt(x, z, 0.3, f.y + 1).y; this.zones.push({ kind: 'pad', x, y, z, r: 0.75, t: 0, life: 25, team: f.team, hit: 9 }); this.emit('z', x, y, z, f.team); this.sfx('spring', f, 0.5); return true; }
    if (W.id === 'plunger') {
      // 붙을 곳이 없어도 뚫어뻥은 날아갔다 돌아온다. 그때는 금방 다시 쏠 수 있다.
      const h = this.map.world.ray(f.x, f.eye, f.z, d.x, d.y, d.z, 48, false), near = h && h.t < 1.4, miss = !h || near, t = h ? h.t : 16, n = miss ? { nx: 0, ny: 0, nz: 0 } : h;
      f.hook = { x: f.x + d.x * t + n.nx * 0.5, y: f.eye + d.y * t + n.ny * 0.5, z: f.z + d.z * t + n.nz * 0.5, t: 2.4, age: 0, miss }; this.sfx('hook', f);
      if (miss && f.isPlayer) this.ui.toast(near ? '너무 가까워요. 조금 멀리서 쏴요!' : '벽이나 물건을 보고 쏴요!'); return miss ? 'miss' : true;
    }
    if (W.id === 'brick') { const k = hyp(d.x, d.z) || 1, x = f.x + d.x / k * 2, z = f.z + d.z / k * 2; this.addZone('brick', x, this.map.world.floorAt(x, z, 0.3, f.y + 1).y, z, f, d.x / k, d.z / k); return true; }
    if (W.id === 'tornado') { const k = hyp(d.x, d.z) || 1, x = f.x + d.x / k * 1.4, z = f.z + d.z / k * 1.4; this.addZone('tornado', x, this.map.world.floorAt(x, z, 0.3, f.y + 1).y, z, f, d.x / k, d.z / k); return true; }
    if (W.id === 'meteor') {
      const h = this.map.world.ray(f.x, f.eye, f.z, d.x, d.y, d.z, 60, false), t = Math.min(h ? h.t : 22, 60) - 0.4, x = clamp(f.x + d.x * t, -this.map.hx + 1, this.map.hx - 1), z = clamp(f.z + d.z * t, -this.map.hz + 1, this.map.hz - 1);
      this.addZone('meteor', x, this.map.world.floorAt(x, z, 0.3, Math.max(0.1, f.eye + d.y * t) + 0.6).y, z, f, 0, 0); return true;
    }
    const v = 17; this.addProj(W.id, f, W, o, { x: d.x * v + f.vx * 0.3, y: d.y * v + 3.4, z: d.z * v + f.vz * 0.3 }, { dmg: W.dmg || 0 }); this.sfx('swish', f, 0.6); return true;
  }

  damage(e, q, by, o) {
    if (!e.alive || e.shieldT > 0 || (this.state !== 'fight' && this.state !== 'end')) return false;
    if (e.blocking && o.dir && !o.self) { const f = dirFrom(e.yaw, 0); if (-(o.dir.x * f.x + o.dir.z * f.z) > 0.25) { this.sfx('clang', e, 0.8); this.burst(o.p.x, o.p.y, o.p.z, '#ffd84d', 5, 3, 0.09); return false; } }
    if (e.human) { if (e !== by) q *= by.human ? HUMAN_DMG[e.diffId] : DIFF[e.diffId].dmg; } else if (!by.human) q *= 0.75;
    e.hp -= q; this.emit('d', e.idx, by.idx, q, o.head ? 1 : 0, o.p.x, o.p.y, o.p.z, o.multi ? 1 : 0); this.hurtFx(e, q, by, o);
    if (e.hp <= 0) this.ko(e, by, o); return true;
  }
  // 맞았을 때 보이고 들리는 것 (두 기기 모두)
  hurtFx(e, q, by, o) {
    e.sinceHurt = 0; e.hurtT = 0; e.flash = 1; if (by !== e) { e.lastHurtBy = by; by.dealt += q; }
    if (by.isPlayer && e !== by) {
      this.hitT = 0; this.hitHead = !!o.head; if (o.head && !o.multi) this.headshots++;
      const n = this.nums.find((m) => m.e === e && m.t < 0.3); if (n) { n.v += q; n.t = 0; n.head = n.head || o.head; } else this.nums.push({ e, x: o.p.x, y: e.y + e.h + 0.15, z: o.p.z, v: q, t: 0, head: o.head, dx: rand(-22, 22) });
      this.sfx(o.head ? 'crit' : 'hit', null, 0.7);
    }
    if (e.isPlayer) { this.sfx('hurt', null, 0.7); this.shake(Math.min(0.12, q * 0.004)); if (by !== e) this.hurtDirs.push({ x: by.x, z: by.z, t: 0 }); }
  }
  ko(e, by, o) {
    const q = this.quiet; this.emit('k', e.idx, by.idx, o.w, o.head ? 1 : 0); this.quiet = true; this.koFx(e, by, o); this.quiet = q;
    if (this.mode === 'relay' && by !== e && by.alive) {
      by.relay++; this.relayArm(by);
      if (by.relay >= RELAY.length) { this.finish(by.team); return; }
      this.relayUp(by); this.emit('a', by.idx, by.relay, by.loadout, by.slot);
    }
  }
  relayUp(by) { by.arm(); by.slot = by.relaySlot; by.quickBack = -1; by.quickFire = false; by.swapT = 0.35; if (by.isPlayer) { this.ui.relay(WEAPONS[RELAY[by.relay]]); this.sfx('ready', null); } }
  koFx(e, by, o) {
    e.hp = 0; e.alive = false; e.koT = 0; e.hook = null; e.outs++; e.streak = 0; this.sfx('unwind', e, 1.2); this.ringFx(e.x, e.y + 0.15, e.z, '#ffd84d', 3, 0.6);
    for (let i = 0; i < 30; i++) { const [a, b] = SHAPES.star(i / 30), v = 6.5, k = by && by !== e ? by.yaw : e.yaw; this.spark(e.x, e.y + 1.6, e.z, Math.cos(k) * a * v, b * v + 1, -Math.sin(k) * a * v, COLORS[e.color].c, 0.14, rand(0.7, 1), 1); }
    for (let i = 0; i < 26; i++) this.bit(e.x, e.y + 1, e.z, pick(['#f6c453', '#f2583e', '#1fa39a', '#fff3df', COLORS[e.color].c]), 6, rand(0.09, 0.17), rand(0.9, 1.6), 0.6);
    for (let i = 0; i < 5; i++) this.puff(e.x + rand(-0.4, 0.4), e.y + rand(1.4), e.z + rand(-0.4, 0.4), '#fff8e8', rand(0.4, 0.8), rand(0.4, 0.7));
    if (by !== e) { by.kos++; by.streak++; }
    if (e.isPlayer) this.killer = by === e ? null : by;
    if (this.mode === 'range') { if (by.isPlayer) this.sfx('ko', null, 0.6); return; }
    this.feed.push({ a: by, b: e, w: o.w, head: o.head, t: 0 }); if (this.feed.length > 5) this.feed.shift();
    if (by.isPlayer && by !== e) { this.sfx('ko', null); this.bestStreak = Math.max(this.bestStreak, by.streak); if (WEAPONS[o.w]?.slot === 2) this.meleeKos = (this.meleeKos || 0) + 1; this.ui.ko(e, by.streak, o.head); }
  }

  // 회오리와 별똥별. 두 기기에서 똑같이 움직인다.
  addZone(kind, x, y, z, f, dx, dz, id = ++this.pid) {
    const [r, life, snd] = { tornado: [1.9, 4.5, 'wind'], meteor: [4, 3.2, 'glitter'], brick: [0, 11, 'place'] }[kind], q = this.quiet, zn = { id, kind, x, y, z, dx, dz, t: 0, r, life, n: 0, team: f.team, f, hit: 0, hp: 160 };
    this.zones.push(zn); if (kind === 'brick') { const w = this.map.world; w.addBox(x, y, z, 3.2, 2.2, 0.5, yawTo(dx, dz), { zone: zn }); }
    this.quiet = true; this.sfx(snd, { x, y, z }); this.quiet = q; this.emit('z', x, y, z, f.team, kind, dx, dz, f.idx, id);
  }
  // 벽돌 벽은 맞을수록 벽돌이 빠지다가 무너진다 (판정은 방장만)
  hitWall(z, q) { if (this.net === 'guest' || z.hp <= 0 || !(q > 0)) return; z.hp -= q; this.emit(z.kind === 'block' ? 'W' : 'w', z.id, z.hp); this.wallFx(z); }
  wallFx(z) { const q = this.quiet, down = z.hp <= 0; this.quiet = true; this.sfx('crack', z, down ? 1 : 0.4); this.quiet = q; if (z.kind === 'block') { for (let i = 0; i < (down ? 14 : 3); i++) this.bit(z.x + rand(-0.4, 0.4), z.y + rand(0.1, 0.9), z.z + rand(-0.4, 0.4), z.b === 19 ? pick(RAIN) : BLOCKS[z.b].c, down ? 4 : 2.5, rand(0.12, 0.26), rand(0.4, 0.8), 0.2); if (down) z.life = z.t; return; } for (let i = 0; i < (down ? 26 : 3); i++) { const k = rand(-1.5, 1.5); this.bit(z.x - z.dz * k, z.y + rand(0.2, 2), z.z + z.dx * k, pick(['#d9694c', '#c9573c', '#f1ddc8']), down ? 5 : 3, rand(0.12, 0.26), rand(0.5, 1), 0.2); } if (down) z.life = z.t; }
  dropWalls() { const w = this.map.world; w.cols = w.cols.filter((c) => !c.zone); }
  whirl(z, dt) {
    const w = this.map.world, nx = z.x + z.dx * 6 * dt, nz = z.z + z.dz * 6 * dt, fy = w.floorAt(nx, nz, 0.3, z.y + 1.2).y;
    if (Math.abs(nx) > this.map.hx - 1 || Math.abs(nz) > this.map.hz - 1 || !w.clear(z.x, z.y + 1.3, z.z, nx + z.dx * 0.5, z.y + 1.3, nz + z.dz * 0.5)) z.dx = z.dz = 0; else { z.x = nx; z.z = nz; z.y = damp(z.y, fy, 10, dt); }
    if (Math.random() < dt * 34) { const a = rand(TAU), h = rand(3.4), r = 0.3 + h * 0.36; this.spark(z.x + Math.cos(a) * r, z.y + h, z.z + Math.sin(a) * r, -Math.sin(a) * 7, 3, Math.cos(a) * 7, pick(['#ffffff', '#bfe9fb', '#8fd9f2', '#ffe14a']), 0.12, 0.5); }
    const bite = z.hit > 0.35; if (bite) z.hit = 0;
    for (const f of this.fighters) {
      if ((this.net === 'guest' && !f.isPlayer) || !f.alive || f.team === z.team || f.shieldT > 0) continue; const dx = f.x - z.x, dz = f.z - z.z, d = hyp(dx, dz) || 0.01; if (d > z.r || f.y > z.y + 4.6 || f.y < z.y - 1) continue;
      f.vy = f.y > z.y + 3.6 ? Math.min(f.vy, 1) : Math.max(f.vy, 8); f.grounded = false; f.vx += (-dz / d * 7 - dx * 2.5 - f.vx) * Math.min(1, 7 * dt); f.vz += (dx / d * 7 - dz * 2.5 - f.vz) * Math.min(1, 7 * dt);
      if (bite) this.damage(f, 5, z.f, { p: { x: f.x, y: f.eye, z: f.z }, w: 'tornado' });
    }
  }
  shower(z) { // 별똥별 9개를 차례로 떨어뜨린다 (방장만)
    if (this.net === 'guest') return;
    while (z.n < 9 && z.t > 0.45 + z.n * 0.22) { z.n++; const a = rand(TAU), r = Math.sqrt(Math.random()) * 3.4, x = z.x + Math.cos(a) * r, q = z.z + Math.sin(a) * r, v = 25, h = 23; this.addProj('meteor', z.f, WEAPONS.meteor, { x: x + h * 0.25, y: z.y + h, z: q + h * 0.12 }, { x: -v * 0.25, y: -v, z: -v * 0.12 }, { dmg: WEAPONS.meteor.dmg }); this.sfx('fall', { x, y: z.y + 4, z: q }, 0.6); }
  }
  // ── 바닥 효과 ──
  smoked(ax, ay, az, bx2, by, bz) {
    for (const s of this.zones) { if (s.kind !== 'smoke' || s.t < 0.25 || s.t > s.life - 0.6) continue; const dx = bx2 - ax, dy = by - ay, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz || 1, t = clamp(((s.x - ax) * dx + (s.y - ay) * dy + (s.z - az) * dz) / l2, 0, 1); if (hyp(ax + dx * t - s.x, ay + dy * t - s.y, az + dz * t - s.z) < s.r * 0.75) return true; } return false;
  }
  updateZones(dt) {
    for (const z of this.zones) {
      z.t += dt; z.hit = (z.hit || 0) + dt;
      if (z.kind === 'smoke' || z.kind === 'brick' || z.kind === 'block') continue; if (z.kind === 'tornado') { this.whirl(z, dt); continue; } if (z.kind === 'meteor') { this.shower(z); continue; }
      for (const f of this.fighters) {
        if (this.net === 'guest' && !f.isPlayer) continue;
        if (!f.alive || hyp(f.x - z.x, f.z - z.z) > z.r || f.y - z.y > 0.5 || f.y - z.y < -0.3) continue;
        if (z.kind === 'pad' && f.vy <= 0.1) { f.vy = 17; f.grounded = false; f.coyote = 0; z.hit = 0; this.sfx('spring', f); }
        if (z.kind === 'jelly' && f.team !== z.team) { f.slowT = 0.3; f.slowK = 0.42; f.slowC = '#8ccf9b'; if (z.hit > 0.5) this.damage(f, 4, z.f, { p: { x: f.x, y: f.eye, z: f.z }, w: 'jelly' }); }
      }
      if (z.kind === 'jelly' && z.hit > 0.5) z.hit = 0;
    }
    this.zones = this.zones.filter((z) => z.t < z.life); const w = this.map.world; if (w.cols.some((c) => c.zone && c.zone.t >= c.zone.life)) w.cols = w.cols.filter((c) => !c.zone || c.zone.t < c.zone.life);
  }

  // ── 반짝임과 조각들 ──
  bit(x, y, z, c, v, s, life, up2 = 0) { if (this.parts.length > 520) return; const a = rand(TAU), u = rand(-0.4, 1), q = Math.sqrt(1 - Math.min(1, u * u)), k = v * rand(0.4, 1); this.parts.push({ x, y, z, vx: Math.cos(a) * q * k, vy: (u + up2) * k, vz: Math.sin(a) * q * k, c, s, t: 0, life, r: rand(TAU), w: rand(-9, 9), k: 0 }); }
  burst(x, y, z, c, n, v, s) { for (let i = 0; i < n; i++) this.bit(x, y, z, c, v, s * rand(0.6, 1.2), rand(0.25, 0.5), 0.2); }
  puff(x, y, z, c, s, life) { if (this.parts.length < 420) this.parts.push({ x, y, z, vx: rand(-0.6, 0.6), vy: rand(0.2, 1), vz: rand(-0.6, 0.6), c, s, t: 0, life, k: 1 }); }
  // 빛나는 꼬리와 불꽃. hold가 있으면 활짝 퍼진 뒤 잠깐 머문다.
  spark(x, y, z, vx, vy, vz, c, s, life, hold = 0) { if (this.parts.length < 640) this.parts.push({ x, y, z, vx, vy, vz, c, s, t: 0, life, k: 2, hold }); }
  ringFx(x, y, z, c, s, life) { this.parts.push({ x, y, z, vx: 0, vy: 0, vz: 0, c, s, t: 0, life, k: 3 }); }
  shake(v) { this.shakeV = Math.min(0.5, this.shakeV + v); }
  sfx(n, who, vol = 1) {
    Sound.play(n, who && who !== this.player ? who : null, vol);
    if (this.net === 'host' && who && (n === 'clang' || !this.quiet)) this.emit('x', n, who.idx ?? [who.x, who.y, who.z], who === this.player && n === 'step' ? 0.9 : vol);
  }
  updateFx(dt, real) {
    for (const p of this.parts) { p.t += dt; if (p.k === 2) { const q = Math.exp(-(p.hold ? 4.2 : 2) * dt); p.vx *= q; p.vy = p.vy * q - (p.hold ? 1.6 : 5) * dt; p.vz *= q; if (p.y < 0.05 && p.vy < 0) { p.y = 0.05; p.vy *= -0.4; } } if (!p.k) { p.vy -= 13 * dt; if (p.y < 0.04 && p.vy < 0) { p.vy *= -0.35; p.vx *= 0.6; p.vz *= 0.6; p.y = 0.04; } p.r += p.w * dt; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
    this.parts = this.parts.filter((p) => p.t < p.life);
    for (const t of this.tracers) t.t += dt; this.tracers = this.tracers.filter((t) => t.t * 150 < t.d + 4);
    for (const b of this.beams) b.t += dt; this.beams = this.beams.filter((b) => b.t < b.life); for (const a of this.arcs) a.t += dt; this.arcs = this.arcs.filter((a) => a.t < 0.34);
    for (const n of this.nums) n.t += real; this.nums = this.nums.filter((n) => n.t < 0.9);
    for (const k of this.feed) k.t += real; this.feed = this.feed.filter((k) => k.t < 5);
    for (const h of this.hurtDirs) h.t += real; this.hurtDirs = this.hurtDirs.filter((h) => h.t < 1.2);
    this.hitT += real; this.shakeV = damp(this.shakeV, 0, 7, real); this.flashV = Math.max(0, this.flashV - real * 0.42);
  }

  // ── 조준 도움 ──
  look(dx, dy, dt) {
    const f = this.player, A2 = ASSIST[this.save.assist], zoom = lerp(1, 1 / (f.W.zoom || 1), f.ads); let k = zoom; this.lock = null;
    if (!f.alive) { this.specYaw = (this.specYaw || 0) - dx; this.specPitch = clamp((this.specPitch || -0.25) - dy, -1.2, 0.6); return; }
    if (A2.cone && this.state === 'fight' && f.W.kind !== 'block') {
      let best = null, ba = A2.cone * DEG * (f.ads > 0.5 ? 0.8 : 1);
      for (const e of this.enemies(f)) {
        const ex = e.x - f.x, ey = e.y + e.h * 0.62 - f.eye, ez = e.z - f.z, d = hyp(ex, ey, ez), ya = angDiff(f.yaw, yawTo(ex, ez)), pa = Math.atan2(ey, hyp(ex, ez)) - f.pitch, a = hyp(ya * Math.cos(f.pitch), pa), lim = ba + Math.atan(0.4 / d);
        if (a < lim && d < 45 && !this.smoked(f.x, f.eye, f.z, e.x, e.center(), e.z) && this.map.world.clear(f.x, f.eye, f.z, e.x, e.y + e.h * 0.7, e.z)) { best = { e, ya, pa, a, d }; ba = a; }
      }
      if (best) {
        this.lock = best; const inn = 1 - clamp(best.a / (A2.cone * DEG + 0.4 / best.d), 0, 1); k *= lerp(1, A2.fric, clamp(inn * 1.8, 0, 1));
        const active = hyp(dx, dy) > 0.0004 || hyp(f.vx, f.vz) > 1 || f.I.fire; if (active && f.slot < 3) { const t = (1 - Math.exp(-A2.pull * dt)) * clamp(inn * 2, 0.15, 1); f.yaw += best.ya * t; f.pitch += best.pa * t * 0.8; }
      }
    }
    f.yaw -= dx * k; f.pitch = clamp(f.pitch - dy * k, -1.5, 1.5);
  }
  // 자동 발사: 가늠자가 상대에 닿으면 저절로 쏜다
  autoFire() {
    const f = this.player, W = f.W; if (!f.alive || !this.canShoot || W.kind === 'block') return false; const d = dirFrom(f.yaw, f.pitch), wall = this.map.world.ray(f.x, f.eye, f.z, d.x, d.y, d.z, 60), max = Math.min(wall ? wall.t : 60, f.slot === 2 ? W.reach : W.proj === 'paint' ? 8 : W.pellets ? 13 : 60);
    const on = this.enemies(f).some((e) => e.hitTest(f.x, f.eye, f.z, d.x, d.y, d.z, max, this.grow(f) * (W.pellets || W.kind === 'proj' ? 1.4 : 1)) && !this.smoked(f.x, f.eye, f.z, e.x, e.center(), e.z));
    if (W.charge) return on ? f.S.charge < 0.98 : f.S.charge > 0;
    return on;
  }

  rope(a, h) { const k = h.miss ? (h.age < 0.22 ? h.age / 0.22 : 1 - (h.age - 0.22) / 0.28) : h.age / HOOK_FLY, q = clamp(k, 0.02, 1), b = { x: lerp(a.x, h.x, q), y: lerp(a.y, h.y, q), z: lerp(a.z, h.z, q) }, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = hyp(dx, dy, dz); Aff.trs(TC, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, Math.asin(dy / l), yawTo(dx, dz)); R.push(L_SOLID, BOX, TC, 0.05, 0.05, l, 0.01, hex('#fff3df')); const r = Math.asin(dy / l) - Math.PI / 2, y = yawTo(dx, dz), s = 1 + clamp(hyp(b.x - this.cam.x, b.y - this.cam.y, b.z - this.cam.z) * 0.05, 0, 1.2), u = [dx / l, dy / l, dz / l]; Aff.trs(TC, b.x, b.y, b.z, r, y); R.push(L_SOLID, CYL, TC, 0.4 * s, 0.34 * s, 0.4 * s, 0.03, hex('#e4472e'), 0.15, 0, 1.6); Aff.trs(TC, b.x - u[0] * 0.5 * s, b.y - u[1] * 0.5 * s, b.z - u[2] * 0.5 * s, r, y); R.push(L_SOLID, CYL, TC, 0.1 * s, 0.8 * s, 0.1 * s, 0.02, hex('#e0a45e')); }

  // ── 화면 그리기 ──
  render(real) {
    const f = this.player, c = this.cam, t = this.time, S = this.save; let base = S.fov * DEG;
    this.third = false;
    if (f.alive) {
      const bob = Math.sin(f.walk * 3.1) * 0.022 * (f.grounded && !f.sliding ? Math.min(1, hyp(f.vx, f.vz) / 7) : 0) * (1 - f.ads);
      const q = this.corr; c.x = f.x + (q ? q.x : 0); c.y = f.eye + bob + (q ? q.y : 0); c.z = f.z + (q ? q.z : 0); c.yaw = f.yaw + rand(-1, 1) * this.shakeV * 0.05; c.pitch = f.pitch + f.kickP * 0.6 * DEG + rand(-1, 1) * this.shakeV * 0.05; c.roll = damp(c.roll, (f.sliding ? 0.045 : 0) - f.I.mx * 0.012, 9, real);
      const zoomed = 2 * Math.atan(Math.tan(base / 2) / (f.W.zoom || 1)); c.fov = damp(c.fov, lerp(base * (f.sliding || f.hook ? 1.07 : 1), zoomed, f.slot < 2 ? f.ads : 0), 22, real);
      this.specYaw = f.yaw; this.specPitch = -0.25;
    } else { // 탈락하면 우리 편을 따라다닌다
      this.third = true; const mate = f.koT > 1.1 && this.fighters.find((m) => m !== f && (m.team === f.team || this.ffa) && m.alive), q = mate || f; this.watch = mate || null;
      const ty = q.y + 1.4, d = dirFrom(this.specYaw || 0, this.specPitch || -0.25), h = this.map.world.ray(q.x, ty, q.z, -d.x, -d.y, -d.z, 4.6), l = Math.max(0.6, (h ? h.t : 4.6) - 0.3), k = 9;
      c.x = damp(c.x, q.x - d.x * l, k, real); c.y = damp(c.y, ty - d.y * l, k, real); c.z = damp(c.z, q.z - d.z * l, k, real); c.yaw = this.specYaw || 0; c.pitch = this.specPitch || -0.25; c.roll = 0; c.fov = damp(c.fov, base, 9, real);
    }
    Object.assign(Sound.listener, { x: c.x, y: c.y, z: c.z, yaw: c.yaw });
    for (const e of this.fighters) if (e !== f || this.third) { const s = e.remote && this.smooth(e, real); if (s) { e.x += s.x; e.y += s.y; e.z += s.z; } e.draw(t, e.team === f.team ? TEAL : CORAL); if (s) { e.x -= s.x; e.y -= s.y; e.z -= s.z; } }
    if (f.hook && !this.third) this.rope(this.gunPoint(f), f.hook);
    this.drawFx(t); if (this.mode === 'build') { if (this.remesh) { this.remesh = false; R.setBlocks(this.map.world); } this.drawAim(t); this.drawHeld(f, c, real); } else if (!this.third && f.W.kind === 'block') { this.drawSpot(f, t); this.drawHeld(f, c, real); } else if (!this.third) this.drawGun(f, c, t, real);
    R.render(c, this.map.env, t);
  }
  drawFx(t) {
    const m = TC;
    for (const p of this.projs) {
      const v = hyp(p.vx, p.vy, p.vz) || 1; Aff.trs(m, p.x, p.y, p.z, Math.asin(clamp(p.vy / v, -1, 1)), yawTo(p.vx, p.vz)); const k = p.kind;
      if (k === 'arrow') { const q = Aff.mul(TB, m, Aff.trs(TA, 0, 0, 0.3, -Math.PI / 2)); R.push(L_SOLID, CYL, q, 0.05, 0.8, 0.05, 0.005, hex('#c9473a'), 0.1, 0, 0.6); }
      else if (k === 'rocket') { const q = Aff.mul(TB, m, Aff.trs(TA, 0, 0, 0, -Math.PI / 2)); R.push(L_SOLID, CYL, q, 0.26, 0.42, 0.26, 0.05, hex('#d8402c'), 0.15); const q2 = Aff.mul(TB, m, Aff.trs(TA, 0, 0, -0.28, -Math.PI / 2)); R.push(L_SOLID, CYL, q2, 0.2, 0.2, 0.2, 0.01, hex('#fffaf0'), 0, 0, 0.3); }
      else if (k === 'ice') { Aff.trs(m, p.x, p.y, p.z, t * 7 + p.spin, t * 5, 0); R.push(L_SOLID, BOX, m, 0.3, 0.3, 0.3, 0.05, hex('#c9f0fb'), 0.3); }
      else if (k === 'paint') { const s = 0.13 + p.t * 0.75; R.push(L_SOLID, SPH, m, s, s, s * 1.5, 0, hex(p.c), 0.25); }
      else if (k === 'bubble') { const s = 0.46 + Math.sin(t * 9 + p.spin) * 0.03; R.push(L_GLASS, SPH, m, s, s, s, 0, hex('#bfe9fb'), 0.6, 0, 1, 0.45); R.push(L_GLASS, SPH, Aff.trs(m, p.x - 0.09, p.y + 0.12, p.z), 0.1, 0.1, 0.1, 0, [1, 1, 1], 1, 0, 1, 0.9); }
      else if (k === 'candy') { Aff.trs(m, p.x, p.y, p.z, t * 9 + p.spin, t * 7, 0); const q = hex(p.c); R.push(L_SOLID, SPH, m, 0.2, 0.2, 0.2, 0, q, 0.55); for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) R.push(L_SOLID, SPH, Aff.mul(TB, m, Aff.trs(TA, a * 0.1, b * 0.1, c * 0.1)), 0.1, 0.1, 0.1, 0, q, 0.55); R.push(L_GLASS, SPH, m, 0.42, 0.42, 0.42, 0, q, 1, 0, 1, 0.28); }
      else if (k === 'firework') { const q = Aff.mul(TB, m, Aff.trs(TA, 0, 0, 0, -Math.PI / 2)); R.push(L_SOLID, CYL, q, 0.17, 0.4, 0.17, 0.03, hex(p.c), 0.3); const q2 = Aff.mul(TB, m, Aff.trs(TA, 0, 0, -0.27, -Math.PI / 2)); R.push(L_SOLID, CYL, q2, 0.24, 0.17, 0.24, 0.01, hex('#ffe14a'), 0.4, 0, 0.05); }
      else if (k === 'meteor') { Aff.trs(m, p.x, p.y, p.z, t * 5 + p.spin, t * 4, 0); R.push(L_SOLID, SPH, m, 0.5, 0.5, 0.5, 0, hex('#ffe14a'), 0.95); R.push(L_GLASS, SPH, m, 1, 1, 1, 0, hex('#ff9f3f'), 1, 0, 1, 0.35); }
      else { Aff.trs(m, p.x, p.y, p.z, t * 6 + p.spin, t * 4, 0, 1.3); drawParts(L_SOLID, MODELS[k], Float32Array.from(m), null, k === 'ball' && Math.sin(p.t * p.t * 22) > 0 ? 0.45 : 0); }
    }
    for (const z of this.zones) {
      const g = ease(clamp(z.t * 4, 0, 1)) * ease(clamp((z.life - z.t) * 1.6, 0, 1));
      if (z.kind === 'smoke') for (const [x, y, q, s, ph] of z.seeds) { const s2 = s * g * (1 + Math.sin(t * 0.9 + ph) * 0.06); R.push(L_GLASS, SPH, Aff.trs(m, z.x + x * g, z.y + y * g, z.z + q * g), s2, s2, s2, 0, hex('#fffaf0'), 0.3, 0, 1, 0.8); }
      if (z.kind === 'jelly') { for (const [x, q, s] of [[0, 0, 4.6], [1.6, 0.6, 2.4], [-1.5, 1, 2.2], [0.3, -1.7, 2.3], [-1.2, -1.2, 2]]) R.push(L_GLASS, SPH, Aff.trs(m, z.x + x * g, z.y + 0.03, z.z + q * g), s * g, 0.3 + Math.sin(t * 4 + x) * 0.05, s * g, 0, hex('#8ccf9b'), 0.15, 0, 1, 0.75); }
      if (z.kind === 'tornado') for (let i = 0; i < 9; i++) { const h = i / 8, r = (0.35 + h * 1.5) * g; R.push(L_GLASS, TOR, Aff.trs(m, z.x + Math.sin(t * 7 + i * 0.8) * 0.16 * (1 + h), z.y + 0.2 + h * 3.5, z.z + Math.cos(t * 7 + i * 0.8) * 0.16 * (1 + h), Math.sin(t * 9 + i) * 0.16, t * 12 + i, Math.cos(t * 8 + i) * 0.16), r * 2, 0.36, r * 2, 0.2, hex(i % 3 === 1 ? '#ffffff' : '#bfe9fb'), 0.45, 0, 1, 0.5); }
      if (z.kind === 'block') { // 놓을 때 통 커지고, 맞을수록 어두워진다
        const b = BLOCKS[z.b], s = 1 - 0.35 * (1 - ease(clamp(z.t * 9, 0, 1))); R.push(L_SOLID, CUBE, Aff.trs(m, z.x, z.y + 0.5, z.z, 0, 0, 0, s), 1, 1, 1, 0, hex(b.c), b.e || 0, 20 + (b.p || 0), 1, 1, b.ps || 1);
        if (z.hp < BLK_HP) R.push(L_GLASS, CUBE, m, 1.012, 1.012, 1.012, 0, hex('#2b2a33'), 0, 0, 1, 0.5 * (1 - z.hp / BLK_HP));
      }
      if (z.kind === 'brick') { // 아래 줄부터 뚝딱뚝딱 쌓인다
        const yaw = yawTo(z.dx, z.dz), rx = -z.dz, rz = z.dx, left = Math.ceil(20 * clamp(z.hp / 160, 0, 1));
        for (let i = 0; i < 20; i++) { const row = (i / 4) | 0, k = ease(clamp((z.t - row * 0.05) * 9, 0, 1)) * ease(clamp((z.life - z.t) * 3, 0, 1)); if ((i * 7 + 3) % 20 >= left || k <= 0) continue; const o = (i % 4 - 1.5) * 0.8 + (row % 2 ? 0.1 : -0.1); R.push(L_SOLID, BOX, Aff.trs(m, z.x + rx * o, z.y + 0.22 + row * 0.44 + (1 - k) * 0.5, z.z + rz * o, 0, yaw), 0.77 * k, 0.41 * k, 0.5 * k, 0.05, hex(['#d9694c', '#e07a5c', '#c9573c'][(i * 5) % 3])); }
      }
      if (z.kind === 'meteor') { const s = 1 + Math.sin(t * 6) * 0.05; for (const [r, c] of [[3.9, '#ffe14a'], [2.6, '#ff9f3f']]) R.push(L_GLASS, TOR, Aff.trs(m, z.x, z.y + 0.06, z.z), r * 2 * g * s, 0.09, r * 2 * g * s, 0.07, hex(c), 1, 0, 1, 0.8); }
      if (z.kind === 'pad') { const k = 0.35 + 0.65 * clamp(z.hit * 5, 0, 1); R.push(L_SOLID, CYL, Aff.trs(m, z.x, z.y + 0.05, z.z), 1.4 * g, 0.1, 1.4 * g, 0.04, hex('#e4572e')); for (let i = 0; i < 3; i++) R.push(L_SOLID, TOR, Aff.trs(m, z.x, z.y + 0.13 + i * 0.09 * k, z.z), 0.95 * g, 0.05, 0.95 * g, 0.04, hex('#c7ced4')); R.push(L_SOLID, CYL, Aff.trs(m, z.x, z.y + 0.16 + 0.28 * k, z.z), 1.3 * g, 0.1, 1.3 * g, 0.04, hex('#f6c453'), 0.15); }
    }
    this.drawGlow(t);
    for (const p of this.parts) { if (p.k > 1) continue; const u = p.t / p.life, s = p.k ? p.s * (0.6 + u * 0.8) : p.s * (1 - u * u); Aff.trs(m, p.x, p.y, p.z, p.r || 0, (p.r || 0) * 1.3); if (p.k) R.push(L_GLASS, SPH, m, s, s, s, 0, hex(p.c), 0.35, 0, 1, (1 - u) * 0.85); else R.push(L_SOLID, CUBE, m, s, s * 0.35, s, 0, hex(p.c), 0.35); }
    for (const q of this.tracers) { const h = Math.min(q.d, q.t * 150 + 1.2), b = Math.max(0, h - 2.6), dx = (q.b.x - q.a.x) / q.d, dy = (q.b.y - q.a.y) / q.d, dz = (q.b.z - q.a.z) / q.d, mid = (h + b) / 2, l = h - b; if (l < 0.05) continue; Aff.trs(m, q.a.x + dx * mid, q.a.y + dy * mid, q.a.z + dz * mid, Math.asin(clamp(dy, -1, 1)), yawTo(dx, dz)); R.push(L_GLASS, BOX, m, 0.035, 0.035, l, 0.01, hex(q.c), 1, 0, 1, 0.75); if (q.big) R.push(L_SOLID, SPH, Aff.trs(m, q.a.x + dx * h, q.a.y + dy * h, q.a.z + dz * h), 0.13, 0.13, 0.13, 0, hex(q.c), 0.6); }
  }
  // a에서 b까지 이어지는 빛 막대
  seg(a, b, w, c, alpha) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = hyp(dx, dy, dz); if (l < 0.01) return; Aff.trs(TC, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, Math.asin(clamp(dy / l, -1, 1)), yawTo(dx, dz)); R.push(L_GLASS, CUBE, TC, w, w, l + w * 0.4, 0, hex(c), 1, 0, 1, alpha); }
  drawGlow(t) {
    const m = TC, cam = this.cam, near = (x, y, z) => clamp(hyp(x - cam.x, y - cam.y, z - cam.z) / 4, 0.1, 1);
    for (const p of this.parts) {
      if (p.k < 2) continue; const u = p.t / p.life;
      if (p.k === 3) { const r = p.s * (1 - (1 - u) ** 3); R.push(L_GLASS, TOR, Aff.trs(m, p.x, p.y, p.z), r * 2, 0.12 * (1 - u), r * 2, 0.1 * (1 - u) + 0.01, hex(p.c), 1, 0, 1, (1 - u) * 0.8); continue; }
      const s = p.s * (1 - u * u) * near(p.x, p.y, p.z) * (p.hold ? 1 + hyp(p.x - cam.x, p.z - cam.z) * 0.05 : 1), v = hyp(p.vx, p.vy, p.vz) * near(p.x, p.y, p.z); Aff.trs(m, p.x, p.y, p.z, Math.asin(clamp(p.vy / (hyp(p.vx, p.vy, p.vz) || 1), -1, 1)), yawTo(p.vx, p.vz)); R.push(L_GLASS, CUBE, m, s, s, s + Math.min(0.55, v * 0.05), 0, hex(p.c), 1, 0, 1, Math.min(1, (1 - u) * 1.6));
    }
    for (const b of this.beams) {
      const k = 1 - b.t / b.life;
      if (b.k === 'zap') { const w = 0.05 + k * 0.05; for (const [pts, c, s, al] of [[b.pts, '#4fb8ff', 3.2, 0.4], [b.pts, '#ffffff', 1, 1], [b.pts2, '#ffe14a', 0.8, 0.9]]) for (let i = 1; i < pts.length; i++) this.seg(pts[i - 1], pts[i], w * s * Math.min(near(pts[i].x, pts[i].y, pts[i].z), near(pts[i - 1].x, pts[i - 1].y, pts[i - 1].z) * 1.6), c, al * k); for (const [p, q] of b.twigs) this.seg(p, q, w * 0.7, '#8fe3ff', k); continue; }
      // 무지개 여섯 가닥이 꼬이며 나아간다
      const a = b.f === this.player && !this.third ? this.gunPoint(b.f) : b.f === this.player ? b.f.muzzle() : b.a, dx = b.b.x - a.x, dy = b.b.y - a.y, dz = b.b.z - a.z, d = hyp(dx, dy, dz) || 1, n = clamp(Math.ceil(d / 1.4), 2, 22), hl = hyp(dx, dz) || 0.001, rx = -dz / hl, rz = dx / hl, ux = -dx * dy / d / hl, uy = hl / d, uz = -dz * dy / d / hl;
      for (let c = 0; c < 6; c++) { let p = null; for (let i = 0; i <= n; i++) { const q = i / n, an = c * TAU / 6 + q * d * 0.55 - t * 16, r = 0.05 + Math.min(0.11, q * d * 0.03), A = Math.cos(an) * r, B = Math.sin(an) * r, o = { x: a.x + dx * q + rx * A + ux * B, y: a.y + dy * q + uy * B, z: a.z + dz * q + rz * A + uz * B }; if (p) this.seg(p, o, 0.055, RAIN[c], 0.85 * k); p = o; } }
      this.seg(a, b.b, 0.07, '#ffffff', 0.7 * k); R.push(L_GLASS, SPH, Aff.trs(m, b.b.x, b.b.y, b.b.z), 0.5 * k, 0.5 * k, 0.5 * k, 0, hex('#fff6c9'), 1, 0, 1, 0.6 * k);
    }
    for (const q of this.arcs) { // 야광봉이 지나간 자리
      const f = q.f, own = f.isPlayer && !this.third, R0 = own ? 1.15 : 1.5, head = ease(clamp(q.t / 0.2, 0, 1)), fade = 1 - clamp((q.t - 0.16) / 0.18, 0, 1); let p = null;
      for (let i = 0; i <= 16; i++) { const u = i / 16; if (u > head) break; const d = dirFrom(f.yaw + (0.95 - u * 1.9), clamp(f.pitch + q.up * (0.42 - u * 0.84), -1.4, 1.4)), o = { x: f.x + d.x * R0, y: f.eye - 0.18 + d.y * R0, z: f.z + d.z * R0 }; if (p) { const al = fade * (0.25 + 0.75 * u / Math.max(0.1, head)); const g = own ? 0.45 : 1; this.seg(p, o, 0.2 * g, '#7dffb0', al * 0.4); this.seg(p, o, 0.07 * g, '#eafff2', al); } p = o; }
    }
  }
  // 1인칭 손과 무기
  drawGun(f, c, t, real) {
    const id = f.W.id, m = MODELS[id], a = ease(f.ads), W = f.W; if (W.scope && a > 0.85) return;
    const v = Math.min(1, hyp(f.vx, f.vz) / 7) * (f.grounded && !f.sliding ? 1 : 0.15) * (1 - a * 0.85), k = f.walk * 3.1, sw = f.swapT / 0.26;
    this.swayX = damp(this.swayX || 0, clamp(angDiff(this.lastYaw ?? f.yaw, f.yaw) * 3, -0.09, 0.09), 14, real); this.swayY = damp(this.swayY || 0, clamp((f.pitch - (this.lastPitch ?? f.pitch)) * 3, -0.07, 0.07), 14, real); this.lastYaw = f.yaw; this.lastPitch = f.pitch;
    let s = 0.66, x = lerp(0.29, 0, a), y = lerp(-0.29, -m.top * s - 0.035, a), z = lerp(-0.74, -0.66, a), rx = lerp(0.03, 0, a), ry = lerp(0.07, 0, a), rz = 0;
    const thr = clamp((t - (f.throwT ?? -9)) / 0.35, 0, 1); if (thr < 1) y -= Math.sin(thr * Math.PI) * 0.16;
    if (f.slot === 2) {
      const q = clamp(f.swingT / 0.34, 0, 1), e = q < 0.35 ? q / 0.35 : 1 - (q - 0.35) / 0.65, w = q < 1 ? ease(e) : 0; x = 0.36 - w * 0.3; y = -0.36 + w * 0.12; z = -0.78 - w * 0.16; rx = -0.35 - w * 1.05; rz = 0.12 + w * 0.65;
      if (id === 'lid') { x = f.blocking ? 0 : 0.2 - w * 0.15; y = f.blocking ? -0.2 : -0.3 + w * 0.1; z = -0.75 - w * 0.3; rx = 0; rz = 0; }
    } else if (f.S.reload > 0) { const q = 1 - f.S.reload / W.reload, h = Math.sin(clamp(q, 0, 1) * Math.PI); rx = -h * 0.55; rz = h * 0.4; y -= h * 0.1; ry += h * 0.2; }
    if (id === 'bow') { rz += lerp(0.35, 0.12, a); x = lerp(0.22, 0.1, a); y = lerp(-0.16, -0.14, a); z = -0.72; s = 0.72; }
    if (id === 'whisk' && f.S.spin > 0.3) { x += rand(-1, 1) * 0.0035 * f.S.spin; y += rand(-1, 1) * 0.0035 * f.S.spin; }
    x += Math.sin(k * 0.5) * 0.012 * v + this.swayX * (1 - a * 0.7); y += -Math.abs(Math.cos(k * 0.5)) * 0.014 * v - sw * 0.3 - this.swayY * (1 - a * 0.7) + (f.grounded ? 0 : clamp(-f.vy * 0.004, -0.04, 0.05)); z += f.kickZ * (1 - a * 0.4); rx += f.kickZ * 0.9 * (1 - a * 0.7) - sw * 0.5; if (f.sliding) rz += 0.16;
    const cam = Aff.trs(Aff.id(), c.x, c.y, c.z, c.pitch, c.yaw, c.roll), h = Aff.mul(Aff.id(), cam, Aff.trs(Aff.id(), x, y, z, rx, ry, rz, s));
    drawParts(L_VIEW, m, h, f.gunNodes(id)); const hc = hex(COLORS[f.color].c), hand = (px, py, pz, r) => R.push(L_VIEW, SPH, Aff.mul(TB, h, Aff.trs(TC, px, py, pz)), r, r * 0.9, r * 1.1, 0, hc), cuff = (px, py, pz) => R.push(L_VIEW, TOR, Aff.mul(TB, h, Aff.trs(TC, px, py, pz, 1.1, 0, 0)), 0.15, 0.05, 0.15, 0.045, hex(TEAL));
    if (f.slot === 2) { if (id !== 'lid') { hand(0, -0.02, 0.02, 0.17); cuff(0, -0.09, 0.08); } } else if (id === 'bow') { hand(0, 0, -0.14, 0.18); hand(0.02, -0.02, 0.06 + f.S.charge * 0.26, 0.15); } else { hand(0.005, -0.15, 0.05, 0.17); cuff(0.02, -0.2, 0.13); if (id !== 'spray' && id !== 'pea' && id !== 'bubble' && id !== 'star') { hand(-0.055, -0.045, -0.24, 0.15); cuff(-0.09, -0.12, -0.19); } }
    if (t - f.lastFire < 0.045 && W.kind === 'hitscan') { const q = m.muzzle, s2 = W.pellets ? 0.26 : 0.15; R.push(L_VIEW, SPH, Aff.mul(TB, h, Aff.trs(TC, q[0], q[1], q[2] - 0.06, 0, 0, rand(3))), s2, s2 * 0.7, s2, 0, hex('#fff0b8'), 1); }
  }
}
