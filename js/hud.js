'use strict';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const FONT = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';

// 경기 중 화면: 자주 바뀌는 건 캔버스, 나머지는 DOM
const Hud = {
  c: null, x: null, cache: {},
  init() { this.c = $('#hud'); this.x = this.c.getContext('2d'); },
  set(k, v, fn) { if (this.cache[k] !== v) { this.cache[k] = v; fn(v); } },
  reset(g) {
    this.cache = {}; $('#banner').innerHTML = ''; $('#toast').innerHTML = ''; $('#feed').innerHTML = '';
    $('#top').hidden = g.free; $('#wait').hidden = true; document.body.classList.toggle('build', g.mode === 'build'); document.body.classList.remove('flying'); document.body.classList.toggle('ffa', !!g.ffa); $('#tJump').textContent = '점프'; $('#tSlide').textContent = '슬라이딩'; $('#tFly').classList.remove('on');
  },
  // 같이 하기에서 상대를 기다리는 동안
  // why: 'lost' 내 연결이 끊김, 'pause:이름', 'lost:이름', 'sub:이름' 안 돌아오면 로봇이 대신함
  hold(why) {
    this.set('hold', why, () => {
      const w = $('#wait'), [k, ...r] = why.split(':'), n = esc(r.join(':')); w.hidden = !why; if (!why) { w.innerHTML = ''; return; }
      const [a, b] = k === 'pause' ? [`${n} 잠깐 멈춤`, '다시 시작하면 바로 이어져요'] : [`${n ? n + ' ' : ''}연결이 끊겼어요`, k === 'sub' ? '안 돌아오면 로봇이 대신 뛰어요' : `다시 이어지길 기다려요. 그만하려면 ${Input.touch ? '멈춤을 눌러요' : 'Esc를 눌러요'}`];
      w.innerHTML = `<div><b>${a}</b>${b}</div>`;
    });
  },
  clear() { this.x.setTransform(1, 0, 0, 1, 0, 0); this.x.clearRect(0, 0, this.c.width, this.c.height); },

  // ── 알림 ──
  banner(html, cls = '', ms = 1500) { const b = $('#banner'); b.innerHTML = `<div class="bn ${cls}">${html}</div>`; clearTimeout(this.bt); this.bt = setTimeout(() => { b.innerHTML = ''; }, ms); },
  toast(html, ms = 1500) { const b = $('#toast'); b.innerHTML = `<div>${html}</div>`; clearTimeout(this.tt); this.tt = setTimeout(() => { b.innerHTML = ''; }, ms); },
  // 개인전에서는 점수가 여럿이라 내가 이긴 수만 보여 준다
  tally(s) { return s.length > 2 ? `나는 ${s[0]}번 이겼어요` : s.join(' : '); },
  round(n, score) { this.banner(`${n === 1 && score.length > 2 ? '<small>마지막까지 남으면 승리!</small>' : `<small>${this.tally(score)}</small>`}${n}라운드`, 'round', 1300); },
  count(n) { if (n > 0 && n <= 3) this.banner(n, 'count', 900); else if (n === 0) this.banner('시작!', 'go', 800); },
  roundEnd(t, score, name) { this.banner(`${t === 0 ? '이겼다!' : name ? `${esc(name)} 승리!` : t === 1 ? '아깝다!' : '비겼어요'}<small>${this.tally(score)}</small>`, t === 0 ? 'good' : 'bad', 2500); },
  ko(e, streak, head) { this.toast(`<b>태엽 풀림!</b> ${esc(e.name)}${head ? ' <em>머리 명중</em>' : ''}${streak > 1 ? ` <em>${streak}연속!</em>` : ''}`); },
  relay(W) { this.banner(`<small>다음 무기</small>${W.name}`, 'round', 1200); },
  matchEnd(won, g) { setTimeout(() => App.results(won, g), 900); },

  draw(g, real) {
    const c = this.c, x = this.x, dpr = Math.min(window.devicePixelRatio || 1, 2), W = c.clientWidth, H = c.clientHeight;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    const f = g.player, cx = W / 2, cy = H / 2; x.lineCap = 'round'; x.textAlign = 'center'; x.textBaseline = 'middle';

    // 머리 위 이름과 체력
    for (const e of g.fighters) {
      if (e === f || !e.alive) continue; const mate = e.team === f.team, hurt = e.sinceHurt < 2.5 && e.lastHurtBy === f; if (!mate && !hurt && g.mode !== 'range') continue;
      const p = R.project(e.x, e.y + e.h + 0.45, e.z, W, H); if (!p || p.w > 60) continue; const s = clamp(11 / p.w, 0.55, 1.1), w = 58 * s;
      x.globalAlpha = mate ? 0.9 : 1;
      if (mate) { x.font = `800 ${Math.round(14 * s)}px ${FONT}`; x.lineWidth = 4; x.strokeStyle = 'rgba(43,42,51,.75)'; x.strokeText(e.name, p.x, p.y - 11 * s); x.fillStyle = '#bdf3e8'; x.fillText(e.name, p.x, p.y - 11 * s); if (g.mode === 'build') { x.globalAlpha = 1; continue; } }
      x.fillStyle = 'rgba(43,42,51,.7)'; x.beginPath(); x.roundRect(p.x - w / 2 - 2, p.y - 5 * s, w + 4, 9 * s, 5); x.fill(); x.fillStyle = mate ? '#35c4b8' : '#ff6a4d'; x.beginPath(); x.roundRect(p.x - w / 2, p.y - 3 * s, Math.max(2, w * e.hp / 100), 5 * s, 3); x.fill(); x.globalAlpha = 1;
    }
    // 피해 숫자
    for (const n of g.nums) {
      const p = R.project(n.x, n.y + n.t * 0.7, n.z, W, H); if (!p) continue; const u = n.t / 0.9, s = (n.head ? 30 : 23) * (u < 0.12 ? 0.7 + u * 4 : 1.15 - u * 0.2);
      x.globalAlpha = 1 - Math.max(0, u - 0.6) * 2.5; x.font = `900 ${s}px ${FONT}`; x.lineWidth = 6; x.lineJoin = 'round'; x.strokeStyle = '#2b2a33'; const t = Math.max(1, Math.round(n.v)); x.strokeText(t, p.x + n.dx, p.y); x.fillStyle = n.head ? '#ffd84d' : '#fffdf5'; x.fillText(t, p.x + n.dx, p.y);
    }
    x.globalAlpha = 1;

    if (f.alive) {
      const w = f.W, scoped = w.scope && f.ads > 0.8;
      if (scoped) { // 돋보기
        const r = Math.min(W, H) * 0.42; x.fillStyle = 'rgba(43,42,51,.93)'; x.beginPath(); x.rect(0, 0, W, H); x.arc(cx, cy, r, 0, TAU, true); x.fill();
        x.lineWidth = 16; x.strokeStyle = '#2c7f86'; x.beginPath(); x.arc(cx, cy, r + 6, 0, TAU); x.stroke(); x.lineWidth = 3; x.strokeStyle = '#8fd0cf'; x.beginPath(); x.arc(cx, cy, r + 9, 0, TAU); x.stroke();
        x.strokeStyle = 'rgba(43,42,51,.75)'; x.lineWidth = 2; x.beginPath(); x.moveTo(cx - r, cy); x.lineTo(cx - 14, cy); x.moveTo(cx + 14, cy); x.lineTo(cx + r, cy); x.moveTo(cx, cy + 14); x.lineTo(cx, cy + r); x.stroke(); x.fillStyle = '#f2583e'; x.beginPath(); x.arc(cx, cy, 3.5, 0, TAU); x.fill();
      } else if (g.mode === 'build' || w.kind === 'block') {
        for (const [col, lw] of [['rgba(43,42,51,.75)', 7], ['#fffdf5', 3]]) { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); x.moveTo(cx - 11, cy); x.lineTo(cx + 11, cy); x.moveTo(cx, cy - 11); x.lineTo(cx, cy + 11); x.stroke(); }
      } else {
        const sp = (lerp(w.spread || 1, w.ads || 0.3, f.ads) + f.bloom * 0.8 + (w.pellets ? 0 : Math.min(1, hyp(f.vx, f.vz) / 7) * 0.5)) * DEG, gp = clamp(Math.tan(sp) / Math.tan(g.cam.fov / 2) * H / 2, 5, 90), on = g.lock && g.lock.a < 0.05;
        for (const [col, lw] of [['rgba(43,42,51,.75)', 6], [on ? '#ff6a4d' : '#fffdf5', 3]]) {
          x.strokeStyle = col; x.fillStyle = col; x.lineWidth = lw; x.beginPath();
          if (w.pellets) x.arc(cx, cy, gp, 0, TAU); else if (f.slot < 2) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { x.moveTo(cx + a * gp, cy + b * gp); x.lineTo(cx + a * (gp + 8), cy + b * (gp + 8)); }
          x.stroke(); x.beginPath(); x.arc(cx, cy, lw * 0.75, 0, TAU); x.fill();
        }
        if (w.charge && f.S.charge > 0) { x.lineWidth = 5; x.strokeStyle = f.S.charge >= 1 ? '#ffd84d' : '#fffdf5'; x.beginPath(); x.arc(cx, cy, 26, -Math.PI / 2, -Math.PI / 2 + TAU * f.S.charge); x.stroke(); }
      }
      if (f.S.reload > 0 && f.slot < 2) { const u = 1 - f.S.reload / w.reload; x.lineWidth = 7; x.strokeStyle = 'rgba(43,42,51,.55)'; x.beginPath(); x.arc(cx, cy, 34, 0, TAU); x.stroke(); x.lineWidth = 4; x.strokeStyle = '#ffd84d'; x.beginPath(); x.arc(cx, cy, 34, -Math.PI / 2, -Math.PI / 2 + TAU * u); x.stroke(); }
      if (g.hitT < 0.16) { const k = 9 + g.hitT * 60; for (const [col, lw] of [['rgba(43,42,51,.7)', 6], [g.hitHead ? '#ffd84d' : '#fffdf5', 3.5]]) { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { x.moveTo(cx + a * k, cy + b * k); x.lineTo(cx + a * (k + 9), cy + b * (k + 9)); } x.stroke(); } }
      for (const h of g.hurtDirs) { const a = -angDiff(f.yaw, yawTo(h.x - f.x, h.z - f.z)) - Math.PI / 2, r = Math.min(W, H) * 0.24; x.globalAlpha = 1 - h.t / 1.2; x.strokeStyle = '#f2583e'; x.lineWidth = 11; x.beginPath(); x.arc(cx, cy, r, a - 0.28, a + 0.28); x.stroke(); x.globalAlpha = 1; }
      if (f.hp < 35) { const gr = x.createRadialGradient(cx, cy, H * 0.35, cx, cy, H * 0.85); gr.addColorStop(0, 'rgba(242,88,62,0)'); gr.addColorStop(1, `rgba(242,88,62,${0.42 * (1 - f.hp / 35) + 0.1})`); x.fillStyle = gr; x.fillRect(0, 0, W, H); }
    } else if (g.state === 'fight') {
      const by = g.killer, t = g.watch ? `${g.watch.name} 응원 중` : g.mode === 'relay' || g.mode === 'range' ? '태엽 다시 감는 중…' : '다음 라운드를 기다려요'; x.font = `800 20px ${FONT}`; x.lineWidth = 6; x.lineJoin = 'round'; x.strokeStyle = 'rgba(43,42,51,.8)';
      for (const [s, dy] of [[by && !g.watch ? `${by.name} 체력 ${Math.max(1, Math.round(by.hp))} 남음` : '', 0], [t, 28]]) if (s) { x.strokeText(s, cx, H * 0.7 + dy); x.fillStyle = '#fffdf5'; x.fillText(s, cx, H * 0.7 + dy); }
    }
    // 반짝이 폭죽: 깜빡임 없이 부드럽게 밝아졌다 사라진다
    if (g.flashV > 0) { x.fillStyle = `rgba(255,246,227,${Math.min(0.85, g.flashV * 1.2)})`; x.fillRect(0, 0, W, H); }
    this.dom(g);
  },

  // 블록 짓기: 고른 블록 여덟 개와 '더보기'
  buildDom(g, f) {
    const bar = App.save.bar; this.set('bar', bar.join() + g.sel, () => { $('#bar').innerHTML = `<b>${BLOCKS[bar[g.sel]].name}</b><div>${bar.map((id, i) => `<button data-bar="${i}" class="${i === g.sel ? 'on' : ''}" aria-label="${BLOCKS[id].name}"><img src="${BlockIcons[id]}" alt=""><kbd>${i + 1}</kbd></button>`).join('')}<button data-bar="more" class="more">더보기<kbd>E</kbd></button></div>`; });
    this.set('fly', f.fly, (v) => { document.body.classList.toggle('flying', v); $('#tFly').classList.toggle('on', v); $('#tJump').textContent = v ? '위로' : '점프'; $('#tSlide').textContent = v ? '아래로' : '슬라이딩'; });
  },
  dom(g) {
    const f = g.player, w = f.W, S = f.S;
    if (g.mode === 'build') { this.buildDom(g, f); return; }
    this.set('hp', Math.ceil(f.hp), (v) => { $('#hpnum').textContent = v; const i = $('#hpbar i'); i.style.width = v + '%'; $('#hpbox').classList.toggle('low', v < 35); });
    this.set('ammo', w.kind === 'melee' ? 'm' : S.mag + '/' + w.mag, (v) => { $('#ammo').innerHTML = v === 'm' ? '<b class="nm">휘두르기</b>' : `<b>${S.mag}</b><span>/ ${w.mag}</span>`; $('#ammo').classList.toggle('low', v !== 'm' && S.mag <= w.mag * 0.25); });
    this.set('hold2', w.kind === 'block', (v) => { // 척척 블록을 들면 버튼 이름이 바뀐다
      $('#tFire').textContent = v ? '놓기' : '발사'; $('#tAim').textContent = v ? '부수기' : '조준'; if (!v) return; if (Input.touch) { Input.alt = false; $('#tAim').classList.remove('on'); }
      if (!g.hinted) { g.hinted = true; this.toast(Input.touch ? '장전하면 블록이 바뀌어요!' : '왼쪽 클릭은 놓기, 오른쪽 클릭은 부수기, R은 모양 바꾸기!', 3500); }
    });
    const u = WEAPONS[f.loadout[3]];
    this.set('slots', f.loadout.join() + f.slot, () => { $('#slots').innerHTML = f.loadout.map((id, i) => g.lockSlots && i < 3 && i !== f.slot ? '' : `<div class="sl${i === f.slot ? ' on' : ''}"><img src="${Icons[id]}" alt=""><kbd>${['1', '2', '3', 'E'][i]}</kbd>${i === 3 ? '<i id="ucd"></i>' : ''}</div>`).join(''); this.cache.ucd = null; });
    this.set('ucd', Math.round(f.utilCd / u.cd * 50), (v) => { const e = $('#ucd'); if (e) { e.style.height = v * 2 + '%'; e.parentNode.classList.toggle('wait', v > 0); } });
    if (!g.free) this.set('clock', Math.max(0, Math.ceil(g.clock)), (v) => { $('#clock').textContent = `${(v / 60) | 0}:${String(v % 60).padStart(2, '0')}`; $('#clock').classList.toggle('low', v <= 10); });
    if (g.ffa) { // 개인전: 왼쪽은 내가 이긴 수, 오른쪽은 상대들. 셋이면 이름을 다 쓰고, 더 많으면 1등과 남은 사람 수만 쓴다.
      const L = g.fighters.filter((e) => e !== f).sort((a, b) => g.score[b.team] - g.score[a.team] || a.team - b.team), nm = (e) => `${esc([...e.name].slice(0, 4).join(''))} ${g.score[e.team]}`;
      this.set('pips', g.score.join() + L.map((e) => e.name + e.alive).join() + f.alive, () => { $('#pipsA').innerHTML = Array.from({ length: g.target }, (_, i) => `<i class="${i < g.score[f.team] ? 'on' : ''}"></i>`).join(''); $('#pipsB').innerHTML = L.length < 3 ? L.map((e) => `<b class="${e.alive ? '' : 'out'}">${nm(e)}</b>`).join('') : `${g.score[L[0].team] ? `<b>${nm(L[0])}</b>` : ''}<b>${g.fighters.filter((e) => e.alive).length}명 남음</b>`; });
    } else if (g.mode === 'duel') { const m = f.team, [sa, sb] = g.rel(), a = g.alive(m), b = g.alive(1 - m); this.set('pips', g.score.join() + a + b, () => { const P2 = (n) => Array.from({ length: g.target }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join(''); $('#pipsA').innerHTML = P2(sa) + (g.size > 1 ? `<b>${a}</b>` : ''); $('#pipsB').innerHTML = (g.size > 1 ? `<b>${b}</b>` : '') + P2(sb); }); }
    if (g.mode === 'relay') { const top = Math.max(...g.fighters.filter((e) => e !== f).map((e) => e.relay)); this.set('pips', f.relay + '/' + top, () => { $('#pipsA').innerHTML = `<b>나 ${f.relay}/${RELAY.length}</b>`; $('#pipsB').innerHTML = `<b>1등 ${top}/${RELAY.length}</b>`; }); }
    this.set('feed', g.feed.map((k) => k.a.name + k.b.name + k.w).join(), () => { $('#feed').innerHTML = g.feed.map((k) => `<div class="${k.a.isPlayer || k.b.isPlayer ? 'me' : ''}"><span class="${k.a.team === f.team ? 't' : 'c'}">${esc(k.a.name)}</span>${Icons[k.w] ? `<img src="${Icons[k.w]}" alt="">` : ''}<span class="${k.b.team === f.team ? 't' : 'c'}">${esc(k.b.name)}</span></div>`).join(''); });
  },
};

