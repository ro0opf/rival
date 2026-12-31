'use strict';
// 같이 하기. PC(방장) 한 대와 휴대폰(친구) 두 대까지. PC가 모든 판정을 하고, 휴대폰은 조작을 보내고 장면을 받아 그린다.
// 휴대폰은 자기 움직임만 미리 계산해서 바로 보여 주고, 나머지는 0.1초쯤 전 모습을 부드럽게 이어 그린다.
const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000, r4 = (v) => Math.round(v * 1e4) / 1e4;
const nowS = () => performance.now() / 1000;
const num = (v, a, b, d = 0) => (Number.isFinite(v) ? clamp(v, a, b) : d);

const Net = {
  where: 'check', // 이 기기의 역할: check(확인 중) | off(서버 없음) | old(옛 서버) | host(PC) | guest(휴대폰)
  // 방장이 보는 친구 자리. k: 서버의 자리 번호, on: 연결됨, p: 친구가 알려 준 이름과 무기, fresh: 연결된 뒤 인사를 마침, off: 끊긴 때, told: 이 친구에게 알려 둔 기다리는 까닭
  seat: [null, ...[1, 2].map((k) => ({ k, on: false, p: null, fresh: false, paused: false, off: 0, told: '' }))],
  ws: null, peer: false, wait: '', paused: false, playing: false, ev: [], room: null, token: null, code: '', address: null, typed: '', msg: '', tries: 0, sent: 0, stop: false,

  // ── 연결 ──
  async init() {
    setInterval(() => this.send({ t: 'p' }), 3000); setInterval(() => this.watch(), 500);
    if (!location.protocol.startsWith('http')) { this.where = 'off'; return; }
    try {
      const r = await fetch('/info', { cache: 'no-store' }), j = await r.json();
      if (j.app !== 'taeyeop') this.where = 'off'; else if (!j.seats) this.where = 'old';
      else if (r.ok && !location.search.includes('guest')) { this.where = 'host'; this.code = j.code; this.address = j.address; this.connect(); } else this.where = 'guest';
    } catch { this.where = 'off'; }
    if (App.state === 'menu') Menu.show(this.where === 'guest' || this.where === 'old' || location.hash === '#together' ? 'together' : undefined);
  },
  async join() {
    this.msg = ''; Sound.start(); Full.enter();
    try {
      const r = await fetch('/join', { headers: { 'X-Room-Code': this.typed.replace(/\D/g, '') || '-', 'X-Game': '3' }, cache: 'no-store' });
      if (r.ok) { this.token = (await r.json()).token; this.tries = 0; this.stop = false; this.connect(); return; }
      this.msg = { 403: '방 번호가 달라요. PC 화면을 다시 봐 주세요.', 409: '방이 꽉 찼어요. PC까지 세 명이 같이 할 수 있어요.', 426: '게임이 새로워졌어요. 이 화면을 새로고침한 다음 다시 들어와 주세요.', 429: '너무 많이 틀렸어요. 1분 뒤에 다시 해 주세요.' }[r.status] || '들어갈 수 없어요.';
    } catch { this.msg = 'PC와 연결할 수 없어요. PC에서 게임이 켜져 있는지 봐 주세요.'; }
    this.redraw();
  },
  connect() {
    const guest = this.where === 'guest', ws = new WebSocket(`ws://${location.host}/ws/${guest ? 'guest?token=' + encodeURIComponent(this.token) : 'host'}`); this.ws = ws;
    ws.onopen = () => { this.tries = 0; this.redraw(); };
    ws.onmessage = (e) => { if (this.ws !== ws || typeof e.data !== 'string') return; if (e.data[0] === '!') { this.system(e.data); return; } const k = guest ? 0 : +e.data[0]; { let m; try { m = JSON.parse(guest ? e.data : e.data.slice(1)); } catch { return; } if (!m || typeof m !== 'object') return; if (guest) this.fromHost(m); else this.fromGuest(k, m); } };
    ws.onclose = () => {
      if (this.ws !== ws) return; this.ws = null; this.peer = false; for (const S of this.guests(true)) this.lose(S); if (this.stop) return this.redraw();
      if (guest && ++this.tries > 20) { this.token = null; this.msg = '연결이 끊겼어요. 방 번호를 다시 넣어 주세요.'; this.home(); return; }
      setTimeout(() => { if (!this.ws && !this.stop) this.connect(); }, 1500); this.redraw();
    };
  },
  // 방장은 seat 자리의 친구에게만, 안 쓰면 모두에게 보낸다
  send(o, seat = '') { if (this.ws && this.ws.readyState === 1) this.ws.send(seat + JSON.stringify(o)); },
  guests(all) { return this.seat.filter((S) => S && S.on && (all || S.p)); },
  // 지금 경기 안에서 이어져 있는 친구들
  mates(g) { return g.friends.filter((f) => f.seat && this.seat[f.seat].on && this.seat[f.seat].fresh); },
  lose(S) { S.on = S.fresh = S.paused = false; S.p = null; S.off = nowS(); },
  system(w) {
    if (w === '!replaced') { this.stop = true; this.token = null; this.msg = '다른 창에서 열려서 여기는 닫혔어요.'; if (this.game()) this.home(); return; }
    if (this.where === 'host') { const S = this.seat[+w.slice(-1)]; if (!S) return; this.lose(S); S.on = w.startsWith('!on'); if (!S.on) this.tell(); this.share(); }
    else { this.peer = w === '!peer-on'; if (this.peer) { this.wait = ''; this.hi(); } }
    this.redraw();
  },
  leave() { this.send({ t: 'leave' }); this.stop = true; this.token = null; this.room = null; this.peer = false; if (this.ws) this.ws.close(); this.ws = null; },
  game() { return App.game && App.game.net ? App.game : null; },
  redraw() { if (App.state === 'menu' && Menu.tab === 'together') Menu.draw(); },
  home() { if (this.game()) { App.settle(false, true); App.toMenu('together'); } else this.redraw(); },
  // 누군가를 기다리느라 멈춰 있어야 하는가. 빈 글이면 계속한다.
  hold() { const g = this.game(); return !g || g.over ? '' : g.net === 'host' ? this.why(g, 0) : !this.peer ? 'lost' : this.wait; },
  // 모두가 멈춘 까닭을 '종류:이름'으로 쓴다. me 자리의 친구 때문인 것은 뺀다(그 친구는 스스로 안다).
  // 블록 짓기에서는 친구가 창을 열거나 끊겨도 나머지는 계속 짓는다. 방장 화면이 가려졌을 때만 멈춘다.
  why(g, me) {
    if (me && this.paused) return 'pause:' + (App.save.name || '방장'); if (g.mode === 'build') return '';
    for (const f of g.friends) if (f.remote && f.seat !== me) { const S = this.seat[f.seat]; if (!S.on || !S.fresh) return (g.friends.some((q) => q !== f && q.remote) ? 'sub:' : 'lost:') + f.name; if (S.paused) return 'pause:' + f.name; }
    return '';
  },
  // 기다리는 까닭이 바뀌면 친구들에게 알린다
  share() { const g = this.game(); if (!g || g.net !== 'host') return; for (const f of this.mates(g)) { const S = this.seat[f.seat], w = g.over ? '' : this.why(g, f.seat); if (w !== S.told) { S.told = w; this.send({ t: 'wait', why: w }, f.seat); } } },
  // 셋이 하다가 한 명의 연결이 끊겨 돌아오지 않으면 로봇이 대신 뛴다
  watch() {
    const g = this.game(), t = nowS(); if (!g || g.net !== 'host' || g.over || g.mode === 'build' || !this.ws || !this.mates(g).length) return;
    for (const f of g.friends) if (f.remote && !this.seat[f.seat].on && t - this.seat[f.seat].off > 8) g.sub(f);
    this.share();
  },
  pause(on) { const g = this.game(); if (!g) return; const v = !!on && (g.mode !== 'build' || document.hidden); if (g.net === 'guest') this.send({ t: 'pause', on: v }); else { this.paused = v; this.share(); } },

  // ── 서로 알리는 것 ──
  me() { const s = App.save; return { name: s.name, animal: s.animal, color: s.color, loadout: s.togLoadout, assist: s.assist, diffId: s.level }; },
  hi() { this.send({ t: 'hi', p: this.me() }); },
  // 서로 대결은 개인전(모두 각자)과 팀전으로 나뉜다. 개인전이면 겨루는 사람 수, 아니면 0. 사람보다 많이 고르면 로봇이 채운다.
  solo() { const s = App.save; return s.togKind === 'versus' && s.togVs !== 'team' ? clamp(+s.togSolo || 2, Math.max(2, this.guests().length + 1), 6) : 0; },
  // 셋이 팀전을 할 때 혼자 한 편이 되는 자리(0은 방장). 둘뿐이면 방장과 친구가 다른 편이다.
  side() { const s = App.save; return s.togKind !== 'versus' || this.solo() || this.guests().length < 2 ? null : [0, 1, 2].includes(s.togSide) ? s.togSide : 0; },
  team(k) { const v = this.side(); return App.save.togKind !== 'versus' ? 0 : this.solo() ? this.guests().findIndex((S) => S.k === k) + 1 : v === null || v === 0 ? 1 : +(k === v); },
  size() { const s = App.save; return s.togKind !== 'versus' ? clamp(s.togSize, Math.max(2, this.guests().length + 1), 5) : this.solo() ? 1 : clamp(s.togSize, 2, 3); },
  ffa() { const n = this.solo(); return n > 2 ? n : 0; }, // 둘이면 보통의 1대1
  names() { return [App.save.name || '방장', ...this.guests().map((S) => S.p.name)]; },
  rules() { const s = App.save; return { kind: s.togKind, map: s.map, size: this.size(), target: s.target, diff: s.diff, name: s.name || '방장', who: this.names(), ffa: this.ffa(), solo: this.solo(), world: s.world }; },
  tell() { this.send({ t: 'room', r: this.rules(), playing: !!this.game() }); },
  changed() { if (this.where === 'host') { if (this.guests().length) this.tell(); } else if (this.peer) this.hi(); },
  // 휴대폰에서 온 정보는 아는 값만 받아들인다
  clean(p) {
    p = p && typeof p === 'object' ? p : {}; const l = Array.isArray(p.loadout) ? p.loadout : [];
    return { name: String(p.name || '친구').slice(0, 8), animal: has(ANIMALS, p.animal) ? p.animal : 'bunny', color: has(COLORS, p.color) ? p.color : 'sky', loadout: DEFAULTS.loadout.map((d, i) => (has(WEAPONS, l[i]) && WEAPONS[l[i]].slot === i ? l[i] : d)), assist: [0, 1, 2].includes(p.assist) ? p.assist : 1, diffId: has(DIFF, p.diffId) ? p.diffId : 'easy' };
  },

  // ── 방장(PC) ──
  begin() {
    const L = this.guests(), s = App.save, k = s.togKind; if (!L.length) return; this.paused = false; for (const S of L) S.paused = false;
    App.begin(new Game({ mode: k === 'relay' || k === 'build' ? k : 'duel', blocks: k === 'build' ? App.readWorld() : '', versus: k === 'versus', ffa: this.ffa(), map: s.map, size: this.size(), diff: s.diff, target: s.target, save: s, ui: Hud, net: 'host', friends: L.map((S) => ({ ...S.p, seat: S.k, team: this.team(S.k) })) }));
    this.ev = []; for (const f of App.game.friends) this.start(f);
  },
  // 하던 경기에 다시 들어온 친구에게. 밀린 일을 먼저 내보내야 같은 일이 두 번 전해지지 않는다.
  sync(f) { this.flush(this.game()); this.start(f); },
  // 지금 경기 상태를 통째로 보낸다. 시작할 때와 다시 연결됐을 때 쓴다.
  start(f) {
    const g = this.game(); this.sent = 0; f.gid = this.gid = (this.gid || 0) + 1; f.inq = []; f.ack = -1; this.seat[f.seat].told = ''; // gid: 이전 판에서 늦게 온 조작을 거른다
    this.send({ t: 'start', gid: f.gid, blocks: g.mode === 'build' ? g.map.world.pack() : '', o: { mode: g.mode, map: g.def, size: g.size, target: g.target, diff: g.diffId, ffa: g.ffa }, me: f.idx, score: g.score, round: g.round, state: g.state, stT: g.stT, clock: g.clock, pads: g.zones.filter((z) => z.kind === 'pad').map((z) => [z.x, z.y, z.z, z.team, z.t]), blks: g.zones.filter((z) => z.kind === 'block' && z.hp > 0).map((z) => [z.x, r3(z.y), z.z, z.f.idx, z.b, z.id, z.hp]), walls: g.zones.filter((z) => z.kind === 'brick').map((z) => [z.x, z.y, z.z, z.f.idx, z.dx, z.dz, z.id, z.hp, z.t]),
      f: g.fighters.map((e) => ({ name: e.name, team: e.team, animal: e.animal, color: e.color, loadout: e.loadout, x: e.x, y: e.y, z: e.z, yaw: e.yaw, ep: e.ep, alive: e.alive, slot: e.slot, kos: e.kos, outs: e.outs, dealt: e.dealt, relay: e.relay, human: e.human, blk: e.blk })) }, f.seat);
    this.share();
  },
  fromGuest(k, m) {
    const g = this.game(), S = this.seat[k], f = g && g.friends.find((q) => q.seat === k); if (!S) return;
    if (m.t === 'i') { if (f && m.g === f.gid && Array.isArray(m.q)) for (const q of m.q) if (Array.isArray(q)) f.inq.push(this.input(q, m.v)); }
    else if (m.t === 'b' || m.t === 'h') { if (f && g.mode === 'build' && m.g === f.gid) { if (m.t === 'b') g.guestEdit(f, m.q); else if (Number.isInteger(m.id) && BLOCKS[m.id]) f.blk = m.id; } }
    else if (m.t === 'hi') this.hello(S, m.p);
    else if (m.t === 'pause') { S.paused = !!m.on; this.share(); }
    else if (m.t === 'leave') this.gone(S, f);
  },
  hello(S, raw) {
    const g = this.game(), first = !S.fresh, p = this.clean(raw), n = [App.save.name || '방장', ...this.guests().filter((q) => q !== S).map((q) => q.p.name)];
    if (n.includes(p.name)) p.name = p.name.slice(0, 7) + S.k; S.p = p; S.fresh = true; // 이름이 같으면 번호를 붙인다
    if (g && !g.over) {
      let f = g.friends.find((q) => q.seat === S.k), add = false;
      if (!f) { // 화면을 새로고침하고 돌아온 친구는 하던 자리를 이어받는다. 블록 짓기에는 도중에 들어와도 된다.
        const L = g.friends.filter((q) => !q.seat || !this.seat[q.seat].on); f = L.find((q) => q.name === p.name) || L[0];
        if (f) f.seat = S.k; else if (g.mode === 'build') { f = g.join({ ...p, seat: S.k }); add = true; }
      }
      if (f) { g.welcome(f, p); if (add) for (const q of this.mates(g)) this.sync(q); else if (first) this.sync(f); }
    }
    this.tell(); this.share(); this.redraw();
  },
  // 친구가 '나가기'를 눌렀다. 다른 친구가 남아 있으면 계속한다.
  gone(S, f) {
    const g = this.game(); this.lose(S);
    if (f && !g.over) {
      f.seat = 0; if (g.mode === 'build') g.bye(f); else if (g.friends.some((q) => q !== f && q.remote)) g.sub(f); else { this.msg = '친구가 나갔어요.'; this.home(); return; }
    }
    this.tell(); this.share(); this.redraw();
  },
  input(q, view) {
    const b = q[5] | 0, on = (n) => !!(b & n);
    return { n: q[0], ep: q[1], dt: num(q[2], 0.0001, 0.05), view: num(view, 0, 1e9), I: { mx: num(q[3], -1, 1), mz: num(q[4], -1, 1), jump: on(1), slide: on(2), fire: on(4) && on(128), alt: on(8), reload: on(16), util: on(32), quick: on(64), slot: num(q[6], -1, 2, -1) | 0 }, yaw: num(q[7], -1e6, 1e6), pitch: num(q[8], -1.5, 1.5) };
  },
  // 매 프레임 끝에 부른다
  tick(g) {
    const t = nowS();
    if (g.net === 'guest') { if (g.out.length && t - this.sent > 0.013) { this.send({ t: 'i', g: g.gid, v: r3(g.view), q: g.out }); g.out = []; this.sent = t; } return; }
    const L = this.mates(g); if (!L.length) this.ev = []; else if (t - this.sent >= 0.03) this.flush(g, L);
  },
  // 그 휴대폰이 스스로 보여 준 일(자기 총알, 자기 소리, 자기가 놓은 블록)은 다시 알리지 않는다
  own(e, i) { return (e[0] === 't' && e[1] === i) || (e[0] === 'B' && e[1] === i) || (e[0] === 'l' && e[2] === i && !!e[11]) || (e[0] === 'x' && e[2] === i && e[1] !== 'clang'); },
  flush(g, L = this.mates(g)) {
    if (!g.past.length || !this.ws) return;
    if (this.ws.bufferedAmount > 60000 || this.ev.length > 300) this.ev = this.ev.filter((e) => e[0] !== 'x' && e[0] !== 't'); // 연결이 느리면 소리와 총알 자국부터 줄인다
    if (this.ws.bufferedAmount > 60000) return;
    this.sent = nowS(); const n = r4(g.past[g.past.length - 1].t), G = [g.state, r2(g.stT), r1(g.clock)], F = g.fighters.map((e) => this.pack(e)), ev = this.ev.map((e) => e.map((v) => (typeof v === 'number' ? r3(v) : v)));
    for (const f of L) this.send({ t: 's', gid: f.gid, n, g: G, f: F, e: ev.filter((e) => !this.own(e, f.idx)),
      me: [f.ack, f.ep, r4(f.x), r4(f.y), r4(f.z), r4(f.vx), r4(f.vy), r4(f.vz), f.slot, f.w[0].mag, f.w[1].mag, f.relay, r2(Math.max(0, f.slowT)), f.slowK, f.slowC || 0, f.fly ? 1 : 0] }, f.seat);
    this.ev = [];
  },
  pack(e) {
    const bits = (e.alive ? 1 : 0) | (e.grounded ? 2 : 0) | (e.sliding ? 4 : 0) | (e.blocking ? 8 : 0) | (e.S.reload > 0 ? 16 : 0) | (e.slowT > 0 ? (e.slowC === '#8ccf9b' ? 64 : 32) : 0);
    return [r3(e.x), r3(e.y), r3(e.z), r3(e.yaw % TAU), r2(e.pitch), r2(e.h), r2(e.vx), r2(e.vy), r2(e.vz), r1(e.hp), e.slot, bits, r2(e.S.charge), r2(e.S.spin), e.ep, e.hook ? [r2(e.hook.x), r2(e.hook.y), r2(e.hook.z), e.hook.miss ? 1 : 0] : 0, e.blk];
  },

  // ── 친구(휴대폰) ──
  fromHost(m) {
    const g = this.game();
    if (m.t === 's') { if (g && g.gid === m.gid) g.receive(m); return; }
    if (m.t === 'start') {
      if (App.game) App.settle(false, true); this.wait = ''; this.msg = ''; const s = App.save;
      App.begin(new GuestGame({ ...m.o, blocks: m.blocks, save: s, ui: Hud, net: 'guest', start: m }), m.o.mode !== 'build' && (m.round > 1 || m.state !== 'intro'));
    } else if (m.t === 'world') { if (g && g.mode === 'build' && g.gid === m.g) g.swapWorld(m.blocks); } else if (m.t === 'room') { this.room = m.r; this.playing = !!m.playing; if (g && !g.over && !m.playing) { this.msg = '방장이 게임을 끝냈어요.'; this.home(); } else this.redraw(); } else if (m.t === 'wait') this.wait = String(m.why || '');
  },
};

