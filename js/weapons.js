'use strict';
// 무기 능력치. 체력은 100이 기준.
// kind: hitscan(바로 맞음) / proj(날아감) / melee(휘두름) / util(도구)
// bars: 메뉴에 보여 줄 [힘, 빠르기, 거리] (1~5)
const SLOT_NAMES = ['주무기', '보조무기', '근접무기', '도구'];

const WEAPONS = {
  // ── 주무기 ──
  marble: { slot: 0, name: '구슬 따다다', role: '연속 발사', desc: '꾹 누르면 구슬이 쭉쭉! 누구나 쓰기 쉬워요.', price: 0, bars: [3, 4, 3],
    kind: 'hitscan', dmg: 12, head: 18, rate: 9, mag: 28, reload: 1.5, spread: 1.3, ads: 0.4, fall: [26, 50, 0.6], kick: 0.55, zoom: 1.3, sfx: 'pop', color: '#4aa3a2', pref: 13 },
  pencil: { slot: 0, name: '연필 삼총사', role: '세 발씩 발사', desc: '한 번에 연필 세 자루가 슝슝슝.', price: 40, bars: [4, 3, 4],
    kind: 'hitscan', dmg: 15, head: 24, rate: 2.5, burst: 3, burstGap: 0.065, mag: 27, reload: 1.6, spread: 0.8, ads: 0.2, fall: [32, 60, 0.7], kick: 0.7, zoom: 1.5, sfx: 'tick', color: '#ffcf3f', pref: 16 },
  rubber: { slot: 0, name: '고무줄 저격자', role: '멀리서 한 방', desc: '오른쪽 버튼으로 돋보기를 봐요. 머리에 맞히면 한 방!', tip: '조준을 누르면 돋보기가 나와요. 머리에 맞히면 한 방!', price: 80, bars: [5, 1, 5],
    kind: 'hitscan', dmg: 62, head: 125, rate: 0.95, mag: 5, reload: 2.1, spread: 5, ads: 0, fall: null, kick: 3.2, zoom: 3.6, scope: true, sfx: 'twang', color: '#e4572e', pref: 24 },
  popcorn: { slot: 0, name: '팝콘 펑펑', role: '가까이서 펑', desc: '팝콘이 한꺼번에 퍼져요. 가까울수록 세요!', price: 40, bars: [5, 2, 1],
    kind: 'hitscan', dmg: 9, head: 12, pellets: 10, rate: 1.25, mag: 6, reload: 1.9, spread: 5.2, ads: 4.2, fall: [8, 22, 0.25], kick: 2.4, zoom: 1.15, sfx: 'boomSmall', color: '#fff0c2', pref: 5 },
  bow: { slot: 0, name: '젓가락 활', role: '당겼다 놓기', desc: '꾹 당겼다가 놓으면 젓가락이 멀리 날아가요.', price: 60, bars: [4, 2, 4],
    kind: 'proj', proj: 'arrow', charge: 0.75, dmg: 72, head: 110, rate: 2.2, mag: 1, reload: 0.35, spread: 0.2, ads: 0, kick: 0.8, zoom: 1.45, sfx: 'twang', color: '#d59a5c', pref: 17 },
  ketchup: { slot: 0, name: '케첩 로켓', role: '크게 터짐', desc: '펑 터지는 케첩 통! 발밑에 쏘면 높이 날아올라요.', price: 100, bars: [5, 1, 3],
    kind: 'proj', proj: 'rocket', dmg: 82, splash: 4.2, rate: 1.1, mag: 2, reload: 2, spread: 0.3, ads: 0.1, kick: 2.6, zoom: 1.2, move: 0.94, sfx: 'thump', color: '#d8402c', pref: 14 },
  whisk: { slot: 0, name: '거품기 두두두', role: '엄청 많이 발사', desc: '윙~ 하고 돌기 시작하면 멈출 수 없어요. 대신 느려져요.', price: 150, bars: [4, 5, 3],
    kind: 'hitscan', dmg: 8, head: 11, rate: 17, spin: 0.65, mag: 110, reload: 2.8, spread: 2.6, ads: 1.7, fall: [22, 45, 0.55], kick: 0.25, zoom: 1.15, move: 0.8, fireMove: 0.62, sfx: 'putt', color: '#8ccf9b', pref: 12 },
  spray: { slot: 0, name: '물감 칙칙이', role: '가까이서 쭉', desc: '물감을 쏴아! 대충 겨눠도 잘 맞아요.', price: 70, bars: [4, 5, 1],
    kind: 'proj', proj: 'paint', dmg: 7.5, rate: 15, mag: 70, reload: 1.8, spread: 3.2, ads: 2.6, kick: 0.12, zoom: 1.05, sfx: 'spray', color: '#e65a9c', pref: 5 },
  ice: { slot: 0, name: '각얼음 대포', role: '느리게 만들기', desc: '맞은 친구는 꽁꽁! 잠깐 느려져요.', price: 90, bars: [3, 3, 3],
    kind: 'proj', proj: 'ice', dmg: 34, splash: 1.8, rate: 2, mag: 6, reload: 1.8, spread: 0.7, ads: 0.3, kick: 1.3, zoom: 1.25, sfx: 'ice', color: '#8fd9f2', pref: 13 },
  // 화려한 것들. fx는 쏠 때 보이는 효과 (game.js의 shotFx)
  rainbow: { slot: 0, name: '무지개 손전등', role: '무지개 빔', desc: '꾹 누르면 무지개가 쭈우욱! 계속 비춰요.', price: 120, bars: [4, 5, 3],
    kind: 'hitscan', fx: 'bow', dmg: 7, head: 8, rate: 15, mag: 75, reload: 1.9, spread: 0.5, ads: 0.2, fall: [20, 40, 0.6], range: 42, kick: 0.1, zoom: 1.2, sfx: 'beam', color: '#ff9f3f', pref: 11 },
  thunder: { slot: 0, name: '번개 요술봉', role: '옆으로 번지는 번개', desc: '번쩍! 번개가 옆에 있는 상대에게도 옮겨 가요.', price: 140, bars: [4, 2, 4],
    kind: 'hitscan', fx: 'zap', chain: 2, fat: 1.5, dmg: 40, head: 52, rate: 1.7, mag: 8, reload: 1.9, spread: 0.6, ads: 0.1, fall: [28, 50, 0.7], range: 50, kick: 1.5, zoom: 1.25, sfx: 'zap', color: '#8fe3ff', pref: 13 },
  firework: { slot: 0, name: '불꽃놀이 대포', role: '하늘에 펑펑', desc: '하트랑 별 모양 불꽃이 팡! 가까이 있으면 다 맞아요.', price: 160, bars: [5, 2, 3],
    kind: 'proj', proj: 'firework', dmg: 68, splash: 4.2, rate: 1.3, mag: 3, reload: 2, spread: 0.4, ads: 0.1, kick: 2, zoom: 1.2, sfx: 'whistle', color: '#ff6fa5', pref: 14 },
  // ── 보조무기 ──
  pea: { slot: 1, name: '콩알 퐁', role: '기본 권총', desc: '작지만 똑똑한 완두콩 권총.', price: 0, bars: [3, 3, 3],
    kind: 'hitscan', dmg: 19, head: 32, rate: 5, mag: 12, reload: 1.1, spread: 0.9, ads: 0.25, fall: [22, 45, 0.6], kick: 0.8, zoom: 1.2, sfx: 'pea', color: '#7a9b57', pref: 12 },
  // 쏘는 대신 쌓는다. 발사는 놓기, 조준은 부수기(상대도 맞는다). smash: 블록을 부수는 힘
  blocks: { slot: 1, name: '척척 블록', role: '블록 쌓기', desc: '누르면 블록이 착착! 벽도 계단도 만들어요. 오른쪽 버튼은 뿅 부수기.', tip: '놓기를 누르면 블록이 착착! 벽도 계단도 만들어요.', price: 0, bars: [2, 5, 1],
    kind: 'block', dmg: 34, smash: 999, reach: 3, arc: 45, knock: 8, rate: 5, mag: 20, reload: 1, spread: 0, ads: 0, kick: 0, zoom: 1, sfx: 'squeak', color: '#f6c453', pref: 5 },
  stapler: { slot: 1, name: '찰칵 스테이플러', role: '빠른 연속 발사', desc: '찰칵찰칵찰칵! 아주 빨라요.', price: 30, bars: [2, 5, 2],
    kind: 'hitscan', dmg: 8, head: 11, rate: 14, mag: 24, reload: 1.3, spread: 2.6, ads: 1.6, fall: [14, 30, 0.45], kick: 0.35, zoom: 1.12, sfx: 'staple', color: '#e4572e', pref: 7 },
  pepper: { slot: 1, name: '후추 에취', role: '작은 산탄', desc: '두 번 쏠 수 있는 매운 후추통. 에취!', price: 40, bars: [5, 2, 1],
    kind: 'hitscan', dmg: 9, head: 11, pellets: 8, rate: 2.4, mag: 2, reload: 1.5, spread: 6.2, ads: 5.4, fall: [6, 16, 0.2], kick: 2, zoom: 1.08, sfx: 'boomSmall', color: '#6b4a3a', pref: 4 },
  cap: { slot: 1, name: '병뚜껑 딱총', role: '묵직한 한 발', desc: '느리지만 딱! 하고 세게 맞아요.', price: 60, bars: [4, 2, 4],
    kind: 'hitscan', dmg: 42, head: 78, rate: 1.9, mag: 6, reload: 1.7, spread: 0.9, ads: 0.12, fall: [30, 55, 0.65], kick: 2, zoom: 1.35, sfx: 'cap', color: '#f6c453', pref: 15 },
  bubble: { slot: 1, name: '비눗방울 퐁퐁', role: '따라가는 방울', desc: '방울이 상대를 살살 따라가요.', price: 80, bars: [3, 3, 2],
    kind: 'proj', proj: 'bubble', dmg: 17, rate: 4.5, mag: 14, reload: 1.6, spread: 3, ads: 2, kick: 0.2, zoom: 1.1, sfx: 'bubble', color: '#bfe0f2', pref: 9 },
  star: { slot: 1, name: '별사탕 총', role: '무지개 꼬리', desc: '알록달록 별사탕이 반짝이 꼬리를 달고 날아가요.', price: 90, bars: [4, 3, 3],
    kind: 'proj', proj: 'candy', dmg: 23, head: 32, rate: 4.6, mag: 14, reload: 1.4, spread: 0.8, ads: 0.3, kick: 0.5, zoom: 1.2, sfx: 'star', color: '#ffe14a', pref: 11 },
  // ── 근접무기 ──
  hammer: { slot: 2, name: '뿅망치', role: '뿅!', desc: '맞으면 뿅 소리가 나요. 뒤로 밀려나요.', price: 0, bars: [3, 3, 1],
    kind: 'melee', dmg: 40, rate: 2, reach: 2.7, arc: 55, knock: 7, move: 1.12, sfx: 'squeak', color: '#e4572e', pref: 1.8 },
  ruler: { slot: 2, name: '쭉쭉 자', role: '돌진 베기', desc: '오른쪽 버튼으로 앞으로 슝 돌진해요!', tip: '조준을 누르면 앞으로 슝 돌진해요!', price: 40, bars: [3, 4, 2],
    kind: 'melee', dmg: 34, rate: 2.6, reach: 3.4, arc: 50, knock: 3, move: 1.16, dash: 3, sfx: 'swish', color: '#8fd9f2', pref: 2.4 },
  pan: { slot: 2, name: '깡 프라이팬', role: '되받아치기', desc: '날아오는 로켓도 깡! 되받아칠 수 있어요.', price: 80, bars: [5, 1, 1],
    kind: 'melee', dmg: 66, rate: 1.15, reach: 2.8, arc: 60, knock: 13, move: 1.08, deflect: true, sfx: 'clang', color: '#3c3f4a', pref: 1.9 },
  lid: { slot: 2, name: '냄비뚜껑 방패', role: '막기', desc: '오른쪽 버튼을 누르면 앞에서 오는 공격을 막아요.', tip: '조준을 누르면 앞에서 오는 공격을 막아요.', price: 100, bars: [2, 3, 1],
    kind: 'melee', dmg: 28, rate: 2, reach: 2.5, arc: 55, knock: 9, move: 1.05, block: true, sfx: 'clang', color: '#b9c3cc', pref: 1.8 },
  glow: { slot: 2, name: '야광봉 검', role: '빛나는 칼', desc: '휘두르면 초록빛이 쉬익! 넓게 베어요.', price: 120, bars: [4, 3, 2],
    kind: 'melee', fx: 'glow', dmg: 46, rate: 1.9, reach: 3.1, arc: 68, knock: 5, move: 1.14, sfx: 'saber', color: '#7dffb0', pref: 2.2 },
  // ── 도구 ──
  ball: { slot: 3, name: '탱탱볼 폭탄', role: '던지면 펑', desc: '통통 튀다가 펑 터져요.', price: 0, bars: [4, 2, 3], kind: 'util', cd: 9, dmg: 74, splash: 4.6, color: '#e4572e' },
  bandage: { slot: 3, name: '왕 반창고', role: '체력 채우기', desc: '붙이면 체력이 50 늘어나요.', price: 30, bars: [0, 2, 0], kind: 'util', cd: 14, heal: 50, color: '#f2c79c' },
  flour: { slot: 3, name: '밀가루 연막', role: '숨기', desc: '하얀 구름 속에 숨으면 아무도 못 봐요.', price: 40, bars: [0, 2, 3], kind: 'util', cd: 14, color: '#fffaf0' },
  spring: { slot: 3, name: '스프링 발판', role: '높이 점프', desc: '밟으면 하늘 높이 슈웅!', price: 40, bars: [0, 3, 0], kind: 'util', cd: 9, color: '#f6c453' },
  glitter: { slot: 3, name: '반짝이 폭죽', role: '눈부시게', desc: '상대가 잠깐 앞을 못 봐요.', price: 50, bars: [0, 2, 3], kind: 'util', cd: 12, color: '#e88aa0' },
  jelly: { slot: 3, name: '끈끈이 젤리', role: '느리게 만들기', desc: '바닥에 끈적한 젤리를 깔아요.', price: 60, bars: [1, 2, 3], kind: 'util', cd: 12, color: '#8ccf9b' },
  brick: { slot: 3, name: '뚝딱 벽돌', role: '벽 세우기', desc: '앞에 벽돌 벽이 뚝딱! 숨을 수 있고, 맞으면 부서져요.', price: 50, bars: [0, 3, 1], kind: 'util', cd: 8, color: '#d9694c' },
  tornado: { slot: 3, name: '꼬마 회오리', role: '하늘로 휘잉', desc: '회오리가 앞으로 가면서 상대를 하늘로 띄워요!', price: 100, bars: [3, 3, 3], kind: 'util', cd: 13, color: '#bfe9fb' },
  meteor: { slot: 3, name: '별똥별 부르기', role: '별이 우수수', desc: '바라보는 곳에 별똥별이 우르르 떨어져요!', price: 150, bars: [5, 1, 5], kind: 'util', cd: 17, dmg: 42, splash: 2.9, color: '#ffe14a' },
  plunger: { slot: 3, name: '뚫어뻥 갈고리', role: '날아가기', desc: '벽에 쏘면 그쪽으로 휘익 날아가요.', price: 120, bars: [0, 4, 4], kind: 'util', cd: 5, color: '#c9473a' },
};
for (const id in WEAPONS) WEAPONS[id].id = id;
const bySlot = (s) => Object.values(WEAPONS).filter((w) => w.slot === s);
const RELAY = ['marble', 'popcorn', 'star', 'ice', 'thunder', 'spray', 'rainbow', 'cap', 'firework', 'hammer'];

const DIFF = {
  easy: { name: '쉬움', react: 0.8, err: 6.5, turn: 190, on: 0.45, off: 0.95, dmg: 0.4, jump: 0.05, slide: 0.05, util: 0.12, sp: 0.8, head: 0 },
  normal: { name: '보통', react: 0.45, err: 3.4, turn: 330, on: 0.8, off: 0.5, dmg: 0.7, jump: 0.18, slide: 0.2, util: 0.3, sp: 0.93, head: 0.15 },
  hard: { name: '어려움', react: 0.24, err: 1.7, turn: 560, on: 1.6, off: 0.25, dmg: 1, jump: 0.32, slide: 0.4, util: 0.5, sp: 1, head: 0.4 },
};
