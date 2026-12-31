'use strict';
const MISSIONS = {
  ko: { t: '상대 태엽 10번 풀기', n: 10, r: 20 }, win: { t: '대결 2번 이기기', n: 2, r: 30 }, head: { t: '머리 5번 맞히기', n: 5, r: 20 }, slide: { t: '슬라이딩 15번 하기', n: 15, r: 15 },
  util: { t: '도구 8번 쓰기', n: 8, r: 15 }, play: { t: '게임 3판 하기', n: 3, r: 20 }, relay: { t: '무기 릴레이 한 판 하기', n: 1, r: 20 }, melee: { t: '근접무기로 3번 이기기', n: 3, r: 25 },
};
const coin = (n) => `<span class="coin"><i></i>${n}</span>`;

const Menu = {
  tab: 'home', slot: 0, sel: null, tog: false,
  show(tab) { this.tab = tab || this.tab; $('#menu').hidden = false; this.draw(); },
  hide() { $('#menu').hidden = true; },
  draw() {
    const s = App.save, m = $('#menu'), done = s.missions.some((q) => q.p >= MISSIONS[q.id].n);
    const nav = [['home', '놀기'], ['together', '같이 하기'], ['guns', '무기고'], ['look', '꾸미기'], ['mission', '미션'], ['help', '조작법'], ['set', '설정']];
    m.className = 'tab-' + this.tab; if (this.tab === 'home') this.tog = false; if (this.tab === 'together') this.tog = Net.where === 'host' || Net.where === 'guest'; // 무기고가 어느 모드의 무기를 보여 줄지
    this.put(m, this.tab + this.slot, `<header><h1>태엽 대작전</h1><nav>${nav.map(([k, n]) => `<button data-tab="${k}" class="${this.tab === k ? 'on' : ''}">${n}${k === 'mission' && done ? '<i class="dot"></i>' : ''}</button>`).join('')}</nav>${coin(s.coins)}</header><section>${this[this.tab](s)}</section>`);
  },
  // 다시 그려도 손가락으로 넘겨 둔 자리를 지킨다. 새로 연 무기 목록은 쓰는 무기부터 보여 준다.
  put(el, key, html) {
    const all = () => [...el.querySelectorAll('nav, section, .panel, .plist')], same = el.key === key, old = all().map((e) => [e.scrollLeft, e.scrollTop]); el.innerHTML = html; el.key = key;
    all().forEach((e, i) => { if (old[i] && (same || e.tagName === 'NAV')) [e.scrollLeft, e.scrollTop] = old[i]; });
    const on = same ? null : el.querySelector('.pc.on'), p = on && on.parentElement; if (on) { p.scrollLeft = on.offsetLeft - (p.clientWidth - on.offsetWidth) / 2; p.scrollTop = on.offsetTop - (p.clientHeight - on.offsetHeight) / 2; }
  },
  seg(key, val, opts) { return `<div class="seg" role="group">${opts.map(([v, n]) => `<button data-set="${key}" data-v="${v}" class="${String(val) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`; },

  home(s) {
    const modes = [['duel', '대결', '먼저 이긴 팀이 승리'], ['relay', '무기 릴레이', '이길 때마다 무기가 바뀌어요'], ['range', '연습장', '모든 무기를 마음껏'], ['build', '블록 짓기', '마음껏 쌓고 만들어요']];
    return `<div class="panel play">
      <div class="modes">${modes.map(([k, n, d]) => `<button data-set="mode" data-v="${k}" class="mode ${k}${s.mode === k ? ' on' : ''}"><b>${n}</b><span>${d}</span></button>`).join('')}</div>
      ${s.mode === 'range' ? '' : s.mode === 'build' ? this.worlds(s) : this.maps(s)}
      ${s.mode === 'duel' ? `<label>몇 명이서?</label>${this.seg('size', s.size, [1, 2, 3, 4, 5].map((n) => [n, `${n}대${n}`]))}` : ''}
      ${s.mode === 'build' ? '' : s.mode === 'range' ? `<p class="hint">연습장에서는 아직 안 연 무기도 전부 써 볼 수 있어요. 연습하다가 ${Input.touch ? '멈춤을' : 'B를'} 누르면 무기를 바꿔요.</p>` : `<div class="${s.mode === 'duel' ? 'duo' : ''}">${s.mode === 'duel' ? `<div><label>몇 번 이기면 끝?</label>${this.seg('target', s.target, [[3, '3번'], [5, '5번']])}</div>` : ''}<div><label>상대 실력</label>${this.seg('diff', s.diff, Object.entries(DIFF).map(([k, d]) => [k, d.name]))}</div></div>`}
      <button class="go" data-act="start">시작!</button></div>
      ${s.mode === 'build' ? '' : this.kitRow(s.loadout)}`;
  },
  kitRow(l, cls = '') { return `<div class="kit ${cls}"><span>내 무기</span>${l.map((id, i) => `<button data-kit="${i}" aria-label="${SLOT_NAMES[i]} ${WEAPONS[id].name}"><img src="${Icons[id]}" alt=""><small>${WEAPONS[id].name}</small></button>`).join('')}</div>`; },

  // ── 블록 짓기 ──
  worlds(s) { return `<label>어느 세상에서 지을까? <small>만든 건 저절로 저장돼요</small></label>${this.seg('world', s.world, [0, 1, 2].map((i) => [i, `${i + 1}번 세상`]))}`; },
  blocks(s) { const g = App.game, cur = s.bar[g.sel]; return `<div class="panel bl"><div class="blist">${BLOCKS.map((b, id) => (b ? `<button data-block="${id}" class="${id === cur ? 'on' : ''}"><img src="${BlockIcons[id]}" alt=""><b>${b.name}</b></button>` : '')).join('')}</div></div>`; },

  // ── 같이 하기 ──
  maps(s) { return `<div class="maps">${Object.entries(MAPS).filter(([, d]) => !d.hidden).map(([k, d]) => `<button data-set="map" data-v="${k}" style="--c:${d.color}" class="map${s.map === k ? ' on' : ''}"><b>${d.name}</b><span>${d.sub}</span></button>`).join('')}</div>`; },
  level(s) { return `<label>내 난이도 <small>쉬움은 맞아도 덜 아파요</small></label>${this.seg('level', s.level, Object.entries(DIFF).map(([k, d]) => [k, d.name]))}`; },
  // 서로 대결: 먼저 개인전과 팀전을 고른다
  versus(s, on, side, who, L) {
    const n = Net.solo(), min = Math.max(2, on + 1), more = n - min;
    return `<label>개인전? 팀전?</label>${this.seg('togVs', n ? 'solo' : 'team', [['solo', '개인전'], ['team', '팀전']])}${n ? `<label>몇 명이서? <small>빈자리는 로봇이 채워요</small></label>${this.seg('togSolo', n, [2, 3, 4, 5, 6].filter((k) => k >= min).map((k) => [k, k === 2 ? '1대1' : `${k}명`]))}<p class="hint">모두 각자! 마지막까지 남으면 이겨요.${more > 0 ? ` (로봇 ${more}명)` : ''}</p>`
      : `${side === null ? '' : `<label>편 나누기</label>${this.seg('togSide', side, [0, ...L.map((S) => S.k)].map((k) => [k, `${esc(who(k))} 혼자`]))}`}<label>몇 명이서? <small>빈자리는 로봇이 채워요</small></label>${this.seg('togSize', Net.size(), [[2, '2대2'], [3, '3대3']])}<p class="hint">${side === null ? '나와 친구가 다른 편! 로봇이 도와줘요.' : `${esc(who(side))} 대 나머지 둘! 로봇이 도와줘요.`}</p>`}`;
  },
  together(s) {
    const N = Net, KIND = { team: '같은 편', versus: '서로 대결', relay: '무기 릴레이', build: '블록 짓기' }, msg = N.msg ? `<p class="warn">${N.msg}</p>` : '';
    if (N.where === 'check') return '<div class="panel play"><h2>같이 하기</h2><p>확인하는 중…</p></div>';
    if (N.where === 'old') return '<div class="panel play"><h2>같이 하기</h2><p>게임이 새로워져서 서버를 다시 켜야 해요.</p><ol class="join"><li>PC에서 서버가 켜진 터미널 창을 닫아요.</li><li><b>같이하기.command</b>를 다시 더블클릭해요.</li><li>휴대폰은 새로고침하고 새 방 번호를 눌러요.</li></ol></div>';
    if (N.where === 'off') return `<div class="panel play"><h2>같이 하기</h2><p>같은 와이파이에서 PC 한 대와 휴대폰 두 대까지, 세 명이 함께 놀 수 있어요.</p><ol class="join"><li>PC에서 게임 폴더의 <b>같이하기.command</b>를 더블클릭해요.</li><li>새로 열린 게임 창에서 주소와 방 번호를 확인해요.</li><li>휴대폰에서 그 주소를 열고 방 번호를 눌러요.</li></ol><p class="hint">집 와이파이에서만 켜 주세요.</p></div>`;
    if (N.where === 'host') {
      if (N.stop) return `<div class="panel play"><h2>같이 하기</h2>${msg}</div>`;
      const L = N.guests(), on = L.length, side = N.side(), names = N.names(), who = (k) => (k ? L.find((S) => S.k === k).p.name : names[0]);
      return `<div class="panel play">${on ? '' : `<ol class="join"><li>휴대폰을 같은 와이파이에 연결해요.</li><li>휴대폰 인터넷 창에 이 주소를 써요.<b class="addr">${N.address ? 'http://' + N.address : '이 PC 안에서만 열려 있어요'}</b></li><li>방 번호를 눌러요.<b class="num">${N.code}</b></li></ol>`}
        <p class="friend${on ? ' on' : ''}">${on ? `${esc(L.map((S) => S.p.name).join(', '))} 들어왔어요!` : N.ws ? '친구를 기다리는 중…' : '서버와 다시 연결하는 중…'}</p>${on ? '' : msg}${on === 1 ? `<p class="more">한 명 더 올 수 있어요. 휴대폰에서 <b>${N.address ? 'http://' + N.address : '이 PC 안에서만 열려 있어요'}</b> 방 번호 <b>${N.code}</b></p>` : ''}
        <label>어떻게 놀까?</label>${this.seg('togKind', s.togKind, Object.entries(KIND))}${s.togKind === 'build' ? `${this.worlds(s)}<p class="hint">모두 같은 세상에 함께 지어요. 하다가 들어와도 돼요. 만든 건 이 PC에 저장돼요.</p>` : this.maps(s)}
        ${s.togKind === 'build' ? '' : `${s.togKind === 'versus' ? this.versus(s, on, side, who, L) : ''}${s.togKind === 'team' ? `<label>몇 명이서? <small>빈자리는 로봇이 채워요</small></label>${this.seg('togSize', N.size(), [2, 3, 4, 5].filter((n) => n > on).map((n) => [n, `${n}대${n}`]))}` : ''}
        <div class="duo">${s.togKind === 'relay' ? '' : `<div><label>몇 번 이기면 끝?</label>${this.seg('target', s.target, [[3, '3번'], [5, '5번']])}</div>`}${N.solo() === Math.max(2, on + 1) ? '' : `<div><label>로봇 실력</label>${this.seg('diff', s.diff, Object.entries(DIFF).map(([k, d]) => [k, d.name]))}</div>`}</div>
        ${this.level(s)}`}<button class="go" data-act="together" ${on ? '' : 'disabled'}>${on > 1 ? '셋이서 시작!' : '친구랑 시작!'}</button></div>${s.togKind === 'build' ? '' : this.kitRow(s.togLoadout)}`;
    }
    if (!N.token) return `<div class="panel play"><h2>같이 하기</h2><label>PC 화면에 나온 방 번호</label><input id="code" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" value="${esc(N.typed)}" placeholder="0000" aria-label="방 번호">${msg}<button class="go" data-act="join">들어가기</button>${Full.tip()}</div>`;
    const r = N.room, mk = r && r.kind === 'build', all = r && Array.isArray(r.who) ? r.who.map(String) : [];
    return `<div class="panel play"><p class="friend${N.peer ? ' on' : ''}">${N.peer ? `${esc(r ? r.name : 'PC')}의 방에 들어왔어요!` : 'PC와 연결하는 중…'}</p>${msg}${all.length > 2 ? `<p>지금 방에 <b>${esc(all.join(', '))}</b></p>` : ''}<p>${N.playing ? '지금 하는 게임이 끝나면 같이 할 수 있어요.' : 'PC에서 시작을 누르면 바로 시작해요.'}</p>${mk ? '' : `<label>내 무기 <small>모두 공짜! 눌러서 바꿔요</small></label>${this.kitRow(s.togLoadout, 'in')}`}${Input.touch && s.turn ? '<p class="turn"><i></i>시작하면 화면이 가로로 나와요. 휴대폰을 왼쪽으로 눕혀서 두 손으로 잡아 주세요.</p>' : ''}
      ${r ? `<p class="hint">${mk ? '오늘은 함께 블록 짓기!' : `${esc(KIND[r.kind] || '')} · ${esc(has(MAPS, r.map) ? MAPS[r.map].name : '')}${r.kind === 'relay' ? '' : ` · ${r.ffa ? `개인전 ${+r.ffa}명` : r.kind === 'versus' && !r.solo ? `팀전 ${+r.size}대${+r.size}` : `${+r.size}대${+r.size}`}`}`}</p>` : ''}${mk ? '' : `${this.level(s)}<label>조준 도움</label>${this.seg('assist', s.assist, [[0, '끄기'], [1, '조금'], [2, '많이']])}`}${Full.button('class="act" data-act="full"')}<button class="act" data-act="leave">방에서 나가기</button></div>`;
  },

  // 휴대폰 무기고: 큰 카드를 손가락으로 넘기고, 톡 누르면 바로 바뀐다
  phoneGuns(s) {
    const free = App.tog(), kit = App.kit();
    return `<div class="panel pg">${free && !App.game ? '<p class="free">같이 하기에서는 모든 무기가 공짜!</p>' : ''}<div class="ptabs">${SLOT_NAMES.map((n, i) => `<button data-slot="${i}" class="${this.slot === i ? 'on' : ''}"><img src="${Icons[kit[i]]}" alt=""><b>${n}</b></button>`).join('')}</div>
      <div class="plist">${bySlot(this.slot).map((w) => { const on = kit[this.slot] === w.id, own = free || App.unlocked() || s.owned.includes(w.id), need = w.price - s.coins; return `<div class="pc${on ? ' on' : ''}${own ? '' : ' lock'}"><button data-gun="${w.id}"><img src="${Icons[w.id]}" alt=""><span><b>${w.name}</b><em>${w.role}</em><small>${w.tip || w.desc}</small></span>${own ? `<i>${on ? '쓰는 중' : '이걸로!'}</i>` : ''}</button>${own ? '' : `<button class="buy" data-buy="${w.id}" ${need > 0 ? 'disabled' : ''}>${need > 0 ? `단추 ${need}개 더 필요해요` : `단추 ${w.price}개로 열기`}</button>`}</div>`; }).join('')}</div></div>`;
  },
  guns(s) {
    if (App.phone) return this.phoneGuns(s);
    const free = App.tog(), all = free || App.unlocked(), cur = this.sel && WEAPONS[this.sel].slot === this.slot ? this.sel : App.kit()[this.slot], W = WEAPONS[cur], own = all || s.owned.includes(cur), eq = App.kit()[this.slot] === cur;
    return `<div class="panel wide guns">${free && !App.game ? '<p class="free">같이 하기에서는 모든 무기가 공짜예요. 누르면 바로 바뀌어요!</p>' : ''}<div class="tabs">${SLOT_NAMES.map((n, i) => `<button data-slot="${i}" class="${this.slot === i ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="split"><div class="grid">${bySlot(this.slot).map((w) => { const o = all || s.owned.includes(w.id); return `<button data-gun="${w.id}" class="gun${w.id === cur ? ' sel' : ''}${o ? '' : ' lock'}"><img src="${Icons[w.id]}" alt=""><b>${w.name}</b>${App.kit()[this.slot] === w.id ? '<em>쓰는 중</em>' : o ? '' : coin(w.price)}</button>`; }).join('')}</div>
      <div class="info"><img src="${Icons[cur]}" alt=""><h2>${W.name}</h2><span class="role">${W.role}</span><p>${(Input.touch && W.tip) || W.desc}</p>
      <dl>${['힘', '빠르기', '거리'].map((n, i) => (W.bars[i] ? `<dt>${n}</dt><dd>${Array.from({ length: 5 }, (_, k) => `<i class="${k < W.bars[i] ? 'on' : ''}"></i>`).join('')}</dd>` : '')).join('')}</dl>
      ${free ? '' : eq ? '<button class="act" disabled>쓰는 중이에요</button>' : own ? `<button class="act" data-equip="${cur}">이걸로 할래!</button>` : `<button class="act buy" data-buy="${cur}" ${s.coins < W.price ? 'disabled' : ''}>${s.coins < W.price ? `단추가 ${W.price - s.coins}개 더 필요해요` : `단추 ${W.price}개로 열기`}</button>`}</div></div></div>`;
  },

  look(s) {
    const row = (kind, list, cur, vis) => Object.entries(list).map(([k, d]) => { const o = App.unlocked() || !d.price || s.skins.includes(k); return `<button data-skin="${kind}" data-v="${k}" class="${cur === k ? 'on' : ''}${o ? '' : ' lock'}">${vis(k, d)}<b>${d.name}</b>${o ? '' : coin(d.price)}</button>`; }).join('');
    return `<div class="panel play"><label>이름</label><input id="nm" maxlength="8" value="${esc(s.name)}" placeholder="이름을 써 주세요" autocomplete="off"><label>친구 고르기</label><div class="skins">${row('animal', ANIMALS, s.animal, () => '')}</div><label>색깔</label><div class="skins col">${row('color', COLORS, s.color, (k, d) => `<i style="background:${d.c}"></i>`)}</div></div>`;
  },

  mission(s) {
    return `<div class="panel play"><h2>오늘의 미션</h2>${s.missions.map((q, i) => { const M = MISSIONS[q.id], p = Math.min(q.p, M.n), ok = p >= M.n; return `<div class="mi${ok ? ' ok' : ''}"><div><b>${M.t}</b><div class="bar"><i style="width:${p / M.n * 100}%"></i></div><small>${p} / ${M.n}</small></div>${ok ? `<button class="act" data-claim="${i}">받기 ${coin(M.r)}</button>` : coin(M.r)}</div>`; }).join('')}
      <h2>내 기록</h2><div class="stats"><div><b>${s.stats.win}</b>이긴 횟수</div><div><b>${s.stats.ko}</b>태엽 풀기</div><div><b>${s.stats.best}</b>최고 연속</div></div></div>`;
  },

  help() {
    const k = Input.touch ? [['왼쪽 동그라미', '움직이기'], ['오른쪽 화면 밀기', '둘러보기'], ['발사', '누른 채 밀면 겨누면서 쏴요'], ['조준', '한 번 누르면 켜지고, 또 누르면 꺼져요']] : [['W A S D', '움직이기'], ['마우스', '둘러보기'], ['왼쪽 클릭', '발사'], ['오른쪽 클릭', '조준 (돋보기, 방패, 돌진)'], ['스페이스', '점프'], ['Shift 또는 C', '슬라이딩'], ['1 2 3 / 휠', '무기 바꾸기'], ['E 또는 4', '도구 쓰기'], ['F', '근접무기 빨리 쓰기'], ['R', '장전'], ['Esc', '멈춤']];
    const mk = Input.touch ? [['놓기 / 부수기', '누르고 있으면 계속돼요'], ['위쪽 블록 그림', '손에 들 블록 고르기'], ['더보기', '모든 블록 보기'], ['날기', '하늘을 날아요. 또 누르면 내려와요']] : [['오른쪽 클릭 / Q', '블록 놓기'], ['왼쪽 클릭', '블록 부수기'], ['1 ~ 8 / 휠', '손에 들 블록 고르기'], ['E', '모든 블록 보기'], ['F', '날기 (스페이스로 위, Shift로 아래)']];
    const dl = (l) => `<dl class="keys">${l.map(([a, b]) => `<dt>${a.split(' / ').map((q) => `<kbd>${q}</kbd>`).join(' ')}</dt><dd>${b}</dd>`).join('')}</dl>`, making = App.game && App.game.mode === 'build', hb = `<h2>블록 짓기 조작법</h2>${dl(mk)}`; if (making) return `<div class="panel play">${hb}<p class="hint">한 칸짜리 블록은 걸어가기만 해도 저절로 올라가요.</p></div>`;
    return `<div class="panel play"><h2>조작법</h2>${dl(k)}${hb}<h2>이기는 비법</h2><ul><li>달리다가 슬라이딩하고 바로 점프하면 훨씬 빨라요.</li><li>총알이 떨어지면 장전하지 말고 2번 무기로 바꿔요.</li><li>보조무기 '척척 블록'을 들면 싸우면서 벽이랑 계단을 쌓을 수 있어요.</li><li>머리를 맞히면 더 세요. 노란 숫자가 나오면 성공!</li></ul></div>`;
  },

  set(s) {
    const rg = (k, n, a, b, st) => `<label>${n} <output>${s[k]}</output></label><input type="range" data-range="${k}" min="${a}" max="${b}" step="${st}" value="${s[k]}">`;
    return `<div class="panel play"><label>조준 도움</label>${this.seg('assist', s.assist, [[0, '끄기'], [1, '조금'], [2, '많이']])}
      <label>자동 발사 <small>상대를 겨누면 저절로 쏴요</small></label>${this.seg('auto', s.auto, [[false, '끄기'], [true, '켜기']])}
      ${Input.touch ? `<label>경기 화면 <small>가로로 하면 휴대폰을 옆으로 눕혀 잡아요</small></label>${this.seg('turn', s.turn, [[true, '항상 가로'], [false, '휴대폰 방향대로']])}${Full.button('class="act" data-act="full"')}${Full.tip()}` : ''}
      ${rg('sens', Input.touch ? '둘러보기 빠르기' : '마우스 빠르기', 1, 10, 0.5)}${rg('fov', '시야 넓이', 60, 100, 1)}${rg('sfx', '소리', 0, 10, 1)}${rg('music', '음악', 0, 10, 1)}
      <label>모든 무기 바로 열기 <small>보호자용</small></label>${this.seg('openAll', s.openAll, [[false, '끄기'], [true, '켜기']])}</div>`;
  },

  click(e) {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset, s = App.save; Sound.start();
    let snd = 'click';
    if (d.tab) this.tab = d.tab;
    else if (d.set) { const v = d.v; setTimeout(() => App.layout()); s[d.set] = v === 'true' ? true : v === 'false' ? false : isNaN(v) ? v : +v; if (d.set === 'map') App.stage(); if (d.set === 'togKind') s.togSize = 2; }
    else if (d.kit) { this.tab = 'guns'; this.slot = +d.kit; this.sel = null; }
    else if (d.slot) { this.slot = +d.slot; this.sel = null; }
    else if (d.gun) { this.sel = d.gun; if (App.tog() || (App.phone && (App.unlocked() || s.owned.includes(d.gun)))) { App.equip(d.gun); snd = 'ready'; } }
    else if (d.block) { s.bar[App.game.sel] = +d.block; App.persist(); Sound.play('ready'); App.resume(); return; }
    else if (d.equip) { App.equip(d.equip); snd = 'ready'; }
    else if (d.buy) { const W = WEAPONS[d.buy]; if (s.coins >= W.price && !s.owned.includes(W.id)) { s.coins -= W.price; s.owned.push(W.id); App.equip(W.id); snd = 'buy'; } }
    else if (d.skin) { const L = d.skin === 'animal' ? ANIMALS : COLORS, it = L[d.v]; if (App.unlocked() || !it.price || s.skins.includes(d.v)) s[d.skin] = d.v; else if (s.coins >= it.price) { s.coins -= it.price; s.skins.push(d.v); s[d.skin] = d.v; snd = 'buy'; } else snd = 'no'; App.jump = 1; }
    else if (d.claim) { const q = s.missions[+d.claim]; s.coins += MISSIONS[q.id].r; const left = Object.keys(MISSIONS).filter((k) => !s.missions.some((m) => m.id === k)); s.missions[+d.claim] = { id: pick(left), p: 0 }; snd = 'buy'; }
    else if (d.act === 'start') { App.persist(); App.start(); Sound.play('click'); return; }
    else if (d.act === 'together') { App.persist(); Net.msg = ''; Net.begin(); Sound.play('click'); return; }
    else if (d.act === 'join') { Net.join(); return; }
    else if (d.act === 'full') Full.toggle();
    else if (d.act === 'leave') { Net.msg = ''; Net.leave(); }
    Net.changed(); Sound.play(snd); App.persist(); if (App.modalTab) App.modalDraw(); else this.draw();
  },
  input(e) {
    const t = e.target, s = App.save;
    if (t.dataset.range) { s[t.dataset.range] = +t.value; const o = t.previousElementSibling.querySelector('output'); if (o) o.textContent = t.value; App.applySound(); App.persist(); }
    if (t.id === 'nm') { s.name = t.value.trim(); App.persist(); Net.changed(); }
    if (t.id === 'code') { Net.typed = t.value = t.value.replace(/\D/g, ''); }
  },
};
