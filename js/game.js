/*
 * 摸鱼小缸 · 游戏主逻辑
 * ------------------------------------------------------------------
 * 玩法循环：点击水面投喂 → 小鱼游过来吃 → 吃饱后定时吐金币 → 在海底鱼店买新鱼和装饰。
 * 所有界面（HUD、商店、帮助、菜单、悬浮信息）都直接画在 480×270 画布上，
 * 这样在任何桌面分辨率下都能保持统一的布局。
 */
'use strict';

const canvas = document.getElementById('tank');
const ctx = canvas.getContext('2d');
const W = 480;
const H = 270;
// 两倍内部分辨率，保留 480×270 逻辑坐标（桌面放大时可升至 2.5× / 3×）。
let canvasScale = 2;
canvas.width = W * canvasScale;
canvas.height = H * canvasScale;
ctx.setTransform(canvasScale,0,0,canvasScale,0,0);

function paintBootScreen(message) {
  ctx.save();
  ctx.setTransform(canvasScale, 0, 0, canvasScale, 0, 0);
  ctx.fillStyle = '#0e4a56';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffe7a8';
  ctx.font = '15px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(message || '鱼缸正在注水…', W / 2, H / 2);
  ctx.restore();
}

function paintBootScene() {
  if (!WORLD || typeof WORLD.drawBackdrop !== 'function') {
    paintBootScreen();
    return;
  }
  const hour = hourOverride ?? new Date().getHours() + new Date().getMinutes() / 60;
  const bootLight = WORLD.lightingAt(hour);
  ctx.save();
  ctx.setTransform(canvasScale, 0, 0, canvasScale, 0, 0);
  ctx.clearRect(0, 0, W, H);
  WORLD.drawBackdrop(ctx, 0, bootLight, true, false, true);
  WORLD.drawTank(ctx, 0, bootLight, WORLD.TANKS.classic);
  ctx.restore();
}

paintBootScreen();
const SAVE_KEY = 'moyu-aquarium-save-v1';
let storageBlocked = false;
let storageNotice = '';
let breedScan = 0;
let editing = null;
let lowPower = false;
// 长时间满缸挂机时减少附加光效，保留游动帧率。鼠标或触摸操作会立即恢复。
let idleEffects = false;
function particleLimit() { return lowPower ? 96 : idleEffects ? 128 : 256; }
let shopOpened=0;
let lastInput = 0;
let desktopHidden = false;
let pendingImport = null;
let selectedBackup = 0;
let desktopPrefs = {};
let activeResize = null;
let finishResize = null;
let activeDrag = null;
let finishDrag = null;
let scoopTargets = [];
let pendingPredator = null;
let lastAutoFeed = new Set();
const storage = window.AQStorage(SAVE_KEY, (d) => {
  if (!d || ![1, 2, 3].includes(d.v ?? 1) || !Array.isArray(d.fish) || d.fish.length > FISH_CAP ||
    !Number.isFinite(d.coins) || !Number.isFinite(d.food)) return false;
  return (d.reserve === undefined || (Array.isArray(d.reserve) && d.reserve.length <= RESERVE_CAP &&
    d.reserve.every(f => f && !f.dead && Object.hasOwn(SPECIES,f.species)))) && d.fish.every(f => f && Object.hasOwn(SPECIES, f.species));
});

const SP = window.AQSprites;
const craft = window.AQCraft;
const WORLD = window.AQWorld;
const ICONS = SP.ICONS;
const DECOR_SPR = SP.DECOR;
const AUDIO = window.AQAudio;
const { clamp } = SP;
// 各缸共用的游动和造景区域。默认缸的背景延伸至金边。
const TANK_VIEW = WORLD.TANK_VIEW;
const TANK_IDS = Object.keys(WORLD.TANKS);
function tankStyle() {
  return WORLD.TANKS[(state && state.tank) || 'classic'] || WORLD.TANKS.classic;
}

function emptyDecor() {
  const d = {};
  for (const def of DECOR_DEFS) d[def.id] = false;
  return d;
}

const PET_TEXT = ['好舒服~', '咕噜咕噜', '再摸一下', '开心！', '喜欢你~', '嘿嘿'];
const HUD_TIPS = { 'hud:shop': '海底鱼店', 'hud:sound': '音效', 'hud:settings': '设置', 'hud:close': '关闭游戏' };

// ------------------------------------------------------------------
// 运行时数据
// ------------------------------------------------------------------
let api = null;
let isDesktop = false;
let desktopDev = false; // 未打包的 Electron 开发态才默认挂载作弊器
let desktopOnTop = true; // 桌面端：鱼缸是否显示在桌面最上方（右键菜单可开关，主进程持久化）
let desktopEdgeSnap = true; // 桌面端：拖动靠近屏幕边缘时自动吸附（右键菜单可开关，主进程持久化）
let isTest = false;
let scenario = '';

let state = null;
const habitat = window.AQHabitat;
const shrimp = habitat.shrimp(230);
const layout = window.AQLayout.create({ state: () => state, ctx, world: WORLD, sprites: DECOR_SPR,
  text: txt, rect:pxRect, defs:DECOR_MAP });
let depthView = waterDepth.create(ctx, WORLD, layout);
let t = 0;
let sessionT = 0;
let lastTs = 0;
const DAY_ONLY = true;
let hourOverride = null;
let light = WORLD.lightingAt(12);
let saveDirty = false;
let saveTimer = 0;
let hungerSaveAcc = 0;
let coinSfxAt = -1;
let mermaidRollOverride = null; // 仅测试用：强制美人鱼概率判定结果
let huntRollOverride = null;    // 仅测试用：强制掠食出手概率判定结果
let autoBreedEnabled = true;    // 自动配对繁殖（可在测试场景里关闭以隔离断言）
let autoHuntEnabled = true;     // 自动捕食判定（同上）
let breedings = [];             // 正在孕育中的小窝（父母 + 位置 + 进度）
let heartSwims = [];            // 孵化后双亲一起游心形的事件
let labelQueue = [];            // 本帧所有头顶标签（统一排版防重叠后再绘制）
const lastMouseInTank = { x: 0, y: 0, ok: false }; // 最近一次鼠标落在缸内的位置（开心转圈的圆心）
// 夜里的发光宝箱小事件：每小时触发一次（仅夜间计时；入夜后第一只很快先来）
const CHEST_INTERVAL = 3600;   // 两次宝箱事件的间隔（秒）
const CHEST_FIRST_DELAY = 15;  // 入夜 / 启动后第一只的等待时间（秒）
const chest = { active: false, timer: CHEST_FIRST_DELAY, x: -40, baseY: 100, y: 100, dir: 1, speed: 10, phase: 0, spark: 0.4, glow: 0 };
let chestWasNight = false;     // 上一帧是否处在夜晚（用于入夜时重置首只宝箱的等待）
let huntRollAcc = 0;            // 掠食判定节拍
const huntStats = { started: 0, eaten: 0, births: 0, breedingStarted: 0, joyStarted: 0, heartSwims: 0 };

let pellets = [];
const wallet = { x: 24, get y() { return state.tank === 'classic' ? 21.5 : 13.5; }, flightTime: 0.62 };
let fxCoins = [];
let particles = [];
let floats = [];
let toasts = [];
let fishOrder = [];
let sheetMode = false;

const ui = {
  hot: [],
  hover: null,
  modal: null,
  shopTab: 'fish',
  shopMsg: null,
  menu: null,
  actionsOpen: false,
  actionsSince: 0,
  menuRect: null,
  coinPulse: 0,
  hoverFish: null,
  hoverFishAt: 0,
  hoverTurtle: false,
  hoverChest: false,
  sellConfirm: null,   // 出售页：已选中待确认的小鱼 uid（点卡片先选中，再点确认才卖）
  tappedFish: null,    // 触屏/手机：第一次点小鱼只弹出信息卡，再点一次才摸头
  tappedAt: -99,
  touchUi: false,      // 本次会话是否按触屏方式交互
  busy: false,
};

const mouse = { x: 0, y: 0, inside: false };

const turtle = {
  active: false,
  timer: 16,
  x: -60,
  y: 70,
  dir: 1,
  speed: 15,
  phase: 0,
  rewarded: false,
};

const amb = {
  stone: 0,
  clam: 1.5,
  clamGlint: 1.4,
  mote: 0.6,
  carpet: 0.8,
  moss: 1.2,
  fall: 0.5,
  gundam: 2.0,
};

// ------------------------------------------------------------------
// 小工具
// ------------------------------------------------------------------
function rnd(a, b) { return a + Math.random() * (b - a); }
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }
function smoothStep(a, b, x) { const u = clamp((x - a) / (b - a || 1), 0, 1); return u * u * (3 - 2 * u); }
function fmtNum(n) {
  n = Math.max(0, Math.floor(n || 0));
  if (n < 10000) return String(n);
  if (n < 1000000) return (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + 'k';
  return (n / 1000000).toFixed(1) + 'm';
}

// ------------------------------------------------------------------
// 状态：创建、存档、读取
// ------------------------------------------------------------------
/** 饱食度 = 距离虚弱还剩的比例（0~100），与 6 小时断粮倒计时一一对应 */
function fullnessAt(sinceFed) {
  return clamp(100 * (1 - sinceFed / FEED_SECONDS), 0, 100);
}

// 每粒手动鱼食独立消化。寄养和关闭游戏期间与饥饿计时一起暂停。
function digestMeals(f, dt) {
  const meals = f.meals;
  for (let i=0; i<meals.length; i++) meals[i] -= dt;
  while (meals.length && meals[0] <= 0) meals.shift();
  // 最新的一粒负责正常饱腹，之前尚未消化的每粒贡献一半最大负担。
  // 最老的一粒到期时贡献已经归零，移除它不会让体形或速度突变。
  f.belly = 0;
  for (let i=0; i<meals.length-1; i++) f.belly += .5 * Math.sqrt(meals[i]/DIGEST_SECONDS);
  f.belly = Math.min(1,f.belly);
  f.fullness = meals.length > 1 ? 100 + (meals.length-1)*20 : fullnessAt(f.sinceFed);
}

function normalizeQuality(q, species) {
  if (SPECIES[species]?.noQuality) return null;
  if (species === 'mermaid') return 'legendary';
  return QUALITIES[q] ? q : 'common';
}

function addFishTo(s, species, opt = {}) {
  const def = SPECIES[species];
  if (!def) return null;
  const owned = s.fish.filter((f) => f.species === species).length;
  const nickname = String(opt.nickname || def.names.find(name => !s.fish.some(f => f.nickname === name)) || def.name + (owned + 1) + '号').slice(0, NICK_MAX);
  const startX = opt.x ?? rnd(80, 400);
  const startY = opt.y ?? rnd(Math.max(def.yMin, 96), Math.min(def.yMax, 172));
  const dead = Boolean(opt.dead);
  // 兼容测试场景传入 fullness：换算成已断粮秒数；新鱼默认刚吃饱和
  const sinceFed = dead
    ? FEED_SECONDS
    : clamp(opt.sinceFed ?? (opt.fullness != null ? (1 - opt.fullness / 100) * FEED_SECONDS : 0), 0, FEED_SECONDS);
  const f = {
    uid: opt.uid || globalThis.crypto?.randomUUID?.() || 'f' + Math.random().toString(36).slice(2) + Date.now().toString(36),
    mates: new WeakSet(),
    parents: Array.isArray(opt.parents) ? opt.parents.filter(id => typeof id === 'string').slice(0, 2) : [],
    genes: window.AQHabitat.genes(opt.genes),
    born: Number.isFinite(opt.born) && opt.born>0 && opt.born<=Date.now() ? opt.born : Date.now(),
    ...bondData(opt),
    coverTime: 0,
    species,
    nickname,
    quality: normalizeQuality(opt.quality, species),
    xp: opt.xp ?? 0,
    level: 1,
    sinceFed, belly: 0,
    meals: !dead && Array.isArray(opt.meals) ? opt.meals.filter(n=>Number.isFinite(n) && n>0 && n<=DIGEST_SECONDS)
      .slice(0,3).sort((a,b)=>a-b) : [],
    overfedDeath: dead && opt.overfedDeath === true,
    fullness: dead ? 0 : fullnessAt(sinceFed),
    dead,
    deadT: 0,
    floatY: 60,
    driftSpeed: 0,
    driftDir: 1,
    warnedLast: false,
    breedCooldown: clamp(Number(opt.breedCooldown) || 0, 0, BREED_COOLDOWN_MAX),
    grow: clamp(opt.grow != null ? (Number(opt.grow) || 0) : GROW_SECONDS, 0, GROW_SECONDS),
    bredHalf: opt.bredHalf === true, relief: opt.relief === true, gift: opt.gift === true,
    huntCd: def.predator ? rnd(14, 26) : 0,
    huntTarget: null,
    huntTimer: 0,
    x: startX,
    y: startY,
    vx: rnd(-8, 8),
    vy: 0,
    facing: Math.random() < 0.5 ? 1 : -1,
    phase: rnd(0, 6.28),
    tx: startX,
    ty: startY,
    retarget: 0.2,
    state: dead ? 'dead' : 'wander',
    pellet: null,
    faceHold: 0, yaw: 1, pitch: 0, stroke: Math.random(),
    turn: 0, turnFrom: 1, bank: 1, bulk: 1, shade: 0, arcY: 0, arcDepth: 0,
    coinTimer: opt.coinTimer ?? rnd(12, 24),
    petCooldown: opt.petCooldown ?? rnd(7, 14),
    puffTimer: 0,
    bubbleTimer: rnd(4, 10),
    happyTimer: 0,
    boost: 0,
    joy: null,          // 开心转圈：{ cx, cy, r, ang, dir, age, dur, trail }
    joyCd: 0,           // 距离下次可以转圈的冷却（秒）
    heartEv: null,      // 正在参与的心形巡游事件
  };
  f.level = levelFromXp(f.xp);
  if (!dead) digestMeals(f,0);
  waterDepth.start(f, s.fish.length);
  s.fish.push(f);
  recordFish(s,f);
  return f;
}

function levelFromXp(xp) {
  let lv = 1;
  for (let i = 1; i < LEVEL_XP.length; i++) if (xp >= LEVEL_XP[i]) lv = i + 1;
  return lv;
}

function newGameState(withStarters = true) {
  const s = {
    layouts: [{}, {}, {}], layoutIndex: 0,
    coins: 15, clownOffer: true, reliefUsed: false,
    food: 8,
    foodMax: 12,
    foodRegen: 0,
    koiBag:[], ocean:oceanLog(), family:[], strains:[], seen:blankSeen(),
    fish: [], reserve: [], pausedSpecies: [],
    decor: emptyDecor(),       // 当前摆放在缸里的装饰（额外 +2% 吐币加成）
    decorOwned: emptyDecor(),  // 已购买的装饰（收起来后仍保留拥有权，可免费再摆上）
    tank: 'classic',
    tanks: ['classic'],
    aerator: false,
    autoFeeder: false,          // 是否已购买自动喂食器
    feederTimer: AUTO_FEED_INTERVAL, // 距离下次自动喂食的秒数
    muted: false,
    tutorialDone: false,
    totalFed: 0,
    totalPet: 0,
    totalCoins: 0,
  };
  if (!withStarters) return s;
  addFishTo(s, 'clown', { nickname: '橙橙', coinTimer: 9, petCooldown: 6, x: 134, y: 124 });
  addFishTo(s, 'blue', { nickname: '蓝波', coinTimer: 13, petCooldown: 10, x: 239, y: 78 });
  addFishTo(s, 'yellow', { nickname: '金条', coinTimer: 17, petCooldown: 12, x: 367, y: 120 });
  addFishTo(s, 'betta', { nickname: '流霞', gift:true, genes: {strain:'绯红'}, coinTimer: 21, petCooldown: 14, x: 285, y: 152 });
  return s;
}

function sanitizeInt(v, lo, hi, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return clamp(Math.floor(n), lo, hi);
}

function loadState() {
  try {
    const { data: d, recovered } = storage.read();
    if (!d) return newGameState();
    if (recovered) storageNotice = '已从最近的有效备份恢复鱼缸';
    const s = newGameState(false);
    restoreBook(s,d);
    s.layoutIndex = sanitizeInt(d.layoutIndex, 0, 2, 0);
    s.layouts = window.AQLayout.sanitize(d.layouts);
    s.pendingVisit = d.visit;
    s.clownOffer = d.clownOffer === true;
    s.reliefUsed = d.reliefUsed === true;
    s.chestWait = Number.isFinite(d.chestWait) ? clamp(d.chestWait, 0, CHEST_INTERVAL) : CHEST_FIRST_DELAY;
    lowPower = Boolean(d.lowPower);
    s.qualityFx=sanitizeInt(d.qualityFx,0,2,2);
    s.coins = sanitizeInt(d.coins, 0, COIN_LIMIT, 15);
    s.foodMax = 12;
    s.food = sanitizeInt(d.food, 0, s.foodMax, 8);
    s.foodRegen = clamp(Number(d.foodRegen) || 0, 0, 10);
    s.muted = Boolean(d.muted);
    s.tanks = Array.isArray(d.tanks) ? d.tanks.filter((id) => TANK_IDS.includes(id)) : [];
    if (!s.tanks.includes('classic')) s.tanks.unshift('classic');
    const savedTank = TANK_IDS.includes(d.tank) ? d.tank : 'classic';
    if (!s.tanks.includes(savedTank)) s.tanks.push(savedTank);
    s.tank = savedTank;
    s.aerator = d.aerator === true;
    s.autoFeeder = Boolean(d.autoFeeder);
    const savedFeederTimer = Number(d.feederTimer);
    s.feederTimer = s.autoFeeder
      ? (Number.isFinite(savedFeederTimer) ? clamp(savedFeederTimer, 1, AUTO_FEED_INTERVAL) : AUTO_FEED_INTERVAL)
      : AUTO_FEED_INTERVAL;
    s.tutorialDone = Boolean(d.tutorialDone);
    s.totalFed = sanitizeInt(d.totalFed, 0, 999999, 0);
    s.totalPet = sanitizeInt(d.totalPet, 0, 999999, 0);
    s.totalCoins = sanitizeInt(d.totalCoins, 0, COIN_LIMIT, 0);
    // 装饰：新存档区分「已拥有」与「已摆放」；旧存档只有 decor 布尔，视为拥有且摆放
    const hasOwnedMap = d.decorOwned && typeof d.decorOwned === 'object';
    for (const def of DECOR_DEFS) {
      const placedLegacy = Boolean(d.decor && d.decor[def.id]);
      const owned = hasOwnedMap ? Boolean(d.decorOwned[def.id] || placedLegacy) : placedLegacy;
      s.decorOwned[def.id] = owned;
      s.decor[def.id] = owned && placedLegacy;
    }
    // 旧版已下架的造景（石像 / 皇冠草）：按原价退还金币
    let decorRefund = 0;
    for (const [id, price] of Object.entries(LEGACY_DECOR_PRICES)) {
      if (d.decor && d.decor[id]) decorRefund += price;
    }
    if (decorRefund > 0) s.coins = Math.min(COIN_LIMIT, s.coins + decorRefund);
    if (Array.isArray(d.fish)) {
      if(Array.isArray(d.koiBag)) s.koiBag=habitat.koiColors.filter(c=>d.koiBag.includes(c));
      s.lastKoi=habitat.koiColors.includes(d.lastKoi)?d.lastKoi:null;
      s.pausedSpecies = SHOP_SPECIES.filter(k => !SPECIES[k].noBreed && Array.isArray(d.pausedSpecies) && d.pausedSpecies.includes(k));
      for (const rawF of [...d.fish, ...(d.reserve || [])]) {
        const resting = d.reserve?.includes(rawF);
        if (!rawF || !SPECIES[rawF.species]) continue;
        if (!resting && rawF.species !== 'mermaid' && s.fish.filter((f) => f.species === rawF.species).length >= SPECIES_CAP) continue;
        const xp = sanitizeInt(rawF.xp, 0, 999, 0);
        // 旧存档没有 sinceFed：给新规则一整个 6 小时期限，不在读档瞬间饿死
        const savedSince = rawF.sinceFed != null ? clamp(Number(rawF.sinceFed) || 0, 0, FEED_SECONDS) : 0;
        const f = addFishTo(s, rawF.species, {
          uid: typeof rawF.uid === 'string' && rawF.uid && ![...s.fish,...s.reserve].some(f => f.uid === rawF.uid) ? rawF.uid : undefined,
          parents: rawF.parents, genes: rawF.genes, born: rawF.born, ...bondData(rawF),
          nickname: typeof rawF.nickname === 'string' && rawF.nickname ? rawF.nickname.slice(0, NICK_MAX) : undefined,
          xp,
          sinceFed: savedSince, meals: rawF.meals, overfedDeath: rawF.overfedDeath,
          dead: Boolean(rawF.dead),
          quality: rawF.quality,
          grow: migrateGrow(rawF.grow, d.v),
          breedCooldown: clamp(Number(rawF.breedCooldown) || 0, 0, BREED_COOLDOWN_MAX),
          bredHalf: rawF.bredHalf === true, relief: rawF.relief === true, gift: rawF.gift === true,
          coinTimer: Number.isFinite(rawF.coinTimer) ? clamp(rawF.coinTimer, 0, 80) : rnd(10,22),
          petCooldown: clamp(Number(rawF.petCooldown) || 0, 0, 60),
        });
        if (f) f.level = levelFromXp(xp);
        if (f && resting) s.reserve.push(s.fish.pop());
      }
    }
    // 空缸是合法状态。跨会话只累计离线秒数和未满一份的余数。
    const elapsed = clamp((Date.now() - (Number(d.lastSeen) || Date.now())) / 1000, 0, 86400);
    const seconds = elapsed + s.foodRegen;
    s.food = Math.min(s.foodMax, s.food + Math.floor(seconds / FOOD_PERIOD));
    s.foodRegen = s.food < s.foodMax ? seconds % FOOD_PERIOD : 0;
    // 在鱼和寄养名单恢复后再验证亲鱼，避免写入无效的配对记录。
    s.nests = validNests(s,d.nests);
    restorePairs(s,d.pairs);
    restoreSeen(s, d.seen);
    return s;
  } catch {
    storageBlocked = true;
    storageNotice = '存档无法读取，已保护原档。可在设置中导入备份';
    return newGameState();
  }
}

function snapshot() {
  return {
      koiBag:state.koiBag, lastKoi:state.lastKoi, ocean:state.ocean, family:state.family, strains:state.strains, seen:state.seen,
      v: SAVE_VERSION, lowPower, qualityFx:state.qualityFx??2, layouts: state.layouts, layoutIndex: state.layoutIndex,
      chestWait: chest.active ? CHEST_FIRST_DELAY : chest.timer,
      pairs: savedPairs(state),
      nests: breedings.filter(b => state.fish.includes(b.a) && state.fish.includes(b.b) && !b.a.dead && !b.b.dead)
        .map(b => ({ a: b.a.uid, b: b.b.uid, age: b.age, mermaid: b.mermaid, x: b.x, y: b.y })),
      coins: state.coins, clownOffer: state.clownOffer, reliefUsed: state.reliefUsed,
      visit: savedVisit(),
      food: state.food,
      foodRegen: state.foodRegen,
      decor: state.decor,
      decorOwned: state.decorOwned,
      tank: state.tank || 'classic',
      tanks: state.tanks || ['classic'],
      aerator: Boolean(state.aerator),
      autoFeeder: Boolean(state.autoFeeder),
      feederTimer: Math.round(clamp(Number(state.feederTimer) || 0, 0, AUTO_FEED_INTERVAL) * 10) / 10,
      muted: state.muted,
      tutorialDone: state.tutorialDone,
      totalFed: state.totalFed,
      totalPet: state.totalPet,
      totalCoins: state.totalCoins,
      lastSeen: Date.now(),
      pausedSpecies: state.pausedSpecies,
      fish: state.fish.map(savedFish),
      reserve: state.reserve.map(savedFish),
  };
}

function savedFish(f) {
  return {
        uid: f.uid, genes: f.genes, parents: f.parents, born: f.born, ...bondData(f),
        species: f.species, nickname: f.nickname, quality: f.quality, xp: f.xp,
        fullness: Math.round(f.fullness * 10) / 10,
        meals: f.meals.slice(), overfedDeath: f.overfedDeath,
        sinceFed: Math.round(f.sinceFed * 10) / 10, dead: Boolean(f.dead),
        grow: Math.round(f.grow * 10) / 10,
        bredHalf: Boolean(f.bredHalf), relief: Boolean(f.relief), gift: Boolean(f.gift),
        breedCooldown: Math.round(f.breedCooldown * 10) / 10,
        coinTimer: f.coinTimer, petCooldown: Math.round(f.petCooldown * 10) / 10,
  };
}

function blankSeen() {
  return { ocean: encounters.map(() => false), strains: [], bonds: {} };
}
function captureSeen(s) {
  const bonds = {};
  for (const f of [...s.fish, ...s.reserve]) {
    if (!f || f.dead) continue;
    bonds[f.uid] = bondStage(f);
  }
  return {
    ocean: s.ocean.counts.map((c) => c > 0),
    strains: s.strains.slice(),
    bonds,
  };
}
function restoreSeen(s, raw) {
  // 旧档没有已读记录时，按当前进度视为已看过，避免一上来就铺满红点。
  if (!raw || typeof raw !== 'object') {
    s.seen = captureSeen(s);
    return;
  }
  const bonds = {};
  if (raw.bonds && typeof raw.bonds === 'object') {
    for (const [uid, stage] of Object.entries(raw.bonds)) {
      if (typeof uid === 'string' && uid.length < 80) bonds[uid] = sanitizeInt(stage, 0, 4, 0);
    }
  }
  s.seen = {
    ocean: encounters.map((_, i) => Boolean(raw.ocean && raw.ocean[i])),
    strains: habitat.strains.filter((k) => Array.isArray(raw.strains) && raw.strains.includes(k)),
    bonds,
  };
}
function bookTabUnread(tab) {
  const seen = state && state.seen;
  if (!seen) return false;
  if (tab === 0) return state.ocean.counts.some((c, i) => c > 0 && !seen.ocean[i]);
  if (tab === 1) return state.strains.some((s) => !seen.strains.includes(s));
  if (tab === 3) {
    for (const f of [...state.fish, ...state.reserve]) {
      if (!f || f.dead) continue;
      const stage = bondStage(f);
      if (stage > 0 && !(seen.bonds[f.uid] >= stage)) return true;
    }
  }
  return false;
}
function bookUnread() {
  return bookTabUnread(0) || bookTabUnread(1) || bookTabUnread(3);
}
function acknowledgeBook(tab) {
  if (!state.seen) state.seen = blankSeen();
  if (tab === 0) state.seen.ocean = state.ocean.counts.map((c) => c > 0);
  else if (tab === 1) state.seen.strains = state.strains.slice();
  else if (tab === 3) {
    for (const f of [...state.fish, ...state.reserve]) {
      if (f && !f.dead) state.seen.bonds[f.uid] = bondStage(f);
    }
  } else return;
  markDirty();
}

function protectSave(reason) {
  if (reason === '过量投喂前') emptyBackup = undefined;
  if (storageBlocked || window.AQTabs?.paused) return;
  try { storage.checkpoint(snapshot(), reason); }
  catch { addToast('事件备份失败，请手动导出存档',4); }
}

function saveNow() {
  if (!state || storageBlocked || window.AQTabs?.paused) return;
  saveTimer = 0;
  try {
    storage.write(snapshot());
    saveDirty = false;
  } catch {
    if (window.AQTabs?.paused) return;
    if (!storageNotice) addToast('保存失败，请到设置导出存档', 4);
    storageNotice = '无法保存，请先导出存档';
    saveDirty = true;
  }
}

function validNests(s, raw) {
  if (!Array.isArray(raw)) return [];
  // 两条亲鱼和一个预留位组成一窝。24 个位置最多同时有 8 窝。
  const max = Math.min(Math.floor(FISH_CAP / 3), FISH_CAP - s.fish.length);
  const byId = new Map(s.fish.map(f => [f.uid, f]));
  const seen = new Set(), result = [];
  for (const n of raw) {
    if (result.length >= max) break;
    const a = byId.get(n?.a), b = byId.get(n?.b);
    if (!a || !b || a === b || a.dead || b.dead || a.relief || b.relief ||
        a.species !== b.species || seen.has(a.species) || !isGrown(a) || !isGrown(b)) continue;
    const def = SPECIES[a.species];
    if (def.noBreed || def.secret || (!n.mermaid && s.fish.filter(f=>f.species===a.species).length >= SPECIES_CAP)) continue;
    seen.add(a.species);
    result.push(n);
  }
  return result;
}

function resumeNests() {
  resumeVisit(state.pendingVisit);
  delete state.pendingVisit;
  for (const n of state.nests || []) {
    if (!n || fishCount() + breedings.length >= FISH_CAP) continue;
    const a = state.fish.find(f => f.uid === n.a), b = state.fish.find(f => f.uid === n.b);
    if (!a || !b || a === b || SPECIES[a.species]?.noBreed || a.dead || b.dead || a.species !== b.species ||
        breedingFor(a.species) || (!n.mermaid && speciesCount(a.species) >= SPECIES_CAP)) continue;
    a.state = b.state = 'breed';
    breedings.push({ species: a.species, a, b, x: clamp(Number(n.x) || 240, 68, 412),
      y: clamp(Number(n.y) || 140, 84, 176), age: clamp(Number(n.age) || 0, 0, BREED_DURATION),
      dur: BREED_DURATION, mermaid: Boolean(n.mermaid), pulse: 0.3 });
  }
  delete state.nests;
  chest.timer = state.chestWait ?? CHEST_FIRST_DELAY;
  chestWasNight = isNightTime();
}

function markDirty() { saveDirty = true; }
function saveLater() { if (saveDirty && saveTimer > 2.5) saveNow(); }

function fishCount() { return state.fish.length; }
function aliveFishCount() { return state.fish.filter((f) => !f.dead).length; }
function deadFishList() { return state.fish.filter((f) => f.dead); }
function deadFishCount() { return state.fish.filter((f) => f.dead).length; }
function speciesCount(id) { return state.fish.filter((f) => f.species === id).length; }
function decorCount() { return DECOR_DEFS.reduce((n, d) => n + (state.decor[d.id] ? 1 : 0), 0); }
function decorOwned(id) { return Boolean(state.decor[id] || (state.decorOwned && state.decorOwned[id])); }
function decorOwnedCount() { return DECOR_DEFS.reduce((n, d) => n + (decorOwned(d.id) ? 1 : 0), 0); }
// ------------------------------------------------------------------
// 文本 / 面板绘制
// ------------------------------------------------------------------
function fontStr(size) {
  return `500 ${size}px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Segoe UI", sans-serif`;
}

function measureText(str, size = 12) {
  ctx.save();
  ctx.font = fontStr(size);
  const w = ctx.measureText(String(str)).width;
  ctx.restore();
  return w;
}

function txt(str, x, y, opt = {}) {
  const { size = 12, color = '#fff7e6', align = 'left', shadow = true, alpha = 1, baseline = 'top' } = opt;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = fontStr(size);
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  if (shadow) {
    ctx.fillStyle = 'rgba(3,12,24,0.86)';
    ctx.fillText(String(str), Math.round(x) + 1, Math.round(y) + 1);
  }
  ctx.fillStyle = color;
  ctx.fillText(String(str), Math.round(x), Math.round(y));
  ctx.restore();
}

function pxRect(x, y, w, h, color, cut = 0) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  if (cut <= 0) { ctx.fillRect(x, y, w, h); return; }
  const r = Math.min(w / 2, h / 2, Math.max(2, cut * 2));
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function panel(x,y,w,h,opt) {
  craft.panel(ctx,x,y,w,h,opt);
}

// ------------------------------------------------------------------
// 热点（点击区域）与悬停
// ------------------------------------------------------------------
function addHot(id, x, y, w, h) {
  ui.hot.push({ id, x, y, w, h });
}

function topmostHotAt(mx, my) {
  for (let i = ui.hot.length - 1; i >= 0; i--) {
    const r = ui.hot[i];
    if (mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h) return r;
  }
  return null;
}

function computeHover() {
  // 悬停的小鱼（用于信息卡）
  let hf = null;
  const overWater = !ui.modal && !ui.menu && mouse.inside && mouse.y > 32 && !topmostHotAt(mouse.x, mouse.y);
  if (overWater) {
    hf = hitFishAt(mouse.x, mouse.y);
  }
  if (hf !== ui.hoverFish) {
    ui.hoverFish = hf;
    ui.hoverFishAt = t;
  }
  ui.hoverTurtle = overWater && !hf && hitTurtleAt(mouse.x, mouse.y);
  ui.hoverChest = overWater && !hf && !ui.hoverTurtle && hitChestAt(mouse.x, mouse.y);
}

function fishDrawScale(f) {
  return (f.dead ? 1 : growthFactor(f)) * FISH_SCALE * f.genes.size *
    (SP.FISH[f.species].displayScale || 1) * CREATURE_SCALE * waterDepth.scale(f);
}

function fishInset(f) {
  const sp=SP.FISH[f.species];
  return sp.w * fishDrawScale(f) + 5;
}

function hitFishAt(x, y) {
  let closest = null, best = Infinity, body = null;
  for (let i = fishOrder.length - 1; i >= 0; i--) {
    const f = fishOrder[i];
    const sp = SP.FISH[f.species];
    const puff = !f.dead && f.species === 'puffer' && f.puffTimer > 0;
    const g = fishDrawScale(f);
    const hw = (puff ? 32 : sp.w) * 1.02 * g * (f.dead?1:Math.max(.56,f.yaw??1));
    const hh = (puff ? 32 : sp.h) * 0.92 * g;
    const bob = f.dead ? 0 : fishBob(f) * g;
    const py = f.y + bob + (f.dead ? 0 : (f.arcY || 0));
    const dx = (x - f.x) / Math.max(16, hw + 4);
    const dy = (y - py) / Math.max(15, hh * (y > py ? 1 + .65*f.belly : 1) + 4);
    const distance = (x-f.x)**2 + (y-py)**2;
    if (dx*dx + dy*dy > 1 || depthView.blocked(f,x,y)) continue;
    // 优先命中最靠前的可见鱼身，触屏扩大区域仍以最近的鱼为准。
    if (((x-f.x)/hw)**2 + ((y-py)/hh)**2 <= 1 && (!body || waterDepth.order(body,f)<0)) body=f;
    if (distance < best) { closest = f; best = distance; }
  }
  return body || closest;
}

function turtleDrawScale() {
  return (SP.FISH.turtle.displayScale || 1) * CREATURE_SCALE;
}

function hitTurtleAt(x, y) {
  if (!turtle.active) return false;
  const scale = turtleDrawScale();
  const {bob,pitch}=turtlePose();
  const u=(x-turtle.x)*turtle.dir/scale, v=(y-turtle.y-bob)/scale;
  const dx=(u*Math.cos(pitch)+v*Math.sin(pitch))/36;
  const dy=(-u*Math.sin(pitch)+v*Math.cos(pitch)+4)/22;
  return dx * dx + dy * dy <= 1;
}

function fishBob(f) {
  const def=SPECIES[f.species];
  return Math.sin(t*def.bobRate+f.phase)*def.bobAmp;
}

// 转身用连续转角和头尾错帧，平游仍是整张贴图。
// ------------------------------------------------------------------
// 粒子与提示
// ------------------------------------------------------------------
let toastLeaving = null;
function addToast(text, dur = 2.2) {
  toasts.push({ text, life: dur, dur, age: 0 });
  // 只保留当前这一条和后面排队的几条，避免提示越积越长
  if (toasts.length > 6) toasts.splice(1, toasts.length - 6);
}

function notify(text, kind = 'info') {
  if (ui.modal === 'shop') {
    ui.shopMsg = { text, life: 2.2, kind };
  } else {
    addToast(text, 2.2);
  }
}

function addFloat(x, y, text, color = '#fff7e6', size = 12) {
  floats.push({ x, y, text, color, age: 0, dur: 1.05, rise: 22, size });
  if (floats.length > 36) floats.shift();
}

const particlePool = [];
function takeParticle() {
  if (particles.length >= particleLimit()) return null;
  const p = particlePool.pop() || {};
  particles.push(p);
  return p;
}

function spawnBubble(x, y, opt = {}) {
  const p = takeParticle();
  if (!p) return;
  p.type = 'bubble';
  p.baseX = x;
  p.x = x;
  p.y = y;
  p.vy = opt.vy ?? -rnd(18, 34);
  p.wob = opt.wob ?? rnd(3.5, 8);
  p.phase = rnd(0, 6.28);
  p.size = opt.size ?? pick([6, 8, 8, 10, 10, 12]);
  p.age = 0;
  p.life = opt.life ?? rnd(3.5, 7);
}

function spawnHeart(x, y, opt = {}) {
  const p = takeParticle();
  if (!p) return;
  p.type = 'heart';
  p.baseX = x;
  p.x = x;
  p.y = y;
  p.vx = opt.vx ?? rnd(-8, 8);
  p.vy = opt.vy ?? -rnd(15, 26);
  p.wob = rnd(2, 5);
  p.phase = rnd(0, 6.28);
  p.size = opt.size ?? 9;
  p.age = 0;
  p.life = opt.life ?? rnd(0.9, 1.4);
}

function spawnSparkles(x, y, n = 4, spread = 14, opt = {}) {
  for (let i = 0; i < n; i++) {
    const p = takeParticle();
    if (!p) return;
    p.type = 'sparkle';
    p.baseX = x + rnd(-spread, spread);
    p.baseY = y + rnd(-spread * 0.7, spread * 0.7);
    p.x = 0;
    p.y = 0;
    p.vx = rnd(-5, 5);
    p.vy = rnd(-14, -3);
    p.g = rnd(4, 12);
    p.size = opt.size ?? pick([5, 7, 7, 9]);
    p.age = 0;
    p.life = rnd(0.4, 0.8);
  }
}

function spawnPuffs(x, y, n = 4, color = '#f2d89b') {
  for (let i = 0; i < n; i++) {
    const p = takeParticle();
    if (!p) return;
    p.type = 'puff';
    p.x = x + rnd(-3, 3);
    p.y = y + rnd(-1, 1);
    p.vx = rnd(-14, 14);
    p.vy = rnd(-16, -4);
    p.size = pick([1, 2]);
    p.color = color;
    p.age = 0;
    p.life = rnd(0.35, 0.7);
  }
}

function spawnMote() {
  const p = takeParticle();
  if (!p) return;
  p.type = 'mote';
  p.baseX = rnd(28, 452);
  p.baseY = rnd(50, 205);
  p.x = 0;
  p.y = 0;
  p.vy = rnd(2, 6);
  p.wob = rnd(4, 12);
  p.phase = rnd(0, 6.28);
  p.color = pick(['#a9efff', '#fff0a8', '#ffc0ef']);
  p.alpha = rnd(0.5, 0.95);
  p.size = pick([1, 2]);
  p.age = 0;
  p.life = rnd(3.2, 5.6);
}

function updateParticles(dt) {
  let w = 0;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.age += dt;
    let alive = p.age < p.life;
    switch (p.type) {
      case 'bubble':
        p.y += p.vy * dt * (1 + p.age * 0.05);
        p.x = p.baseX + Math.sin(p.age * 2.4 + p.phase) * p.wob + Math.min(1,p.age)*6*waterFlow(p.y,t);
        if (p.y < 27 + p.size * 0.5) alive = false;
        break;
      case 'heart':
        p.vy *= (1 - 0.9 * dt);
        p.y += p.vy * dt;
        p.x = p.baseX + Math.sin(p.age * 5 + p.phase) * p.wob;
        break;
      case 'sparkle':
        p.x = p.baseX + p.vx * p.age;
        p.y = p.baseY + p.vy * p.age + p.g * p.age * p.age;
        break;
      case 'puff':
        p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 42 * dt;
        break;
      case 'mote':
        p.y = p.baseY - p.vy * p.age;
        p.x = p.baseX + Math.sin(p.age * 0.9 + p.phase) * p.wob;
        break;
      default: break;
    }
    if (alive && w < particleLimit()) particles[w++] = p;
    else if (particlePool.length < 256) particlePool.push(p);
  }
  particles.length = w;
}

