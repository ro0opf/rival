'use strict';
// 입력, 저장, 화면 전환, 매 프레임 반복
const SAVE_KEY = 'taeyeop-v1', WORLD_KEY = 'taeyeop-blocks-v1';
const DEFAULTS = {
  name: '', animal: 'bunny', color: 'sky', coins: 60, owned: ['marble', 'pea', 'hammer', 'ball'], skins: [], loadout: ['marble', 'pea', 'hammer', 'ball'], mode: 'duel', map: 'desk', size: 1, target: 3, diff: 'easy',
  assist: 2, auto: false, sens: 5, fov: 78, sfx: 8, music: 4, openAll: false, turn: true, full: true, togKind: 'team', togSize: 2, togVs: 'solo', togSolo: 2, togSide: 0, world: 0, bar: DEFAULT_BAR.slice(), level: matchMedia('(pointer: coarse)').matches ? 'easy' : 'normal', stats: { win: 0, ko: 0, best: 0, play: 0 }, missions: [{ id: 'ko', p: 0 }, { id: 'slide', p: 0 }, { id: 'play', p: 0 }],
};

// 전체 화면. 안드로이드와 아이패드는 버튼으로 되고, 아이폰은 '홈 화면에 추가'로 열어야 한다.
const Full = {
  can: () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled),
  on: () => !!(document.fullscreenElement || document.webkitFullscreenElement),
  home: () => !!navigator.standalone || matchMedia('(display-mode: standalone)').matches,
  // 브라우저는 손가락으로 누른 순간에만 허락한다
  enter() { if (!Input.touch || !App.save.full || !this.can() || this.on()) return; const e = document.documentElement; try { const p = e.requestFullscreen ? e.requestFullscreen({ navigationUI: 'hide' }) : e.webkitRequestFullscreen(); if (p && p.catch) p.catch(() => {}); } catch { /* 안 되면 그대로 */ } },
  toggle() { const s = App.save; if (this.on()) { s.full = false; (document.exitFullscreen || document.webkitExitFullscreen).call(document); } else { s.full = true; this.enter(); } App.persist(); },
  button(attr) { return Input.touch && this.can() && !this.home() ? `<button ${attr}>전체 화면 ${this.on() ? '끄기' : '켜기'}</button>` : ''; },
  tip() { return Input.touch && !this.can() && !this.home() ? '<p class="hint">화면을 꽉 채우려면 사파리의 공유 버튼에서 <b>홈 화면에 추가</b>를 누르고, 홈 화면에 생긴 그림으로 열어 주세요.</p>' : ''; },
};