// 휴대폰에서 도는 경기. 판정은 하지 않고, 방장이 알려 준 일을 그대로 보여 준다.
class GuestGame extends Game {
  build(o) {
    const m = o.start, s = this.save;
    m.f.forEach((d, i) => { const f = this.add({ ...d, isPlayer: i === m.me, assist: s.assist, diffId: s.level }); f.human = d.human; f.spawn(d.x, d.y, d.z, d.yaw); Object.assign(f, { ep: d.ep, alive: d.alive, slot: d.slot, relaySlot: d.slot, kos: d.kos, outs: d.outs, dealt: d.dealt, relay: d.relay, blk: d.blk, koT: d.alive ? 0 : 9 }); });
    this.player = this.fighters[m.me];
    Object.assign(this, { gid: m.gid, score: m.score, round: m.round, state: m.state, stT: m.stT, clock: m.clock, countN: 4, seq: 0, hist: [], out: [], snaps: [], view: 0, off: null, late: 0.03, delay: 0.1, held: [], corr: { x: 0, y: 0, z: 0 }, badSlot: 0 });
    this.canShoot = m.state === 'fight' && this.mode !== 'build'; this.canMove = m.state === 'fight' || m.state === 'end';
    for (const [x, y, z, team, t] of m.pads) this.zones.push({ kind: 'pad', x, y, z, r: 0.75, t, life: 25, team, hit: 9 });
    for (const [x, y, z, i, b, id, hp] of m.blks) this.addBlock(x, y, z, this.fighters[i], b, id, true).hp = hp;
    for (const [x, y, z, i, dx, dz, id, hp, t] of m.walls) { this.addZone('brick', x, y, z, this.fighters[i], dx, dz, id); Object.assign(this.zones[this.zones.length - 1], { hp, t }); }
  }
  damage() { return false; }
  meleeHit() { return false; }
  utility(f, W) {
    if (W.id === 'bandage' || W.id === 'plunger') return super.utility(f, W);
    this.usedUtil++; this.sfx(W.id === 'spring' ? 'spring' : 'swish', f, 0.6); return true;
  }
  // 방장의 폭발물은 방장이 알려 준 자리에서만 터진다
  expire(p, nx, ny, nz, who) { if (p.id && WAITS.has(p.kind) && !p.told) { p.wait = nowS(); this.held.push(p); } else super.expire(p, nx, ny, nz, who); }