// ------------------------------------------------------------------
// 金币特效
// ------------------------------------------------------------------
function spawnCoin(x, y, value) {
  // 收益发生时结算，金币飞行动画可以被中断。
  value = creditCoins(value);
  if (!value) return;
  markDirty();
  fxCoins.push({
    x, y, ox: x, oy: y, sx: x, sy: y, value, t: 0, phase: rnd(0, 6.28),
    mode: 'pop', dead: false,
  });
  addFloat(x, y - 10, value > 1 ? `+${value}` : '+1', '#ffe36a');
  spawnSparkles(x, y, 2, 5);
}

function updateFxCoins(dt) {
  let w = 0;
  for (let i = 0; i < fxCoins.length; i++) {
    const c = fxCoins[i];
    c.t += dt;
    if (c.mode === 'pop') {
      c.x = c.ox + Math.sin((c.t + c.phase) * 10) * 1.4;
      c.y = c.oy - 22 * c.t + Math.sin(c.t * 9 + c.phase) * 1.0;
      if (c.t >= 0.34) {
        c.mode = 'home';
        c.t = 0;
        c.sx = c.x;
        c.sy = c.y;
      }
    } else {
      const u = clamp(c.t / wallet.flightTime, 0, 1);
      const e = u * u * (3 - 2 * u);
      c.x = c.sx + (wallet.x - c.sx) * e + Math.sin(c.phase)*Math.sin(Math.PI*u)*Math.min(18,c.sx*.45,(W-c.sx)*.45);
      c.y = c.sy + (wallet.y - c.sy) * e - Math.sin(u * Math.PI) * Math.min(12, (c.sy-wallet.y)*.15);
      if (u >= 1) {
        c.dead = true;
        ui.coinPulse = 1;
        if (t - coinSfxAt > 0.09) { AUDIO.sfx('coin'); coinSfxAt = t; }
      }
    }
    if (!c.dead) fxCoins[w++] = c;
  }
  fxCoins.length = w;
}

function updateFloats(dt) {
  let w = 0;
  for (let i = 0; i < floats.length; i++) {
    floats[i].age += dt;
    if (floats[i].age < floats[i].dur) floats[w++] = floats[i];
  }
  floats.length = w;
}

function updateToasts(dt) {
  if (toastLeaving) {
    toastLeaving.leave += dt;
    if (toastLeaving.leave >= 0.24) toastLeaving = null;
  }
  if (toasts.length) {
    const head = toasts[0];
    head.age = (head.age || 0) + dt;
    head.life -= dt;
    if (head.life <= 0) {
      toastLeaving = { text: head.text, leave: 0 };
      toasts.shift();
      if (toasts[0]) toasts[0].age = 0;
    }
  }
  if (ui.shopMsg) {
    ui.shopMsg.life -= dt;
    if (ui.shopMsg.life <= 0) ui.shopMsg = null;
  }
}

// ------------------------------------------------------------------
// 投喂 / 吃食 / 摸鱼
// ------------------------------------------------------------------
/** 生成一粒鱼食落到水面：玩家投喂和自动喂食器共用（只负责生成，不扣鱼食库存） */
function spawnPelletAt(x, y) {
  x = clamp(x, 18, W - 18);
  y = clamp(y, 38, 240);
  const sandY = WORLD.sandTop(x) + 2;
  const startY = Math.min(y, sandY);
  if (startY >= sandY - 1) {
    pellets.push({ baseX: x, x, y: sandY, startY: sandY, targetY: sandY, resting: true, age: 0, phase: rnd(0, 6.28), life: 46, dead: false });
    spawnPuffs(x, sandY, 4);
  } else {
    pellets.push({ baseX: x, x, y: startY, startY, targetY: sandY, resting: false, age: 0, phase: rnd(0, 6.28), life: 46, dead: false });
  }
  if (pellets.length > 24) pellets.shift();
}

function putFood(x, y) {
  if (ui.busy) return;
  if (state.food <= 0) {
    notify('鱼食还在慢慢恢复中…', 'error');
    AUDIO.sfx('deny');
    return;
  }
  x = clamp(x, 18, W - 18);
  y = clamp(y, 38, 240);
  const atRisk = state.fish.filter(f=>!f.dead && f.meals.length>=3);
  if (atRisk.length) {
    const danger = atRisk.length === aliveFishCount();
    addFloat(clamp(x,100,W-100),Math.max(80,y-12), danger?'停喂！再吃一粒会撑死':'有鱼过饱，先停喂', '#ffb49b', 14);
  }
  state.food -= 1;
  state.tutorialDone = true;
  markDirty();
  spawnPelletAt(x, y);
  AUDIO.sfx('feed');
  spawnSparkles(x, y - 4, 2, 5);
  // 入水小气泡
  for (let i = 0; i < 2; i++) spawnBubble(x + rnd(-4, 4), y + rnd(0, 6), { size: pick([6, 8]), vy: -rnd(22, 36) });
}

// ------------------------------------------------------------------
// 自动喂食器：仅界面开着（可见）时计时，每 30 分钟自动撒一次鱼食
// ------------------------------------------------------------------
function feederPos() {
  // 挂在玻璃口右上方的缸壁内侧
  return { x: TANK_VIEW.x + TANK_VIEW.w - 58, y: TANK_VIEW.y + 3 };
}

function autoFeedNow() {
  state.feederTimer = AUTO_FEED_INTERVAL;
  const fp = feederPos();
  const dropX = fp.x + 10;
  const dropY = fp.y + 18;
  // 为不同的鱼分别投食，预留目标，避免附近的饱鱼吃掉一整批。
  const queue = state.fish.filter(f => !f.dead).sort((a,b)=>b.sinceFed-a.sinceFed ||
    Number(lastAutoFeed.has(a.uid))-Number(lastAutoFeed.has(b.uid)));
  lastAutoFeed = new Set(queue.slice(0,AUTO_FEED_PELLETS).map(f=>f.uid));
  // 同一批鱼食共享领过经验的鱼，吃到额外的颗粒仍然补饱。
  const rewarded = new WeakSet();
  for (let i = 0; i < AUTO_FEED_PELLETS; i++) {
    const target = queue[i];
    spawnPelletAt(target ? target.x + rnd(-8,8) : 50 + i*68, dropY + rnd(0,8));
    pellets.at(-1).automatic = true;
    pellets.at(-1).rewarded = rewarded;
    if (target) pellets.at(-1).forFish = target;
  }
  spawnSparkles(dropX, dropY, 6, 12, { size: pick([5, 7]) });
  for (let i = 0; i < 3; i++) spawnBubble(dropX + rnd(-8, 8), dropY + rnd(0, 6), { size: pick([6, 8]), vy: -rnd(16, 26) });
  addToast(`自动喂食器启动：撒下 ${AUTO_FEED_PELLETS} 粒鱼食～`, 2.6);
  AUDIO.sfx('feed');
  markDirty();
}

function updateFeeder(dt) {
  if (!state.autoFeeder) return;
  // 界面隐藏 / 标签页切走时暂停计时；只有界面开着的时候才走表
  if (typeof document !== 'undefined' && document.hidden) return;
  state.feederTimer -= dt;
  if (state.feederTimer <= 0) autoFeedNow();
}

function updatePellets(dt) {
  let w = 0;
  for (let i = 0; i < pellets.length; i++) {
    const p = pellets[i];
    p.age += dt;
    p.x = p.baseX;
    if (!p.resting) {
      p.y += 25 * dt;
      if (p.y >= p.targetY) {
        p.y = p.targetY;
        p.resting = true;
        p.age = 0;
        spawnPuffs(p.x, p.y, 4);
        spawnBubble(p.x + rnd(-3, 3), p.y - 4, { size: 6, vy: -rnd(14, 22) });
      }
    } else {
      p.life -= dt;
      if (p.life <= 0) p.dead = true;
    }
    if (!p.dead) pellets[w++] = p;
  }
  pellets.length = w;
}

function assignFeeders(dt=0) {
  if (pellets.length === 0) return;
  // 在移动前按这一帧消化后的状态判断，已追到嘴边的手投鱼食也能让给同伴。
  const canShare = state.fish.some(f=>!f.dead && (f.meals.length<3 || f.meals[0]<=dt));
  if (canShare) {
    for (const f of state.fish) {
      if (f.state!=='seek' || f.pellet?.automatic || f.meals.length<3 || f.meals[0]<=dt) continue;
      f.pellet=null;
      f.state='wander';
      f.retarget=0;
    }
  }
  for (const p of pellets) {
    if (p.dead) continue;
    if (state.fish.some(f => !f.dead && f.state === 'seek' && f.pellet === p)) continue;
    const reserved = p.forFish && !p.forFish.dead && state.fish.includes(p.forFish) && p.age < 15 && p.life > 28;
    let best, score = Infinity;
    for (const f of state.fish) {
      if (f.dead || f.state !== 'wander' || f.coverTime > 0 || (reserved && p.forFish !== f)) continue;
      if (p.automatic && f.meals.length) continue;
      if (!p.automatic && canShare && f.meals.length >= 3 && f.meals[0]>dt) continue;
      const d = Math.hypot(f.x-p.x, f.y-p.y);
      if (!reserved && d > 300 && f.fullness >= 25) continue;
      const cost = d + f.fullness * 4 + (f.fullness >= 25 ? 350 : 0);
      if (cost < score) { best = f; score = cost; }
    }
    if (best) {
      best.state = 'seek';
      best.pellet = p;
    }
  }
}

function eatPellet(f, p) {
  p.dead = true;
  f.pellet = null;
  f.state = 'wander';
  f.retarget = 0;
  const before = f.fullness;
  // 以吃下去之前的饱腹为准：安全区间（未过饱）里的这一口仍加亲密度。
  const safeHandFeed = f.fullness <= 100 || f.meals.length <= 1;
  if (!p.automatic && f.meals.length === 3) protectSave('过量投喂前');
  if (!p.automatic) f.meals.push(DIGEST_SECONDS);
  f.sinceFed = 0;
  digestMeals(f,0);
  if (f.fullness >= FATAL_FULLNESS) {
    state.totalFed++;
    killFish(f,true);
    saveNow();
    return;
  }
  f.warnedLast = false;
  const gain = !p.automatic || !p.rewarded?.has(f);
  if (gain) {
    f.xp += 1;
    if (p.automatic) p.rewarded?.add(f);
  }
  f.happyTimer = 0.8;
  f.boost = f.belly ? 0 : 0.4;
  state.totalFed += 1;
  state.tutorialDone = true;
  markDirty();
  if (gain) addFloat(f.x, f.y - 26, '+1', '#ffe9a0');
  spawnHeart(f.x + rnd(-5, 5), f.y - 12, { size: 9 });
  if (f.fullness - before > 28) spawnSparkles(f.x, f.y - 6, 3, 9);
  AUDIO.sfx('eat');

  const newLv = levelFromXp(f.xp);
  if (newLv > f.level) {
    f.level = newLv;
    addFloat(f.x, f.y - 44, '升级!', '#ffd23f');
    addToast(`${f.nickname} 升到 Lv.${newLv} 啦！${newLv === 3 || newLv === 5 ? '吐的金币 +1' : ''}`, 2.6);
    spawnSparkles(f.x, f.y - 6, 8, 20, { size: 9 });
    for (let i = 0; i < 3; i++) spawnHeart(f.x + rnd(-10, 10), f.y - 16 - i * 4, {});
    spawnBubble(f.x, f.y - 14, { size: 8 });
    AUDIO.sfx('levelup');
  }
  if (f.fullness > 100) {
    const danger = f.meals.length === 3;
    addToast(f.nickname + (danger ? ' 已达 140%，再吃一粒会撑死！' : ' 已达 120%，请暂停投喂'), 3.5);
    AUDIO.sfx('deny');
  }
  if (!p.automatic && safeHandFeed) interact(f, true);
  // 吃到鱼食很开心：绕着鼠标转一圈
  startJoy(f);
}

/** 死鱼浮到水面等待捞起，保留旧存档的死因。 */
function killFish(f, overfed = false) {
  if (f.dead) return;
  f.dead = true;
  f.overfedDeath = overfed;
  f.meals.length = 0;
  f.belly = 0;
  f.deadT = 0;
  f.sinceFed = FEED_SECONDS;
  f.fullness = 0;
  f.state = 'dead';
  f.pellet = null;
  f.huntTarget = null;
  f.huntTimer = 0;
  f.puffTimer = 0;
  f.boost = 0;
  f.happyTimer = 0;
  f.joy = null;
  f.heartEv = null;
  f.vx = 0;
  f.vy = 0;
  // 浮在偏上方一点，保证头顶「捞」字标签落在提示条下方、玻璃口内
  f.floatY = 68 + SP.FISH[f.species].h + rnd(0, 6);
  f.driftSpeed = rnd(2.2, 4.6);
  f.driftDir = Math.random() < 0.5 ? 1 : -1;
  for (let i = 0; i < 3; i++) spawnBubble(f.x + rnd(-6, 6), f.y - 6, { size: 6, vy: -rnd(10, 18) });
  addFloat(f.x, f.y - 26, overfed ? '撑死了…' : '饿死了…', '#ff9d8c');
  addToast(`${f.nickname}（${SPECIES[f.species].name}）${overfed ? "饱食度达到 160%，撑死了" : "饿死了"}，点击捞起`, 3.4);
  AUDIO.sfx('dead');
  markDirty();
}