const Input = {
  keys: new Set(), dx: 0, dy: 0, fire: false, alt: false, wheel: 0, slot: -1, locked: false, touch: false, sx: 0, sy: 0, held: {}, tap: new Set(),
  init() {
    const cv = $('#gl'), K = this.keys;
    addEventListener('keydown', (e) => {
      if (App.state !== 'play') { if (e.code === 'Enter' && e.target.id === 'code') Net.join(); if (e.code === 'Escape' && App.state === 'pause' && !e.repeat) App.modalTab ? App.closeTab() : App.resume(); return; }
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Quote', 'Slash'].includes(e.code)) e.preventDefault();
      if (e.repeat) return; K.add(e.code); this.tap.add(e.code);
      if (e.code === 'Escape' || e.code === 'KeyP') App.pause();
      const make = App.game.mode === 'build'; if (e.code === 'KeyB' || (make && e.code === 'KeyE')) { App.pause(); App.openTab(make ? 'blocks' : 'guns'); }
      const n = +(/^Digit([1-8])$/.exec(e.code) || [])[1] - 1; if (n >= 0) { if (make) App.game.sel = n; else if (n < 3) this.slot = n; }
    });
    addEventListener('keyup', (e) => K.delete(e.code));
    addEventListener('blur', () => { this.release(); if (App.state === 'play') App.pause(); });
    addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('mousedown', (e) => { if (App.state !== 'play' || this.touch) return; if (!this.locked) this.lock(); if (e.button === 0) { this.fire = true; this.tap.add('fire'); } if (e.button === 2) { this.alt = true; this.tap.add('alt'); } });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.fire = false; if (e.button === 2) this.alt = false; });
    addEventListener('mousemove', (e) => { if (App.state !== 'play' || this.touch) return; if (this.locked || this.noLock) { const m = 260; this.dx += clamp(e.movementX, -m, m); this.dy += clamp(e.movementY, -m, m); } });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.wheel += Math.sign(e.deltaY); }, { passive: false });
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === cv; if (was && !this.locked && App.state === 'play') App.pause(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { App.saveWorld(); if (App.state === 'play') App.pause(); else Net.pause(true); } else if (App.game && App.game.mode === 'build') Net.pause(false); }); addEventListener('pagehide', () => App.saveWorld());
    $('#bar').addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-bar]'), g = App.game; if (!b || App.state !== 'play') return; e.preventDefault(); const i = b.dataset.bar; if (i === 'more' || +i === g.sel) { App.pause(); App.openTab('blocks'); } else { g.sel = +i; Sound.play('click'); } });
    this.touchInit();
  },
  release() { this.keys.clear(); this.fire = this.alt = false; this.dx = this.dy = 0; this.held = {}; this.tap.clear(); this.sx = this.sy = 0; },
  // 마우스 고정. 브라우저가 거절하면 잠시 뒤 다시 해 보고, 그래도 안 되면 고정 없이 진행한다.
  lock(again = true) {
    if (this.touch) return; const cv = $('#gl'), fail = () => { if (again) setTimeout(() => { if (App.state === 'play' && !this.locked) this.lock(false); }, 1300); else this.noLock = true; };
    if (!cv.requestPointerLock) { this.noLock = true; return; }
    try { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(fail); else document.addEventListener('pointerlockerror', fail, { once: true }); } catch { fail(); }
  },
  touchInit() {
    if (!matchMedia('(pointer: coarse)').matches) return; this.touch = true; document.body.classList.add('touch'); $('#touch').hidden = false;
    const st = $('#stick'), nub = $('#stick i'); let sid = null, lid = null, lx = 0, ly = 0, ox = 0, oy = 0;
    const at = (x, y) => (App.rot ? [y, innerWidth - x] : [x, y]), P = (t) => at(t.clientX, t.clientY); // 화면을 돌려 그리는 동안에는 손가락 위치도 같이 돌린다
    const look = (t) => { const [x, y] = P(t); this.dx += (x - lx) * 2.1; this.dy += (y - ly) * 2.1; lx = x; ly = y; };
    const start = (e) => {
      if (App.state !== 'play') return; e.preventDefault();
      for (const t of e.changedTouches) {
        const id = t.target.id, [px, py] = P(t);
        const k = { tFire: 'fire', tJump: 'jump', tSlide: 'slide', tUtil: 'util', tReload: 'reload', tDig: 'dig', tPut: 'put', tFly: 'fly' }[id]; if (k) { this.held[k] = t.identifier; this.tap.add(k); }
        if (id === 'tAim') { if (App.game.player.W.kind === 'block') { this.held.alt = t.identifier; this.tap.add('alt'); } else { this.alt = !this.alt; t.target.classList.toggle('on', this.alt); } } if (id === 'tSwap') this.wheel++; if (id === 'tPause') { App.pause(); return; }
        if (px < (App.rot ? innerHeight : innerWidth) * 0.42 && !t.target.classList.contains('tb')) { if (sid === null) { sid = t.identifier; ox = px; oy = py; const r = $('#touch').getBoundingClientRect(), [bx, by] = App.rot ? at(r.right, r.top) : [r.left, r.top]; st.style.left = ox - bx + 'px'; st.style.top = oy - by + 'px'; st.classList.add('on'); } }
        else if (lid === null) { lid = t.identifier; lx = px; ly = py; }
      }
    };
    const move = (e) => { if (App.state !== 'play') return; e.preventDefault(); for (const t of e.changedTouches) { if (t.identifier === sid) { const [px, py] = P(t); let x = (px - ox) / 56, y = (py - oy) / 56; const l = hyp(x, y); if (l > 1) { x /= l; y /= l; } this.sx = x; this.sy = -y; nub.style.transform = `translate(${x * 42}px,${y * 42}px)`; } else if (t.identifier === lid) look(t); } };
    const end = (e) => { for (const t of e.changedTouches) { for (const k in this.held) if (this.held[k] === t.identifier) delete this.held[k]; if (t.identifier === sid) { sid = null; this.sx = this.sy = 0; nub.style.transform = ''; st.classList.remove('on'); } if (t.identifier === lid) lid = null; } };
    for (const el of [$('#gl'), $('#touch')]) { el.addEventListener('touchstart', start, { passive: false }); el.addEventListener('touchmove', move, { passive: false }); el.addEventListener('touchend', end); el.addEventListener('touchcancel', end); }
  },
  // 이번 프레임의 조종 의도를 만든다
  apply(g, dt) {
    const K = this.keys, f = g.player, I = f.I, T = this.tap, has = (...k) => k.some((q) => K.has(q) || T.has(q)), H = (k) => this.held[k] !== undefined || T.has(k), s = App.save.sens * 0.00045;
    g.look(this.dx * s, this.dy * s, dt); this.dx = this.dy = 0;
    I.mx = g.canMove ? clamp((has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0) + this.sx, -1, 1) : 0; I.mz = g.canMove ? clamp((has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0) + this.sy, -1, 1) : 0;
    I.jump = g.canMove && (has('Space') || H('jump')); I.slide = g.canMove && (has('ShiftLeft', 'ShiftRight', 'KeyC') || H('slide')); I.fire = this.fire || H('fire') || (App.save.auto && g.autoFire()); I.alt = (this.alt && !(this.touch && f.W.kind === 'block')) || H('alt'); I.reload = has('KeyR') || H('reload'); I.util = has('KeyE', 'Digit4', 'KeyG') || H('util'); I.quick = has('KeyF', 'KeyV');
    if (App.save.auto && f.W.charge && !this.fire && !H('fire') && f.S.charge >= 0.98) I.fire = false;
    const whl = this.wheel; I.slot = this.slot; this.slot = -1; if (this.wheel) { I.slot = (f.slot + (this.wheel > 0 ? 1 : 2)) % 3; this.wheel = 0; } if (g.lockSlots) I.slot = -1;
    if (g.mode === 'build') { // 무기 대신 블록: 왼쪽 클릭은 부수기, 오른쪽 클릭은 놓기
      g.act.put = I.alt || has('KeyQ') || H('put'); g.act.dig = !g.act.put && (this.fire || H('fire') || H('dig')); if (I.slot >= 0) g.sel = (g.sel + (whl > 0 ? 1 : 7)) % 8; I.fire = I.alt = I.reload = I.util = false; I.slot = -1; I.quick = has('KeyF') || H('fly');
    }
    T.clear();
  },
};