  // ── 받은 장면 ──
  receive(m) {
    const t = nowS() - m.n; this.off = this.off === null || t < this.off ? t : this.off + (t - this.off) * 0.002;
    this.late = Math.max(this.late * 0.995, Math.min(0.2, t - this.off)); // 와이파이가 들쭉날쭉할수록 조금 더 뒤에서 이어 그린다
    this.snaps.push(m); if (this.snaps.length > 90) this.snaps.shift();
    const mine = this.player.idx; m.e = m.e.filter((e) => { const now = e[0] === 'B' || e[0] === 'c' || e[0] === 'W' || (e[0] === 'd' && e[2] === mine && e[1] !== mine) || ((e[0] === 'p' || e[0] === 'a') && e[1] === mine); if (now) this.happen(e); return !now; });
    this.correct(m.me);
  }
  // 방장이 계산한 내 위치와 내가 미리 계산한 위치의 차이를 메운다
  correct(m) {
    const f = this.player, H = this.hist, [n, ep, x, y, z, vx, vy, vz, slot, a, b, relay, slowT, slowK, slowC, fly] = m; if (ep !== f.ep || !f.alive) return;
    if (slowT > 0.05) { f.slowT = Math.max(f.slowT, slowT); f.slowK = slowK; f.slowC = slowC || f.slowC; }
    while (H.length && H[0].n < n) H.shift(); const p = H[0]; if (!p || p.n !== n || p.ep !== ep) return;
    const e = { x: x - p.x, y: y - p.y, z: z - p.z, vx: vx - p.vx, vy: vy - p.vy, vz: vz - p.vz };
    if (hyp(e.x, e.y, e.z) > 0.004 || hyp(e.vx, e.vy, e.vz) > 0.03) {
      const T = H[H.length - 1].T - p.T, bx = f.x, by = f.y, bz = f.z; for (const q of [...H, { T: p.T + T, f }]) { const k = q.T - p.T, o = q.f || q; o.x += e.x + e.vx * k; o.y += e.y + e.vy * k; o.z += e.z + e.vz * k; o.vx += e.vx; o.vy += e.vy; o.vz += e.vz; }
      if (e.vy > 1) f.grounded = false; this.fixes = (this.fixes || 0) + 1;
      const c = this.corr; if (hyp(f.x - bx, f.y - by, f.z - bz) > 4) c.x = c.y = c.z = 0; else { c.x += bx - f.x; c.y += by - f.y; c.z += bz - f.z; }
    }
    if (!!fly !== p.fly) { f.fly = !!fly; for (const q of H) q.fly = f.fly; }
    if (relay !== p.relay) return;
    if (slot !== p.slot) { if (++this.badSlot > 4) { f.slot = slot; f.quickBack = -1; for (const q of H) q.slot = slot; this.badSlot = 0; } } else this.badSlot = 0;
    [a, b].forEach((v, i) => { const d = v - p.mag[i]; if (!d) return; f.w[i].mag = clamp(f.w[i].mag + d, 0, WEAPONS[f.w[i].id].mag); for (const q of H) q.mag[i] += d; });
  }
  happen(e, old) {
    const F = this.fighters, W = WEAPONS;
    switch (e[0]) {
      case 'd': { const f = F[e[1]], by = F[e[2]]; this.hurtFx(f, e[3], by, { head: e[4], p: { x: e[5], y: e[6], z: e[7] }, multi: e[8] }); if (by.slot === 2) this.burst(e[5], e[6] - 0.3, e[7], '#ffd84d', 7, 4, 0.12); break; }
      case 'k': this.koFx(F[e[1]], F[e[2]], { w: e[3], head: e[4] }); break;
      case 't': { if (old) break; const f = F[e[1]], b = { x: e[3], y: e[4], z: e[5] }, w = W[e[2]]; f.kickZ = 0.1; this.shotFx(f, w, f.muzzle(), b); if (e[6]) this.burst(b.x, b.y, b.z, w.color, 2, 2.2, 0.07); break; }
      case 'l': { const f = F[e[2]], w = W[e[4]]; f.kickZ = 0.1; this.projs.push({ id: e[1], kind: e[3], f, team: f.team, W: w, x: e[5], y: e[6], z: e[7], vx: e[8], vy: e[9], vz: e[10], t: 0, c: projColor(e[3], w), spin: rand(TAU), dmg: 0 }); break; }
      case 'e': {
        const p = this.held.find((q) => q.id === e[1]) || this.projs.find((q) => q.id === e[1]); this.held = this.held.filter((q) => q !== p); this.projs = this.projs.filter((q) => q !== p); if (!p || e[5]) break;
        p.x = e[2]; p.y = e[3]; p.z = e[4]; p.told = true;
        if (WAITS.has(p.kind)) this.expire(p, 0, 0, 0); else { this.burst(p.x, p.y, p.z, p.c, 6, 2.5, 0.1); this.sfx(p.kind === 'paint' ? 'splat' : p.kind === 'bubble' ? 'pop' : 'hit', p, 0.5); } break;
      }
      case 'B': this.setBlock(e[2], e[3], e[4], e[5], F[e[1]]); break;
      case 'c': if (!this.zones.some((z) => z.kind === 'block' && z.id === e[6])) this.addBlock(e[1], e[2], e[3], F[e[4]], e[5], e[6]); break;
      case 'W': { const z = this.zones.find((q) => q.kind === 'block' && q.id === e[1]); if (z) { z.hp = e[2]; this.wallFx(z); } break; }
      case 'b': if (!old) this.zap({ x: e[1], y: e[2], z: e[3] }, { x: e[4], y: e[5], z: e[6] }); break;
      case 'w': { const z = this.zones.find((q) => q.kind === 'brick' && q.id === e[1]); if (z) { z.hp = e[2]; this.wallFx(z); } break; }
      case 'z': if (e[5]) { this.addZone(e[5], e[1], e[2], e[3], F[e[8]], e[6], e[7], e[9]); break; } this.zones.push({ kind: 'pad', x: e[1], y: e[2], z: e[3], r: 0.75, t: 0, life: 25, team: e[4], hit: 9 }); break;
      case 'x': { if (old || e[1] === 'saber') break; const f = typeof e[2] === 'number' ? F[e[2]] : { x: e[2][0], y: e[2][1], z: e[2][2] }; this.sfx(e[1], f, e[3]); if (e[1] === 'swish' && (f.slot === 2 || (f.W && f.W.kind === 'block'))) { f.swingT = 0; if (f.W.fx) this.swingFx(f); } if (e[1] === 'clang') this.burst(f.x, f.y + 1, f.z, '#ffd84d', 5, 3, 0.09); break; }
      case 'p': { const f = F[e[1]]; f.loadout = e[6]; f.relay = e[9]; this.place(f, e[2], e[3], e[4], e[5], e[8]); f.shieldT = 2; f.slot = f.relaySlot = e[7]; break; }
      case 'a': { const f = F[e[1]]; f.relay = e[2]; f.loadout = e[3]; f.relaySlot = e[4]; this.relayUp(f); break; }
      case 'r':
        this.round = e[1]; this.score = e[2]; Object.assign(this, { state: 'intro', stT: 3.2, countN: 4, canMove: false, canShoot: false, projs: [], held: [], zones: [], tracers: [], clock: 100, flashV: 0, scale: 1, hurtDirs: [] }); this.dropWalls();
        e[3].forEach((d, i) => { const f = F[i]; f.loadout = d[4]; f.pending = null; f.streak = 0; this.place(f, d[0], d[1], d[2], d[3], d[5]); }); this.ui.round(this.round, this.rel()); break;
      case 'H': { const f = F[e[1]], s = e[2]; Object.assign(f, { name: e[3], animal: e[4], color: e[5], human: s !== 0 }); if (f.loadout.join() !== e[6].join()) { f.loadout = e[6]; f.arm(); } if (s < 0) { f.alive = false; f.koT = 9; } if (!old) this.swapFx(f, s); break; }
      case 'R': this.state = 'end'; this.stT = 2.9; this.scale = 0.35; this.canShoot = false; this.score = e[2]; this.roundFx(e[1]); break;
      case 'o': e[2].forEach((n, i) => { F[i].relay = n; }); this.finish(e[1]); break;
    }
  }
  place(f, x, y, z, yaw, ep) { f.spawn(x, y, z, yaw); f.ep = ep; if (f === this.player) { this.hist = []; this.out = []; this.corr = { x: 0, y: 0, z: 0 }; } }