/** 死鱼：肚皮朝上慢慢浮到水面附近，随水轻漂 */
function updateDeadFish(f, dt) {
  f.deadT += dt;
  const halfW = fishInset(f) + 2;
  const minX = TANK_VIEW.x + halfW, maxX = TANK_VIEW.x + TANK_VIEW.w - halfW;
  const deads = state.fish.filter((o) => o.dead);
  if (deads.length >= 2) {
    // 多条死鱼时：在水面附近横向排开（按数量取等距槽位，平滑漂过去），头顶「捞」字不再叠成一堆
    const idx = deads.indexOf(f);
    const n = deads.length;
    const spread = Math.min(360, Math.max(72, (n - 1) * 40));
    const left = TANK_VIEW.x + TANK_VIEW.w / 2 - spread / 2;
    const targetX = left + (spread * idx) / (n - 1);
    const step = (targetX - f.x) * Math.min(1, dt * 1.7);
    f.x = clamp(f.x + step, minX, maxX);
    f.driftDir = targetX >= f.x ? 1 : -1;
  } else {
    f.x += f.driftDir * f.driftSpeed * dt;
    if (f.x <= minX) { f.x = minX; f.driftDir = 1; }
    if (f.x >= maxX) { f.x = maxX; f.driftDir = -1; }
  }
  f.y += (f.floatY - f.y) * Math.min(1, dt * 0.9);
  f.vx = 0;
  f.vy = 0;
  f.boost = 0;
  f.puffTimer = 0;
  f.bubbleTimer -= dt;
  if (f.bubbleTimer <= 0) {
    f.bubbleTimer = rnd(4.5, 8);
    spawnBubble(f.x + rnd(-5, 5), f.y - 2, { size: 6, vy: -rnd(8, 14), wob: rnd(2, 4) });
  }
}

/** 点击死鱼：把它捞走；缸里的死鱼不清掉就不能买新鱼 */
function scoopDeadFish(f) {
  if (!f || !f.dead) return;
  const idx = state.fish.indexOf(f);
  if (idx < 0) return;
  state.fish.splice(idx, 1);
  for (let i = 0; i < 9; i++) spawnBubble(f.x + rnd(-12, 12), f.y + rnd(-6, 8), { size: pick([6, 8, 8, 10]), vy: -rnd(24, 44), wob: rnd(3, 7) });
  spawnSparkles(f.x, f.y - 4, 6, 14, { size: 7 });
  addFloat(f.x, f.y - 20, '捞走', '#bfeaf5');
  addToast(`把 ${f.nickname} 捞走了…腾出位置，可以养新的小鱼啦`, 2.6);
  AUDIO.sfx('scoop');
  if (ui.hoverFish === f) { ui.hoverFish = null; ui.hoverFishAt = t; }
  if (ui.hoverLock === f.species) ui.hoverLock = null;
  markDirty();
  saveNow();
}

/** 水面有死鱼时一次捞走，避免逐条去点被挡住的鱼身。 */
function scoopAllDead() {
  const dead = state.fish.filter((f) => f.dead);
  if (!dead.length) return;
  const n = dead.length;
  const spot = dead[Math.floor(dead.length / 2)];
  state.fish = state.fish.filter((f) => !f.dead);
  for (const f of dead) {
    for (let i = 0; i < 4; i++) spawnBubble(f.x + rnd(-10, 10), f.y + rnd(-4, 6), { size: 8, vy: -rnd(18, 34), wob: rnd(2, 6) });
    if (ui.hoverLock === f.species) ui.hoverLock = null;
  }
  spawnSparkles(spot.x, spot.y - 4, 8, 16, { size: 7 });
  addFloat(spot.x, spot.y - 18, '捞走', '#bfeaf5');
  addToast(n > 1 ? `一次捞走了 ${n} 条小鱼，可以养新的啦` : `把 ${spot.nickname} 捞走了…腾出位置，可以养新的小鱼啦`, 2.6);
  AUDIO.sfx('scoop');
  if (ui.hoverFish && ui.hoverFish.dead) { ui.hoverFish = null; ui.hoverFishAt = t; }
  markDirty();
  saveNow();
}

function onFishGrown(f) {
  const def = SPECIES[f.species];
  addFloat(f.x, f.y - 28, '长大了!', '#9ff0b9');
  spawnSparkles(f.x, f.y - 6, 8, 18, { size: pick([7, 9]) });
  for (let i = 0; i < 2; i++) spawnHeart(f.x + rnd(-8, 8), f.y - 14 - i * 4, { size: 9 });
  addToast(`${f.nickname}（${def.name}）长大了！现在可以${def.secret ? '出售' : '出售或配对繁殖'}啦`, 2.6);
  AUDIO.sfx('levelup');
  markDirty();
}


// ------------------------------------------------------------------
// 互动一：开心时绕着鼠标快速游一圈
//   触发：被摸头 / 吃到鱼食；圆心跟随鼠标（鼠标离开缸内时停在最后位置）
// ------------------------------------------------------------------
function inTankView(x, y) {
  return x >= TANK_VIEW.x && x < TANK_VIEW.x + TANK_VIEW.w && y >= TANK_VIEW.y && y < TANK_VIEW.y + TANK_VIEW.h;
}
function joyCenter() {
  if (mouse.inside && inTankView(mouse.x, mouse.y)) return { x: mouse.x, y: mouse.y };
  if (lastMouseInTank.ok) return { x: lastMouseInTank.x, y: lastMouseInTank.y };
  return null;
}
function joyRadius(f) {
  const sp = SP.FISH[f.species];
  return clamp((sp ? sp.w : 14) * FISH_SCALE * 1.25 + 13, 26, 46);
}
function joyCount() {
  let n = 0;
  for (const f of state.fish) if (!f.dead && f.state === 'joy') n++;
  return n;
}
/** 让一条鱼开心地绕鼠标转一圈；返回是否真的开始 */
function startJoy(f, opt = {}) {
  if (f?.coverTime > 0 || f?.belly > 0) return false;
  if (!f || f.dead || !state.fish.includes(f)) return false;
  if (f.state !== 'wander' && f.state !== 'seek') return false;
  if (!opt.force && (f.joyCd > 0 || joyCount() >= JOY_MAX_FISH)) return false;
  const c = opt.center || joyCenter();
  if (!c) return false;
  const r = joyRadius(f);
  const lapSpeed = Math.max(SPECIES[f.species].speed * 3, 72);
  const dur = clamp((Math.PI * 2 * (r * 0.86)) / lapSpeed, 1.9, 3.4);
  // 从鱼当前所在的角度切入，并记录起始远近：起步时由当前远近平滑收拢到绕圈半径
  const ang0 = Math.atan2((f.y - c.y) / 0.78, f.x - c.x);
  const r0 = Math.hypot(f.x - c.x, (f.y - c.y) / 0.78);
  f.joy = {
    cx: c.x, cy: c.y, r, r0, ang: ang0, ang0,
    dir: Math.random() < 0.5 ? 1 : -1, age: 0, dur, trail: 0.04, phase: rnd(0, 6.28),
  };
  f.state = 'joy';
  f.pellet = null;
  f.retarget = 0;
  f.happyTimer = Math.max(f.happyTimer, 1.2);
  huntStats.joyStarted += 1;
  addFloat(f.x, f.y - 30, '开心~', '#ffe3ef');
  for (let i = 0; i < 3; i++) spawnHeart(f.x + rnd(-9, 9), f.y - 12 - i * 3, { size: i === 0 ? 12 : 9 });
  return true;
}
function endJoy(f) {
  if (!f) return;
  const j = f.joy;
  f.joy = null;
  if (f.state === 'joy') {
    f.state = 'wander';
    // 保留当前速度，顺着切线方向滑出去再选新的闲游目标，避免转完圈突然折返
    const sp = Math.hypot(f.vx, f.vy) || 1;
    f.tx = clamp(f.x + (f.vx / sp) * 44, TANK_VIEW.x + 24, TANK_VIEW.x + TANK_VIEW.w - 24);
    f.ty = clamp(f.y + (f.vy / sp) * 30, TANK_VIEW.y + 24, 194);
    f.retarget = rnd(0.6, 1.0);
    f.boost = Math.max(f.boost || 0, 0.5);
  }
  f.joyCd = rnd(JOY_CD_MIN, JOY_CD_MAX);
}

// ------------------------------------------------------------------
// 互动二：孵化完成后，双亲一起绕着宝宝游一个心形
// ------------------------------------------------------------------
// 预计算平滑心形轨迹：解析心形采样 48 点 → Chaikin 圆角切角 2 轮（192 点），顶部凹尖被磨圆
const HEART_UNIT = (() => {
  const N = 48;
  let pts = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const hx = 16 * Math.pow(Math.sin(a), 3);
    const hy = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
    pts.push([hx, -(hy + 3.45)]);
  }
  for (let it = 0; it < 2; it++) {
    const next = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      next.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25]);
      next.push([p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
    }
    pts = next;
  }
  return pts;
})();
/** 心形参数曲线（Catmull-Rom 平滑插值）：s 为整圈进度（0~1，可为负 / 超过 1），画布 y 轴向下 */
function heartPoint(ev, s, out) {
  const n = HEART_UNIT.length;
  const ff = (((s % 1) + 1) % 1) * n;
  const i = Math.floor(ff), tt = ff - i, t2 = tt * tt, t3 = t2 * tt;
  const p0 = HEART_UNIT[(i - 1 + n) % n], p1 = HEART_UNIT[i % n];
  const p2 = HEART_UNIT[(i + 1) % n], p3 = HEART_UNIT[(i + 2) % n];
  const ux = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * tt + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const uy = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * tt + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  out.x = ev.cx + ux * ev.k;
  out.y = ev.cy + uy * ev.k;
  return out;
}
function startHeartSwim(a, b, cx, cy) {
  if (!a || !b || a.dead || b.dead) return null;
  const wa = SP.FISH[a.species], wb = SP.FISH[b.species];
  const big = Math.max(wa ? wa.w : 14, wb ? wb.w : 14) * FISH_SCALE;
  const k = clamp(2.0 + big * 0.03, 2.0, 2.6); // 心形半宽 ≈ 16k
  const halfW = 16 * k + big + 6;
  const halfH = 13.6 * k;
  const ev = {
    a, b, k,
    cx: clamp(cx, TANK_VIEW.x + halfW, TANK_VIEW.x + TANK_VIEW.w - halfW),
    cy: clamp(cy, TANK_VIEW.y + 16 + halfH, 198 - halfH),
    age: 0, dur: HEART_SWIM_SECONDS, trail: 0, done: false,
    dir: Math.random() < 0.5 ? 1 : -1,
    enter: 0.85, // 入场并轨时长（秒）：从配对位置缓缓并入心形
    p0a: { x: a.x, y: a.y }, p0b: { x: b.x, y: b.y },
  };
  heartSwims.push(ev);
  for (const f of [a, b]) {
    f.state = 'heart';
    f.heartEv = ev;
    f.pellet = null;
    f.joy = null;
    f.huntTarget = null;
    f.huntTimer = 0;
    f.retarget = 0;
    f.happyTimer = Math.max(f.happyTimer, 2);
  }
  huntStats.heartSwims += 1;
  return ev;
}
function endHeartSwim(ev) {
  if (!ev || ev.done) return;
  ev.done = true;
  const completed = ev.age >= ev.dur - 1e-6;
  for (const f of [ev.a, ev.b]) {
    if (!f) continue;
    f.heartEv = null;
    if (f.state === 'heart') {
      f.state = 'wander';
      // 顺着当前游动方向自然滑开，不原地急停
      const sp = Math.hypot(f.vx, f.vy) || 1;
      f.tx = clamp(f.x + (f.vx / sp) * 38, TANK_VIEW.x + 24, TANK_VIEW.x + TANK_VIEW.w - 24);
      f.ty = clamp(f.y + (f.vy / sp) * 26, TANK_VIEW.y + 24, 194);
      f.retarget = rnd(0.6, 1.0);
      f.happyTimer = Math.max(f.happyTimer || 0, 0.8);
    }
  }
  if (completed) {
    // 完整游完一圈：收尾特效
    spawnSparkles(ev.cx, ev.cy, 10, 20, { size: pick([7, 9]) });
    for (let i = 0; i < 4; i++) spawnHeart(ev.cx + rnd(-12, 12), ev.cy + rnd(-10, 8), { size: pick([9, 12]) });
    addFloat(ev.cx, ev.cy - 36, '心形巡游完成 ♥', '#ffb3cf');
  }
}
/** 每帧推进心形巡游：计时、爱心拖尾、结束判定 */
function updateHearts(dt) {
  for (let i = heartSwims.length - 1; i >= 0; i--) {
    const ev = heartSwims[i];
    const a = ev.a, b = ev.b;
    const invalid = !a || !b || a.dead || b.dead || !state.fish.includes(a) || !state.fish.includes(b)
      || a.state !== 'heart' || b.state !== 'heart';
    if (invalid) { endHeartSwim(ev); heartSwims.splice(i, 1); continue; }
    ev.age += dt;
    ev.trail -= dt;
    if (ev.trail <= 0) {
      ev.trail = 0.24;
      for (const f of [a, b]) spawnHeart(f.x + rnd(-3, 3), f.y - 6, { size: pick([7, 9]), life: rnd(0.8, 1.2), vy: -rnd(6, 12) });
      if (Math.random() < 0.5) spawnSparkles(ev.cx + rnd(-16, 16), ev.cy + rnd(-12, 12), 1, 4, { size: 5 });
    }
    if (ev.age >= ev.dur) { endHeartSwim(ev); heartSwims.splice(i, 1); }
  }
}
/** 心形轨迹：虚线心形轮廓 + 顶部标签（画在鱼的后面） */
function drawHeartFx() {
  for (const ev of heartSwims) {
    const fade = Math.min(1, ev.age / 0.6) * Math.min(1, (ev.dur - ev.age) / 0.8);
    if (fade <= 0) continue;
    const pt = { x: 0, y: 0 };
    const N = 48;
    ctx.save();
    ctx.globalAlpha = 0.55 * fade;
    ctx.fillStyle = '#ffb3cf';
    for (let i = 0; i < N; i++) {
      heartPoint(ev, i / N, pt);
      ctx.fillRect(Math.round(pt.x) - 1, Math.round(pt.y) - 1, 2, 2);
    }
    ctx.restore();
    const remain = Math.max(0, Math.ceil(ev.dur - ev.age));
    const label = `心形 ${remain}s`;
    const offer = () => ({
      kind: 'mini', shared: ev, x: ev.cx, y: ev.cy - 13.6 * ev.k - 16,
      w: Math.max(36, Math.ceil(measureText(label, 11)) + 12), h: 14, priority: 7,
      text: label, fill: 'rgba(120, 48, 78, 0.4)', stroke: 'rgba(255, 210, 226, 0.42)', color: '#ffe8f2',
    });
    offerStatus(ev.a, 60, offer);
    offerStatus(ev.b, 60, offer);
  }
}

function petFish(f, x, y) {
  if (!f) return;
  // 掠食者正在追猎时：点它一下把它吓一跳，立刻放弃追猎（保下被盯上的小鱼）
  const wasHunting = f.state === 'hunt' || Boolean(f.huntTarget);
  if (wasHunting) {
    f.state = 'wander';
    f.huntTarget = null;
    f.huntTimer = 0;
    f.huntCd = rnd(12, 18);
    f.retarget = rnd(0.5, 0.9);
    f.vx *= 0.5; f.vy *= 0.5;
    spawnPuffs(f.x, f.y - 8, 6, '#d6ecff');
    addToast(`拍了拍 ${f.nickname}，它被吓了一跳，放弃追猎啦～`, 2.4);
    addFloat(f.x, f.y - 32, '吓一跳！', '#d6ecff');
    AUDIO.sfx('puff');
  }
  f.petCooldown = Math.max(0, f.petCooldown);
  const puffed = f.species === 'puffer';
  if (puffed) {
    f.puffTimer = 2.4;
    f.vx *= 0.3; f.vy *= 0.3;
  }
  f.happyTimer = 1.4;
  f.boost = wasHunting ? 0 : 0.9;
  f.retarget = 0;
  state.totalPet += 1;
  if(!wasHunting) interact(f,false);
  state.tutorialDone = true;
  for (let i = 0; i < 3; i++) {
    spawnHeart(f.x + rnd(-10, 10), f.y - 14 - i * 3, { size: i === 0 ? 12 : 9 });
  }
  spawnSparkles(f.x, f.y - 8, 3, 12);
  let gotCoin = false;
  if (f.fullness > 0 && f.petCooldown <= 0) {
    f.petCooldown = 35;
    spawnCoin(f.x, f.y - 18, 1);
    gotCoin = true;
    markDirty();
  } else if (!wasHunting) {
    addFloat(f.x, f.y - 34, pick(PET_TEXT), '#ffe3ef');
  }
  if (wasHunting) AUDIO.sfx('pet');
  else if (puffed) AUDIO.sfx('puff');
  else AUDIO.sfx('pet');
  // 开心互动：绕着鼠标快速游一圈（鼠标不在缸里就不触发；刚被吓停追猎时不立刻转圈）
  if (wasHunting) f.joyCd = Math.max(f.joyCd || 0, 3);
  else startJoy(f);
}

function petTurtle() {
  if (!turtle.active) return;
  state.tutorialDone = true;
  for (let i = 0; i < 4; i++) spawnHeart(turtle.x + rnd(-14, 14), turtle.y - 16 - i * 3, { size: i === 0 ? 12 : 9 });
  spawnSparkles(turtle.x, turtle.y - 10, 4, 18);
  AUDIO.sfx('turtle');
  if (!turtle.rewarded) {
    turtle.rewarded = true;
    spawnCoin(turtle.x, turtle.y - 20, 1);
    addToast('龟仙人慢悠悠地送你 1 枚金币～', 2.4);
  } else {
    addFloat(turtle.x, turtle.y - 32, '慢慢来～', '#c9f2d0');
  }
}

// ------------------------------------------------------------------
// 海龟访客
// ------------------------------------------------------------------
// 下压、内扫后先回收再上举。身体响应稍晚于双鳍发力。
function turtlePose(){
  const a=turtle.phase;
  return {bob:1.12*Math.cos(a+.63),pitch:.034*Math.cos(a+.85)+.012*Math.sin(t*.73)};
}

function updateTurtle(dt) {
  if (!turtle.active) {
    turtle.timer -= dt;
    if (turtle.timer <= 0) {
      turtle.active = true;
      turtle.dir = Math.random() < 0.5 ? 1 : -1;
      const margin=SP.FISH.turtle.w*turtleDrawScale()+4;
      turtle.x = turtle.dir > 0 ? -margin : W + margin;
      turtle.y = rnd(TANK_VIEW.y+SP.FISH.turtle.h*turtleDrawScale()+6, 88);
      turtle.speed = rnd(13, 17);
      turtle.phase = rnd(0, 6.28);
      turtle.rewarded = false;
    }
    return;
  }
  const a=turtle.phase;
  // 周期约四秒。下压快，回程慢，鳍尖到高位后略停再发力。
  const power=(1+Math.cos(a-.89))*.5;
  const rate=.218+.105*power**3+.014*Math.sin(t*.59);
  turtle.phase=(a+dt*rate*2*Math.PI)%(2*Math.PI);
  const drive=(1+Math.cos(a-1.62))*.5;
  turtle.x+=turtle.dir*turtle.speed*(.84+.49*drive**2)*dt;
  turtle.y+=Math.sin(t*.73)*1.45*dt;
  const margin=SP.FISH.turtle.w*turtleDrawScale()+4;
  if ((turtle.dir > 0 && turtle.x > W + margin) || (turtle.dir < 0 && turtle.x < -margin)) {
    turtle.active = false;
    turtle.timer = rnd(42, 78);
  }
}

function fishSpriteReady(f) {
  const sp = SP.FISH[f.species];
  if (!sp) return false;
  if (f.species === 'betta') return Boolean(sp.strainReady && sp.strainReady(f.genes && f.genes.strain || '绯红'));
  if (f.species === 'koi') return Boolean(sp.frames && sp.frames.length);
  if (f.species === 'puffer' && f.puffTimer > 0) return Boolean(sp.puff && sp.puff.length);
  return Boolean(sp.frames && sp.frames.length);
}

function drawTurtle() {
  if (!turtle.active) return;
  const sp = SP.FISH.turtle;
  if (!sp.frames.length) return;
  const idx = Math.floor(turtle.phase/(Math.PI*2)*sp.frames.length)%sp.frames.length;
  const dw=sp.w*2,dh=dw*sp.frames[idx].height/sp.frames[idx].width;
  const {bob,pitch}=turtlePose();
  const cxp = turtle.x, cyp = turtle.y + bob;
  const scale = turtleDrawScale();
  ctx.save();
  ctx.translate(cxp, cyp);
  ctx.scale(turtle.dir * scale, scale);
  ctx.rotate(pitch);
  ctx.drawImage(sp.frames[idx], -Math.floor(dw / 2), -Math.floor(dh / 2), dw, dh);
  ctx.restore();
}

// ------------------------------------------------------------------
// 夜晚小事件：偶尔飘来的发光宝箱（沿用海龟访客的出现方式）
// ------------------------------------------------------------------
const CHEST_SPR = SP.EXTRA.chest;
const CHEST_DRAW_W = 28, CHEST_DRAW_H = 22;
const FEEDER_SPR = SP.EXTRA.feeder;
const FEEDER_DRAW_W = 24, FEEDER_DRAW_H = 18;

function drawFeeder() {
  if (!state || !state.autoFeeder) return;
  const fp = feederPos();
  const x = Math.round(fp.x), y = Math.round(fp.y);
  ctx.drawImage(FEEDER_SPR, x, y, FEEDER_DRAW_W, FEEDER_DRAW_H);
}

function spawnChest(x, y, dir) {
  chest.active = true;
  chest.dir = dir || (Math.random() < 0.5 ? 1 : -1);
  chest.x = x != null ? x : (chest.dir > 0 ? TANK_VIEW.x - 34 : TANK_VIEW.x + TANK_VIEW.w + 34);
  chest.baseY = y != null ? y : rnd(84, 132);
  chest.y = chest.baseY;
  chest.speed = rnd(8, 12);
  chest.phase = rnd(0, 6.28);
  chest.spark = 0.3;
}

function isNightTime() {
  return light.night > 0.5 || light.label === '夜晚';
}

function updateChest(dt) {
  const night = isNightTime();
  if (!chest.active) {
    if (night) {
      // 入夜第一只很快飘来；之后每次事件结束都把计时重置为一整小时
      if (!chestWasNight) chest.timer = Math.min(chest.timer, CHEST_FIRST_DELAY);
      chest.timer -= dt;
      if (chest.timer <= 0) spawnChest();
    } else {
      chest.timer = Math.max(chest.timer, CHEST_FIRST_DELAY); // 白天不计时，也不让计时低于首只等待
    }
    chestWasNight = night;
    return;
  }
  chestWasNight = true;
  // 天亮了，宝箱慢慢漂走
  if (!night) { chest.active = false; chest.timer = CHEST_INTERVAL; return; }
  chest.x += chest.dir * chest.speed * dt;
  chest.y = chest.baseY + Math.sin(t * 1.15 + chest.phase) * 3.5;
  chest.spark -= dt;
  if (chest.spark <= 0) {
    chest.spark = rnd(0.32, 0.62);
    spawnSparkles(chest.x + rnd(-12, 12), chest.y + rnd(-8, 6), 1, 4, { size: pick([5, 7]) });
  }
  if ((chest.dir > 0 && chest.x > TANK_VIEW.x + TANK_VIEW.w + 36) || (chest.dir < 0 && chest.x < TANK_VIEW.x - 36)) {
    chest.active = false;
    chest.timer = CHEST_INTERVAL;
  }
}

function hitChestAt(x, y) {
  if (!chest.active) return false;
  const bob = Math.sin(t * 2.2 + chest.phase) * 1.2;
  const dx = (x - chest.x) / 25;
  const dy = (y - (chest.y + bob)) / 18;
  return dx * dx + dy * dy <= 1;
}

function openChest() {
  if (!chest.active) return false;
  const reward = 6 + Math.floor(Math.random() * 10); // 6 ~ 15 枚金币
  chest.active = false;
  chest.timer = CHEST_INTERVAL;
  ui.coinPulse = 1;
  spawnCoin(chest.x, chest.y - 12, reward);
  for (let i = 0; i < 6; i++) spawnBubble(chest.x + rnd(-10, 10), chest.y + rnd(-6, 6), { size: pick([6, 8, 10]), vy: -rnd(20, 36), wob: rnd(3, 6) });
  spawnSparkles(chest.x, chest.y - 2, 12, 18, { size: pick([7, 9]) });
  addToast(`夜光宝箱打开啦！里面藏着 ${reward} 枚金币～`, 2.8);
  AUDIO.sfx('legend');
  if (ui.hoverChest) ui.hoverChest = false;
  markDirty();
  saveNow();
  return true;
}