// 무기 그림은 실제 3D 모델을 찍어서 만든다
const Icons = {}, BlockIcons = [];
function makeIcons() {
  const W = 320, H = 200, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  R.canvas.width = Math.max(R.canvas.width, W); R.canvas.height = Math.max(R.canvas.height, H);
  const env = { ...MAPS.desk.env, sunDir: [0.7, 0.9, 0.35], fogR: [500, 900], ambK: 1.15 };
  for (const id in MODELS) {
    const m = MODELS[id], lo = [9, 9, 9], hi = [-9, -9, -9];
    for (const p of m.parts) { const q = p.n ? m.nodes[p.n] : [0, 0, 0], ax = [0, 1, 2].map((r) => (Math.abs(p.m[r * 4]) * p.w + Math.abs(p.m[r * 4 + 1]) * p.h + Math.abs(p.m[r * 4 + 2]) * p.d) / 2); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.m[k * 4 + 3] + q[k] - ax[k]); hi[k] = Math.max(hi[k], p.m[k * 4 + 3] + q[k] + ax[k]); } }
    const slot = WEAPONS[id].slot, yaw = slot < 2 || id === 'plunger' ? 1.2 : id === 'hammer' ? 1.1 : id === 'ruler' ? 1.15 : 0.35 + (id === 'pan' || id === 'lid' ? 2.75 - 3.14 * (id === 'pan' || id === 'lid' ? 1 : 0) : 0), pitch = -0.22, d = dirFrom(yaw, pitch), c = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2), fov = 0.5;
    const tilt = slot === 2 && id !== 'lid' ? -0.75 : 0, wide = Math.abs(Math.sin(yaw)) * (hi[2] - lo[2]) + Math.abs(Math.cos(yaw)) * (hi[0] - lo[0]), tall = hi[1] - lo[1], need = tilt ? Math.max(tall * 0.78 + 0.1, 0.4) : Math.max(tall * 1.12, wide * H / W * 1.12), dist = need / 2 / Math.tan(fov / 2) + 0.25;
    drawParts(L_SOLID, m, Aff.id(), null);
    R.render({ x: c[0] - d.x * dist, y: c[1] - d.y * dist, z: c[2] - d.z * dist, yaw, pitch, roll: tilt, fov }, env, 0, { icon: true, w: W, h: H });
    x.clearRect(0, 0, W, H); x.drawImage(R.canvas, 0, R.canvas.height - H, W, H, 0, 0, W, H); Icons[id] = cv.toDataURL();
  }
  const S = 96; cv.width = cv.height = S;
  BLOCKS.forEach((b, id) => {
    if (!b) return; const yaw = 0.72, pitch = -0.5, d = dirFrom(yaw, pitch), k = 3.3; drawBlock(L_SOLID, L_GLASS, Aff.id(), id);
    R.render({ x: -d.x * k, y: -d.y * k, z: -d.z * k, yaw, pitch, roll: 0, fov: 0.52 }, env, 0, { icon: true, w: S, h: S }); x.clearRect(0, 0, S, S); x.drawImage(R.canvas, 0, R.canvas.height - S, S, S, 0, 0, S, S); BlockIcons[id] = cv.toDataURL();
  });
}