  // 보여 줄 시각까지 일을 진행하고, 두 장면 사이를 이어 다른 친구들을 움직인다
  advance(real, dt) {
    const S = this.snaps; if (!S.length) return;
    this.delay = damp(this.delay, clamp(0.045 + this.late, 0.07, 0.24), 2, real); this.view = Math.max(this.view, Math.min(nowS() - this.off - this.delay, S[S.length - 1].n + 0.1));
    for (const s of S) if (!s.done && s.n <= this.view) { s.done = true; const old = this.view - s.n > 0.5; for (const e of s.e) this.happen(e, old); if (!this.over) this.follow(s.g); }
    while (S.length > 1 && S[1].n <= this.view) S.shift();
    const A = S[0], B = S[1]; if (!A.done) return; const k = B ? (this.view - A.n) / (B.n - A.n) : 0, ahead = B ? 0 : Math.min(0.1, this.view - A.n);
    this.fighters.forEach((f, i) => { if (A.f[i][14] !== f.ep) return; f.hp = f.alive ? A.f[i][9] : 0; if (f === this.player && this.mode !== 'build') f.blk = A.f[i][16]; if (f !== this.player) this.puppet(f, A.f[i], B && B.f[i][14] === A.f[i][14] ? B.f[i] : A.f[i], k, ahead, dt); });
  }
  follow([state, stT, clock]) {
    this.clock = clock; this.stT = stT;
    if (this.state === 'intro') {
      const n = Math.ceil(stT); if (n < this.countN && state === 'intro') { this.countN = n; if (n > 0) { this.ui.count(n); this.sfx('count', null); } }
      if (state === 'fight') { this.state = 'fight'; this.canMove = this.canShoot = true; this.ui.count(0); this.sfx('go', null); }
    } else if (this.state === 'end' && stT < 2) this.scale = 1;
  }
  puppet(f, a, b, k, ahead, dt) {
    f.sinceHurt += dt; f.hurtT += dt; f.swingT += dt; f.flash = Math.max(0, f.flash - dt * 6); f.kickZ = damp(f.kickZ, 0, 12, dt);
    if (!f.alive) { f.koT += dt; return; }
    const mix = (i) => lerp(a[i], b[i], k), near = hyp(b[0] - a[0], b[1] - a[1], b[2] - a[2]) < 4;
    f.x = near ? mix(0) + a[6] * ahead : a[0]; f.y = near ? mix(1) : a[1]; f.z = near ? mix(2) + a[8] * ahead : a[2]; f.yaw = a[3] + angDiff(a[3], b[3]) * k; f.pitch = mix(4); f.h = mix(5); f.vx = mix(6); f.vy = mix(7); f.vz = mix(8);
    const s = a[11]; f.slot = a[10]; f.blk = a[16]; f.grounded = !!(s & 2); f.sliding = !!(s & 4); f.blocking = !!(s & 8); f.slowT = s & 96 ? 0.1 : 0; f.slowC = s & 64 ? '#8ccf9b' : '#8fd9f2'; f.hook = a[15] ? { x: a[15][0], y: a[15][1], z: a[15][2], miss: !!a[15][3], age: f.hook ? f.hook.age + dt : 0 } : null;
    f.S.reload = s & 16 ? 1 : 0; f.S.charge = a[12]; f.S.spin = a[13]; f.S.spinA += a[13] * 34 * dt; if (f.grounded && !f.sliding) f.walk += hyp(f.vx, f.vz) * dt;
  }