function drawChest() {
  if (!chest.active) return;
  const cx = Math.round(chest.x);
  const bob = Math.round(Math.sin(t * 2.2 + chest.phase) * 1.2);
  const cy = Math.round(chest.y + bob);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const n = Math.max(0.35, light.night || 0);
  const gr = 36 + Math.sin(t * 2 + chest.phase) * 3;
  const gl = ctx.createRadialGradient(cx, cy, 2, cx, cy, gr);
  gl.addColorStop(0, `rgba(255,224,128,${0.30 * n})`);
  gl.addColorStop(0.5, `rgba(255,176,72,${0.12 * n})`);
  gl.addColorStop(1, 'rgba(255,150,40,0)');
  ctx.fillStyle = gl;
  ctx.beginPath(); ctx.arc(cx, cy, gr, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(cx, cy);
  if (chest.dir < 0) ctx.scale(-1, 1);
  ctx.drawImage(CHEST_SPR, -14, -11, CHEST_DRAW_W, CHEST_DRAW_H);
  ctx.restore();
}

// ------------------------------------------------------------------
// 环境气泡 / 浮游光点
// ------------------------------------------------------------------
function updateAmbient(dt) {
  if (state.decor.bubbler) {
    amb.stone -= dt;
    if (amb.stone <= 0) {
      amb.stone = rnd(0.26, 0.44);
      const [x,y] = layout.point('bubbler',13,1);
      spawnBubble(x+rnd(-3,3), y, { size: pick([6,8,8,10,12]), vy: -rnd(21,32), wob:rnd(4,8), life:rnd(4,6) });
    }
  }
  if (state.decor.bigBranch || state.decor.mossTree || state.decor.driftwood) {
    // 沉木 / 树桩上的莫斯偶尔冒出小气泡
    amb.moss -= dt;
    if (amb.moss <= 0) {
      amb.moss = rnd(1.6, 3.4);
      const spots = [];
      if (state.decor.bigBranch) spots.push(layout.point('bigBranch',55,42), layout.point('bigBranch',102,26));
      if (state.decor.mossTree) spots.push(layout.point('mossTree',32,14));
      if (state.decor.driftwood) spots.push(layout.point('driftwood',51,13));
      if (spots.length) {
        const sp = pick(spots);
        spawnBubble(sp[0] + rnd(-6, 6), sp[1] + rnd(-4, 4), { size: pick([6, 8]), vy: -rnd(12, 19), wob: rnd(3, 6) });
      }
    }
  }
  if (state.decor.rockery) {
    // 假山小瀑布落水处的水泡
    amb.fall -= dt;
    if (amb.fall <= 0) {
      amb.fall = rnd(0.25, 0.5);
      spawnBubble(...layout.point('rockery',57,84), {size:7, vy:-rnd(10,18), wob:3});
    }
  }
  if (state.decor.gundam) {
    // 探机残骸偶尔迸出电子火花
    amb.gundam -= dt;
    if (amb.gundam <= 0) {
      amb.gundam = rnd(2.4, 4.6);
      spawnSparkles(...layout.point('gundam',48,49),1,2,{size:7});
    }
  }
  if (state.decor.clam) {
    amb.clam -= dt;
    if (amb.clam <= 0) {
      amb.clam = rnd(2.2, 4.4);
      const pos = layout.point('clam',22,16);
      spawnSparkles(...pos, 1, 3, {size:7});
      if (Math.random() < 0.5) spawnBubble(...pos,{size:6,vy:-rnd(12,20),wob:3});
    }
  }
  if (state.decor.carpet) {
    // 草毯冒「珍珠」小气泡
    amb.carpet -= dt;
    if (amb.carpet <= 0) {
      amb.carpet = rnd(0.9, 2.0);
      const pos = Math.random()<0.5 ? layout.point('carpet',33,6) : layout.point('carpet2',33,4);
      spawnBubble(...pos, {size:6,vy:-rnd(9,17),wob:3,life:rnd(2.4,4.2)});
    }
  }
  if (light.night > 0.3) {
    amb.mote -= dt;
    if (amb.mote <= 0) {
      amb.mote = rnd(0.16, 0.42) / light.night;
      spawnMote();
    }
  }
}

// ------------------------------------------------------------------
// 主更新
// ------------------------------------------------------------------
function currentHour() {
  if (DAY_ONLY && !isTest) return 14;
  if (hourOverride != null) return hourOverride;
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

function update(dt) {
  t += dt;
  sessionT += dt;
  light = WORLD.lightingAt(currentHour());

  // 鱼食恢复
  if (state.food < state.foodMax) {
    state.foodRegen += dt;
    if (state.foodRegen >= FOOD_PERIOD) {
      state.foodRegen -= FOOD_PERIOD;
      state.food += 1;
      markDirty();
    }
  } else {
    state.foodRegen = 0;
  }

  if (mouse.inside && inTankView(mouse.x, mouse.y)) { lastMouseInTank.x = mouse.x; lastMouseInTank.y = mouse.y; lastMouseInTank.ok = true; }
  updateTurtle(dt);
  updateChest(dt);
  tickOcean(dt);
  updateFeeder(dt);
  if(pendingDrop && performance.now()-pendingDrop.time>300) flushDrop();
  updatePellets(dt);
  shrimp.update(dt, pellets, t);
  assignFeeders(dt);
  for (const f of state.fish.slice()) {
    const hunted = state.fish.some(o => o.state === 'hunt' && o.huntTarget === f);
    waterDepth.advance(f,dt,t,ui.tappedFish===f || ui.hoverFish===f,hunted);
    updateFish(f, dt);
    updateCoverVis(f, dt);
    updatePose(f, dt);
  }
  waterDepth.settleOrder(state.fish);
  updateBreeding(dt);
  updateHearts(dt);
  updatePredation(dt);
  updateFxCoins(dt);
  updateParticles(dt);
  updateFloats(dt);
  updateToasts(dt);
  updateAmbient(dt);
  ui.coinPulse = Math.max(0, ui.coinPulse - dt * 2.2);
  if (ui.hoverLock) {
    const lf = state.fish.find((f) => f.species === ui.hoverLock);
    if (lf) { mouse.x = lf.x; mouse.y = lf.y; mouse.inside = true; }
  }
  saveTimer += dt;
  // 饥饿计时也在走：每 5 秒标一次脏，让刷新 / 重启后能接着上次的断粮进度
  if (state.fish.some((f) => !f.dead) || state.autoFeeder || isNightTime()) {
    hungerSaveAcc += dt;
    if (hungerSaveAcc >= 5) {
      hungerSaveAcc -= 5;
      markDirty();
    }
  }
  saveLater();
  if (ui.tappedFish && (!state.fish.includes(ui.tappedFish) || ui.tappedFish.dead || t - ui.tappedAt > 6)) ui.tappedFish = null;
  computeHover();
}

// ==================================================================
// 场景绘制
// ==================================================================
function drawPellets() {
  for (const p of pellets) {
    if (p.resting && p.life < 6) {
      // 快消失的鱼食闪烁提示
      if (Math.floor(p.life * 5) % 2 === 0) continue;
    }
    const dx = Math.round(p.baseX + (p.resting ? 0 : Math.sin(p.age * 4.2 + p.phase) * 2.2));
    const dy = Math.round(p.y) - 3 + (p.resting ? 0 : Math.round(Math.sin(p.age * 6 + p.phase) * 0.8));
    ctx.drawImage(ICONS.pellet, dx - 3, dy);
  }
}

function drawCrown(ctx, cx, topY) {
  ctx.save();
  ctx.translate(cx, topY);
  ctx.fillStyle = '#ffd24a';
  ctx.strokeStyle = 'rgba(120,72,8,0.65)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(-5.2, 4.6); ctx.lineTo(-5.6, -0.6); ctx.lineTo(-2.6, 1.6); ctx.lineTo(0, -2.2);
  ctx.lineTo(2.6, 1.6); ctx.lineTo(5.6, -0.6); ctx.lineTo(5.2, 4.6);
  ctx.closePath();
  const cg = ctx.createLinearGradient(0, -2, 0, 5);
  cg.addColorStop(0, '#fff3a8'); cg.addColorStop(0.55, '#ffd24a'); cg.addColorStop(1, '#e09a1e');
  ctx.fillStyle = cg;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ff6b95';
  ctx.beginPath(); ctx.arc(0, 2.2, 1.05, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8fe8ff';
  ctx.beginPath(); ctx.arc(-3.2, 2.6, 0.7, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(3.2, 2.6, 0.7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------------
// 头顶标签：先统一收集，再防重叠排版后绘制
// （饥饿合并为「×N 饿」、死鱼「捞」横向错开、心形 / 孕育 / 成长标签互不遮挡且避开鱼身与顶部通知）
// ------------------------------------------------------------------
function requestLabel(spec) { labelQueue.push(spec); }
let fishStatus = new Map();
function resetLabels() { labelQueue.length = 0; fishStatus = new Map(); }
// 同一条鱼只留最高优先级的一条头顶状态：危险 > 过饱 > 饥饿 > 孕育 > 心形 > 成长 > 行为。
// 亲密度不占头顶，悬停信息卡里可以看到完整档位。
function offerStatus(fish, rank, build) {
  if (!fish || fish.dead) return;
  const prev = fishStatus.get(fish);
  if (prev && prev.rank >= rank) return;
  fishStatus.set(fish, { rank, build });
}
function fishTopOf(f) {
  const sp = SP.FISH[f.species];
  const g = fishDrawScale(f);
  const puffed = !f.dead && f.species === 'puffer' && f.puffTimer > 0;
  const dh = (puffed ? 32 : sp.h) * 2 * g;
  const bob = f.dead ? 0 : fishBob(f) * g;
  return { x: f.x, topY: f.y + bob + (f.dead ? 0 : (f.arcY || 0)) - Math.ceil(dh / 2) };
}
function flushStatuses() {
  const hungry = [];
  const shared = new Set();
  for (const slot of fishStatus.values()) {
    const spec = slot.build();
    if (!spec) continue;
    if (spec.hunger) { hungry.push(spec.fish); continue; }
    if (spec.shared) {
      if (shared.has(spec.shared)) continue;
      shared.add(spec.shared);
    }
    requestLabel(spec);
  }
  fishStatus = new Map();
  drawHungerClusters(hungry);
}
function drawHungerClusters(list) {
  if (!list.length) return;
  const clusters = [];
  for (const f of list) {
    const near = clusters.find((c) => c.some((m) => Math.hypot(m.x - f.x, (m.y - f.y) * 1.25) < 60));
    if (near) near.push(f); else clusters.push([f]);
  }
  for (const c of clusters) {
    const tops = c.map(fishTopOf);
    const topMin = Math.min(...tops.map((o) => o.topY));
    if (c.length >= 2) {
      const text = `×${c.length} 饿`;
      const ax = tops.reduce((s, o) => s + o.x, 0) / tops.length;
      requestLabel({
        kind: 'hunger', text, x: ax, y: topMin - 14,
        w: Math.max(28, Math.ceil(measureText(text, 11)) + 18), h: 14, priority: 9,
      });
    } else {
      requestLabel({ kind: 'hunger', text: '饿', x: tops[0].x, y: topMin - 14, w: 28, h: 14, priority: 9 });
    }
  }
}
function labelOverlapArea(ax, ay, aw, ah, bx, by, bw, bh) {
  const ox = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
  if (ox <= 0) return 0;
  const oy = Math.min(ay + ah, by + bh) - Math.max(ay, by);
  return oy > 0 ? ox * oy : 0;
}
function drawMiniIcon(kind, x, y, color) {
  ctx.save();
  ctx.translate(x + 6, y + 6);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.1;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (kind === 'belly') {
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(0, 0.4, 4.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.arc(0, 1.5, 2.05, Math.PI * 0.16, Math.PI * 0.84);
    ctx.stroke();
  } else if (kind === 'heart') {
    ctx.beginPath();
    ctx.moveTo(0, 3.1);
    ctx.bezierCurveTo(-4.1, 0.2, -2.1, -3.1, 0, -1.15);
    ctx.bezierCurveTo(2.1, -3.1, 4.1, 0.2, 0, 3.1);
    ctx.fill();
  } else if (kind === 'sprout') {
    ctx.beginPath();
    ctx.moveTo(0, 3.6);
    ctx.quadraticCurveTo(0.2, 0, 0, -3.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-2.1, -0.8, 2.3, 1.45, -0.7, 0, Math.PI * 2);
    ctx.ellipse(2.2, -1.8, 2.3, 1.45, 0.7, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -3.6);
    ctx.bezierCurveTo(3.1, -0.4, 2.5, 3.2, 0, 3.5);
    ctx.bezierCurveTo(-2.5, 3.2, -3.1, -0.4, 0, -3.6);
    ctx.fill();
  }
  ctx.restore();
}
function drawSoftBar(x, y, w, h, opt) {
  const radius = Math.min(7, h / 2);
  ctx.save();
  ctx.fillStyle = opt.fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = opt.stroke || 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
  let textX = x + w / 2;
  let align = 'center';
  if (opt.icon) {
    drawMiniIcon(opt.icon, x + 1, y + (h - 12) / 2, opt.ink || '#fff');
    textX = x + 15;
    align = 'left';
  }
  txt(opt.text, textX, y + Math.max(0, (h - (opt.size || 11)) / 2) - 1, {
    align, color: opt.color || '#f7fffb', size: opt.size || 11, shadow: false,
  });
  ctx.restore();
}
function drawThinMeter(x, y, w, p, color) {
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(x, y, w, 2);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(1, Math.round(w * p)), 2);
}
function drawRequestedLabel(r, x, y, w, h) {
  switch (r.kind) {
    case 'hunger': {
      const pulse = 0.82 + 0.18 * Math.sin(t * 5 + x * 0.11);
      ctx.save();
      ctx.globalAlpha *= pulse;
      drawSoftBar(x, y, w, h, {
        fill: 'rgba(146, 52, 44, 0.42)', stroke: 'rgba(255, 198, 184, 0.5)',
        icon: 'drop', ink: '#ffd4c8', text: r.text, color: '#fff3ec',
      });
      ctx.restore();
      break;
    }
    case 'scoop': {
      scoopTargets.push({ x, y, w, h, fish: r.fish });
      drawSoftBar(x, y, w, h, {
        fill: 'rgba(255, 214, 126, 0.9)', stroke: 'rgba(120, 72, 16, 0.45)',
        text: '捞', color: '#3d2508', size: 12,
      });
      break;
    }
    case 'belly': {
      const danger = r.danger;
      drawSoftBar(x, y, w, h, {
        fill: danger ? 'rgba(141, 38, 30, 0.88)' : 'rgba(186, 112, 36, 0.46)',
        stroke: danger ? 'rgba(255, 190, 176, 0.62)' : 'rgba(255, 220, 160, 0.62)',
        icon: 'belly', ink: danger ? '#ffd2c8' : '#ffe6c4',
        text: r.text, color: danger ? '#ffe4dc' : '#fff1d8',
      });
      break;
    }
    case 'mini': {
      drawSoftBar(x, y, w, h, {
        fill: r.fill || 'rgba(18, 42, 58, 0.42)',
        stroke: r.stroke || 'rgba(190, 230, 240, 0.4)',
        text: r.text, color: r.color || '#f3fbff',
      });
      break;
    }
    case 'grow': {
      drawSoftBar(x, y, w, 13, {
        fill: 'rgba(12, 46, 64, 0.4)', stroke: 'rgba(176, 230, 255, 0.42)',
        icon: 'sprout', ink: '#d7f6ff', text: r.text, color: '#f2fbff',
      });
      drawThinMeter(x + 4, y + 14, w - 8, growthPercent(r.f), 'rgba(150, 224, 168, 0.95)');
      break;
    }
    case 'breed': {
      const b = r.b;
      const p = clamp(b.age / b.dur, 0, 1);
      drawSoftBar(x, y, w, 14, {
        fill: b.mermaid ? 'rgba(96, 70, 24, 0.42)' : 'rgba(120, 48, 78, 0.4)',
        stroke: 'rgba(255, 214, 228, 0.42)',
        icon: 'heart', ink: b.mermaid ? '#ffe7a8' : '#ffd0e4',
        text: r.text, color: b.mermaid ? '#fff0c8' : '#ffe8f2',
      });
      drawThinMeter(x + 4, y + 15, w - 8, p, b.mermaid ? 'rgba(255, 214, 120, 0.95)' : 'rgba(255, 176, 204, 0.95)');
      break;
    }
    default: break;
  }
}
function layoutAndDrawLabels() {
  if (!labelQueue.length) return;
  // 鱼身作为软障碍：标签尽量不要压在鱼身上
  const fishObstacles = [];
  for (const f of state.fish) {
    if (!f || f.dead) continue;
    const sp = SP.FISH[f.species];
    const g = fishDrawScale(f);
    fishObstacles.push({
      x: f.x - sp.w * g * 0.72,
      y: f.y + fishBob(f) * g - sp.h * g * 0.62,
      w: sp.w * g * 1.44,
      h: sp.h * g * 1.24,
    });
  }
  // 顶部通知条 / 新手提示占据的区域要让开，避免「捞」「饿」被盖住
  const toastCount = (toasts.length || toastLeaving) ? 1 : 0;
  const hintOn = !state.tutorialDone && sessionT < 22 && !toastCount && !ui.modal && !ui.menu;
  const minY = Math.max(TANK_VIEW.y + 2, 32 + toastCount * 23 + (hintOn ? 23 : 0) + 1);
  const maxBottom = TANK_VIEW.y + TANK_VIEW.h - 3;
  const order = labelQueue.map((r, i) => ({ r, i })).sort((a, b) => (b.r.priority - a.r.priority) || (a.i - b.i));
  const placed = [];
  for (const item of order) {
    const r = item.r;
    const w = Math.max(16, Math.ceil(r.w) + 2), h = Math.max(15, Math.ceil(r.h));
    const xd = clamp(Math.round(r.x - w / 2), TANK_VIEW.x + 3, TANK_VIEW.x + TANK_VIEW.w - w - 3);
    const yd = clamp(Math.round(r.y), minY, Math.max(minY, maxBottom - h));
    const dxs = [0, w + 4, -(w + 4), Math.round(w * 0.6) + 2, -(Math.round(w * 0.6) + 2), w * 2 + 8, -(w * 2 + 8)];
    const dys = [0, -(h + 2), -(h * 2 + 4), h + 2, -(h * 3 + 6), (h * 2 + 4), -(h * 4 + 8), -(h * 5 + 10)];
    let best = null, bestScore = Infinity;
    for (let di = 0; di < dys.length; di++) {
      for (let xi = 0; xi < dxs.length; xi++) {
        const x = clamp(xd + dxs[xi], TANK_VIEW.x + 3, TANK_VIEW.x + TANK_VIEW.w - w - 3);
        const y = clamp(yd + dys[di], minY, Math.max(minY, maxBottom - h));
        let score = Math.hypot(x - xd, y - yd) * 0.55 + (dys[di] > 0 ? 4 : 0);
        for (const p of placed) {
          const ov = labelOverlapArea(x - 2, y - 2, w + 4, h + 4, p.x, p.y, p.w, p.h);
          if (ov > 0) score += ov * 26;
        }
        for (const fo of fishObstacles) {
          const ov = labelOverlapArea(x, y, w, h, fo.x, fo.y, fo.w, fo.h);
          if (ov > 0) score += ov * 1.4;
        }
        if (score < bestScore) { bestScore = score; best = { x, y }; }
        if (bestScore <= 0.6) break;
      }
      if (bestScore <= 0.6) break;
    }
    if (!best) best = { x: xd, y: yd };
    placed.push({ x: best.x, y: best.y, w, h });
    drawRequestedLabel(r, best.x, best.y, w, h);
  }
  labelQueue.length = 0;
}

function drawBreedingFx() {
  for (const b of breedings) {
    const p = clamp(b.age / b.dur, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(t * 5 + b.x * 0.2);
    const colRGB = b.mermaid ? '255,214,120' : '255,150,195';
    ctx.save();
    // 柔和光晕
    const r = 36 + pulse * 6 + p * 10;
    const g = ctx.createRadialGradient(b.x, b.y, 3, b.x, b.y, r);
    g.addColorStop(0, `rgba(${colRGB},${0.32 + 0.12 * pulse})`);
    g.addColorStop(0.55, `rgba(${colRGB},0.13)`);
    g.addColorStop(1, `rgba(${colRGB},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
    ctx.fill();
    // 双层光环：内圈实线 + 外圈旋转虚线
    ctx.strokeStyle = b.mermaid ? 'rgba(255,228,152,0.95)' : 'rgba(255,186,214,0.92)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 27 + pulse * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = b.mermaid ? 'rgba(255,244,200,0.58)' : 'rgba(255,226,238,0.58)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.lineDashOffset = -t * 12;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 35 + pulse * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    // 顶部标签 + 进度条：交给统一标签排版，避免压在鱼或其它标签上
    const remain = Math.max(0, Math.ceil(b.dur - b.age));
    const label = `孕育 ${remain}s`;
    const offer = () => {
      const tw = Math.ceil(measureText(label, 11));
      const py0 = Math.max(TANK_VIEW.y + 4, Math.round(b.y - 36 - Math.sin(t * 3 + b.x * 0.1)));
      return { kind: 'breed', shared: b, x: b.x, y: py0, w: tw + 22, h: 18, priority: 8, b, text: label };
    };
    offerStatus(b.a, 70, offer);
    offerStatus(b.b, 70, offer);
  }
}

// 金色光晕和星尘只属于渲染层，鱼离缸后轨迹随对象一起释放。
let aura;
const goldTrails = new WeakMap();
function drawLegend(ctx,f,x,y,w,h,intensity) {
  const phase = t*1.65 + f.phase;
  const pulse = .5 + .5*Math.sin(phase);
  const rx = Math.max(7,w*.59), ry = Math.max(5,h*.63);
  const size = clamp((rx+ry)/29,.56,1.12);
  ctx.save();
  ctx.translate(x,y);
  ctx.globalAlpha = intensity*(1-.24*light.night) * (.8+.2*pulse);
  ctx.save();
  const r=1.68+.14*pulse;
  if (!aura) {
    aura=SP.newCanvas(128,128);
    const pen=aura.getContext('2d');
    const halo=pen.createRadialGradient(64,64,9,64,64,64);
    halo.addColorStop(0,'#fff7abcb');
    halo.addColorStop(.37,'#ffd76c87');
    halo.addColorStop(.66,'#ffb74132');
    halo.addColorStop(1,'#ffad3200');
    pen.fillStyle=halo;
    pen.fillRect(0,0,128,128);
  }
  ctx.drawImage(aura,-rx*r,-ry*r,rx*r*2,ry*r*2);
  ctx.restore();

  // 细碎金光从实际尾鳍位置脱落，转身后仍沿来路消散。
  if(!lowPower && !idleEffects){
    let trail=goldTrails.get(f);
    if(!trail){trail=[];goldTrails.set(f,trail);}
    while(trail.length && t-trail[0].born>=1.05) trail.shift();
    const last=trail[trail.length-1];
    const speed=Math.hypot(f.vx,f.vy);
    if(speed>3 && (!last || t-last.born>clamp(2.2/speed,.075,.24)/intensity)){
      const tail=-fishNose(f)*w*.4;
      trail.push({x:x+tail*Math.cos(f.pitch||0),y:y+tail*Math.sin(f.pitch||0),
        born:t,angle:t*13+f.phase});
    }
    for(const p of trail){
      const u=(t-p.born)/1.05;
      const dx=p.x-x+Math.sin(p.angle+u*3)*4*size;
      const dy=p.y-y+(Math.cos(p.angle)*5-8*u)*size;
      const d=(3.4+1.7*Math.sin(p.angle*4))*size*(1-u*u);
      ctx.drawImage(ICONS.sparkle,dx-d/2,dy-d/2,d,d);
    }
  }

  // 断开的光弧与四芒星绕鱼身缓慢旋转，留出上方的等级皇冠。
  ctx.rotate(-.17);
  for(let j=0;j<(lowPower || intensity<.8?2:4);j++){
    const a=phase*.68+j*Math.PI/2;
    const r=1+.08*Math.sin(phase*2+j);
    const sx=rx*r*Math.cos(a), sy=ry*r*Math.sin(a);
    if(!lowPower && !idleEffects && j%2===0){
      const shine=ctx.createLinearGradient(rx*r*Math.cos(a-.92),ry*r*Math.sin(a-.92),sx,sy);
      shine.addColorStop(0,'#ffca5500');shine.addColorStop(1,'#fff1a8');
      ctx.beginPath();ctx.ellipse(0,0,rx*r,ry*r,0,a-.92,a);
      ctx.strokeStyle=shine;ctx.lineWidth=.82*size;ctx.stroke();
    }
    const d=size*((j%2?3:6)+2*Math.sin(phase*2.5+j));
    ctx.drawImage(ICONS.sparkle,sx-d/2,sy-d/2,d,d);
  }
  ctx.restore();
}

// 节能模式只保留连续转角。平游和直立生物不切片。
function fishSliceCount(f) {
  if (lowPower || !f || f.dead || !(f.turn > 0 && f.turn < 1) || fishUpright(f.species)) return 0;
  return 5;
}

let shadeCanvas, shadePen, turnCanvas, turnPen;

function shadeFishSource(image, sx, sy, sw, sh, f) {
  const amount = f.shade || 0;
  if (amount < .025 || sw < 1 || sh < 1) return { image, sx, sy, sw, sh };
  if (!shadeCanvas) {
    shadeCanvas = document.createElement('canvas');
    shadePen = shadeCanvas.getContext('2d');
  }
  if (shadeCanvas.width < sw || shadeCanvas.height < sh) {
    shadeCanvas.width = Math.max(shadeCanvas.width, sw, 8);
    shadeCanvas.height = Math.max(shadeCanvas.height, sh, 8);
    shadePen = shadeCanvas.getContext('2d');
  }
  const pen = shadePen;
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.clearRect(0, 0, sw, sh);
  pen.drawImage(image, sx, sy, sw, sh, 0, 0, sw, sh);
  pen.save();
  pen.globalCompositeOperation = 'source-atop';
  pen.globalAlpha = Math.min(.2, amount);
  pen.fillStyle = (f.bank || 1) < 0 ? 'rgba(8,22,40,0.92)' : 'rgba(255,250,232,0.95)';
  pen.fillRect(0, 0, sw, sh);
  pen.restore();
  return { image: shadeCanvas, sx: 0, sy: 0, sw, sh };
}

function sliceSource(sx, sw, n, s) {
  const x0 = Math.floor(sx + s * sw / n);
  const x1 = s === n - 1 ? Math.floor(sx + sw) : Math.floor(sx + (s + 1) * sw / n);
  const left = Math.max(sx, x0 - (s > 0 ? 1 : 0));
  const right = Math.min(sx + sw, x1 + (s < n - 1 ? 1 : 0));
  return { x: left, w: Math.max(1, right - left) };
}

// 头到尾共用一条折线。相邻切片在同一关节点相接，再重叠大约 0.75 逻辑像素，避免白缝。
function drawFishChain(ctx, image, sx, sy, sw, sh, dw, dh, f) {
  const n = fishSliceCount(f);
  const g = Math.max(.18, fishDrawScale(f));
  const bulk = f.bulk || 1;
  const res = Math.max(1, Math.abs(canvasScale) * g);
  const overlap = Math.max(1, Math.round(Math.abs(canvasScale) * .75)) / res;
  const margin = Math.ceil((dh * .42 + overlap * 4) * res) + 4;
  const bw = Math.ceil((dw + overlap * 4) * res) + margin * 2;
  const bh = Math.ceil(dh * bulk * res) + margin * 2;
  if (!turnCanvas) {
    turnCanvas = document.createElement('canvas');
    turnPen = turnCanvas.getContext('2d');
  }
  if (turnCanvas.width < bw || turnCanvas.height < bh) {
    turnCanvas.width = Math.max(turnCanvas.width, bw, 8);
    turnCanvas.height = Math.max(turnCanvas.height, bh, 8);
    turnPen = turnCanvas.getContext('2d');
  }
  const pen = turnPen;
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.clearRect(0, 0, bw, bh);
  pen.imageSmoothingEnabled = true;
  const headRight = fishHead(f.species) > 0;
  const crest = Math.sin(turnEase(f.turn) * Math.PI);
  const bank = (f.bank || 1) < 0 ? -1 : 1;
  const bend = (along) => bank * crest * dh * (.06 * Math.sin(along * Math.PI) - .018 * (1 - along));
  // 位置共用躯干朝向，避免某一段先折回去把身子撕开。宽窄仍按头到尾错开。
  const sign = poseSlice(f, .42).scale < 0 ? -1 : 1;
  const joints = [];
  let cursor = 0;
  for (let i = 0; i <= n; i++) {
    const along = headRight ? 1 - i / n : i / n;
    if (i > 0) {
      const mid = headRight ? 1 - (i - .5) / n : (i - .5) / n;
      cursor += sign * dw / n * Math.abs(poseSlice(f, mid).cos);
    }
    joints.push({ x: cursor, y: bend(along) });
  }
  const ox = (joints[0].x + joints[n].x) / 2;
  const oy = joints[Math.floor(n / 2)].y;
  for (const joint of joints) { joint.x -= ox; joint.y -= oy; }
  for (let s = 0; s < n; s++) {
    const a = joints[s], b = joints[s + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dir = dx < 0 ? -1 : 1;
    const len = Math.abs(dx);
    const k = len < .15 ? 0 : dy / dx;
    const src = sliceSource(sx, sw, n, s);
    pen.setTransform(res * dir, res * bulk * k * dir, 0, res * bulk, res * a.x + bw / 2, res * bulk * a.y + bh / 2);
    pen.drawImage(image, src.x, sy, src.w, sh, -overlap, -dh / 2 - overlap * .5, Math.max(len, .01) + overlap * 2, dh + overlap);
  }
  pen.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(turnCanvas, 0, 0, bw, bh, -bw / (2 * res), -bh / (2 * res), bw / res, bh / res);
}

function presentFish(ctx, image, sx, sy, sw, sh, dw, dh, f) {
  const src = shadeFishSource(image, sx, sy, sw, sh, f);
  if (!fishSliceCount(f)) {
    ctx.save();
    ctx.scale(bodyScaleX(f), f.bulk || 1);
    ctx.drawImage(src.image, src.sx, src.sy, src.sw, src.sh, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
    return;
  }
  drawFishChain(ctx, src.image, src.sx, src.sy, src.sw, src.sh, dw, dh, f);
}

// 在鱼自身的坐标系内鼓起下腹，保留背、眼和尾鳍的原始动画。
// 复用一张小画布，整数切片避免转身、缩放时出现缝隙。
let bellyBuffer;
function drawFedFish(ctx, frame, f, w, h, puffed) {
  const side = 96;
  if (!bellyBuffer) bellyBuffer = document.createElement('canvas');
  const c = bellyBuffer;
  if (c.width !== 144) c.width = c.height = 144;
  const pen = c.getContext('2d');
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.clearRect(0,0,144,144);
  const upright = fishUpright(f.species);
  const center = upright ? (f.species==='jelly' ? .32 : .50) : f.species==='betta' ? .68 : .56;
  const radius = upright ? .21 : f.species==='betta' ? .18 : .31;
  const depth = f.belly * (puffed ? .19 : upright ? .24 : .42);
  const fw=frame.width, fh=frame.height;
  if (!upright) pen.drawImage(frame,0,0,fw,fh*.45,0,0,side,43);
  for (let i=0;i<side;i++) {
    const u=((i+.5)/side-center)/radius;
    const bulge=depth*side*Math.max(0,1-u*u)**2;
    if (upright) {
      pen.drawImage(frame,0,i*fh/side,fw,fh/side,24-bulge/2,i,side+bulge,1);
    } else {
      pen.drawImage(frame,i*fw/side,fh*.45,fw/side,fh*.55,i,43,1,side-43+bulge);
    }
  }
  if (upright) presentFish(ctx, c, 0, 0, 144, side, w * 1.5, h, f);
  else presentFish(ctx, c, 0, 0, side, 144, w, h * 1.5, f);
}

function coverBlend(f) {
  return Number.isFinite(f.coverVis) ? f.coverVis : (f.coverTime > 0 ? 1 : 0);
}

// 躲藏时鱼身和品质光一起在约 0.3 秒内淡入淡出，离开草丛不会在一帧里突然点亮。
function updateCoverVis(f, dt) {
  if (!f) return;
  const target = !f.dead && f.coverTime > 0 ? 1 : 0;
  if (!Number.isFinite(f.coverVis)) f.coverVis = target;
  const step = Math.max(0, dt) / 0.3;
  if (f.coverVis < target) f.coverVis = Math.min(target, f.coverVis + step);
  else if (f.coverVis > target) f.coverVis = Math.max(target, f.coverVis - step);
}

function qualityGain(f, intensity) {
  return intensity * (1 - coverBlend(f));
}

function fishAnchor(f) {
  const sp = SP.FISH[f.species];
  const puffed = !f.dead && f.species === 'puffer' && f.puffTimer > 0;
  const g = fishDrawScale(f);
  const sw = puffed ? 32 : sp.w;
  const sh = puffed ? 32 : sp.h;
  const dw = sw * 2 * g, dh = sh * 2 * g;
  const bob = f.dead ? 0 : fishBob(f) * g;
  return { sp, puffed, g, sw, sh, dw, dh, cxp: f.x, cyp: f.y + bob + (f.dead ? 0 : (f.arcY || 0)) };
}

function drawEpicGlow(ctx, f, x, y, dw, dh, gain, slots) {
  const radius = Math.max(dw, dh) * .9;
  const violet = ctx.createRadialGradient(x, y, 0, x, y, radius);
  violet.addColorStop(0, '#c497ffbb');
  violet.addColorStop(1, '#9052ff00');
  ctx.save();
  ctx.globalAlpha = gain;
  ctx.fillStyle = violet;
  ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  for (let i = 0; i < Math.ceil(slots * (lowPower || idleEffects ? 1 : 3)); i++) {
    const age = (t * .46 + f.phase + i / 3) % 1;
    ctx.globalAlpha = gain * Math.sin(age * Math.PI);
    ctx.fillStyle = '#edcaff';
    ctx.beginPath();
    ctx.arc(x + dw * .56 * Math.sin(f.phase + i * 4 + age), y + dh * (.45 - age * 1.25), 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFishAll() {
  fishOrder = state.fish.slice().sort(waterDepth.order);
  const count=fishOrder.filter(f=>!f.dead && f.quality && f.quality!=='common').length;
  const intensity=[0,.48,1][state.qualityFx??2]*Math.min(1,Math.sqrt(3/Math.max(1,count)));
  const emitters=fishOrder.filter(f=>!f.dead && ['lantern','jelly','mermaid'].includes(f.species));
  const hunted = new Set();
  for (const o of state.fish) {
    if (!o.dead && o.state === 'hunt' && o.huntTarget) hunted.add(o.huntTarget);
  }
  // 史诗紫晕和传说底光先铺在全部鱼身下面，并仍按各自水层接受造景遮挡。
  // 这样前排光晕不会用普通叠加把叠在一起的后排鱼糊成一块。
  if (intensity > 0) {
    for (const f of fishOrder) {
      if (f.dead || (f.quality !== 'epic' && f.quality !== 'legendary')) continue;
      const gain = qualityGain(f, intensity);
      if (f.quality === 'legendary' && gain <= .012) goldTrails.delete(f);
      if (gain <= .012) continue;
      const spot = fishAnchor(f);
      depthView.paint(f, ctx => {
        if (f.quality === 'epic') drawEpicGlow(ctx, f, spot.cxp, spot.cyp, spot.dw, spot.dh, gain, intensity);
        else drawLegend(ctx, f, spot.cxp, spot.cyp, spot.dw * Math.max(.55, f.yaw ?? 1), spot.dh, gain);
      });
    }
  }
  for (const f of fishOrder) {
    if (!fishSpriteReady(f)) continue;
    const spot = fishAnchor(f);
    const { sp, puffed, g, sw, sh, dw, dh, cxp, cyp } = spot;
    const idx = f.dead ? 0 : Math.floor((f.stroke||0)*sp.frames.length);
    const frame = !f.dead && f.species==='betta'
      ? habitat.markings(sp.turnFrame(f.stroke,f.bettaTurn?.progress??0,f.genes.strain,f.bettaCycle??f.phase,f.bettaWake),
          f.genes,f.genes.strain!=='绯红')
      : f.species==='koi' ? sp.variant(f.genes.koi)[idx]
      : habitat.paint(puffed ? sp.puff[idx] : sp.frames[idx], f.genes);

    if (f.dead) {
      // 死鱼：肚皮朝上、颜色发灰发淡，靠近水面随水轻漂
      const floatBob = Math.round(Math.sin(t * 1.7 + f.phase) * 1.6);
      ctx.save();
      ctx.translate(cxp, cyp + floatBob);
      if (f.facing < 0) ctx.scale(-1, 1);
      ctx.scale(1, -1);
      ctx.globalAlpha = 0.74;
      ctx.drawImage(frame, -Math.floor(dw / 2), -Math.floor(dh / 2), dw, dh);
      ctx.restore();
      const deadTop = cyp + floatBob - Math.ceil(dh / 2);
      requestLabel({ kind:'scoop', fish:f, x:cxp, y:deadTop-17, w:16, h:16, priority:10 });
      continue;
    }

    const topY = cyp - Math.ceil(dh / 2);
    const cover = coverBlend(f);
    depthView.paint(f, ctx => {
      ctx.save();
      ctx.globalAlpha = .38 * cover + (1 + Math.min(0, f.depth) * .09) * (1 - cover);
      if (f.genes.color === '星辉') { ctx.shadowColor = '#51ffed'; ctx.shadowBlur = 9; }
      const night=visit?.id===5?Math.max(light.night,visitFade()*.85):light.night;
      const image = depthView.frame(frame, f, night, t, qualityGain(f, intensity), emitters);
      if (f.depth > .01) {
        ctx.filter = 'saturate(' + (1+.095*f.depth) + ') contrast(' + (1+.055*f.depth) + ') brightness(' + (1+.055*f.depth) + ')';
      }
      ctx.translate(cxp, cyp);
      const uprightRoll = fishUpright(f.species) && f.turn > 0 && f.turn < 1
        ? Math.sin(turnEase(f.turn) * Math.PI) * .11 * (f.bank || 1) : 0;
      ctx.rotate((f.pitch || 0) + uprightRoll);
      if(puffed){
        const inflate=clamp(Math.min(2.4-f.puffTimer,f.puffTimer)/.32,0,1);
        ctx.scale(.84+.16*inflate,.68+.32*inflate);
      }
      ctx.scale(g, g);
      const baseDw = sw * 2, baseDh = sh * 2;
      if (f.belly > 0) drawFedFish(ctx, image, f, baseDw, baseDh, puffed);
      else presentFish(ctx, image, 0, 0, image.width, image.height, baseDw, baseDh, f);
      ctx.restore();
      drawFriend(ctx,f,cxp,cyp,dw,dh);
      if (f.level >= 5 && isGrown(f)) drawCrown(ctx,cxp, topY - 5);

    });
    if (!isGrown(f)) {
      offerStatus(f, 50, () => {
        const label = growthStage(f);
        const top = fishTopOf(f);
        return {
          kind: 'grow', f, text: label, x: top.x,
          y: top.topY - 16 - (f.level >= 5 ? 6 : 0),
          w: Math.max(40, Math.ceil(measureText(label, 11)) + 20), h: 17, priority: 5,
        };
      });
    }
    if (f.fullness > 100) {
      const danger = f.fullness >= 140;
      offerStatus(f, danger ? 100 : 90, () => {
        const top = fishTopOf(f);
        const text = (danger?'停喂 ':'')+Math.max(1, Math.ceil(f.meals[0] || 0)) + 's';
        return {
          kind: 'belly', danger, text, x: top.x, y: top.topY - 8,
          w: Math.ceil(measureText(text, 11)) + 20, h: 14, priority: danger ? 10 : 9,
        };
      });
    } else if (f.fullness < 25) {
      offerStatus(f, 80, () => ({ hunger: true, fish: f }));
    }
    if (f.coverTime > 0) {
      offerStatus(f, 40, () => softAction(f, '藏', 'rgba(12, 78, 64, 0.42)', 'rgba(170, 240, 200, 0.45)', '#d9ffe8'));
    } else if (f.state === 'hunt') {
      offerStatus(f, 40, () => softAction(f, '猎', 'rgba(92, 28, 28, 0.42)', 'rgba(255, 186, 170, 0.4)', '#ffd8cc'));
    } else if (hunted.has(f)) {
      offerStatus(f, 40, () => softAction(f, '逃', 'rgba(14, 58, 78, 0.42)', 'rgba(180, 230, 255, 0.4)', '#dff6ff'));
    }
  }
}

function softAction(f, text, fill, stroke, color) {
  const top = fishTopOf(f);
  return {
    kind: 'mini', text, x: top.x, y: top.topY - 12,
    w: Math.max(24, Math.ceil(measureText(text, 11)) + 12), h: 14, priority: 4,
    fill, stroke, color,
  };
}

function drawNightGlow() {
  const n = light.night;
  if (n < 0.12) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (state.decor.gundam) {
    // 探机残骸的绿色电子眼
    const [gx,gy] = layout.point('gundam',48,49);
    const gg = ctx.createRadialGradient(gx,gy,1,gx,gy,16);
    gg.addColorStop(0, `rgba(90,255,150,${0.55 * n})`);
    gg.addColorStop(1, 'rgba(60,255,140,0)');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.arc(gx,gy,16,0,Math.PI*2); ctx.fill();
  }
  if (state.decor.clam) {
    const [px,py] = layout.point('clam',22,16);
    const pg = ctx.createRadialGradient(px,py,1,px,py,22);
    pg.addColorStop(0, `rgba(180,235,255,${0.22 * n})`);
    pg.addColorStop(1, 'rgba(150,220,255,0)');
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.arc(px,py,22,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
}

function drawParticles() {
  ctx.save();
  for (const p of particles) {
    const r = p.age / p.life;
    switch (p.type) {
      case 'bubble': {
        const s = Math.round(p.size);
        ctx.globalAlpha = clamp((p.y - 26) / 16, 0.15, 1);
        ctx.drawImage(ICONS.bubble, Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s);
        break;
      }
      case 'heart': {
        ctx.globalAlpha = r > 0.65 ? clamp((1 - r) / 0.35, 0, 1) : 1;
        const s = p.size;
        ctx.drawImage(ICONS.heart, Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s);
        break;
      }
      case 'sparkle': {
        const k = Math.sin(Math.PI * clamp(r, 0, 1));
        const s = Math.max(3, Math.round(p.size * (0.55 + 0.55 * k)));
        ctx.globalAlpha = clamp(k * 1.2, 0, 1);
        ctx.drawImage(ICONS.sparkle, Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s);
        break;
      }
      case 'puff': {
        ctx.globalAlpha = clamp((1 - r) * 0.9, 0, 1);
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
        break;
      }
      case 'mote': {
        const k = Math.sin(Math.PI * clamp(r, 0, 1));
        ctx.globalAlpha = clamp(k * p.alpha, 0, 1);
        ctx.fillStyle = p.color;
        const x = Math.round(p.x), y = Math.round(p.y), s = p.size;
        ctx.fillRect(x, y, s, s);
        if (s > 1) {
          ctx.globalAlpha = clamp(k * p.alpha * 0.35, 0, 1);
          ctx.fillRect(x - 1, y, 4, 1);
          ctx.fillRect(x + 1, y - 2, 1, 5);
        }
        break;
      }
      default: break;
    }
  }
  ctx.restore();
}

function drawCoin(x,y,d=11) {
  ctx.drawImage(craft.coin,x,y,d,d);
}

function drawFxCoins() {
  for(const c of fxCoins){
    const flight=c.mode==='home'?Math.min(1,c.t/wallet.flightTime):0;
    const size=(14-3*flight)*(1-.22*flight);
    if(flight>0&&!lowPower && fxCoins.length<10){
      ctx.save();ctx.globalAlpha=.54*Math.sin(Math.PI*flight);
      ctx.strokeStyle='#fff2ae';ctx.lineWidth=1.1;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(c.x,c.y);
      ctx.lineTo(c.x+(c.sx-wallet.x)*.048,c.y+(c.sy-wallet.y)*.048);ctx.stroke();ctx.restore();
    }
    const turn=1-.57*Math.sin(2*Math.PI*flight)**2;
    ctx.save();
    ctx.translate(c.x,c.y);
    ctx.globalAlpha=.19*(1-flight);
    ctx.fillStyle='#ffdc74';
    ctx.beginPath();ctx.arc(0,0,9+Math.sin(t*8+c.phase)*.8,0,Math.PI*2);ctx.fill();
    ctx.globalAlpha=1;
    ctx.scale(turn,1);
    drawCoin(-size/2,-size/2,size);
    ctx.restore();
  }
}

function drawFloats() {
  for (const f of floats) {
    const r = clamp(f.age / f.dur, 0, 1);
    const a = r > 0.68 ? clamp((1 - r) / 0.32, 0, 1) : 1;
    const y = Math.round(f.y - easeOutCubic(r) * f.rise);
    txt(f.text, Math.round(f.x), y, { align: 'center', color: f.color, size: f.size, alpha: a, shadow: true });
  }
}

function drawScene() {
  ctx.imageSmoothingEnabled = true;
  ctx.clearRect(0, 0, W, H);
  // 主题缸保留原有玻璃口和底柜，默认缸让整幅水景延伸到细金边。
  ctx.save();
  const wide = state.tank === 'classic';
  if (!wide) {
    ctx.beginPath();
    ctx.rect(TANK_VIEW.x, TANK_VIEW.y, TANK_VIEW.w, TANK_VIEW.h);
    ctx.clip();
  }
  resetLabels();
  depthView.backdrop(t,light,state,!!editing,lowPower);
  if (visit) {
    drawVisitWater();
    ctx.save();
    ctx.clip(WORLD.openWater(wide),'evenodd');
    drawOcean(false);
    ctx.restore();
  }
  scoopTargets.length = 0;
  for(const f of state.fish){
    const floor=WORLD.sandTop(f.x);
    const proximity=clamp(1-(floor-f.y)/74,0,1);
    if(f.dead || !proximity)continue;
    if(f.species==='ray' && proximity>.52 && !lowPower && Math.abs(f.vx)>6){
      ctx.save();
      ctx.fillStyle='#ffecb9';
      for(let i=0;i<12;i++){
        const age=(t*.72+i*.381)%1;
        const x=f.x-f.vx*age*1.3+Math.sin(i*4)*9;
        ctx.globalAlpha=(proximity-.52)*Math.sin(Math.PI*age);
        ctx.beginPath();ctx.arc(x,WORLD.sandTop(x)-age*(4+i%5),.55+i%3*.17,0,Math.PI*2);ctx.fill();
      }
      ctx.restore();
    }
    const width=SP.FISH[f.species].w*fishDrawScale(f)*Math.max(.45,f.yaw??1);
    ctx.save();
    ctx.translate(f.x+9*(1-proximity),floor+6+Math.sin(f.phase+t)*1.3);
    ctx.scale(width,2+3*proximity);
    const shade=ctx.createRadialGradient(0,0,0,0,0,1);
    shade.addColorStop(0,'#082e43');shade.addColorStop(1,'#082e4300');
    ctx.fillStyle=shade;ctx.globalAlpha=.38*proximity;
    ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  if(!visit && !editing && !lowPower)WORLD.tankAccents(ctx,t,state.tank);
  depthView.scenery(t,light.night,!!editing);
  drawTurtle();
  drawChest();
  drawPellets();
  drawHeartFx();
  depthView.foreground();
  drawFishAll();
  drawBreedingFx();
  flushStatuses();
  shrimp.draw(ctx, WORLD.shrimpFloor, t, WORLD.drawShrimp, CREATURE_SCALE);
  drawFeeder();
  if (state.aerator) {
    const pumpX=wide?201:state.tank==='royal'?44:16;
    ctx.drawImage(SP.EXTRA.aerator,pumpX,28,21,14);
    ctx.save();ctx.globalAlpha=.77+.22*Math.sin(t*2);
    craft.box(ctx,pumpX+15,31,2.7,2.7,1.3,'#8dffcd');ctx.restore();
    ctx.save();
    for (let i=0;i<3;i++) {
      const phase=(t*.55+i/3)%1;
      ctx.globalAlpha=.8*Math.sin(phase*Math.PI);
      ctx.drawImage(ICONS.bubble,pumpX+8+1.6*Math.sin(phase*6+i),61-21*phase,5,5);
    }
    ctx.restore();
  }
  WORLD.drawLighting(ctx, light, t);
  drawNightGlow();
  drawOcean(true);
  drawKnock();
  drawParticles();
  layoutAndDrawLabels();
  drawFloats();
  ctx.restore();
  // 缸体（玻璃边、木梁、底柜）+ 水面波光
  WORLD.drawTank(ctx, t, light, tankStyle());
}

// ==================================================================
// 界面绘制
// ==================================================================
function screenAlpha() { return 1; }

function drawHudButton(id, x, y, w, h, renderer) {
  const hov = ui.hover === id;
  craft.button(ctx,x,y,w,h,false,hov);
  renderer(hov);
  addHot(id, x, y, w, h);
}

function glassButton(id,x,y,w=24) {
  craft.glass(ctx,x,y,w,24,ui.hover===id);
  addHot(id,x,y,w,24);
}

function drawResources() {
  const cy=wallet.y, coins=fmtNum(state.coins), food=state.food+'/'+state.foodMax;
  ctx.font='bold 12px "Microsoft YaHei",sans-serif';
  ctx.textBaseline='middle';
  ctx.fillStyle='#574333';
  // 余额和库存变长时让胶囊、商店和热区一起向右延伸。
  const divider=40+Math.min(56,Math.max(15,Math.ceil(ctx.measureText(coins).width)));
  const end=divider+31+Math.min(42,Math.max(29,Math.ceil(ctx.measureText(food).width)));
  craft.glass(ctx,10,cy-12,end-10,24,false);
  const d=15+ui.coinPulse*(2+3*Math.cos((1-ui.coinPulse)*12));
  drawCoin(wallet.x-d/2,cy-d/2,d);
  ctx.fillText(coins,35,cy+.5,56);
  ctx.fillStyle='#ae855b70';
  ctx.fillRect(divider,cy-6,.6,12);
  ctx.drawImage(craft.food,divider+5,cy-7,16,14);
  ctx.fillStyle='#574333';
  ctx.fillText(food,divider+24,cy+.5,42);
  glassButton('hud:shop',end+3.5,cy-12);
  // 试稿的透明原图带留白，按按钮宽度的 1.5 倍绘制。
  craft.icon(ctx,'shop',end+15.5,cy,36);
  if(visit){
    const reward=['吐币翻倍',visit.paid?'已领取':'点海豚','已记录',visit.paid?'珍珠入藏':'等待开贝','顺流游动','夜光轨迹',visit.paid?'已领取':'等待赠礼'][visit.id];
    craft.glass(ctx,230,cy-12,108,24,false);
    craft.fishSeal(ctx,243,cy,.77,'#246164');
    txt(reward+' · '+Math.ceil(visit.duration-visit.age)+'秒',291,cy,{size:11,baseline:'middle',align:'center',color:'#46331d',shadow:false});
  }
}

function drawBookAlert(x,y) {
  ctx.save();
  ctx.fillStyle='#ee3032';
  ctx.beginPath();ctx.arc(x,y,4.4,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='#fff5d7';ctx.lineWidth=.8;ctx.stroke();
  ctx.fillStyle='#fff';ctx.font='bold 8px sans-serif';
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('!',x,y+.5);
  ctx.restore();
}

function drawHudActions() {
  const y=221;
  if(ui.actionsOpen){
    const ease=easeOutCubic(clamp((t-ui.actionsSince)/.17,0,1));
    const offset=8*(1-ease);
    ctx.save();
    ctx.globalAlpha=ease;
    // 网页版不放关闭按钮，其余按钮右移贴住「⋯」，点击范围大小不变。
    const x=(isDesktop?308.5:336)+offset;
    glassButton('book:open',x,y,52);
    craft.icon(ctx,'book',x+14,y+12,16.6);
    ctx.font='bold 10.5px "Microsoft YaHei",sans-serif';
    ctx.fillStyle='#574333';ctx.textBaseline='middle';
    ctx.fillText('图鉴',x+25,y+12.5);
    if(bookUnread()) drawBookAlert(x+52,y-1.5);
    glassButton('hud:sound',x+55.5,y);
    craft.icon(ctx,'sound',x+67.5,y+12,14.7);
    if(state.muted){
      ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(x+62,y+18);ctx.lineTo(x+73,y+6);
      ctx.lineWidth=2.7;ctx.strokeStyle='#fff6df';ctx.stroke();
      ctx.lineWidth=1.5;ctx.strokeStyle='#bb3528';ctx.stroke();
    }
    glassButton('hud:settings',x+82.5,y);
    craft.icon(ctx,'settings',x+94.5,y+12,14.7);
    if (isDesktop) {
      glassButton('hud:close',x+109.5,y);
      craft.icon(ctx,'close',x+121.5,y+12,17.5);
    }
    ctx.restore();
  }
  glassButton('hud:menu',446.5,y);
  ctx.fillStyle='#574333';
  for(const cx of [454,458.5,463]){
    ctx.beginPath();ctx.arc(cx,y+12,1.2,0,Math.PI*2);ctx.fill();
  }
}

function drawHUD() {
  ctx.save();
  drawResources();
  drawHudActions();
  drawScoopAll();
  drawEmptyHelp();
  ctx.restore();
  if (!ui.touchUi && !ui.menu && HUD_TIPS[ui.hover]) {
    const hit=ui.hot.find(h=>h.id===ui.hover);
    const label=ui.hover==='hud:sound' ? (state.muted?'开启音效':'静音') : HUD_TIPS[ui.hover];
    if(hit) drawPill(label,hit.x+hit.w/2,hit.y<100 ? hit.y+27 : hit.y-25);
  }
}

// 空缸不自动补鱼或覆盖存档。可恢复的投喂快照优先，寄养可直接接回。
let emptyBackup;
function recoveryBackup() {
  if (emptyBackup === undefined) {
    // 导入别的存档后，历史备份仍可手动恢复，但不能阻止新缸领取救济。
    const known = new Set(state.family.map(f=>f.uid));
    emptyBackup = storage.history().find(s=>s.event==='过量投喂前' &&
      s.fish.some(f=>!f.dead && known.has(f.uid))) || null;
  }
  return emptyBackup;
}
function reliefEligible() {
  return !state.fish.length && !state.reserve.length && !state.reliefUsed &&
    state.coins < fishBuyPrice('clown') && !recoveryBackup();
}
function drawEmptyHelp() {
  if (state.fish.length || state.coins >= fishBuyPrice('clown')) { emptyBackup=undefined; return; }
  if (ui.menu || ui.modal || ui.actionsOpen) return;
  const buttons=[];
  if (state.reserve.length) buttons.push(['return','接回寄养鱼']);
  if (recoveryBackup()) buttons.push(['backup','恢复过量投喂前备份']);
  if (reliefEligible()) buttons.push(['relief','领养救济小丑鱼']);
  if (!buttons.length) return;
  const touch=ui.touchUi;
  const w=touch?352:buttons.length===2?340:252, x=(W-w)/2;
  const bh=touch?62:38, gap=touch?8:4, header=touch?44:37;
  const rows=touch?buttons.length:1;
  const h=header+rows*bh+(rows-1)*gap+12, y=Math.round(140-h/2);
  panel(x,y,w,h,{fill:'#082d36',border:'#dcbd82',cut:5,shadow:true});
  txt(reliefEligible()?'限领一次 · 不能出售或配对':'鱼缸空了，可以找回小鱼',240,y+12,{align:'center',color:'#ffe3a3',size:touch?19:14});
  const bw=touch?w-24:(w-24+gap)/buttons.length-gap;
  buttons.forEach(([action,label],i)=>{
    const bx=x+12+(touch?0:i*(bw+gap)), by=y+header+(touch?i*(bh+gap):0);
    craft.button(ctx,bx,by,bw,bh,true,ui.hover==='hud:'+action);
    txt(label,bx+bw/2,by+(touch?20:12),{align:'center',size:touch?21:12,color:'#382b1a',shadow:false});
    addHot('hud:'+action,bx,by,bw,bh);
  });
}
function claimRelief() {
  if (!reliefEligible()) return;
  state.reliefUsed=true;
  addFishTo(state,'clown',{relief:true, nickname:'小福'});
  saveNow();
  addToast('小福来陪你了！能吐币，不能出售或配对。');
}
function drawScoopAll() {
  const n = deadFishCount();
  if (!n || ui.modal || ui.menu) return;
  const text = n > 1 ? `一键捞走 ${n}` : '一键捞走';
  const w = Math.ceil(measureText(text, 11)) + 16;
  const h = 16;
  const x = TANK_VIEW.x + 8;
  const y = Math.max(TANK_VIEW.y + 6,wallet.y+16);
  drawSoftBar(x, y, w, h, {
    fill: 'rgba(255, 214, 126, 0.82)',
    stroke: 'rgba(120, 72, 16, 0.4)',
    text, color: '#3d2508', size: 11,
  });
  addHot('hud:scoop-all', x, y, w, h);
}

function drawPill(text, cx, y, opt = {}) {
  const size = opt.size || 12;
  const alpha = opt.alpha ?? 1;
  const w = Math.ceil(measureText(text, size)) + 22;
  const h = 20;
  const x = clamp(Math.round(cx - w / 2), 4, W - w - 4);
  ctx.save();
  ctx.globalAlpha *= alpha;
  craft.box(ctx,x+1,y+1,w,h,4,'#081f254f');
  craft.box(ctx,x,y,w,h,4,craft.brass);
  craft.box(ctx,x+.8,y+.8,w-1.6,h-1.6,3.3,craft.deep);
  txt(text, x + w / 2, y + 4, { align: 'center', color: opt.color || '#eef7f7', size, shadow: true });
  ctx.restore();
  return { x, y, w, h };
}

function drawActiveToast(y) {
  if (toastLeaving) {
    const u = clamp(toastLeaving.leave / 0.22, 0, 1);
    drawPill(toastLeaving.text, W / 2, y, { alpha: 1 - u });
  }
  const n = toasts[0];
  if (!n || toastLeaving) return;
  const enter = clamp((n.age || 0) / 0.2, 0, 1);
  const fade = n.life < 0.28 ? clamp(n.life / 0.28, 0, 1) : 1;
  drawPill(n.text, W / 2, y, { alpha: fade * (0.35 + 0.65 * enter) });
}

function drawHintAndToasts() {
  // 新玩家引导提示（第一次投喂/摸鱼后消失；本次会话超过 22 秒也会收起）
  const hudTipShowing = !ui.modal && !ui.menu && HUD_TIPS[ui.hover];
  const toastOn = toasts.length > 0 || toastLeaving;
  if (!visit && !ui.actionsOpen && aliveFishCount() && !state.tutorialDone && sessionT < 22 && !toastOn && !hudTipShowing) {
    const text = '点空白投喂 · 点小鱼摸头';
    const w = Math.ceil(measureText(text)) + 40;
    const x = Math.round((W - w) / 2);
    const y = 39;
    const a = 0.88 + 0.08 * Math.sin(t * 3);
    ctx.save();
    ctx.globalAlpha = a;
    craft.box(ctx,x,y,w,21,4,craft.brass);
    craft.box(ctx,x+.9,y+.9,w-1.8,19.2,3.2,craft.deep);
    craft.gem(ctx,x+10,y+10.5,3);
    craft.gem(ctx,x+w-10,y+10.5,3);
    txt(text,x+w/2,y+5,{align:'center',color:'#ffe7b0',shadow:false});
    ctx.restore();
  }

  if (toastOn) drawActiveToast(visit?53:39);
}

function toastPill(text, cx, y, opt = {}) { return drawPill(text, cx, y, opt); }

// ------------------------------------------------------------------
// 小鱼信息卡
// ------------------------------------------------------------------
function fmtLeft(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}
/** 把秒数说成人话：5 小时 12 分 / 3 分 20 秒 / 45 秒 */
function fmtHuman(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`;
  if (m > 0) return r > 0 ? `${m} 分 ${r} 秒` : `${m} 分钟`;
  return `${r} 秒`;
}

function pairHint(f){
  const key=f.species,def=SPECIES[key];
  if(f.relief || def.noBreed || def.secret)return '不参与繁殖';
  if(f.state==='breed')return '孕育中';
  if(state.pausedSpecies.includes(key))return '自动配对已关';
  if(f.breedCooldown>0)return '配对休息 '+fmtLeft(f.breedCooldown);
  if(f.fullness<BREED_MIN_FULLNESS)return '先补充饱食度';
  if(deadFishCount())return '先捞起死鱼';
  if(speciesCount(key)>=SPECIES_CAP || fishCount()+breedings.length>=FISH_CAP)return '鱼苗位不足';
  if(breedingFor(key))return '同种孕育中';
  const others=state.fish.filter(o=>o!==f && o.species===key && !o.dead && !o.relief && isGrown(o));
  if(!others.length)return '等待同种成鱼';
  if(others.every(o=>f.mates.has(o)))return '已配过 · 需换伴';
  if(others.every(o=>f.mates.has(o) || kinBlocked(f,o)))return '近亲不能配对';
  const ready=breedReadyFish(key);
  return ready.includes(f)&&ready.some(o=>canBreedPair(f,o))?'可配对':'等待双方就绪';
}
function productionHint(f) {
  if (f.sinceFed >= COIN_STOP_SECONDS) return '喂一粒鱼食恢复吐币';
  return '距停产 '+fmtLeft(COIN_STOP_SECONDS-f.sinceFed)+(f.sinceFed>=COIN_WARNING_SECONDS?' · 请及时喂食':'');
}
function saleLabel(f) {
  return f.relief ? '救济鱼 · 不可出售' : f.bredHalf ? '繁殖子代 · 半价' : '出售价';
}
function nextCoinHint(f){
  if (f.sinceFed >= COIN_STOP_SECONDS) return '暂停吐币';
  return '吐币 '+Math.max(1,Math.ceil(f.coinTimer))+'s';
}
function fishExtraStatus(f) {
  if (!f || f.dead) return '';
  const bits = [];
  if (f.fullness > 100) bits.push((f.fullness >= 140 ? '再喂会撑死 · 停喂 ' : '过饱 ') + Math.max(1, Math.ceil(f.meals[0] || 0)) + 's');
  const nest = breedingParent(f);
  if (nest) bits.push('孕育 ' + Math.max(0, Math.ceil(nest.dur - nest.age)) + 's');
  const heart = heartSwims.find((ev) => ev.a === f || ev.b === f);
  if (heart) bits.push('心形 ' + Math.max(0, Math.ceil(heart.dur - heart.age)) + 's');
  return bits.join(' · ');
}
function touchCardRect(f) {
  const extra = f && fishExtraStatus(f);
  const w = 324, h = (extra ? 184 : 166)+(isGrown(f)?34:0);
  return { x: Math.round((W - w) / 2), y: Math.min(64,247-h), w, h };
}
/** 触屏 / 手机版：点一下小鱼弹出的放大信息卡（字更大、无需悬停） */
function drawTouchInfoCard(f) {
  const def = SPECIES[f.species], q = qualityOf(f);
  const left = Math.max(0, FEED_SECONDS - f.sinceFed);
  const { x, y, w, h } = touchCardRect(f);
  const extra = fishExtraStatus(f);
  ctx.save();
  ctx.fillStyle = 'rgba(2,10,20,0.3)';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  panel(x, y, w, h, { fill: '#082334', border: '#04101a', cut: 4, shadow: true });
  pxRect(x + 4, y + 4, w - 8, 34, '#1e5051', 2);
  txt(f.nickname, x + 12, y + 9, { size: Math.min(22,110/Math.max(1,f.nickname.length)), color: '#ffe9a8' });
  txt([habitat.describe(f), f.genes.temper, q.name, def.name].filter(Boolean).join('·'), x+w-12,y+16,{size:13,align:'right',color:q.color});
  const grown = isGrown(f);
  txt(grown ? `Lv.${f.level}` : '成长中', x + 14, y + 46, { size: 15, color: grown ? '#ffe36a' : '#9fd8ff' });
  txt(`吐币 +${coinValue(f)}/${Math.round(coinInterval(f))}s`, x + w - 14, y + 46, { size: 15, align: 'right', color: '#ffe36a' });
  // 饱食度
  txt('饱食', x + 14, y + 70, { size: 15, color: '#bcdbe2' });
  const bx = x + 58, by = y + 75, bw = 150, bh = 8;
  pxRect(bx - 1, by - 1, bw + 2, bh + 2, '#04111c', 0);
  ctx.fillStyle = '#123246';
  ctx.fillRect(bx, by, bw, bh);
  const pct = clamp(f.fullness / 100, 0, 1);
  ctx.fillStyle = f.fullness > 100 ? '#ff805b' : pct > 0.6 ? '#7fe08a' : pct > 0.3 ? '#ffd15a' : '#ff7c6e';
  ctx.fillRect(bx, by, Math.round(bw * pct), bh);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fillRect(bx, by, Math.round(bw * pct), 1);
  txt(Math.round(f.fullness) + '%', bx + bw + 10, y + 70, { size: 15, color: '#e4f2f3' });
  // 断粮倒计时
  txt(left ? '距虚弱' : '虚弱·待喂', x + 14, y + 94, { size: 15, color: '#8fb4c0' });
  txt(fmtLeft(left), x + w - 14, y + 94, { size: 15, align: 'right', color: left < 300 ? '#ff8c7a' : left < 1800 ? '#ffd15a' : '#e4f2f3' });
  // 成长进度 / 出售价
  if (!grown) {
    txt('成长期', x + 14, y + 118, { size: 15, color: '#9fd8ff' });
    txt(`${growthStage(f)} · 还剩 ${fmtLeft(GROW_SECONDS - f.grow)}`, x + w - 14, y + 118, { size: 15, align: 'right', color: '#bfeaff' });
  } else {
    txt(saleLabel(f), x + 14, y + 118, { size: 15, color: '#8fb4c0' });
    drawCoin(x + w - 78, y + 120);
    txt(`+${sellPrice(f)}`, x + w - 64, y + 118, { size: 15, color: '#ffe36a' });
  }
  if(grown){
    txt(pairHint(f),x+14,y+138,{size:13,color:'#97e8d8'});
    txt(nextCoinHint(f),x+w-14,y+138,{size:13,align:'right',color:'#ffe1a2'});
    txt(productionHint(f),x+w/2,y+155,{size:13,align:'center',color:'#b5e4ea'});
  }
  // 底部提示
  const hint = '♥ '+bondLabel(f)+' · 陪伴第 '+daysTogether(f.born)+' 天 · 再点摸头';
  txt(hint, x + w / 2, y + h - (extra ? 40 : 26), { size: 15, align: 'center', color: def.predator ? '#ffc2b4' : '#ffd0e2' });
  if (extra) txt(extra, x + w / 2, y + h - 22, { size: 14, align: 'center', color: '#ffd3b8' });
}

function drawHoverCard() {
  if (ui.modal || ui.menu) return;
  const tf = ui.tappedFish && state.fish.includes(ui.tappedFish) && !ui.tappedFish.dead && t - ui.tappedAt < 6 ? ui.tappedFish : null;
  if (tf) { drawTouchInfoCard(tf); return; }
  if (!mouse.inside) return;
  if (ui.hoverFish && t - ui.hoverFishAt > 0.14) {
    const f = ui.hoverFish;
    if (f.dead) {
      // 死鱼：提示点它捞走；卡片放在鱼身下方，避开顶部通知条
      const w = 148, h = 44;
      const x = clamp(Math.round(f.x) + 16, 6, W - w - 6);
      const y = clamp(Math.round(f.y) + 28, 60, H - h - 6);
      panel(x, y, w, h, { fill: '#2b1418', border: '#12060a', cut: 2, shadow: true });
      txt(`${f.nickname} · ${SPECIES[f.species].name}`, x + 8, y + 5, { color: '#e8cbc6' });
      txt(f.overfedDeath ? '撑死了… 点击捞起' : '饿死了… 点击捞起', x + 8, y + 23, { color: '#ffb199' });
      return;
    }
    const def = SPECIES[f.species];
    const q = qualityOf(f);
    const left = Math.max(0, FEED_SECONDS - f.sinceFed);
    if (!isGrown(f)) {
      // 成长中的鱼苗 / 幼鱼 / 少年鱼
      const babyExtra = fishExtraStatus(f);
    const w = 183, h = babyExtra ? 115 : 99;
      const x = clamp(Math.round(f.x) + 16, 6, W - w - 6);
      const y = clamp(Math.round(f.y) - 112, 34, H - h - 6);
      panel(x, y, w, h, { fill: '#082334', border: '#04101a', cut: 2, shadow: true });
      txt(f.nickname, x + 8, y + 5, { color: '#ffe9a8' });
      txt('成长中', x + w - 8, y + 5, { align: 'right', color: '#9fd8ff' });
      txt([habitat.describe(f),q.name,def.name].filter(Boolean).join('·'),x+8,y+20,{color:q.color});
      txt('生长', x + 8, y + 38, { color: '#bcdbe2' });
      const gx = x + 37, gy = y + 41, gw = 30, gh = 6;
      pxRect(gx - 1, gy - 1, gw + 2, gh + 2, '#04111c', 0);
      ctx.fillStyle = '#123246';
      ctx.fillRect(gx, gy, gw, gh);
      ctx.fillStyle = '#7fe08a';
      ctx.fillRect(gx, gy, Math.round(gw * growthPercent(f)), gh);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillRect(gx, gy, Math.round(gw * growthPercent(f)), 1);
      txt(`${growthStage(f)} ${fmtLeft(GROW_SECONDS - f.grow)}`, x + w - 8, y + 37, { align: 'right', color: '#bfeaff' });
      txt('饱食', x + 8, y + 53, { color: '#bcdbe2' });
      const bx = x + 37, by = y + 56, bw = 48, bh = 6;
      pxRect(bx - 1, by - 1, bw + 2, bh + 2, '#04111c', 0);
      ctx.fillStyle = '#123246';
      ctx.fillRect(bx, by, bw, bh);
      const pct = clamp(f.fullness / 100, 0, 1);
      ctx.fillStyle = f.fullness > 100 ? '#ff805b' : pct > 0.6 ? '#7fe08a' : pct > 0.3 ? '#ffd15a' : '#ff7c6e';
      ctx.fillRect(bx, by, Math.round(bw * pct), bh);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillRect(bx, by, Math.round(bw * pct), 1);
      txt(Math.round(f.fullness) + '%', bx + bw + 5, y + 52, { color: '#e4f2f3' });
      txt(left ? '距虚弱' : '虚弱·待喂', x + 8, y + 68, { color: '#8fb4c0' });
      txt(fmtLeft(left), x + w - 8, y + 68, { align: 'right', color: left < 300 ? '#ff8c7a' : left < 1800 ? '#ffd15a' : '#e4f2f3' });
      txt('♥ '+bondLabel(f)+' · 陪伴第 '+daysTogether(f.born)+' 天', x + w / 2, y + 83, { align: 'center', color: '#9fd8ff' });
      if (babyExtra) txt(babyExtra, x + 8, y + h - 14, { color: '#ffd3b8' });
      return;
    }
    const extra = fishExtraStatus(f);
    const w = 202, h = extra ? 167 : 152;
    const x = clamp(Math.round(f.x)+(f.x<W/2?35:-w-35), 6, W - w - 6);
    const y = clamp(Math.round(f.y)-h/2,visit?51:34,249-h);
    panel(x, y, w, h, { fill: '#082334', border: '#04101a', cut: 2, shadow: true });
    txt(f.nickname, x + 8, y + 5, { color: '#ffe9a8' });
    txt('♥ '+bondLabel(f)+' · 陪伴第 '+daysTogether(f.born)+' 天',x+8,y+99,{size:12,color:'#ffb5cf'});
    drawThinMeter(x+142,y+104,42,f.bond/100,'#ffb5cf');
    txt(pairHint(f),x+8,y+116,{color:'#9ae4d0',size:11});
    txt(nextCoinHint(f),x+w-8,y+116,{align:'right',color:'#ffe1a2',size:11});
    txt(productionHint(f),x+8,y+132,{size:11,color:'#b5e4ea'});
    if(extra)txt(extra,x+8,y+148,{color:'#ffb5a2',size:11});
    txt('Lv.'+f.level,x+w-8,y+5,{align:'right',color:'#ffe36a'});
    txt([habitat.describe(f)||'原色',f.genes.temper,'体型 '+Math.round(f.genes.size*100)+'%'].join(' · '),x+8,y+82,{color:'#8cddc5'});
    txt(q.name, x + 8, y + 20, { color: q.color });
    const qw = Math.ceil(measureText(q.name));
    txt((q.name?'· ':'') + def.name, x + 8 + qw + 4, y + 20, { color: '#9fc6d2' });
    drawCoin(x + w - 66, y + 21);
    txt(`+${coinValue(f)}/${Math.round(coinInterval(f))}s`, x + w - 8, y + 20, { align: 'right', color: '#ffe36a' });
    txt('饱食', x + 8, y + 38, { color: '#bcdbe2' });
    const bx = x + 37, by = y + 41, bw = 48, bh = 6;
    pxRect(bx - 1, by - 1, bw + 2, bh + 2, '#04111c', 0);
    ctx.fillStyle = '#123246';
    ctx.fillRect(bx, by, bw, bh);
    const pct = clamp(f.fullness / 100, 0, 1);
    ctx.fillStyle = f.fullness > 100 ? '#ff805b' : pct > 0.6 ? '#7fe08a' : pct > 0.3 ? '#ffd15a' : '#ff7c6e';
    ctx.fillRect(bx, by, Math.round(bw * pct), bh);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(bx, by, Math.round(bw * pct), 1);
    txt(Math.round(f.fullness) + '%', bx + bw + 5, y + 37, { color: '#e4f2f3' });
    // 断粮倒计时：归零后虚弱
    txt(left ? '距虚弱' : '虚弱·待喂', x + 8, y + 53, { color: '#8fb4c0' });
    txt(fmtLeft(left), x + w - 8, y + 53, { align: 'right', color: left < 300 ? '#ff8c7a' : left < 1800 ? '#ffd15a' : '#e4f2f3' });
    // 出售价（品质越高越值钱）
    txt(saleLabel(f), x + 8, y + 67, { color: '#8fb4c0' });
    drawCoin(x + w - 60, y + 68);
    txt(`+${sellPrice(f)}`, x + w - 8, y + 67, { align: 'right', color: '#ffe36a' });
  } else if (ui.hoverTurtle) {
    drawPill('海龟爷爷 · 点我打招呼', Math.round(turtle.x), Math.max(34, Math.round(turtle.y) - 44));
  } else if (ui.hoverChest) {
    drawPill('夜光宝箱 · 点我打开', Math.round(chest.x), Math.max(44, Math.round(chest.y) - 34));
  }
}

// ------------------------------------------------------------------
// 帮助 / 关于
// ------------------------------------------------------------------
const HELP_SHARED = [
  '点空白水面投喂，点小鱼摸头。双击空白玻璃召唤附近的小鱼。',
  '亲密度五档：陌生、熟悉、亲近、喜爱、挚友。',
  '安全饱腹时手喂也加亲密度，过饱后再喂就不加。',
  '过饱会鼓肚减速，60 秒内手喂同一条鱼四粒会撑死，可点捞或一键捞走。',
  '断粮五小时停产，六小时虚弱。每对只配一次，亲子和同父或同母不能配对。',
  '鱼苗十分钟长大。亲鱼休息二十分钟。繁殖宝宝按半价出售。品质越高越值钱，约 1% 是美人鱼。',
  '海洋奇遇：巨鲸、海豚、水母、珍珠、海流、蓝眼泪和寄居蟹。',
  '图鉴收藏奇遇、斗鱼色系、家谱和陪伴，新解锁会亮感叹号。',
  '掠食鱼会追小鱼，点它就能吓停。河豚、水母、美人鱼不会被吞。',
];
const HELP_ITEMS = [
  ...HELP_SHARED,
  '商店有 17 种鱼。锦鲤没有品质，不参与繁殖。',
];
// 网页分享版：没有托盘 / 拖拽，换成浏览器里成立的说明
const HELP_ITEMS_WEB = [
  ...HELP_SHARED,
  '商店有 20 件造景和 9 款缸。打氧机可提高鱼苗品质。',
];
function helpItems() { return isDesktop ? HELP_ITEMS : HELP_ITEMS_WEB; }

function wrapText(text, maxW, size = 12) {
  const lines = [];
  let cur = '';
  const chars = [...text];
  const noLineStart = '。，、；：！？）】」』…,.!?;:)';
  const keepWords = ['夜里', '夜间', '图鉴', '蓝眼泪', '美人鱼', '亲密度', '斗鱼'];
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (measureText(cur + ch, size) > maxW && cur) {
      let breakAt = cur.length;
      const joined = cur + ch;
      for (const word of keepWords) {
        const at = joined.lastIndexOf(word);
        if (at > 0 && at < cur.length && at + word.length > cur.length) breakAt = Math.min(breakAt, at);
      }
      if (breakAt < cur.length) {
        lines.push(cur.slice(0, breakAt));
        cur = cur.slice(breakAt) + ch;
        continue;
      }
      // 中文避头点：标点不单独掉到下一行开头，宁可略微超出 1 字宽
      if (noLineStart.includes(ch)) {
        lines.push(cur + ch);
        cur = '';
      } else {
        lines.push(cur);
        cur = ch;
      }
    } else cur += ch;
  }
  if (cur) lines.push(cur);
  return lines;
}

const HELP = { x: 40, y: 8, w: 400, h: 254 };

function drawHelp() {
  ctx.fillStyle = 'rgba(3,14,28,0.58)';
  ctx.fillRect(0, 0, W, H);
  const { x, y, w, h } = HELP;
  addHot('modal:backdrop', 0, 0, W, H); // 先登记遮罩，关闭按钮等子元素才能被优先命中
  panel(x, y, w, h, { fill: '#082536', border: '#04111c', cut: 4 });
  pxRect(x + 4, y + 4, w - 8, 30, '#1e5051', 2);
  txt('怎么玩', x + 14, y + 11, { size: 24, color: '#ffe7a8' });
  drawHudButton('modal:close', x + w - 28, y + 10, 20, 20, () => drawCloseIcon(x + w - 18, y + 20));

  // 条目（带自动换行）。字距收紧，才能把奇遇、亲密度和图鉴说明放进同一块玻璃。
  let cy = y + 38;
  const textX = x + 22;
  const maxW = w - 34;
  const items = helpItems();
  for (let i = 0; i < items.length; i++) {
    ctx.fillStyle = '#f1bc3d';
    ctx.fillRect(x + 12, cy + 4, 3, 3);
    const lines = wrapText(items[i], maxW, 12);
    for (let j = 0; j < lines.length; j++) {
      txt(lines[j], textX, cy, { size: 12, color: j === 0 ? '#e8f4f5' : '#c4dbe0' });
      cy += 13;
    }
    cy += 1;
  }

  cy += 2;
  const tips = [
    ...wrapText('海草能让小鱼藏身，清洁虾会吃残饵。菜单里可以自由造景。', maxW, 12),
    ...wrapText(
      isDesktop ? '拖顶部空白处移动（按 Alt 自由放），拖边角缩放。' : '设置与存档可导入导出。切到后台会暂停养鱼。',
      maxW, 12
    ),
  ];
  for (const line of tips) {
    if (cy > y + h - 28) break;
    txt(line, x + 12, cy, { size: 12, color: '#ffe08a' });
    cy += 14;
  }
  cy += 2;
  const credits = wrapText('晴海绘卷 · 实时合成声音 · 界面使用系统字体', maxW, 11);
  for (const line of credits) {
    if (cy > y + h - 14) break;
    txt(line, x + 12, cy, { size: 11, color: '#7fa3b1' });
    cy += 13;
  }
}

function drawCloseIcon(cx, cy, color = '#e8f4f4') {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 3.4, cy - 3.4); ctx.lineTo(cx + 3.4, cy + 3.4);
  ctx.moveTo(cx + 3.4, cy - 3.4); ctx.lineTo(cx - 3.4, cy + 3.4);
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------------
// 菜单（⋯ 按钮 / 右键）
// ------------------------------------------------------------------
function finishLayout(save) {
  if (!editing) return;
  if (!save) editing.cancel();
  editing = null;
  if (save) { markDirty(); saveNow(); }
  addToast(save ? '已应用布局 ' + (state.layoutIndex+1) : '已取消布置');
}

let backupList = [];
function refreshBackups() { backupList = storage.history(); }
function drawPreferences() {
  pxRect(0,0,W,H,'rgba(1,12,24,0.50)');
  panel(36,30,408,226,{fill:'#082334',border:'#04101a',cut:4,shadow:true});
  const label = (str,x,y,color='#b5dddf') => txt(str,x,y,{color});
  function button(id,str,x,y,w,lit=false) {
    const hot = ui.hover === 'pref:'+id;
    craft.button(ctx,x,y,w,23,lit,hot);
    txt(str,x+w/2,y+5,{align:'center',color:lit?'#102630':'#ebfff9',shadow:false});
    addHot('pref:'+id,x,y,w,23);
  }
  label('设置与存档',52,42,'#ffe6a6');
  if(!pendingImport) button('more','更多功能',139,36,81);
  button('close','关闭',374,36,54);
  if(!pendingImport) button('quality','品质特效 · '+['关','轻柔','标准'][state.qualityFx??2],231,36,130);
  if (pendingImport) {
    label('确认用这份存档替换当前进度？',68,91,'#ffe6a6');
    label(pendingImport.fish.length+' 条鱼    '+pendingImport.coins+' 金币',68,116);
    label('替换前会备份当前有效进度。',68,143);
    button('cancel','取消',75,190,142); button('accept','确认恢复',253,190,142,true);
    return;
  }
  if (isDesktop) {
    const isLit = (field, v) => field === 'scale'
      ? Math.abs((desktopPrefs.scale || 1) - v) < 0.015
      : desktopPrefs[field] === v;
    const row = (name,field,values,y) => {
      label(name,52,y+5);
      values.forEach((v,i)=>button(field+'='+v,field==='boss'?v:Math.round(v*100)+'%',132+i*60,y,57,isLit(field,v)));
    };
    row('窗口大小','scale',[0.5,0.75,1,1.5,2],65);
    const curScale = desktopPrefs.scale || 1;
    if (![0.5,0.75,1,1.5,2].some(v => Math.abs(curScale - v) < 0.015)) {
      txt(Math.round(curScale*100)+'%',128,71,{align:'right',size:10,color:'#ffe6a6',shadow:false});
    }
    row('不透明度','opacity',[0.3,0.5,0.7,0.85,1],92);
    row('老板键','boss',['关闭','H','Q','F8'],119);
    label('Ctrl+Alt',374,124,'#91d5d6');
  } else {
    label('进度保存在当前浏览器中。',52,72);
    label('换设备或切换到桌面版前，可先导出存档。',52,95);
    label('在另一端导入文件即可继续养鱼。',52,118);
  }
  button('power',lowPower?'节能 15 帧':'自动帧率',52,148,105,lowPower);
  button('export','导出存档',165,148,126);button('import','导入存档',299,148,129);
  const current = backupList[selectedBackup];
  label('自动备份',52,189);
  if (current) {
    const date = new Date(current.lastSeen||0);
    const stamp = [date.getMonth()+1,date.getDate()].join('/')+' '+date.toTimeString().slice(0,8);
    button('cycle',(selectedBackup+1)+'/'+backupList.length+' '+(current.event || '')+' '+(current.event?stamp.slice(0,-3):stamp)+' ›',132,183,186);
    button('restore','恢复这份',324,183,104);
  } else label('普通与重要事件备份各保留三份',132,189);
  label(storageNotice || (isDesktop?'拖顶部空白处移动（按 Alt 自由放），拖边角缩放。':'游戏隐藏时暂停计时，点击备份时间可轮换。'),52,223,'#94d9c2');
}
async function preferenceAction(id) {
  if (id==='close') return closeModal();
  if (id==='more' && !pendingImport) {
    ui.modal=null;
    openMenu(W-160,27,true);
    return;
  }
  if(id==='quality'){state.qualityFx=((state.qualityFx??2)+1)%3;saveNow();return;}
  if (id==='power') { lowPower=!lowPower; saveNow(); }
  if (id==='cycle' && backupList.length) selectedBackup=(selectedBackup+1)%backupList.length;
  if (id==='restore') pendingImport=backupList[selectedBackup];
  if (id==='cancel') pendingImport=null;
  if (id==='accept' && pendingImport) {
    try {
      if (!storageBlocked) saveNow();
      storage.write(pendingImport,true);
      pendingImport=null;
      storageBlocked=false; storageNotice='';
      state=loadState(); resetRuntime(); resumeNests(); lastTs=0;
      AUDIO.setEnabled(!state.muted); addToast('存档已恢复');
    } catch { addToast('恢复失败，原进度仍保留'); }
  }
  if (id==='export') {
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(snapshot())],{type:'application/json'}));
    link.download='摸鱼小缸-'+Date.now()+'.json'; link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  if (id==='import') {
    const input=document.createElement('input');input.type='file';input.accept='.json';
    input.onchange=async()=>{
      const file=input.files[0]; if (!file) return;
      try {
        const data=file.size<=1024*1024 && storage.parse(await file.text());
        if (!data) throw new Error();
        if (ui.modal==='prefs') pendingImport=data;
      } catch { addToast('文件无效或过大，原存档未改变'); }
    };
    input.click();
  }
  if (id.includes('=') && isDesktop) {
    const [field,v]=id.split('=');
    desktopPrefs=await api.setPreference(field,field==='boss'?v:Number(v));
    if (desktopPrefs.conflict) addToast('快捷键已被占用，请选择其他按键');
  }
}

function getMenuItems() {
  const items = [
    { id: 'menu:sound', label: state.muted ? '音效：关' : '音效：开', accent: state.muted ? '#a8c0cc' : '#ffe08a' },
    {id:'menu:scene',label:'场景：'+WORLD.sceneName+'  ›',accent:'#ffdb89'},
    { id: 'menu:help', label: '玩法说明' },
    { id: 'menu:layout', label: '自由造景', accent:'#98e9cb' },
    { id: 'menu:prefs', label: '设置与存档', accent:'#98e9cb' },
  ];
  if (isDesktop) {
    items.push({ sep: true });
    items.push({
      id: 'menu:ontop',
      label: desktopOnTop ? '桌面最上方：开' : '桌面最上方：关',
      accent: desktopOnTop ? '#9ff0b9' : '#a8c0cc',
    });
    items.push({
      id: 'menu:edgesnap',
      label: desktopEdgeSnap ? '吸附边缘：开' : '吸附边缘：关',
      accent: desktopEdgeSnap ? '#9ff0b9' : '#a8c0cc',
    });
    items.push({ id: 'menu:clickthrough', label: '鼠标穿透' });
    items.push({ id: 'menu:hide', label: '隐藏到托盘' });
    items.push({ id: 'menu:reset', label: '回到右下角' });
    items.push({ sep: true });
    items.push({ id: 'menu:quit', label: '退出小缸', danger: true });
  }
  return items;
}

function menuLayout() {
  const items = getMenuItems();
  const w = 156, rowH = isDesktop ? 19 : 20, sepH = isDesktop ? 6 : 7, pad = 5;
  const header = ui.menu && ui.menu.header && !isDesktop ? 22 : 0;
  let h = pad * 2 + header;
  for (const it of items) h += it.sep ? sepH : rowH;
  let x = ui.menu ? ui.menu.x : W - w - 4;
  let y = ui.menu ? ui.menu.y : 27;
  x = clamp(Math.round(x), 4, W - w - 4);
  y = clamp(Math.round(y), 29, H - h - 4);
  return { x, y, w, h, items, rowH, sepH, pad, header };
}

function openMenu(anchorX, anchorY, header) {
  ui.actionsOpen = false;
  ui.menu = { x: anchorX, y: anchorY, header: header !== false };
  ui.menuRect = null;
  ui.hover = null;
  AUDIO.sfx('click');
}

function drawMenu() {
  if (!ui.menu) { ui.menuRect = null; return; }
  const L = menuLayout();
  ui.menuRect = { x: L.x, y: L.y, w: L.w, h: L.h };
  panel(L.x, L.y, L.w, L.h, { fill: 'rgba(8,34,52,0.98)', border: '#03101b', cut: 3 });
  let ry = L.y + L.pad;
  if (L.header) {
    ctx.fillStyle = '#ffd76a';
    ctx.fillRect(L.x + 11, ry + 7, 2, 2);
    ctx.fillRect(L.x + 9, ry + 9, 6, 2);
    txt('摸鱼小缸', L.x + 20, ry + 5, { color: '#ffe7a8' });
    txt('v1.1', L.x + L.w - 10, ry + 5, { align:'right',color:'#6891a2',shadow:false });
    ctx.fillStyle = 'rgba(160,225,240,0.12)';
    ctx.fillRect(L.x + 8, ry + 21, L.w - 16, 1);
    ry += L.header + 2;
  }
  for (const it of L.items) {
    if (it.sep) {
      ctx.fillStyle = 'rgba(160,225,240,0.14)';
      ctx.fillRect(L.x + 10, ry + 3, L.w - 20, 1);
      ry += L.sepH;
      continue;
    }
    const hov = ui.hover === it.id;
    if (hov) {
      pxRect(L.x + 5, ry, L.w - 10, L.rowH - 1, '#1c4c63', 1);
      craft.gem(ctx, L.x + 10, ry + Math.floor((L.rowH - 1) / 2), 2.5);
    }
    txt(it.label, L.x + 17, ry + 3, {
      color: hov ? '#ffffff' : it.danger ? '#ff9d8c' : (it.accent || '#e4f2f3'),
    });
    addHot(it.id, L.x + 4, ry, L.w - 8, L.rowH);
    ry += L.rowH;
  }
}

// ------------------------------------------------------------------
// UI 总入口
// ------------------------------------------------------------------
function drawUI() {
  if(ui.modal || ui.menu || editing) ui.actionsOpen=false;
  if(isDesktop)document.body.classList.toggle('panel-open',!!ui.modal || !!editing);
  const prevHot = ui.hot;
  ui.hot = [];
  // 悬停判定使用上一帧的热点（本帧绘制完成后下一帧自动生效）
  ui.hover = null;
  if (mouse.inside) {
    for (let i = prevHot.length - 1; i >= 0; i--) {
      const r = prevHot[i];
      if (mouse.x >= r.x && mouse.x < r.x + r.w && mouse.y >= r.y && mouse.y < r.y + r.h) { ui.hover = r.id; break; }
    }
  }

  if (window.AQMobileShop?.render()) return;
  if (editing) { editing.render(); return; }
  if (ui.modal === 'book') { drawBook(); return; }
  if (ui.modal === 'prefs') {
    drawPreferences();
  } else if (ui.modal === 'shop') {
    const ease=1-Math.pow(1-clamp((t-shopOpened)/.19,0,1),3);
    const firstHot=ui.hot.length;
    ctx.save();
    ctx.globalAlpha=.4+.6*ease;
    ctx.translate(240,135);
    ctx.scale(.92+.08*ease,.88+.12*ease);
    ctx.translate(-240,-135);
    drawShop();
    ctx.restore();
    if(ease<1){
      for(const hit of ui.hot.slice(firstHot)){
        if(hit.id==='modal:backdrop')continue;
        const sx=.92+.08*ease,sy=.88+.12*ease;
        hit.x=240+(hit.x-240)*sx;
        hit.y=135+(hit.y-135)*sy;
        hit.w*=sx;hit.h*=sy;
      }
    }
  } else if (ui.modal === 'help') {
    drawHelp();
  } else {
    drawHUD();
    drawFxCoins();
    drawHintAndToasts();
    drawHoverCard();
    if (ui.menu) drawMenu();
  }

  // 商店使用页脚显示通知，避免遮挡商品和页签。
  if (ui.modal && ui.modal !== 'shop' && (toasts.length || toastLeaving)) drawActiveToast(ui.modal==='prefs' ? 6 : 32);
}

// ==================================================================
// 交互动作
// ==================================================================
function openShop(tab) {
  shopOpened=t; portraitHover=null;
  management='sell'; managementPage=0; previewKey=null; previewMode=false;
  ui.modal = 'shop';
  ui.shopTab = tab || 'fish';
  ui.shopMsg = null;
  ui.sellConfirm = null;
  ui.menu = null;
  ui.hoverFish = null;
  ui.tappedFish = null;
  AUDIO.sfx('open');
}

function openHelp() {
  ui.modal = 'help';
  ui.menu = null;
  ui.hoverFish = null;
  ui.tappedFish = null;
  AUDIO.sfx('open');
}

function closeModal() {
  if (!ui.modal) return;
  window.AQMobileShop?.close();
  pendingImport = null;
  pendingPredator = null;
  ui.modal = null;
  ui.shopMsg = null;
  ui.sellConfirm = null;
  AUDIO.sfx('close');
}

function toggleSound() {
  state.muted = !state.muted;
  AUDIO.setEnabled(!state.muted);
  markDirty();
  saveNow();
  if (ui.modal === 'shop') { /* 不会发生：商店内没有音效开关 */ }
  else if (!ui.menu) addToast(state.muted ? '已静音 · 小鱼安静吐泡泡' : '音效已开启', 1.6);
}

function enableClickThrough() {
  if (!isDesktop) {
    addToast('鼠标穿透仅在桌面版可用', 1.8);
    return;
  }
  addToast('已开启鼠标穿透 · 右键托盘图标可恢复', 3.0);
  AUDIO.sfx('click');
  api.setClickThrough(true).then((v) => {
    if (v) api.clickThrough = true;
  });
}

/** 开关「显示在桌面最上方」：关闭后鱼缸可被其他窗口盖住；状态由主进程持久化 */
function toggleAlwaysOnTop() {
  if (!isDesktop) {
    addToast('桌面最上方显示仅在桌面版可用', 1.8);
    return;
  }
  const next = !desktopOnTop;
  desktopOnTop = next; // 先行更新，菜单下一帧立即显示新状态
  const p = api.setAlwaysOnTop ? api.setAlwaysOnTop(next) : null;
  if (p && p.then) {
    p.then((v) => {
      if (typeof v === 'boolean') desktopOnTop = v;
    }).catch(() => { desktopOnTop = !next; });
  }
  addToast(next ? '已开启：鱼缸显示在桌面最上方' : '已关闭：鱼缸可被其他窗口盖住', 2.2);
  AUDIO.sfx('click');
}

/** 开关「吸附桌面边缘」：拖动靠近屏幕边缘时自动对齐吸附；状态由主进程持久化 */
function toggleEdgeSnap() {
  if (!isDesktop) {
    addToast('边缘吸附仅在桌面版可用', 1.8);
    return;
  }
  const next = !desktopEdgeSnap;
  desktopEdgeSnap = next;
  const p = api.setEdgeSnap ? api.setEdgeSnap(next) : null;
  if (p && p.then) {
    p.then((v) => {
      if (typeof v === 'boolean') desktopEdgeSnap = v;
    }).catch(() => { desktopEdgeSnap = !next; });
  }
  addToast(next ? '已开启：拖动靠近桌面边缘自动吸附' : '已关闭：桌面边缘自由摆放', 2.2);
  AUDIO.sfx('click');
}

function hideToTray() {
  if (!isDesktop) { addToast('隐藏到托盘仅在桌面版可用', 1.8); return; }
  saveNow();
  api.hideToTray();
}

function resetPosition() {
  if (!isDesktop) { addToast('桌面版才支持这个功能', 1.8); return; }
  api.resetPosition();
  addToast('已回到桌面右下角', 1.8);
}

function quitApp() {
  saveNow();
  if (isDesktop) api.quit();
  else addToast('桌面版才会真正退出哦', 1.8);
}

/** 出售页：先选中小鱼并弹出确认框，确认后才真正卖出 */
function requestSell(f) {
  if (!f) return;
  if (f.dead) {
    notify('死鱼卖不出价钱，先点它捞走吧～', 'error');
    AUDIO.sfx('deny');
    return;
  }
  if (!isGrown(f)) {
    notify(`${f.nickname} 还是${growthStage(f)}，等它长大成鱼（${Math.ceil(GROW_SECONDS - f.grow)} 秒）再卖吧～`, 'error');
    AUDIO.sfx('deny');
    return;
  }
  const blocked = saleBlock(f);
  if (blocked) { notify(blocked,'error'); return; }
  const q = qualityOf(f);
  ui.sellConfirm = f.uid;
  ui.shopMsg = { text: `已选中 ${f.nickname}（${q.name?q.name+'·':''}${SPECIES[f.species].name}）售价 +${sellPrice(f)}，点「确认出售」才卖出`, life: 3.4, kind: 'info' };
  AUDIO.sfx('click');
}

function performAction(id) {
  if (!id) return;
  if (id.startsWith('pal:')) { companionAction(id.slice(4)); return; }
  if (id.startsWith('book:')) { bookAction(id.slice(5)); return; }
  if (id==='filter') { category=(category+1)%categories.length; return; }
  if (id==='sort') { sorting=(sorting+1)%sorts.length; return; }
  if (id==='mode') { previewMode=!previewMode; return; }
  if (id.startsWith('preview:')) { previewKey=id.slice(8); return; }
  if (id==='managePage') { managementPage=1-managementPage; ui.shopMsg=null; return; }
  if (id.startsWith('manage:')) { management=id.slice(7); managementPage=0; ui.shopMsg=null; return; }
  if (id.startsWith('store:') || id.startsWith('return:')) {
    transferFish(id.slice(id.indexOf(':')+1),id.startsWith('return:')); return;
  }
  if (id.startsWith('buy:')) { buyFish(id.slice(4)); return; }
  if (id.startsWith('decor:')) { buyDecor(id.slice(6)); return; }
  if (id.startsWith('sell:')) {
    const f = state.fish.find((x) => x.uid === id.slice(5));
    if (f) requestSell(f);
    return;
  }
  if (id === 'sell-ok') {
    const f = state.fish.find((x) => x.uid === ui.sellConfirm);
    ui.sellConfirm = null;
    if (f) sellFish(f);
    return;
  }
  if (id === 'sell-no') {
    ui.sellConfirm = null;
    ui.shopMsg = { text: '已取消出售，小鱼还在缸里～', life: 2.0, kind: 'info' };
    AUDIO.sfx('close');
    return;
  }
  if (id === 'device:aerator') { buyAerator(); return; }
  if (id === 'device:feeder') { buyFeeder(); return; }
  if (id.startsWith('tank:')) { buyOrEquipTank(id.slice(5)); return; }
  if (id.startsWith('tab:')) {
    const tab = id.slice(4);
    if (!SHOP_TABS.some((t) => t.id === tab)) return;
    if (ui.shopTab !== tab) { ui.shopTab = tab; ui.shopMsg = null; ui.sellConfirm = null; AUDIO.sfx('click'); }
    return;
  }
  switch (id) {
    case 'hud:relief': claimRelief(); break;
    case 'hud:return': openShop('sell'); management='return'; break;
    case 'hud:backup':
      if (emptyBackup && !state.fish.length) {
        performAction('menu:prefs'); pendingImport=emptyBackup;
      }
      break;
    case 'hud:scoop-all': scoopAllDead(); break;
    case 'hud:shop': openShop(ui.shopTab || 'fish'); break;
    case 'hud:sound': toggleSound(); AUDIO.sfx('click'); break;
    case 'hud:menu':
      ui.menu=null;
      ui.tappedFish=null;
      ui.actionsOpen=!ui.actionsOpen;
      ui.actionsSince=t;
      AUDIO.sfx(ui.actionsOpen?'click':'close');
      break;
    case 'menu:sound': toggleSound(); break;
    case 'menu:scene':
      WORLD.nextScene(); ui.menu=null; AUDIO.sfx('click'); break;
    case 'hud:settings':
    case 'menu:prefs':
      ui.menu = null; ui.modal = 'prefs'; selectedBackup=0; refreshBackups(); break;
    case 'hud:close':
      ui.menu = null; ui.actionsOpen = false; quitApp(); break;
    case 'menu:layout':
      ui.menu = null; ui.tappedFish = null;
      editing = layout.open();
      if (!editing) { openShop('decor'); notify('先买一件造景，再从菜单选择自由造景', 'info'); }
      else saveNow();
      break;
    case 'menu:help':
    case 'menu:about': openHelp(); break;
    case 'menu:ontop': toggleAlwaysOnTop(); break;
    case 'menu:edgesnap': toggleEdgeSnap(); break;
    case 'menu:clickthrough': ui.menu = null; enableClickThrough(); break;
    case 'menu:hide': ui.menu = null; hideToTray(); break;
    case 'menu:reset': ui.menu = null; resetPosition(); break;
    case 'menu:quit': ui.menu = null; quitApp(); break;
    case 'modal:close': closeModal(); break;
    default: break;
  }
}

// ------------------------------------------------------------------
// 指针事件
// ------------------------------------------------------------------
function toLocal(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / Math.max(1, r.width)) * W,
    y: ((e.clientY - r.top) / Math.max(1, r.height)) * H,
  };
}

function onPointerMove(e) {
  lastInput = performance.now();
  const p = toLocal(e);
  if (editing) editing.move(p);
  mouse.x = p.x; mouse.y = p.y; mouse.inside = true; pointerAt=t;
}

function onPointerLeave() {
  mouse.inside = false;
}

function onPointerDown(e) {
  if (window.AQTabs?.paused || window.AQMobileShop?.open) return;
  lastInput = performance.now();
  const p = toLocal(e);
  if (editing) {
    if (e.button===2) finishLayout(false);
    else if (e.button===0) {
      if (e.pointerId != null) canvas.setPointerCapture(e.pointerId);
      editing.press(p,finishLayout);
    }
    return;
  }
  mouse.x = p.x; mouse.y = p.y; mouse.inside = true; pointerAt=t;
  const isRight = e.button === 2;
  const isLeft = e.button === 0;
  if (!isLeft && !isRight) return;
  if (e.button === 0) AUDIO.init(); // 浏览器里首次点击时恢复音频
  if (e.pointerType === 'touch') ui.touchUi = true;
  const touchMode = ui.touchUi || e.pointerType === 'touch';
  if (touchMode) ui.hoverFish = null;
  else ui.tappedFish = null;

  if (isRight) {
    e.preventDefault();
    if (ui.modal) { closeModal(); return; }
    if (ui.menu) { ui.menu = null; AUDIO.sfx('close'); return; }
    openMenu(p.x - 120, p.y - 10, false);
    return;
  }

  // 菜单打开时
  if (ui.menu) {
    const hit = topmostHotAt(p.x, p.y);
    if (hit && (hit.id.startsWith('menu:') || hit.id.startsWith('hud:'))) {
      performAction(hit.id);
      return;
    }
    ui.menu = null;
    AUDIO.sfx('close');
    // 点在 HUD 按钮以外的地方：只关菜单，不触发投喂
    return;
  }

  if (ui.modal === 'prefs') {
    const button = topmostHotAt(p.x,p.y);
    if (button?.id.startsWith('pref:')) preferenceAction(button.id.slice(5));
    return;
  }
  if (ui.modal === 'shop' && (previewKey || pendingPredator)) {
    shopPromptAction(topmostHotAt(p.x,p.y)?.id);
    return;
  }
  // 出售确认框打开时：只响应确认框里的按钮，点外面等于「再想想」
  if (ui.modal === 'shop' && ui.sellConfirm) {
    const dr = sellDialogRect();
    const inD = p.x >= dr.x && p.x <= dr.x + dr.w && p.y >= dr.y && p.y <= dr.y + dr.h;
    if (inD) {
      const hit = topmostHotAt(p.x, p.y);
      if (hit && (hit.id === 'sell-ok' || hit.id === 'sell-no')) performAction(hit.id);
    } else {
      performAction('sell-no');
    }
    return;
  }

  // 弹窗打开时
  if (ui.modal) {
    const r = ui.modal === 'shop' ? SHOP : HELP;
    const inside = p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
    if (!inside) { closeModal(); return; }
    const hit = topmostHotAt(p.x, p.y);
    if (hit && hit.id !== 'modal:backdrop') performAction(hit.id);
    return;
  }

  // 普通状态：先看 HUD 按钮
  const hit = topmostHotAt(p.x, p.y);
  if (hit) {
    ui.tappedFish=null;
    performAction(hit.id);
    return;
  }
  if (ui.actionsOpen) {
    ui.actionsOpen=false;
    AUDIO.sfx('close');
    return;
  }
  // 资源胶囊盖住了一小段水面，点击数字不应消耗鱼食。
  const shop=ui.hot.find(h=>h.id==='hud:shop');
  if (shop && p.x<shop.x && p.y>=shop.y && p.y<shop.y+shop.h) return;
  // 点在缸体（顶梁 / 立柱 / 底柜）上：不投喂；之后「换缸」交互也从这里接管
  if (
    p.x < TANK_VIEW.x || p.x >= TANK_VIEW.x + TANK_VIEW.w ||
    p.y < TANK_VIEW.y || p.y >= TANK_VIEW.y + TANK_VIEW.h
  ) return;

  // 第一下落在空水中时，即使鱼恰好游来，也按敲玻璃处理第二下。
  if(isSecondTap(p)){glassClick(p);return;}
  if (greetDolphin(p)) return;
  // 触屏信息卡：点卡片任意处也算再点一下（摸摸头）
  if (touchMode && ui.tappedFish && state.fish.includes(ui.tappedFish) && !ui.tappedFish.dead && t - ui.tappedAt < 6) {
    const cr = touchCardRect(ui.tappedFish);
    if (p.x >= cr.x && p.x <= cr.x + cr.w && p.y >= cr.y && p.y <= cr.y + cr.h) {
      const tf = ui.tappedFish;
      ui.tappedFish = null;
      petFish(tf, p.x, p.y);
      return;
    }
  }
  const target = scoopTargets.find(r=>p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h);
  if (target) { scoopDeadFish(target.fish); return; }
  const f = hitFishAt(p.x, p.y);
  if (f) {
    if (f.dead) { ui.tappedFish = null; scoopDeadFish(f); return; }
    if (f.state === 'hunt') { ui.tappedFish=null; petFish(f,p.x,p.y); return; }
    if (touchMode) {
      // 触屏 / 手机：第一下只弹出放大信息卡，再点同一条鱼（或信息卡）才摸头
      if (ui.tappedFish === f && t - ui.tappedAt < 6) {
        ui.tappedFish = null;
        petFish(f, p.x, p.y);
      } else {
        ui.tappedFish = f;
        ui.tappedAt = t;
        AUDIO.sfx('click');
      }
      return;
    }
    petFish(f, p.x, p.y);
    return;
  }
  if (ui.tappedFish) ui.tappedFish = null;
  if (hitChestAt(p.x, p.y)) { openChest(); return; }
  if (hitTurtleAt(p.x, p.y)) { petTurtle(); return; }

  // 空白处稍候区分单击投喂和双击敲玻璃。
  glassClick(p);
}

function onContextMenu(e) {
  e.preventDefault();
}

function setResizeBadge(text) {
  const badge = document.getElementById('resize-badge');
  if (badge) badge.textContent = text || '';
}

function applyCanvasScale(target) {
  if (target === canvasScale) return;
  canvasScale = target;
  canvas.width = Math.round(W * target);
  canvas.height = Math.round(H * target);
  ctx.setTransform(target, 0, 0, target, 0, 0);
  depthView = waterDepth.create(ctx, WORLD, layout);
  if (state && !sheetMode) {
    drawScene();
    drawUI();
  } else if (!state) {
    // 分辨率变化会清空画布；开缸完成前按新的 canvasScale 重画加载画面。
    paintBootScene();
  }
}

function syncCanvasResolution(knownWidth) {
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
  if (isDesktop) {
    const winW = knownWidth || (typeof window !== 'undefined' && window.innerWidth) || W;
    const target = clamp(Math.round(((winW * dpr) / W) * 2) / 2, 2, 3);
    applyCanvasScale(target);
    return;
  }
  const rect = canvas.getBoundingClientRect();
  if (!(rect.width > 0)) return;
  // 网页按显示宽度 × 像素密度；保持至少 2×，上限 3×，总像素不超过 1920×1080。
  const raw = (rect.width * dpr) / W;
  const pixelCap = Math.sqrt((1920 * 1080) / (W * H));
  const target = clamp(Math.round(raw * 2) / 2, 2, Math.min(3, pixelCap));
  applyCanvasScale(target);
}

function applyDragSnapClasses(info) {
  if (!isDesktop || typeof document === 'undefined' || !document.body) return;
  const dragging = Boolean(info && info.dragging);
  const s = (info && info.snapped) || {};
  document.body.classList.toggle('snap-left', dragging && Boolean(s.left));
  document.body.classList.toggle('snap-right', dragging && Boolean(s.right));
  document.body.classList.toggle('snap-top', dragging && Boolean(s.top));
  document.body.classList.toggle('snap-bottom', dragging && Boolean(s.bottom));
}

function bindDragBar() {
  const el = document.getElementById('dragbar');
  if (!el) return;
  finishDrag = (cancel = false) => {
    if (!activeDrag) return;
    const cur = activeDrag;
    activeDrag = null;
    if (cur.raf) cancelAnimationFrame(cur.raf);
    try {
      if (cur.el.hasPointerCapture && cur.el.hasPointerCapture(cur.pointerId)) {
        cur.el.releasePointerCapture(cur.pointerId);
      }
    } catch { /* ignore */ }
    document.body.classList.remove('dragging', 'snap-left', 'snap-right', 'snap-top', 'snap-bottom');
    api.dragEnd(Boolean(cancel)).catch(() => {});
  };

  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || ui.modal || editing) return;
    e.preventDefault();
    e.stopPropagation();
    lastInput = performance.now();
    if (ui.menu) ui.menu = null;
    ui.actionsOpen=false;
    if (activeDrag) finishDrag(false);
    if (e.pointerId != null && el.setPointerCapture) {
      try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }
    activeDrag = { el, pointerId: e.pointerId, raf: 0, altKey: Boolean(e.altKey) };
    document.body.classList.add('dragging');
    api.dragStart();
  });

  el.addEventListener('pointermove', (e) => {
    if (!activeDrag || e.pointerId !== activeDrag.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    lastInput = performance.now();
    activeDrag.altKey = Boolean(e.altKey);
    if (!activeDrag.raf) {
      activeDrag.raf = requestAnimationFrame(() => {
        if (!activeDrag) return;
        activeDrag.raf = 0;
        api.dragMove(activeDrag.altKey);
      });
    }
  });

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    el.addEventListener(type, (e) => {
      if (activeDrag && (e.pointerId == null || e.pointerId === activeDrag.pointerId)) {
        finishDrag(false);
      }
    });
  }

  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (ui.modal) { closeModal(); return; }
    if (ui.menu) { ui.menu = null; AUDIO.sfx('close'); return; }
    const p = toLocal(e);
    openMenu(p.x - 120, p.y - 10, false);
  });

  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, (e) => {
      if (activeDrag && (e.pointerId == null || e.pointerId === activeDrag.pointerId)) {
        finishDrag(false);
      }
    });
  }
}