const App = {
  state: 'menu', game: null, save: null, t: 0, modalTab: null, jump: 0,

  load() {
    let s = {}; try { s = JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { /* 저장이 막혀 있으면 새로 시작 */ }
    this.save = { ...structuredClone(DEFAULTS), ...s, stats: { ...DEFAULTS.stats, ...(s.stats || {}) } };
    const v = this.save; for (const w of Object.values(WEAPONS)) if (!w.price && !v.owned.includes(w.id)) v.owned.push(w.id); // 공짜 무기는 새로 생겨도 바로 쓸 수 있게
    const kit = (l, or) => or.map((d, i) => (WEAPONS[l?.[i]]?.slot === i ? l[i] : d)); v.loadout = kit(v.loadout, DEFAULTS.loadout); v.togLoadout = kit(v.togLoadout, v.loadout); v.missions = v.missions.filter((m) => MISSIONS[m.id]); if (!MAPS[v.map] || MAPS[v.map].hidden) v.map = 'desk'; if (!ANIMALS[v.animal]) v.animal = 'bunny'; if (!COLORS[v.color]) v.color = 'sky'; if (!DIFF[v.diff]) v.diff = 'easy'; if (!DIFF[v.level]) v.level = 'normal'; if (!['team', 'versus', 'relay', 'build'].includes(v.togKind)) v.togKind = 'team'; if (![0, 1, 2].includes(v.world)) v.world = 0; v.bar = DEFAULT_BAR.map((d, i) => (Array.isArray(v.bar) && BLOCKS[v.bar[i]] ? v.bar[i] : d));
  },
  persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch { /* 저장 불가 환경 */ } },
  unlocked() { return this.save.openAll || (this.game && this.game.mode === 'range'); },
  // 같이 하기에서는 모든 무기가 공짜다. 혼자 하는 모드의 무기와 따로 기억한다.
  tog() { return this.game ? !!this.game.net : Menu.tog; },
  loadout() { return this.tog() ? this.save.togLoadout : this.save.loadout; },
  kit() { const p = this.game && this.game.player; return p ? p.pending || p.loadout : this.loadout(); },
  equip(id) {
    const W = WEAPONS[id], g = this.game, own = this.tog() || this.save.openAll || this.save.owned.includes(id); if (own) this.loadout()[W.slot] = id;
    if (g && g.mode === 'range') { g.player.loadout[W.slot] = id; g.player.arm(); g.player.utilCd = 0; g.player.slot = Math.min(2, W.slot === 3 ? g.player.slot : W.slot); }
    else if (g && g.mode === 'duel') g.player.pending = this.loadout().slice();
    Net.changed();
  },
  // 블록 세상은 이 기기에 저장한다. 같이 지을 때는 방장 PC에만 저장된다.
  readWorld() { let s = null; try { s = localStorage.getItem(`${WORLD_KEY}-${this.save.world}`); } catch { /* 저장이 막혀 있으면 본보기로 시작 */ } return s ?? (this.save.world === 0 ? sampleBlocks() : ''); },
  saveWorld() { const g = this.game; if (!g || g.mode !== 'build' || g.net === 'guest' || !g.dirty) return; g.dirty = false; g.savedAt = this.t; try { localStorage.setItem(`${WORLD_KEY}-${g.world}`, g.map.world.pack()); } catch { /* 저장 불가 환경 */ } },
  applySound() { Sound.sfxVol = this.save.sfx / 10; Sound.musVol = this.save.music / 10; Sound.volumes(); },

  boot() {
    this.load(); if (!R.init($('#gl'))) { $('#menu').innerHTML = '<div class="panel play"><h2>이 브라우저에서는 3D를 그릴 수 없어요</h2><p>크롬이나 사파리 최신 버전으로 열어 주세요.</p></div>'; return; }
    Hud.init(); makeIcons(); this.applySound(); Input.init(); addEventListener('resize', () => this.layout()); this.layout(); for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, () => { if (this.state === 'menu') Menu.draw(); else if (this.state === 'pause') this.modalDraw(); });
    $('#menu').addEventListener('click', (e) => Menu.click(e)); $('#menu').addEventListener('input', (e) => Menu.input(e));
    $('#modal').addEventListener('click', (e) => this.modalClick(e)); $('#modal').addEventListener('input', (e) => Menu.input(e));
    this.stage(); Menu.show('home'); Net.init(); this.last = performance.now(); requestAnimationFrame((t) => this.frame(t));
  },

  // 휴대폰 배치. 세로로 들고 있어도 경기 중에는 화면을 옆으로 돌려 가로로 그린다.
  layout() {
    const W = innerWidth, H = innerHeight, c = document.body.classList; this.rot = Input.touch && !!this.game && this.save.turn && H > W && W <= 560;
    const w = this.rot ? H : W, h = this.rot ? W : H; document.body.style.setProperty('--lw', w + 'px'); document.body.style.setProperty('--lh', h + 'px');
    c.toggle('rot', this.rot); const wide = this.rot || (h <= 520 && w > 560), was = this.phone; this.phone = Input.touch && (wide || w <= 560); // 글자판이 올라와 낮아진 세로 화면은 가로로 치지 않는다
    c.toggle('phone', wide || w <= 560); c.toggle('wide', wide); c.toggle('tall', !wide && w <= 560); if (was !== undefined && was !== this.phone) { if (this.state === 'menu') Menu.draw(); else if (this.modalTab) this.modalDraw(); }
  },

  // 메뉴 뒤에 보이는 내 캐릭터
  stage() {
    this.map = loadMap(this.save.map); R.setStatic(this.map.vis);
    this.doll = new Fighter({ sfx() {}, puff() {}, map: this.map, diffId: '' }, { name: '', team: 0, animal: this.save.animal, color: this.save.color, loadout: this.save.loadout });
  },
  menuFrame(dt) {
    const d = this.doll, s = this.save, right = innerWidth > 900 && ['home', 'look', 'mission', 'help', 'set'].includes(Menu.tab); d.animal = s.animal; d.color = s.color; const kit = this.loadout(); if (d.loadout.join() !== kit.join()) { d.loadout = kit.slice(); d.arm(); }
    this.jump = Math.max(0, this.jump - dt * 2); d.x = 1.6; d.z = 9.4; d.y = Math.sin(this.jump * Math.PI) * 0.7; d.yaw = Math.PI + 0.35 + Math.sin(this.t * 0.5) * 0.3 + this.jump * TAU; d.pitch = Math.sin(this.t * 0.9) * 0.05; d.squash = Math.sin(this.t * 2.4) * 0.012; d.draw(this.t, TEAL);
    R.render({ x: d.x - (right ? 1.45 : 0), y: 1.65, z: d.z + 4.3, yaw: 0, pitch: -0.13, roll: 0, fov: 0.95 }, this.map.env, this.t);
  },

  start() {
    const s = this.save; Sound.start(); Full.enter(); this.begin(new Game({ mode: s.mode, blocks: s.mode === 'build' ? this.readWorld() : '', map: s.map, size: s.size, diff: s.diff, target: s.target, save: s, ui: Hud }));
  },
  // back: 하던 경기에 다시 들어온 것
  begin(g, back) {
    this.game = g; g.world = this.save.world; this.settled = false; this.modalTab = null; this.ask = false; this.layout();
    Hud.reset(g); if (back) Hud.toast('다시 들어왔어요!'); else if (g.mode === 'duel') Hud.round(1, g.rel()); else if (g.mode === 'relay') Hud.banner(`<small>첫 무기</small>${WEAPONS[RELAY[0]].name}`, 'round', 1300); else if (g.mode === 'build') Hud.toast(Input.touch ? '놓기와 부수기를 눌러서 마음껏 지어요!' : '오른쪽 클릭은 놓기, 왼쪽 클릭은 부수기, F는 날기!', 5000); else Hud.toast(Input.touch ? '멈춤을 누르면 무기를 바꿀 수 있어요' : 'B를 누르면 무기를 바꿀 수 있어요', 4000);
    Menu.hide(); $('#modal').hidden = true; $('#play').hidden = false; this.state = 'play'; Input.release(); Input.lock();
  },
  pause() { if (this.state !== 'play' || (this.game && this.game.over)) return; this.state = 'pause'; Input.release(); if (document.pointerLockElement) document.exitPointerLock(); this.modalTab = null; this.ask = false; this.modalDraw(); Net.pause(true); this.saveWorld(); },
  resume() { this.modalTab = null; $('#modal').hidden = true; this.state = 'play'; Net.pause(false); Input.release(); Input.lock(); Hud.cache = {}; },
  openTab(t) { this.modalTab = t; Menu.sel = null; this.modalDraw(); },
  closeTab() { this.modalTab = null; this.modalDraw(); },
  modalDraw() {
    const m = $('#modal'), g = this.game; m.hidden = false;
    if (this.modalTab) { m.className = 'tab-' + this.modalTab; const guns = this.modalTab === 'guns'; Menu.put(m, this.modalTab + Menu.slot, `<div class="sheet"><div class="shead"><button class="back" data-m="back">${(guns && (g.net || g.mode === 'range')) || this.modalTab === 'blocks' ? '다 골랐어요!' : '돌아가기'}</button>${this.modalTab === 'blocks' ? '<p class="hint">누르면 바로 손에 들어요.</p>' : ''}${guns && g.mode === 'duel' ? '<p class="hint">바꾼 무기는 다음 라운드부터 써요.</p>' : ''}</div>${Menu[this.modalTab](this.save)}</div>`); return; }
    m.key = '';
    if (this.ask) { m.className = ''; m.innerHTML = '<div class="card"><h2>정말 모두 지울까요?</h2><p class="hint">지운 다음에도 멈춤을 눌러서 되살릴 수 있어요.</p><button class="go" data-m="back">아니요, 그대로 둘래요</button><button data-m="wipe">네, 모두 지워요</button></div>'; return; }
    const make = g.mode === 'build', mine = make && g.net !== 'guest';
    m.className = ''; m.innerHTML = `<div class="card"><h2>잠깐 멈춤</h2><button class="go" data-m="resume">계속하기</button>${make ? '<button data-m="blocks">블록 고르기</button>' : g.mode === 'relay' ? '' : '<button data-m="guns">무기 바꾸기</button>'}${mine ? `<button data-m="ask">모두 지우기</button>${g.wiped === null ? '' : '<button data-m="undo">되살리기</button>'}` : ''}${Full.button('data-m="full"')}<button data-m="set">설정</button><button data-m="help">조작법</button><button data-m="quit">그만하기</button></div>`;
  },
  modalClick(e) {
    const b = e.target.closest('button'); if (!b) return; const a = b.dataset.m; if (!a) { Menu.click(e); return; } Sound.play('click');
    if (a === 'full') Full.toggle(); else if (a === 'resume') { Full.enter(); this.resume(); } else if (a === 'back') { if (((this.game.net || this.game.mode === 'range') && this.modalTab === 'guns') || this.modalTab === 'blocks') this.resume(); else { this.ask = false; this.closeTab(); } } else if (a === 'ask') { this.ask = true; this.modalDraw(); } else if (a === 'wipe' || a === 'undo') this.remake(a === 'undo'); else if (a === 'again') { if (!this.game.net) this.start(); else if (Net.guests().length) Net.begin(); else this.toMenu('together'); } else if (a === 'quit' || a === 'home') { const net = this.game.net; if (net === 'guest') Net.leave(); this.settle(false, true); this.toMenu(net ? 'together' : 'home'); } else this.openTab(a);
  },
  // 모두 지우기와 되살리기. 지금 모습을 따로 들고 있어서 서로 되돌릴 수 있다.
  remake(back) { const g = this.game, now = g.map.world.pack(); g.swapWorld(back ? g.wiped : ''); g.wiped = now; this.ask = false; this.saveWorld(); this.resume(); Hud.toast(back ? '되살렸어요!' : '모두 지웠어요. 새로 지어 봐요!', 2500); },
  toMenu(tab) { const host = this.game && this.game.net === 'host'; this.game = null; this.layout(); if (host) Net.tell(); this.modalTab = null; $('#modal').hidden = true; $('#play').hidden = true; Hud.clear(); this.state = 'menu'; if (document.pointerLockElement) document.exitPointerLock(); this.stage(); Menu.show(tab || 'home'); },

  // 결과를 한 번만 기록하고 단추를 준다
  settle(won, quit) {
    const g = this.game, s = this.save; if (!g || this.settled) return null; this.saveWorld(); this.settled = true; const fight = !g.free, ko = fight ? g.player.kos : 0;
    const add = { ko, head: fight ? g.headshots : 0, slide: g.slides, util: g.usedUtil, melee: fight ? g.meleeKos || 0 : 0, win: won && g.mode === 'duel' ? 1 : 0, play: quit || !fight ? 0 : 1, relay: !quit && g.mode === 'relay' ? 1 : 0 };
    for (const m of s.missions) m.p += add[m.id] || 0; s.stats.ko += ko; s.stats.best = Math.max(s.stats.best, fight ? g.bestStreak : 0); if (add.play) s.stats.play++; if (won) s.stats.win++;
    const pay = fight ? Math.min(ko, 20) * 3 + (quit ? 0 : won ? 30 : 12) : 0; s.coins += pay; this.persist(); return { pay, ko };
  },
  results(won, g) {
    if (this.game !== g) return; const r = this.settle(won, false); this.state = 'over'; if (document.pointerLockElement) document.exitPointerLock();
    const me = g.player, rows = [...g.fighters].sort((a, b) => (g.mode === 'relay' ? b.relay - a.relay : g.ffa ? g.score[b.team] - g.score[a.team] || b.kos - a.kos : Math.abs(a.team - me.team) - Math.abs(b.team - me.team) || b.kos - a.kos)), sc = g.rel(); const m = $('#modal'); m.hidden = false; m.className = '';
    m.innerHTML = `<div class="card res ${won ? 'win' : ''}"><h2>${won ? '이겼다!' : '아깝다! 다음엔 이길 거예요'}</h2>${g.mode === 'duel' && !g.ffa ? `<div class="big">${sc.map((n, i) => `<b class="${i ? 'c' : 't'}">${n}</b>`).join(' : ')}</div>` : ''}<table><tr><th>이름</th><th>${g.mode === 'relay' ? '단계' : '태엽 풀기'}</th><th>${g.ffa ? '이긴 라운드' : '준 피해'}</th></tr>${rows.map((f) => `<tr class="${f === me ? 'me' : ''}"><td class="${f.team === me.team ? 't' : 'c'}">${esc(f.name)}</td><td>${g.mode === 'relay' ? f.relay : f.kos}</td><td>${g.ffa ? g.score[f.team] : Math.round(f.dealt)}</td></tr>`).join('')}</table><p class="pay">받은 단추 ${coin('+' + (r ? r.pay : 0))}</p>${g.net === 'guest' ? '<p class="hint">방장이 한 판 더 시작하면 바로 같이 시작해요.</p><button data-m="home">방에서 나가기</button>' : '<button class="go" data-m="again">한 판 더!</button><button data-m="home">처음으로</button>'}</div>`;
  },

  // 블록 짓기를 같이 할 때는 한 사람이 멈춤 창을 열어도 세상은 계속 움직인다
  live() { return !!this.game.net && this.game.mode === 'build'; },
  step(dt) { const g = this.game, n = dt > 0.022 ? Math.ceil(dt / 0.0167) : 1; for (let i = 0; i < n; i++) { if (i === 0) Input.apply(g, dt); g.update(dt / n); } if (g.net) Net.tick(g); },
  frame(now) {
    if (this.game && this.game.dirty && this.t - (this.game.savedAt || 0) > 3) this.saveWorld();
    requestAnimationFrame((t) => this.frame(t)); const raw = (now - this.last) / 1000, dt = clamp(raw, 0.001, 0.05); this.last = now; this.t += dt; R.resize();
    if (this.state === 'menu') this.menuFrame(dt);
    else if (this.game) { const why = Net.hold(); if (why) Input.dx = Input.dy = 0; else if (this.state !== 'pause' || this.live()) this.step(dt); if (this.game) { this.game.render(why ? 0.0001 : dt); if (this.state === 'play') { Hud.draw(this.game, dt); Hud.hold(why); } else Hud.clear(); } }
    // 느린 컴퓨터에서는 해상도를 조금씩 낮춘다
    if (raw < 0.25) { this.avg = lerp(this.avg || 0.0167, raw, 0.03); this.fc = (this.fc || 0) + 1; if (this.fc > 90) { if (this.avg > 0.024 && R.scale > 0.55) { R.scale -= 0.12; this.fc = 0; } else if (this.avg < 0.0175 && R.scale < 1) { R.scale = Math.min(1, R.scale + 0.04); this.fc = 0; } } }
  },
};
App.boot();