  update(real) {
    let dt = real * this.scale; this.time += dt; this.advance(real, dt); dt = real * this.scale;
    const f = this.player, sl = f.sliding;
    if (f.alive) {
      const I = f.I, n = ++this.seq, bit = (v, b) => (v ? b : 0);
      const q = [n, f.ep, r4(dt), r2(I.mx), r2(I.mz), bit(I.jump, 1) | bit(I.slide, 2) | bit(I.fire, 4) | bit(I.alt, 8) | bit(I.reload, 16) | bit(I.util, 32) | bit(I.quick, 64) | bit(this.canShoot, 128), I.slot, r4(f.yaw), r4(f.pitch)];
      I.mx = q[3]; I.mz = q[4]; f.yaw = q[7]; f.pitch = q[8]; f.seed = n; f.update(q[2]); this.out.push(q); // 방장이 받을 값과 똑같은 값으로 계산한다
      for (const e of this.fighters) { if (e === f || !e.alive || Math.abs(e.y - f.y) > 1.5) continue; const dx = e.x - f.x, dz = e.z - f.z, d = hyp(dx, dz) || 0.01; if (d < 0.84) { const k = (0.84 - d) / 2 / d; f.x -= dx * k; f.z -= dz * k; } }
      const last = this.hist[this.hist.length - 1]; this.hist.push({ n, ep: f.ep, T: (last ? last.T : 0) + q[2], x: f.x, y: f.y, z: f.z, vx: f.vx, vy: f.vy, vz: f.vz, slot: f.slot, mag: [f.w[0].mag, f.w[1].mag], relay: f.relay, fly: f.fly }); if (this.hist.length > 400) this.hist.shift();
    } else f.update(dt);
    if (f.sliding && !sl) this.slides++;
    const c = this.corr; c.x = damp(c.x, 0, 12, real); c.y = damp(c.y, 0, 12, real); c.z = damp(c.z, 0, 12, real);
    const t = nowS(); this.held = this.held.filter((p) => t - p.wait < 2);
    if (this.mode === 'build') this.buildStep(dt);
    this.updateProjs(dt); this.updateZones(dt); this.updateFx(dt, real);
  }
}