function bindResizeHandles() {
  const box = document.getElementById('resize-handles');
  if (!box) return;
  const handles = box.querySelectorAll('.resize-handle');
  finishResize = (cancel = false) => {
    if (!activeResize) return;
    const cur = activeResize;
    activeResize = null;
    if (cur.raf) cancelAnimationFrame(cur.raf);
    try {
      if (cur.el.hasPointerCapture && cur.el.hasPointerCapture(cur.pointerId)) {
        cur.el.releasePointerCapture(cur.pointerId);
      }
    } catch { /* ignore */ }
    document.body.classList.remove('resizing');
    setResizeBadge('');
    api.resizeEnd(Boolean(cancel)).then((info) => {
      if (info && typeof info.scale === 'number') desktopPrefs.scale = info.scale;
      syncCanvasResolution(info && info.width);
    }).catch(() => {});
  };

  for (const el of handles) {
    const edge = el.dataset.edge;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      lastInput = performance.now();
      if (activeResize) finishResize(false);
      if (e.pointerId != null && el.setPointerCapture) {
        try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      }
      activeResize = { el, pointerId: e.pointerId, edge, raf: 0 };
      document.body.classList.add('resizing');
      const initW = Math.round(window.innerWidth || W * (desktopPrefs.scale || 1));
      const initH = Math.round(window.innerHeight || H * (desktopPrefs.scale || 1));
      setResizeBadge(`${initW} × ${initH} · ${Math.round((desktopPrefs.scale || 1) * 100)}%`);
      api.resizeStart(edge);
    });
    el.addEventListener('pointermove', (e) => {
      if (!activeResize || e.pointerId !== activeResize.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      lastInput = performance.now();
      if (!activeResize.raf) {
        activeResize.raf = requestAnimationFrame(() => {
          if (!activeResize) return;
          activeResize.raf = 0;
          api.resizeMove();
        });
      }
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      el.addEventListener(type, (e) => {
        if (activeResize && (e.pointerId == null || e.pointerId === activeResize.pointerId)) {
          finishResize(false);
        }
      });
    }
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
  }
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, (e) => {
      if (activeResize && (e.pointerId == null || e.pointerId === activeResize.pointerId)) {
        finishResize(false);
      }
    });
  }
}

function bindEvents() {
  // 触屏 / 窄屏浏览器（手机网页版）按「点一下看信息、再点一下摸头」的方式交互
  try {
    ui.touchUi = !isDesktop && ((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || window.innerWidth <= 640);
  } catch { ui.touchUi = false; }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(type,()=>editing?.release());
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('contextmenu', onContextMenu);
  if (isDesktop && api && api.dragStart) bindDragBar();
  if (isDesktop && api && api.resizeStart) bindResizeHandles();
  window.addEventListener('resize', () => { if (!activeResize) syncCanvasResolution(); });
  window.addEventListener('keydown', (e) => {
    if (window.AQTabs?.paused || window.AQMobileShop?.open) return;
    if (activeDrag && e.key === 'Alt') {
      e.preventDefault();
      if (!activeDrag.altKey) {
        activeDrag.altKey = true;
        api.dragMove(true);
      }
      return;
    }
    if (e.key !== 'Escape') return;
    if (activeDrag && finishDrag) { finishDrag(true); return; }
    if (activeResize && finishResize) { finishResize(true); return; }
    if (editing) { finishLayout(false); return; }
    if (previewKey) { previewKey=null; return; }
    if (pendingPredator) { pendingPredator=null; return; }
    if (ui.menu) { ui.menu = null; AUDIO.sfx('close'); }
    else if (ui.actionsOpen) { ui.actionsOpen=false; AUDIO.sfx('close'); }
    else if (ui.modal === 'shop' && ui.sellConfirm) performAction('sell-no');
    else if (ui.modal) closeModal();
  });
  window.addEventListener('keyup', (e) => {
    if (activeDrag && e.key === 'Alt') {
      e.preventDefault();
      if (activeDrag.altKey) {
        activeDrag.altKey = false;
        api.dragMove(false);
      }
    }
  });
  window.addEventListener('blur', () => {
    if (finishResize) finishResize(false);
    if (finishDrag) finishDrag(false);
    /* 不中断游戏，桌面常驻 */
  });
  window.addEventListener('beforeunload', () => { if (editing) editing.cancel(); saveNow(); });
  document.addEventListener('visibilitychange', visibilityChanged);
  if (api?.onVisibility) api.onVisibility(hidden=>{desktopHidden=hidden;visibilityChanged();});
  // 浏览器直接打开时方便调试：?fresh=1 重置存档
  const q = new URLSearchParams(location.search);
  if (q.get('hour') != null && Number.isFinite(Number(q.get('hour')))) hourOverride = Number(q.get('hour'));
}

// ==================================================================
// 启动、主循环
// ==================================================================
function resetRuntime() {
  emptyBackup=undefined; pendingImport=null; previewKey=null;
  lastAutoFeed = new Set();
  pendingDrop=null; knock=null; pointerAt=-Infinity; companionId=null;
  visit=null;
  breedScan = 0; pendingPredator = null; editing = null;
  pellets = []; fxCoins = []; particles = []; floats = []; toasts = []; toastLeaving = null; fishOrder = [];
  ui.modal = null; ui.menu = null; ui.shopMsg = null; ui.hover = null; ui.hoverFish = null; ui.hot = []; ui.hoverLock = null;
  ui.sellConfirm = null; ui.tappedFish = null; ui.tappedAt = -99; ui.hoverChest = false;
  turtle.active = false; turtle.timer = 14;
  chest.active = false; chest.timer = CHEST_FIRST_DELAY; chest.x = -40; chest.y = chest.baseY = 100; chest.dir = 1; chestWasNight = false;
  labelQueue.length = 0;
  ui.coinPulse = 0;
  ui.actionsOpen = false;
  saveDirty = false; saveTimer = 0; hungerSaveAcc = 0;
  breedings = []; heartSwims = []; huntRollAcc = 0;
  lastMouseInTank.ok = false;
  huntRollOverride = null; mermaidRollOverride = null;
  autoBreedEnabled = true; autoHuntEnabled = true;
  huntStats.started = 0; huntStats.eaten = 0; huntStats.births = 0; huntStats.breedingStarted = 0;
  huntStats.joyStarted = 0; huntStats.heartSwims = 0;
}

function visibilityChanged() {
  lastTs = 0;
  const visible = !desktopHidden && !document.hidden;
  if (!visible) {
    SP.FISH.betta.release();
    habitat.clearPaint();
    if (!editing) saveNow();
    window.AQTabs?.release();
  } else window.AQTabs?.acquire();
  if (state) AUDIO.setEnabled(visible && !window.AQTabs?.paused && !state.muted);
}

let lastTrim = 0;
let renderedFrames = 0;
function frame(now) {
  if (sheetMode) return;
  requestAnimationFrame(frame);
  if (document.hidden || desktopHidden || window.AQTabs?.paused) { lastTs = 0; return; }
  const idle = now - lastInput;
  idleEffects = idle > 45000 && state.fish.length >= 12 && !ui.modal && !editing;
  const smooth = idle < 30000 || (ui.modal === 'shop' && ui.shopTab === 'fish') ||
    state.fish.some(f => f.species === 'betta' && !f.dead);
  const fps = lowPower ? 15 : idle < 3000 ? 60 : smooth ? 30 : 20;
  if (lastTs && now - lastTs < 1000/fps - 1) return;
  // 用小步长补足渲染间隔。系统休眠期间不推进游戏。
  let elapsed = lastTs ? Math.min(1, Math.max(0,(now-lastTs)/1000)) : 1/60;
  lastTs = now;
  while (!editing && elapsed > 1e-6) {
    const step = Math.min(elapsed,0.05);
    update(step);
    elapsed -= step;
  }
  if (now-lastTrim>10000) {
    lastTrim=now;
    if (SP.FISH.betta.trim(now)) habitat.clearPaint();
  }
  drawScene();
  drawUI();
  renderedFrames++;
}

// ------------------------------------------------------------------
// 调试：精灵总览图（测试模式用）
// ------------------------------------------------------------------
function renderSheet() {
  sheetMode = true;
  ctx.imageSmoothingEnabled = true;
  ctx.fillStyle = '#103a50';
  ctx.fillRect(0, 0, W, H);
  // 每种生物展示一个姿态，完整展示全部造景和设备。
  const cells = [];
  for (const id of [...SPECIES_ORDER, 'turtle', 'mermaid']) {
    const sp = SP.FISH[id];
    cells.push(sp.frames[0]);
    if (id === 'puffer') cells.push(sp.puff[0]);
  }
  for (const def of DECOR_DEFS) cells.push(decorPreview(def).sprite);
  cells.push(craft.coin,craft.food,ICONS.heart);
  cells.push(SP.EXTRA.chest,SP.EXTRA.feeder,SP.EXTRA.aerator);
  const cols = 8, cw = 60, ch = 45;
  cells.forEach((c, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const cx = col * cw + cw / 2, cy = row * ch + ch / 2;
    if (cy + ch / 2 > H) return;
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    ctx.fillRect(col * cw + 3, row * ch + 2, cw - 6, ch - 4);
    const sc = Math.min(1, (cw - 10) / c.width, (ch - 4) / c.height);
    const dw = Math.max(1, Math.round(c.width * sc)), dh = Math.max(1, Math.round(c.height * sc));
    ctx.drawImage(c, Math.round(cx - dw / 2), Math.round(cy - dh / 2), dw, dh);
  });
}

// ------------------------------------------------------------------
// 测试场景（仅 AQUARIUM_TEST=1 时执行，用来验收界面与真实窗口属性）
// ------------------------------------------------------------------
function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function shot(name) {
  if (api && api.test) return api.test.capture(name);
  return null;
}

function resetToFresh() {
  if (window.AQTabs?.paused) return false;
  try {
    if (window.AQTabs && !window.AQTabs.check(localStorage.getItem(SAVE_KEY))) return false;
    localStorage.removeItem(SAVE_KEY);
    window.AQTabs?.committed(null);
  } catch { return false; }
  state = newGameState();
  resetRuntime();
  hourOverride = null;
  sessionT = 0;
  AUDIO.setEnabled(false);
  state.muted = true;
  return true;
}

function makeRichTank() {
  state.coins = 268;
  state.food = 10;
  const add = (sp, opt) => addFishTo(state, sp, opt);
  state.fish = [];
  add('clown', { nickname: '橙橙', xp: 14, fullness: 88, coinTimer: 3.2, petCooldown: 4, x: 176, y: 124, quality: 'rare' });
  add('blue', { nickname: '蓝波', xp: 7, fullness: 82, coinTimer: 5.0, petCooldown: 8, x: 310, y: 106, quality: 'common' });
  add('yellow', { nickname: '金条', xp: 2, fullness: 84, coinTimer: 6.0, petCooldown: 9, x: 222, y: 152, quality: 'epic' });
  add('butterfly', { nickname: '蝶蝶', xp: 0, fullness: 80, coinTimer: 7.0, petCooldown: 10, x: 350, y: 142, quality: 'rare' });
  add('puffer', { nickname: '气气', xp: 25, fullness: 86, coinTimer: 8.0, petCooldown: 10, x: 118, y: 168, quality: 'legendary' });
  add('mandarin', { nickname: '彩虹', xp: 0, fullness: 82, coinTimer: 6.0, petCooldown: 10, x: 390, y: 172, quality: 'epic' });
  add('jelly', { nickname: '粉云', xp: 3, fullness: 84, coinTimer: 5.5, petCooldown: 10, x: 258, y: 80, quality: 'rare' });
  add('ray', { nickname: '蝠蝠', xp: 8, fullness: 85, coinTimer: 7.0, petCooldown: 10, x: 268, y: 196, quality: 'common' });
  add('lionfish', { nickname: '狮狮', xp: 9, fullness: 86, coinTimer: 7.5, petCooldown: 10, x: 98, y: 128, quality: 'rare' });
  add('lantern', { nickname: '灯灯', xp: 4, fullness: 84, coinTimer: 6.5, petCooldown: 10, x: 372, y: 86, quality: 'epic' });
  add('sunfish', { nickname: '圆圆', xp: 12, fullness: 88, coinTimer: 8.5, petCooldown: 10, x: 292, y: 156, quality: 'rare' });
  add('mermaid', { nickname: '汐汐', xp: 6, fullness: 90, coinTimer: 4.5, petCooldown: 10, x: 226, y: 106 });
  state.decor = emptyDecor();
  state.decorOwned = emptyDecor();
  for (const id of ['coral', 'kelp', 'bubbler', 'clam', 'carpet', 'iwagumi', 'holland', 'mossTree', 'driftwood', 'bigBranch', 'rockery', 'gundam']) { state.decor[id] = true; state.decorOwned[id] = true; }
  state.tutorialDone = true;
  state.totalFed = 38;
  state.totalPet = 26;
  state.totalCoins = 412;
}

function testHover(id) {
  // 根据热点区域把逻辑鼠标移过去（仅影响悬停高亮）
  const r = ui.hot.find((h) => h.id === id);
  if (r) { mouse.x = r.x + r.w / 2; mouse.y = r.y + r.h / 2; mouse.inside = true; }
}

async function boot() {
  const qBoot = new URLSearchParams(location.search);
  if (qBoot.get('hour') != null && Number.isFinite(Number(qBoot.get('hour')))) hourOverride = Number(qBoot.get('hour'));
  const sceneReady = WORLD.sceneReady || WORLD.ready;
  sceneReady.then(() => { if (!state) paintBootScene(); }).catch(() => paintBootScreen());
  await Promise.all([
    SP.playReady || SP.ready,
    sceneReady,
    SP.FISH.betta.playReady || SP.FISH.betta.ready,
    craft.ready,
  ]);
  if (!state) paintBootScene();
  api = window.aquarium || null;
  isDesktop = Boolean(api && api.isDesktop);
  if (isDesktop) document.body.classList.add('desktop');
  let info = {};
  if (api && api.info) {
    try { info = await api.info(); } catch { info = {}; }
  }
  isTest = Boolean(info.isTest);
  scenario = info.scenario || '';
  if (isTest) {
    await Promise.all([SP.ready, WORLD.ready, SP.FISH.betta.ready, SP.decorReady, craft.ready]);
  }
  desktopDev = isDesktop && !info.packaged;
  if (isDesktop) {
    desktopOnTop = info.alwaysOnTop !== false;
    desktopEdgeSnap = info.edgeSnap !== false;
  }
  desktopPrefs = info.preferences || {};
  if (isDesktop) syncCanvasResolution(info.screen && info.screen.width);
  else {
    syncCanvasResolution();
    requestAnimationFrame(() => syncCanvasResolution());
  }
  // 浏览器预览参数
  const q = new URLSearchParams(location.search);
  if (q.get('fresh') === '1' && (isTest || ['localhost','127.0.0.1'].includes(location.hostname))) {
    try { localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY+':backups'); localStorage.removeItem(SAVE_KEY+':events'); } catch {}
  }
  if (q.get('hour') != null && Number.isFinite(Number(q.get('hour')))) hourOverride = Number(q.get('hour'));
  if (q.get('scenario')) scenario = q.get('scenario');

  bindEvents();

  if (scenario === 'sheet') {
    await Promise.all([SP.ready, WORLD.ready, SP.FISH.betta.ready, SP.decorReady, craft.ready]);
    renderSheet();
    if (isTest && api && api.test) {
      await wait(300);
      await shot('sprite-sheet');
      await api.test.quit();
    }
    return;
  }

  window.AQTabs?.start(SAVE_KEY);
  state = loadState();
  resetRuntime();
  currentHour(); // 初始化
  light = WORLD.lightingAt(currentHour());
  resumeNests();
  if (storageNotice) addToast(storageNotice, 6);
  // 音频：默认开启（state.muted 为真则保持静音）
  AUDIO.init().catch(() => {});
  if (state.muted || window.AQTabs?.paused) AUDIO.setEnabled(false);
  window.AQTabs?.acquire();

  // 桌面端：托盘菜单的「玩法说明」/ 鼠标穿透状态同步
  if (isDesktop && api) {
    api.onOpenPanel((panel) => {
      if (editing) finishLayout(false);
      closeModal();
      if (panel === 'help') openHelp();
      if (panel === 'prefs') performAction('menu:prefs');
    });
    api.onClickThroughChanged((enabled) => {
      if (enabled) {
        addToast('鼠标穿透已开启 · 右键托盘图标可恢复', 3.0);
      } else if (ui.hover) {
        addToast('鼠标穿透已关闭', 1.6);
      }
    });
    if (api.onAlwaysOnTopChanged) {
      api.onAlwaysOnTopChanged((enabled) => {
        desktopOnTop = Boolean(enabled);
      });
    }
    if (api.onEdgeSnapChanged) {
      api.onEdgeSnapChanged((enabled) => {
        desktopEdgeSnap = Boolean(enabled);
      });
    }
    if (api.onDragSnap) {
      api.onDragSnap(applyDragSnapClasses);
    }
    if (api.onScaleChanged) {
      api.onScaleChanged((info) => {
        if (!info) return;
        if (typeof info.scale === 'number') desktopPrefs.scale = info.scale;
        if (info.resizing) {
          setResizeBadge(`${info.width} × ${info.height} · ${Math.round(info.scale * 100)}%`);
        } else {
          setResizeBadge('');
          syncCanvasResolution(info.width);
        }
      });
    }
  }

  if (isTest) {
    await new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.onload=resolve;script.onerror=reject;
      script.src='js/scenarios.js';document.head.appendChild(script);
    });
  }
  if (isTest && scenario === 'stress') {
    requestAnimationFrame(frame);
    await runStress();
    return;
  }
  // 测试模式：按场景自动验收
  if (isTest && scenario === 'all') {
    // 先启动绘制循环，再异步执行场景
    requestAnimationFrame(frame);
    runScenarioAll();
    return;
  }
  if (isTest && scenario === 'verify') {
    requestAnimationFrame(frame);
    runScenarioVerify();
    return;
  }
  if (isTest && scenario === 'reload') {
    requestAnimationFrame(frame);
    runScenarioReload();
    return;
  }
  if (isTest && scenario === 'hunger') {
    requestAnimationFrame(frame);
    runScenarioHunger();
    return;
  }
  if (isTest && scenario === 'eco') {
    requestAnimationFrame(frame);
    runScenarioEco();
    return;
  }
  if (isTest && scenario === 'nature') {
    requestAnimationFrame(frame);
    runScenarioNature();
    return;
  }

  requestAnimationFrame(frame);
  Promise.all([SP.ready, WORLD.ready, SP.FISH.betta.ready, SP.decorReady]).then(() => {
    if (layout && layout.invalidate) layout.invalidate();
  }).catch(() => {});

  if (isTest && scenario === 'initial') {
    await wait(900);
    await shot('initial');
    if (api && api.test) await api.test.quit();
  }
}

// 调试 / 自动化验收用的小把手（状态只读；动作仅影响当前本地游戏）
window.__aq = {
  get state() { return state; },
  get pellets() { return pellets; },
  get fxCoins() { return fxCoins; },
  get ui() { return ui; },
  toggleTestHover(id) { testHover(id); },
  audioState() { return AUDIO.debugState ? AUDIO.debugState() : null; },
  testShot: shot,
  // 测试：把指定品种（或全部）小鱼的断粮计时推进若干秒
  ageFish(sec, species) {
    for (const f of state.fish) {
      if (f.dead) continue;
      if (species && f.species !== species) continue;
      f.sinceFed = clamp(f.sinceFed + Number(sec || 0), 0, FEED_SECONDS);
      f.fullness = fullnessAt(f.sinceFed);
    }
  },
  // 测试：繁殖 / 出售 / 换缸 / 品质与售价
  // 繁殖 / 成长 / 捕食 / 出售 / 换缸 / 品质与售价（测试与调试用）
  breed(species, opt) { return startBreeding(species, opt || {}); },
  startBreeding(species, opt) { return startBreeding(species, opt || {}); },
  ageBreeding(sec) {
    for (const b of breedings.slice()) {
      b.age += Number(sec || 0);
      if (b.age >= b.dur) finishBreeding(b);
    }
    return breedings.length;
  },
  finishBreedingsNow() {
    const kids = [];
    while (breedings.length) {
      const b = breedings[0];
      b.age = b.dur;
      const child = finishBreeding(b);
      if (child) kids.push(child);
      if (breedings[0] === b) breedings.shift();
    }
    return kids;
  },
  get breedings() { return breedings; },
  ageGrowth(sec, species) {
    for (const f of state.fish.slice()) {
      if (f.dead) continue;
      if (species && f.species !== species) continue;
      const was = isGrown(f);
      f.grow = clamp((f.grow || 0) + Number(sec || 0), 0, GROW_SECONDS);
      if (!was && isGrown(f)) onFishGrown(f);
    }
    return state.fish.map((f) => ({ sp: f.species, grow: Math.round(f.grow * 10) / 10, grown: isGrown(f) }));
  },
  growthInfo(f) { return { stage: growthStage(f), factor: growthFactor(f), grown: isGrown(f), grow: f.grow }; },
  sellFish(f) { return sellFish(f); },
  sellPrice(f) { return sellPrice(f); },
  buyOrEquipTank(id) { return buyOrEquipTank(id); },
  buyFeeder() { return buyFeeder(); },
  feederInfo() { return { price: FEEDER_PRICE, interval: AUTO_FEED_INTERVAL, pellets: AUTO_FEED_PELLETS, owned: Boolean(state.autoFeeder), timer: state.feederTimer }; },
  ageFeeder(sec) {
    if (!state.autoFeeder) return { owned: false, timer: state.feederTimer, dropped: false };
    state.feederTimer -= Number(sec || 0);
    let dropped = false;
    if (state.feederTimer <= 0) { autoFeedNow(); dropped = true; }
    return { owned: true, timer: state.feederTimer, dropped };
  },
  forceMermaid(v) { mermaidRollOverride = v == null ? null : Boolean(v); },
  setAutoBreed(v) { autoBreedEnabled = v == null ? true : Boolean(v); },
  setAutoHunt(v) { autoHuntEnabled = v == null ? true : Boolean(v); },
  forceHunt(v) { huntRollOverride = v == null ? null : Boolean(v); },
  canEat(pred, prey) { return canEat(pred, prey); },
  hunt(pred, prey) { return startHunt(pred, prey); },
  eatPrey(pred, prey) { return eatPrey(pred, prey); },
  debugStats() { return { ...huntStats, breedings: breedings.length, autoBreed: autoBreedEnabled, autoHunt: autoHuntEnabled }; },
  get heartSwims() { return heartSwims; },
  startJoy(f, opt) { return startJoy(f, opt || {}); },
  joyInfo(f) { return f && f.joy ? { ...f.joy } : null; },
  ageHearts(sec) {
    for (const ev of heartSwims.slice()) {
      ev.age += Number(sec || 0);
      if (ev.age >= ev.dur) {
        endHeartSwim(ev);
        const i = heartSwims.indexOf(ev);
        if (i >= 0) heartSwims.splice(i, 1);
      }
    }
    return heartSwims.length;
  },
  setMouse(x, y) {
    mouse.x = x; mouse.y = y; mouse.inside = true;
    lastMouseInTank.x = x; lastMouseInTank.y = y; lastMouseInTank.ok = inTankView(x, y);
  },
  shopTabs: SHOP_TABS,
  speciesOrder: SPECIES_ORDER,
  constants: { FEED_SECONDS, BREED_DURATION, GROW_SECONDS, PREDATION_CHANCE, MERMAID_CHANCE, BREED_COOLDOWN, FISH_CAP, SPECIES_CAP, JOY_MAX_FISH, HEART_SWIM_SECONDS, FEEDER_PRICE, AUTO_FEED_INTERVAL, AUTO_FEED_PELLETS },
  qualities: QUALITIES,
  decorDefs: DECOR_DEFS,
  // 场景预览辅助
  resetFresh() { return resetToFresh(); },
  rich() {
    resetRuntime();
    state = newGameState();
    makeRichTank();
    hourOverride = 14;
    sessionT = 30;
    mouse.inside = false;
  },
  addFish(species, opt) { return addFishTo(state, species, opt || {}); },
  putFood,
  petFirstFish() { if (state.fish[0]) petFish(state.fish[0]); },
  pet(f) { if (f) petFish(f); },
  requestSell(f) { requestSell(f); },
  decorOwned(id) { return decorOwned(id); },
  sleep(ms) { return wait(ms); }, // 兼容旧测试脚本里的调试等待
  spawnNightChest(x, y, dir) { spawnChest(x, y, dir); },
  openChest() { return openChest(); },
  hitChestAt(x, y) { return hitChestAt(x, y); },
  chestInfo() { return { ...chest }; },
  ageChest(sec) {
    chest.timer -= Number(sec || 0);
    if (!chest.active && isNightTime() && chest.timer <= 0) spawnChest();
    return { ...chest };
  },
  touchCardRect() { return touchCardRect(ui.tappedFish); },
  openShop,
  closeModal,
  openHelp,
  openHudMenu() { openMenu(W - 160, 27, true); },
  closeMenu() { ui.menu = null; ui.menuRect = null; },
  clearHover() { ui.hoverLock = null; ui.hoverFish = null; ui.hoverTurtle = false; mouse.inside = false; },
  openContextMenu() { openMenu(330, 96, false); },
  setHour(h) { hourOverride = h; },
  spawnTurtle(x, y) { turtle.active = true; turtle.dir = 1; turtle.x = x ?? 90; turtle.y = y ?? 66; turtle.phase = 0.5; turtle.rewarded = false; },
  spawnCoin,
  lockHover(species) {
    ui.hoverLock = species || null;
    if (!species) mouse.inside = false;
    const target = state.fish.find((f) => f.species === species) || state.fish[0];
    if (!target) return null;
    target.tx = target.x; target.ty = target.y; target.vx = 0; target.vy = 0; target.retarget = 9; target.boost = 0;
    mouse.x = target.x; mouse.y = target.y; mouse.inside = true;
    return target.nickname;
  },
};

window.addEventListener('DOMContentLoaded', () => { /* scripts 在 body 末尾，直接启动 */ });
boot().catch((err) => {
  console.error('[摸鱼小缸] 启动失败', err);
  // 最简降级绘制，避免透明窗口完全空白
  ctx.fillStyle = '#0f3a50';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffe7a8';
  ctx.font = '16px "Microsoft YaHei", sans-serif';
  ctx.fillText('摸鱼小缸启动遇到问题，请查看日志。', 24, 130);
});
