/*
 * 摸鱼小缸 · 游戏主逻辑（UI 也为像素画布绘制）
 * ------------------------------------------------------------------
 * 玩法循环：点击水面投喂 → 小鱼游过来吃 → 吃饱后定时吐金币 → 在海底鱼店买新鱼和装饰。
 * 所有界面（HUD、商店、帮助、菜单、悬浮信息）都直接画在 480×270 画布上，
 * 这样在任何桌面分辨率下都能保持统一的像素颗粒感。
 */
(function () {
  'use strict';

  const canvas = document.getElementById('tank');
  const ctx = canvas.getContext('2d');
  const W = 480;
  const H = 270;
  // 美术风格：默认晴海绘卷；低多边形素材暂存保留，可在右键菜单 / ?art=lowpoly 切换
  const ART_STYLE = window.AQArtStyle || 'pixel';
  const IS_LOWPOLY = ART_STYLE !== 'pixel';
  const SMOOTH = IS_LOWPOLY;
  if (IS_LOWPOLY) {
    // 画布用 2 倍内部分辨率绘制（逻辑坐标仍为 480×270），文字与矢量边缘更清晰
    canvas.width = W * 2;
    canvas.height = H * 2;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
  }
  const FISH_CAP = 12;
  const SPECIES_CAP = 3;
  const SAVE_KEY = 'moyu-aquarium-save-v1';
  const FOOD_PERIOD = 6.5;
  let storageBlocked = false;
  let storageNotice = '';
  let breedScan = 0;
  let editing = null;
  let lowPower = false;
  let lastInput = 0;
  let desktopHidden = false;
  let pendingImport = null;
  let selectedBackup = 0;
  let desktopPrefs = {};
  let scoopTargets = [];
  let pendingPredator = null;
  let lastAutoFeed = new Set();
  const storage = window.AQStorage(SAVE_KEY, (d) => {
    if (!d || ![1, 2].includes(d.v ?? 1) || !Array.isArray(d.fish) || d.fish.length > FISH_CAP ||
      !Number.isFinite(d.coins) || !Number.isFinite(d.food)) return false;
    return d.fish.every(f => f && Object.hasOwn(SPECIES, f.species));
  });

  const FEED_SECONDS = 6 * 3600;   // 6 小时
  const HUNGER_LAST_CALL = FEED_SECONDS - 300; // 剩约 5 分钟时最后提醒一次
  // 商店设备：自动喂食器（界面开着时每 30 分钟自动撒一次鱼食）
  const FEEDER_PRICE = 500;
  const AUTO_FEED_INTERVAL = 1800; // 30 分钟
  const AUTO_FEED_PELLETS = 6;
  // 互动：开心时绕着鼠标快速游一圈 / 孵化后双亲一起游一个心形
  const JOY_MAX_FISH = 3;          // 同时最多几条鱼在绕鼠标转圈
  const JOY_CD_MIN = 9;            // 单条鱼两次转圈的最小间隔（秒）
  const JOY_CD_MAX = 15;
  const HEART_SWIM_SECONDS = 7;    // 孵化后双亲一起游心形的时长
  const HEART_LAG = 0.03;          // 两条鱼沿心形路径的前后间距（占整圈比例）
  const BREED_COOLDOWN = 150;      // 配对后父母需要休息 2 分 30 秒
  const BREED_MIN_FULLNESS = 40;   // 配对所需的最低饱食度
  const MERMAID_CHANCE = 0.01;     // 同种繁殖产出传说美人鱼的概率
  const BREED_DURATION = 12;       // 同种成鱼自动配对后的孕育时长（有孵化特效）
  const GROW_SECONDS = 60;         // 鱼宝宝从鱼苗长成成鱼需要 1 分钟
  const CREATURE_SCALE = 2 / 3; // 仅缩放缸内生物，保留原有觅食和繁殖距离。
  const FISH_SCALE = 0.8;          // 所有鱼的整体体型系数（1 = 原大小）
  const PREDATION_CHANCE = 0.22;   // 大型掠食鱼每次打量小鱼的出手概率
  const HUNT_CHECK_INTERVAL = 1.5; // 掠食判定间隔（秒）
  const HUNT_MAX_TIME = 7;         // 单次追猎最长时间
  const DEAD_HINT = '先点死鱼把它捞走，才能养新的小鱼～';
  // 鱼类品质：品质越高，出售价格越高（传说 = 6 倍）
  const QUALITIES = {
    common: { id: 'common', name: '普通', mult: 1, color: '#d6e6ea' },
    rare: { id: 'rare', name: '稀有', mult: 1.8, color: '#6fd0ff' },
    epic: { id: 'epic', name: '史诗', mult: 3.2, color: '#c89cff' },
    legendary: { id: 'legendary', name: '传说', mult: 6, color: '#ffd76a' },
  };
  const QUALITY_ORDER = ['common', 'rare', 'epic', 'legendary'];
  const SP = window.AQSprites;
  const WORLD = window.AQWorld;
  const ICONS = SP.ICONS;
  const DECOR_SPR = SP.DECOR;
  const LOW_ART = IS_LOWPOLY && SP.EXTRA ? SP.EXTRA : null;
  const AUDIO = window.AQAudio;
  const { clamp, hash2, newCanvas } = SP;
  // 缸体：海水只画在玻璃口（TANK_VIEW）里，其余部分是缸体 / 底柜
  const TANK_VIEW = WORLD.TANK_VIEW;
  const TANK_IDS = Object.keys(WORLD.TANKS);
  function tankStyle() {
    return WORLD.TANKS[(state && state.tank) || 'classic'] || WORLD.TANKS.classic;
  }

  // ------------------------------------------------------------------
  // 数据表
  // ------------------------------------------------------------------
  // size：体型等级（1 小 / 2 中小 / 3 大 / 4 巨型 / 5 超巨），掠食者体型至少大 2 档才能吞小鱼
  const SPECIES = {
    clown: { id: 'clown', name: '小丑鱼', price: 12, coin: 1, interval: 16, speed: 32, yMin: 62, yMax: 186, bobRate: 3.2, bobAmp: 1.2, rate: 7.2, size: 1, desc: '精力旺盛的贪吃鬼，哪儿有吃的就往哪儿冲。', names: ['橙橙', '小橘', '条条', '橘座'] },
    blue: { id: 'blue', name: '蓝吊', price: 20, coin: 1, interval: 17, speed: 29, yMin: 66, yMax: 184, bobRate: 2.6, bobAmp: 1.0, rate: 6.6, size: 1, desc: '记性不太好，但永远记得开饭时间。', names: ['蓝波', '海蓝', '蓝调', '小蓝'] },
    yellow: { id: 'yellow', name: '黄金吊', price: 20, coin: 1, interval: 16, speed: 25, yMin: 70, yMax: 180, bobRate: 2.1, bobAmp: 1.0, rate: 5.4, size: 1, desc: '明黄色的小太阳，游起来慢悠悠。', names: ['金条', '小黄', '柠柠', '元宝'] },
    butterfly: { id: 'butterfly', name: '蝴蝶鱼', price: 30, coin: 2, interval: 24, speed: 24, yMin: 62, yMax: 176, bobRate: 2.4, bobAmp: 0.9, rate: 5.0, size: 2, desc: '系着黑眼带的优雅舞者，喜欢啄啄珊瑚。', names: ['蝶蝶', '小斑', '舞舞', '白纱'] },
    puffer: { id: 'puffer', name: '河豚', price: 40, coin: 2, interval: 22, speed: 19, yMin: 84, yMax: 190, bobRate: 1.9, bobAmp: 1.3, rate: 4.6, size: 2, inedible: true, desc: '一摸就鼓成小球；有毒带刺，掠食者不敢吃它。', names: ['气气', '鼓鼓', '河河', '球球'] },
    angel: { id: 'angel', name: '神仙鱼', price: 52, coin: 2, interval: 20, speed: 20, yMin: 66, yMax: 178, bobRate: 1.8, bobAmp: 1.1, rate: 4.2, size: 2, desc: '高鳍长尾的皇家选手，游姿从容不迫。', names: ['皇叔', '仙仙', '高鳍', '小皇'] },
    seahorse: { id: 'seahorse', name: '海马', price: 62, coin: 3, interval: 24, speed: 15, yMin: 108, yMax: 188, bobRate: 1.5, bobAmp: 2.0, rate: 3.0, size: 2, desc: '喜欢贴在海草边发呆，尾巴卷卷的。', names: ['阿海', '卷卷', '小海', '慢慢'] },
    jelly: { id: 'jelly', name: '水母', price: 76, coin: 3, interval: 22, speed: 11, yMin: 64, yMax: 168, bobRate: 1.3, bobAmp: 2.8, rate: 2.6, size: 2, inedible: true, desc: '半透明的小夜灯，入夜后会发出柔和荧光，没人敢吃它。', names: ['粉云', '果冻', '灯灯', '软软'] },
    mandarin: { id: 'mandarin', name: '七彩麒麟鱼', price: 92, coin: 3, interval: 19, speed: 21, yMin: 86, yMax: 190, bobRate: 2.2, bobAmp: 1.0, rate: 6.2, size: 2, desc: '全身撞色花纹的「海底宝石」，少见又耀眼。', names: ['彩虹', '麒麟', '花花', '宝石'] },
    parrot: { id: 'parrot', name: '鹦嘴鱼', price: 74, coin: 3, interval: 20, speed: 22, yMin: 74, yMax: 184, bobRate: 2.2, bobAmp: 1.0, rate: 5.2, size: 2, desc: '蓝绿鳞身配粉橙鳍，爱用鹦鹉喙啃礁石海藻。', names: ['鹦鹦', '翡翠', '小鹦', '彩嘴'] },
    lantern: { id: 'lantern', name: '灯笼鱼', price: 148, coin: 4, interval: 21, speed: 15, yMin: 84, yMax: 178, bobRate: 1.6, bobAmp: 1.4, rate: 3.6, size: 2, desc: '头顶挂着一盏发光小灯笼，夜里像会游的灯。', names: ['灯灯', '小灯笼', '萤萤', '光光'] },
    ray: { id: 'ray', name: '鳐鱼', price: 118, coin: 4, interval: 22, speed: 25, yMin: 156, yMax: 196, bobRate: 1.2, bobAmp: 1.2, rate: 4.4, size: 4, desc: '贴着沙地滑翔的温柔大家伙，扇翅膀的节奏很治愈。', names: ['蝠蝠', '飞毯', '宽宽', '滑滑'] },
    lionfish: { id: 'lionfish', name: '狮子鱼', price: 86, coin: 3, interval: 21, speed: 18, yMin: 80, yMax: 186, bobRate: 1.7, bobAmp: 1.0, rate: 4.2, size: 3, predator: true, desc: '会追猎吞掉小很多的鱼；点它一下可吓停追猎。', names: ['狮狮', '条纹', '毒刺', '王者'] },
    eel: { id: 'eel', name: '电鳗', price: 176, coin: 5, interval: 24, speed: 19, yMin: 96, yMax: 188, bobRate: 2.6, bobAmp: 1.8, rate: 3.4, size: 3, predator: true, desc: '会追猎吞掉体型很小的鱼；点它一下可吓停追猎。', names: ['电电', '闪电', '长条', '滋滋'] },
    sunfish: { id: 'sunfish', name: '翻车鱼', price: 238, coin: 6, interval: 26, speed: 11, yMin: 112, yMax: 186, bobRate: 1.2, bobAmp: 1.6, rate: 2.4, size: 5, predator: true, desc: '会一口吞下小鱼的巨型呆萌大鱼；点它一下可吓停追猎。', names: ['圆圆', '呆呆', '大饼', '翻翻'] },
    mermaid: { id: 'mermaid', name: '美人鱼', price: 220, coin: 6, interval: 12, speed: 13, yMin: 76, yMax: 176, bobRate: 1.5, bobAmp: 2.2, rate: 3.4, size: 2, inedible: true, secret: true, desc: '传说品质的海底歌姬，只在同种小鱼自动配对时以 1% 概率诞生。', names: ['汐汐', '珍珠', '月歌', '海莉'] },
  };
  const SPECIES_ORDER = ['clown', 'blue', 'yellow', 'butterfly', 'puffer', 'angel', 'seahorse', 'jelly', 'mandarin', 'parrot', 'lantern', 'ray', 'lionfish', 'eel', 'sunfish'];
  const SHOP_SPECIES = SPECIES_ORDER; // 美人鱼不可购买，只通过繁殖获得
  const PREDATOR_IDS = SPECIES_ORDER.filter((id) => SPECIES[id].predator);

  // 装饰：全部重新设计，参考热门水草造景（沉木莫斯 / Iwagumi 岩组 / 荷兰草缸 / 假山叠石 / 模型入缸）
  const DECOR_DEFS = [
    { id: 'coral', name: '珊瑚花园', price: 26, desc: '鹿角珊瑚配管状珊瑚和海葵，礁石底座。' },
    { id: 'kelp', name: '海草森林', price: 30, desc: '高大的海带随水流摇摆，是小鱼的避风港。' },
    { id: 'bubbler', name: '气泡石', price: 34, desc: '咕噜咕噜不停冒泡，自带治愈白噪音。' },
    { id: 'clam', name: '珍珠贝', price: 46, desc: '半张着壳晒太阳，珍珠会一闪一闪发光。' },
    { id: 'carpet', name: '矮珍珠草毯', price: 78, desc: '一片会冒珍珠气泡的鲜绿草毯，铺在沙面上。' },
    { id: 'iwagumi', name: '石山岩组', price: 108, desc: '一大两小三块青龙石配草皮，经典 Iwagumi 岩组。' },
    { id: 'mossTree', name: '莫斯树桩', price: 128, desc: '老树桩顶着蓬松莫斯冠，气根垂在水中。' },
    { id: 'holland', name: '荷兰花圃', price: 148, desc: '红橙粉紫十丛有茎草，热闹的荷兰式草缸。' },
    { id: 'driftwood', name: '沉木拱桥', price: 168, desc: '深褐沉木盘成拱桥，枝头爬满亮绿莫斯。' },
    { id: 'bigBranch', name: '巨枝沉木', price: 198, desc: '斜贯鱼缸的粗壮沉木，多级大枝挂满莫斯。' },
    { id: 'rockery', name: '假山叠石', price: 238, desc: '三层叠石假山，带洞穴、小瀑布和苔藓。' },
    { id: 'gundam', name: '破碎高达', price: 298, desc: '半埋在沙里的机体残骸，锈蚀青苔，夜里电子眼还会发光。' },
  ];
  // 旧版已下架的造景：读档时按原价退还金币
  const LEGACY_DECOR_PRICES = { statue: 68, crownGrass: 128 };
  const DECOR_MAP = Object.fromEntries(DECOR_DEFS.map((d) => [d.id, d]));
  function emptyDecor() {
    const d = {};
    for (const def of DECOR_DEFS) d[def.id] = false;
    return d;
  }

  const LEVEL_XP = [0, 2, 6, 13, 24];
  const PET_TEXT = ['好舒服~', '咕噜咕噜', '再摸一下', '开心！', '喜欢你~', '嘿嘿'];
  const HUD_TIPS = { 'hud:shop': '海底鱼店', 'hud:sound': '音效', 'hud:menu': '菜单' };

  // ------------------------------------------------------------------
  // 运行时数据
  // ------------------------------------------------------------------
  let api = null;
  let isDesktop = false;
  let desktopOnTop = true; // 桌面端：鱼缸是否显示在桌面最上方（右键菜单可开关，主进程持久化）
  let isTest = false;
  let scenario = '';
  let fontOk = false;

  let state = null;
  const habitat = window.AQHabitat;
  const shrimp = habitat.shrimp(ART_STYLE === 'reef' ? 230 : 152);
  const layout = window.AQLayout.create({ state: () => state, ctx, world: WORLD, sprites: DECOR_SPR,
    text: txt, rect:pxRect, defs:DECOR_MAP });
  let t = 0;
  let sessionT = 0;
  let lastTs = 0;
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
  /** 饱食度 = 距离饿死还剩的比例（0~100），与 6 小时断粮倒计时一一对应 */
  function fullnessAt(sinceFed) {
    return clamp(100 * (1 - sinceFed / FEED_SECONDS), 0, 100);
  }

  function normalizeQuality(q, species) {
    if (species === 'mermaid') return 'legendary';
    return QUALITIES[q] ? q : 'common';
  }

  function rollBuyQuality() {
    const r = Math.random();
    if (r < 0.74) return 'common';
    if (r < 0.94) return 'rare';
    if (r < 0.99) return 'epic';
    return 'legendary';
  }

  function rollMermaid() {
    if (mermaidRollOverride != null) return mermaidRollOverride;
    return Math.random() < MERMAID_CHANCE;
  }

  /** 宝宝品质在父母较高品质附近浮动，偶尔变异升阶（普通<稀有<史诗，传说只属于美人鱼） */
  function rollChildQuality(qa, qb) {
    const base = Math.max(QUALITY_ORDER.indexOf(qa), QUALITY_ORDER.indexOf(qb), 0);
    const r = Math.random();
    let idx;
    if (r < 0.15) idx = base - 1;
    else if (r < 0.55) idx = base;
    else if (r < 0.85) idx = base + 1;
    else idx = base + 2;
    return QUALITY_ORDER[clamp(idx, 0, 2)];
  }

  function addFishTo(s, species, opt = {}) {
    const def = SPECIES[species];
    if (!def) return null;
    const owned = s.fish.filter((f) => f.species === species).length;
    const nickname = opt.nickname || def.names.find(name => !s.fish.some(f => f.nickname === name)) || def.name + (owned + 1) + '号';
    const startX = opt.x ?? rnd(80, 400);
    const startY = opt.y ?? rnd(Math.max(def.yMin, 96), Math.min(def.yMax, 172));
    const dead = Boolean(opt.dead);
    // 兼容测试场景传入 fullness：换算成已断粮秒数；新鱼默认刚吃饱和
    const sinceFed = dead
      ? FEED_SECONDS
      : clamp(opt.sinceFed ?? (opt.fullness != null ? (1 - opt.fullness / 100) * FEED_SECONDS : 0), 0, FEED_SECONDS);
    const f = {
      uid: opt.uid || globalThis.crypto?.randomUUID?.() || 'f' + Math.random().toString(36).slice(2) + Date.now().toString(36),
      parents: Array.isArray(opt.parents) ? opt.parents.filter(id => typeof id === 'string').slice(0, 2) : [],
      genes: window.AQHabitat.genes(opt.genes),
      born: Number.isFinite(opt.born) ? opt.born : Date.now(),
      coverTime: 0,
      species,
      nickname,
      quality: normalizeQuality(opt.quality, species),
      xp: opt.xp ?? 0,
      level: 1,
      sinceFed,
      fullness: dead ? 0 : fullnessAt(sinceFed),
      dead,
      deadT: 0,
      floatY: 60,
      driftSpeed: 0,
      driftDir: 1,
      warnedLast: false,
      breedCooldown: clamp(Number(opt.breedCooldown) || 0, 0, 600),
      grow: clamp(opt.grow != null ? (Number(opt.grow) || 0) : GROW_SECONDS, 0, GROW_SECONDS),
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
      faceHold: 0,
      coinTimer: opt.coinTimer ?? rnd(6, 12),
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
    s.fish.push(f);
    return f;
  }

  function levelFromXp(xp) {
    let lv = 1;
    for (let i = 1; i < LEVEL_XP.length; i++) if (xp >= LEVEL_XP[i]) lv = i + 1;
    return lv;
  }

  function newGameState() {
    const s = {
      layouts: [{}, {}, {}], layoutIndex: 0,
      coins: 15,
      food: 8,
      foodMax: 12,
      foodRegen: 0,
      fish: [],
      decor: emptyDecor(),       // 当前摆放在缸里的装饰（决定 +6% 吐币加成）
      decorOwned: emptyDecor(),  // 已购买的装饰（收起来后仍保留拥有权，可免费再摆上）
      tank: 'classic',
      tanks: ['classic'],
      autoFeeder: false,          // 是否已购买自动喂食器
      feederTimer: AUTO_FEED_INTERVAL, // 距离下次自动喂食的秒数
      muted: false,
      tutorialDone: false,
      totalFed: 0,
      totalPet: 0,
      totalCoins: 0,
    };
    const reef = ART_STYLE === 'reef';
    addFishTo(s, 'clown', { nickname: '橙橙', coinTimer: 4.5, petCooldown: 6, x: reef?134:190, y: reef?124:132 });
    addFishTo(s, 'blue', { nickname: '蓝波', coinTimer: 6.5, petCooldown: 10, x: reef?239:296, y: reef?78:108 });
    addFishTo(s, 'yellow', { nickname: '金条', coinTimer: 8.5, petCooldown: 12, x: reef?367:244, y: reef?120:164 });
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
      const s = newGameState();
      s.fish = [];
      s.layoutIndex = sanitizeInt(d.layoutIndex, 0, 2, 0);
      s.layouts = window.AQLayout.sanitize(d.layouts);
      s.nests = Array.isArray(d.nests) ? d.nests.slice(0, 6) : [];
      s.chestWait = Number.isFinite(d.chestWait) ? clamp(d.chestWait, 0, CHEST_INTERVAL) : CHEST_FIRST_DELAY;
      lowPower = Boolean(d.lowPower);
      s.coins = sanitizeInt(d.coins, 0, 9999999, 15);
      s.foodMax = 12;
      s.food = sanitizeInt(d.food, 0, s.foodMax, 8);
      s.foodRegen = clamp(Number(d.foodRegen) || 0, 0, 10);
      s.muted = Boolean(d.muted);
      s.tanks = Array.isArray(d.tanks) ? d.tanks.filter((id) => TANK_IDS.includes(id)) : [];
      if (!s.tanks.includes('classic')) s.tanks.unshift('classic');
      const savedTank = TANK_IDS.includes(d.tank) ? d.tank : 'classic';
      if (!s.tanks.includes(savedTank)) s.tanks.push(savedTank);
      s.tank = savedTank;
      s.autoFeeder = Boolean(d.autoFeeder);
      const savedFeederTimer = Number(d.feederTimer);
      s.feederTimer = s.autoFeeder
        ? (Number.isFinite(savedFeederTimer) ? clamp(savedFeederTimer, 1, AUTO_FEED_INTERVAL) : AUTO_FEED_INTERVAL)
        : AUTO_FEED_INTERVAL;
      s.tutorialDone = Boolean(d.tutorialDone);
      s.totalFed = sanitizeInt(d.totalFed, 0, 999999, 0);
      s.totalPet = sanitizeInt(d.totalPet, 0, 999999, 0);
      s.totalCoins = sanitizeInt(d.totalCoins, 0, 9999999, 0);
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
      if (decorRefund > 0) s.coins = Math.min(9999999, s.coins + decorRefund);
      if (Array.isArray(d.fish)) {
        for (const rawF of d.fish.slice(0, FISH_CAP)) {
          if (!rawF || !SPECIES[rawF.species]) continue;
          if (rawF.species !== 'mermaid' && s.fish.filter((f) => f.species === rawF.species).length >= SPECIES_CAP) continue;
          const xp = sanitizeInt(rawF.xp, 0, 999, 0);
          // 旧存档没有 sinceFed：给新规则一整个 6 小时期限，不在读档瞬间饿死
          const savedSince = rawF.sinceFed != null ? clamp(Number(rawF.sinceFed) || 0, 0, FEED_SECONDS - 1) : 0;
          const f = addFishTo(s, rawF.species, {
            uid: typeof rawF.uid === 'string' && rawF.uid && !s.fish.some(f => f.uid === rawF.uid) ? rawF.uid : undefined,
            parents: rawF.parents, genes: rawF.genes, born: rawF.born,
            nickname: typeof rawF.nickname === 'string' && rawF.nickname ? rawF.nickname.slice(0, 10) : undefined,
            xp,
            sinceFed: savedSince,
            dead: Boolean(rawF.dead),
            quality: rawF.quality,
            grow: rawF.grow != null ? clamp(Number(rawF.grow) || 0, 0, GROW_SECONDS) : GROW_SECONDS,
            breedCooldown: sanitizeInt(rawF.breedCooldown, 0, 600, 0),
            coinTimer: clamp(Number(rawF.coinTimer) || rnd(5, 11), 1.5, 40),
            petCooldown: clamp(Number(rawF.petCooldown) || 0, 0, 60),
          });
          if (f) f.level = levelFromXp(xp);
        }
      }
      // 空缸是合法状态。跨会话只累计离线秒数和未满一份的余数。
      const elapsed = clamp((Date.now() - (Number(d.lastSeen) || Date.now())) / 1000, 0, 86400);
      const seconds = elapsed + s.foodRegen;
      s.food = Math.min(s.foodMax, s.food + Math.floor(seconds / FOOD_PERIOD));
      s.foodRegen = s.food < s.foodMax ? seconds % FOOD_PERIOD : 0;
      return s;
    } catch {
      storageBlocked = true;
      storageNotice = '存档无法读取，已保护原档。可在设置中导入备份';
      return newGameState();
    }
  }

  function snapshot() {
    return {
        v: 2, lowPower, layouts: state.layouts, layoutIndex: state.layoutIndex,
        chestWait: chest.active ? CHEST_FIRST_DELAY : chest.timer,
        nests: breedings.filter(b => state.fish.includes(b.a) && state.fish.includes(b.b) && !b.a.dead && !b.b.dead)
          .map(b => ({ a: b.a.uid, b: b.b.uid, age: b.age, mermaid: b.mermaid, x: b.x, y: b.y })),
        coins: state.coins,
        food: state.food,
        foodRegen: state.foodRegen,
        decor: state.decor,
        decorOwned: state.decorOwned,
        tank: state.tank || 'classic',
        tanks: state.tanks || ['classic'],
        autoFeeder: Boolean(state.autoFeeder),
        feederTimer: Math.round(clamp(Number(state.feederTimer) || 0, 0, AUTO_FEED_INTERVAL) * 10) / 10,
        muted: state.muted,
        tutorialDone: state.tutorialDone,
        totalFed: state.totalFed,
        totalPet: state.totalPet,
        totalCoins: state.totalCoins,
        lastSeen: Date.now(),
        fish: state.fish.map((f) => ({
          uid: f.uid, genes: f.genes, parents: f.parents, born: f.born,
          species: f.species, nickname: f.nickname, quality: f.quality, xp: f.xp,
          fullness: Math.round(f.fullness * 10) / 10,
          sinceFed: Math.round(f.sinceFed * 10) / 10, dead: Boolean(f.dead),
          grow: Math.round(f.grow * 10) / 10,
          breedCooldown: Math.round(f.breedCooldown * 10) / 10,
          coinTimer: Math.round(f.coinTimer * 10) / 10, petCooldown: Math.round(f.petCooldown * 10) / 10,
        })),
    };
  }

  function saveNow() {
    if (!state || storageBlocked) return;
    saveTimer = 0;
    try {
      storage.write(snapshot());
      saveDirty = false;
    } catch {
      if (!storageNotice) addToast('保存失败，请到设置导出存档', 4);
      storageNotice = '无法保存，请先导出存档';
      saveDirty = true;
    }
  }

  function resumeNests() {
    for (const n of state.nests || []) {
      if (!n || fishCount() + breedings.length >= FISH_CAP) continue;
      const a = state.fish.find(f => f.uid === n.a), b = state.fish.find(f => f.uid === n.b);
      if (!a || !b || a === b || a.dead || b.dead || a.species !== b.species ||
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
  function coinInterval(f) {
    const def = SPECIES[f.species];
    let iv = def.interval / (1 + 0.06 * decorCount());
    if (f.level >= 4) iv *= 0.9;
    return iv;
  }
  function coinValue(f) {
    const def = SPECIES[f.species];
    return def.coin + (f.level >= 3 ? 1 : 0) + (f.level >= 5 ? 1 : 0);
  }

  function qualityOf(f) { return QUALITIES[f && f.quality] || QUALITIES.common; }

  /** 出售价 = 基础价 × 品质倍率（普通1 / 稀有1.8 / 史诗3.2 / 传说6）× 等级加成 */
  function sellPrice(f) {
    if (!f || f.dead) return 0;
    if (!isGrown(f)) return 0; // 鱼苗/幼鱼还在长大，暂不出售
    const def = SPECIES[f.species];
    if (!def) return 0;
    const q = qualityOf(f);
    return Math.max(1, Math.round(def.price * q.mult * (0.55 + 0.1 * (Math.max(1, f.level) - 1))));
  }

  // ------------------------------------------------------------------
  // 生长：鱼宝宝 1 分钟从鱼苗长成成鱼
  // ------------------------------------------------------------------
  function growthPercent(f) {
    return clamp((f.grow != null ? f.grow : GROW_SECONDS) / GROW_SECONDS, 0, 1);
  }
  /** 体型缩放：鱼苗 0.34 → 成鱼 1.0，随时间平滑长大 */
  function growthFactor(f) {
    const g = growthPercent(f);
    if (g >= 1) return 1;
    return 0.34 + 0.66 * (1 - Math.pow(1 - g, 1.35));
  }
  function isGrown(f) {
    return Boolean(f) && (f.grow != null ? f.grow : GROW_SECONDS) >= GROW_SECONDS - 0.001;
  }
  function growthStage(f) {
    const g = f.grow != null ? f.grow : GROW_SECONDS;
    if (g >= GROW_SECONDS) return '成鱼';
    if (g < 20) return '鱼苗';
    if (g < 42) return '幼鱼';
    return '少年鱼';
  }

  // ------------------------------------------------------------------
  // 繁殖：不在商店里，缸里同种两条成鱼会自动看对眼
  //   追求/孕育（12 秒，有爱心光环与进度）→ 孵化宝宝（鱼苗，1 分钟长大）
  //   每次配对有 1% 概率孵出传说品质美人鱼
  // ------------------------------------------------------------------
  function breedingFor(species) {
    return breedings.find((b) => b.species === species) || null;
  }
  function breedReadyFish(species) {
    return state.fish.filter(
      (f) => f.species === species && !f.dead && isGrown(f) && f.breedCooldown <= 0 && f.fullness >= BREED_MIN_FULLNESS
        && f.coverTime <= 0 && !['heart', 'joy', 'hunt', 'seek'].includes(f.state)
    );
  }
  /** 检查并开始一窝：只有在缸里同种成鱼 ≥2、没有死鱼、有位置、父母不饿不累时才会触发 */
  function startBreeding(species, opt = {}) {
    const def = SPECIES[species];
    if (!def || def.secret) return null;
    if (breedingFor(species)) return null;
    if (deadFishCount() > 0) return null;
    const aliveOfSpecies = state.fish.filter((f) => f.species === species && !f.dead).length;
    if (!opt.force && aliveOfSpecies >= SPECIES_CAP) return null;
    if (fishCount() + breedings.length >= (opt.force ? FISH_CAP + 4 : FISH_CAP)) return null;
    const ready = breedReadyFish(species);
    if (opt.a && opt.b) {
      // 手动指定的一对（测试用）
    } else if (ready.length < 2) return null;
    let a = opt.a, b = opt.b;
    if (!a || !b) {
      let bestD = Infinity;
      for (let i = 0; i < ready.length; i++) {
        for (let j = i + 1; j < ready.length; j++) {
          const d = dist2(ready[i].x, ready[i].y, ready[j].x, ready[j].y);
          if (d < bestD) { bestD = d; a = ready[i]; b = ready[j]; }
        }
      }
    }
    if (!a || !b) return null;
    a.breedCooldown = BREED_COOLDOWN;
    b.breedCooldown = BREED_COOLDOWN;
    for (const p of [a, b]) { p.joy = null; p.heartEv = null; }
    a.state = 'breed'; b.state = 'breed';
    a.pellet = null; b.pellet = null;
    a.huntTarget = null; b.huntTarget = null; a.huntTimer = 0; b.huntTimer = 0;
    a.happyTimer = 1.6; b.happyTimer = 1.6;
    a.boost = 1.0; b.boost = 1.0;
    const mx = clamp((a.x + b.x) / 2, TANK_VIEW.x + 58, TANK_VIEW.x + TANK_VIEW.w - 58);
    const my = clamp((a.y + b.y) / 2, TANK_VIEW.y + 58, 176);
    const ev = {
      species, x: mx, y: my, age: 0,
      dur: opt.dur != null ? Number(opt.dur) : BREED_DURATION,
      a, b,
      mermaid: opt.mermaid != null ? Boolean(opt.mermaid) : rollMermaid(),
      pulse: 0.25,
    };
    breedings.push(ev);
    huntStats.breedingStarted += 1;
    for (const p of [a, b]) {
      for (let i = 0; i < 2; i++) spawnHeart(p.x + rnd(-10, 10), p.y - 14 - i * 4, { size: i === 0 ? 12 : 9 });
      spawnBubble(p.x + rnd(-6, 6), p.y - 10, { size: 8 });
    }
    spawnSparkles(mx, my - 4, 10, 22, { size: 9 });
    addFloat(mx, my - 30, '配对成功!', ev.mermaid ? '#ffe36a' : '#ffb3cf');
    addToast(`${a.nickname} 和 ${b.nickname} 看对眼了～正在孕育小宝宝（约 ${Math.ceil(ev.dur)} 秒）`, 2.8);
    AUDIO.sfx('breed');
    markDirty();
    return ev;
  }

  /** 孕育完成：在小窝处孵化鱼苗（未长大的鱼苗不能出售、不能配对） */
  function finishBreeding(ev) {
    if (!ev) return null;
    const idx = breedings.indexOf(ev);
    if (idx < 0) return null;
    breedings.splice(idx, 1);
    const a = ev.a, bp = ev.b;
    if (a && a.state === 'breed') { a.state = 'wander'; a.retarget = 0; }
    if (bp && bp.state === 'breed') { bp.state = 'wander'; bp.retarget = 0; }
    if (!a || !bp || a.dead || bp.dead || !state.fish.includes(a) || !state.fish.includes(bp)) return null;
    if (fishCount() >= FISH_CAP) return null;
    const species = ev.species;
    const def = SPECIES[species];
    if (!ev.mermaid && speciesCount(species) >= SPECIES_CAP) return null;
    const isMermaid = Boolean(ev.mermaid);
    const childSpecies = isMermaid ? 'mermaid' : species;
    const quality = isMermaid ? 'legendary' : rollChildQuality(a.quality, bp.quality);
    const mx = clamp(ev.x + rnd(-8, 8), TANK_VIEW.x + 42, TANK_VIEW.x + TANK_VIEW.w - 42);
    const my = clamp(ev.y + rnd(-4, 4), 82, 178);
    const child = addFishTo(state, childSpecies, {
      genes: window.AQHabitat.inherit(a.genes, bp.genes), parents: [a.uid, bp.uid],
      x: mx, y: my, quality, grow: 0,
      coinTimer: rnd(6, 10), petCooldown: rnd(6, 12), breedCooldown: 0,
    });
    if (!child) return null;
    // 孵化后双亲一起绕着宝宝游一个心形（7 秒），游完再各自散开
    for (const p of [a, bp]) {
      if (p.huntTarget) { p.huntTarget = null; p.huntTimer = 0; }
      p.boost = 1.2;
    }
    startHeartSwim(a, bp, ev.x, ev.y);
    huntStats.births += 1;
    // 孵化特效：一簇气泡 + 爱心 + 星屑
    for (let i = 0; i < 9; i++) spawnBubble(mx + rnd(-16, 16), my + rnd(-8, 10), { size: pick([6, 8, 10]), vy: -rnd(22, 40), wob: rnd(3, 6) });
    for (let i = 0; i < 4; i++) spawnHeart(mx + rnd(-12, 12), my - 10 - i * 3, { size: i === 0 ? 12 : 9 });
    if (isMermaid) {
      for (let i = 0; i < 26; i++) spawnSparkles(mx + rnd(-28, 28), my + rnd(-22, 18), 1, 6, { size: pick([7, 9, 11]) });
      addFloat(mx, my - 30, '传说诞生！', '#ffe36a', 14);
      addFloat(child.x, child.y - 44, '美人鱼宝宝', '#ffd0e0');
      addToast(`传说降临！${a.nickname} 和 ${bp.nickname} 孵出了美人鱼宝宝「${child.nickname}」！1 分钟后长大`, 4.2);
      AUDIO.sfx('legend');
    } else {
      spawnSparkles(mx, my - 4, 12, 22, { size: 9 });
      const qn = QUALITIES[child.quality].name;
      addFloat(child.x, child.y - 24, `宝宝诞生! ${qn}`, QUALITIES[child.quality].color);
      addToast(`${a.nickname} 和 ${bp.nickname} 的宝宝「${child.nickname}」（${qn}·${def.name}）孵化了，1 分钟后长大～`, 3.2);
      if (child.quality === 'epic' || child.quality === 'legendary') AUDIO.sfx('levelup');
      else AUDIO.sfx('breed');
    }
    ui.shopMsg = null;
    markDirty();
    saveNow();
    return child;
  }

  /** 每帧推进：检查自动配对、孕育计时与孵化 */
  function updateBreeding(dt) {
    breedScan -= dt;
    if (autoBreedEnabled && breedScan <= 0) {
      breedScan = 0.25;
      for (const species of SPECIES_ORDER) {
        if (fishCount() + breedings.length >= FISH_CAP || deadFishCount()) break;
        startBreeding(species);
      }
    }
    for (let i = breedings.length - 1; i >= 0; i--) {
      const b = breedings[i];
      if (!b) continue;
      // 父母被卖 / 被吃 / 被捞走 / 死掉 → 这窝中止
      if (!b.a || !b.b || b.a.dead || b.b.dead || !state.fish.includes(b.a) || !state.fish.includes(b.b)) {
        if (b.a && b.a.state === 'breed') { b.a.state = 'wander'; b.a.retarget = 0; }
        if (b.b && b.b.state === 'breed') { b.b.state = 'wander'; b.b.retarget = 0; }
        breedings.splice(i, 1);
        continue;
      }
      b.age += dt;
      b.pulse -= dt;
      if (b.pulse <= 0) {
        b.pulse = rnd(0.42, 0.7);
        const col = b.mermaid ? '#ffe36a' : '#ffb3cf';
        spawnHeart(b.x + rnd(-20, 20), b.y + rnd(-10, 8), { size: pick([9, 12]), vx: rnd(-5, 5), vy: -rnd(10, 20) });
        if (Math.random() < 0.6) spawnBubble(b.x + rnd(-16, 16), b.y + rnd(-6, 8), { size: pick([6, 8]), vy: -rnd(12, 22), wob: rnd(2, 4) });
        spawnSparkles(b.x + rnd(-18, 18), b.y + rnd(-10, 10), 1, 3, { size: pick([5, 7]), color: col });
        if (Math.random() < 0.4) addFloat(b.x + rnd(-12, 12), b.y - 30, '♥', col, 10);
      }
      if (b.age >= b.dur) finishBreeding(b);
    }
  }

  // ------------------------------------------------------------------
  // 捕食：体型大 ≥2 档的掠食鱼有概率追猎并吞掉小鱼
  //   河豚 / 水母 / 美人鱼不可吞，掠食鱼之间也互不吞食
  // ------------------------------------------------------------------
  function canEat(pred, prey) {
    if (!pred || !prey || pred === prey) return false;
    if (pred.dead || prey.dead || prey.coverTime > 0) return false;
    if (!state.fish.includes(pred) || !state.fish.includes(prey)) return false;
    const pd = SPECIES[pred.species], qd = SPECIES[prey.species];
    if (!pd || !qd || !pd.predator) return false;
    if (qd.secret || qd.inedible || qd.predator) return false;
    if (prey.species === pred.species) return false;
    return (pd.size || 1) >= (qd.size || 1) + 2;
  }

  function eatPrey(pred, prey) {
    if (!canEat(pred, prey)) return false;
    const idx = state.fish.indexOf(prey);
    if (idx < 0) return false;
    const pd = SPECIES[pred.species], qd = SPECIES[prey.species];
    state.fish.splice(idx, 1);
    pred.xp += 2;
    pred.sinceFed = 0;
    pred.fullness = 100;
    pred.warnedLast = false;
    pred.happyTimer = 1.4;
    pred.boost = 1.0;
    pred.state = 'wander';
    pred.huntTarget = null;
    pred.huntTimer = 0;
    pred.retarget = 0;
    pred.huntCd = rnd(44, 62);
    huntStats.eaten += 1;
    // 吞食特效：气泡、碎屑、星屑与提示
    for (let i = 0; i < 8; i++) spawnBubble(pred.x + rnd(-10, 12), pred.y + rnd(-8, 8), { size: pick([6, 8, 10]), vy: -rnd(20, 36), wob: rnd(3, 6) });
    for (let i = 0; i < 5; i++) spawnPuffs(pred.x + rnd(-6, 6), pred.y + rnd(-3, 3), 1, pick(['#ffd9a0', '#ff9d8c', '#e8f4f6']));
    spawnSparkles(pred.x, pred.y - 4, 4, 12, { size: 7 });
    addFloat(pred.x, pred.y - 26, '一口吞掉!', '#ff9d8c');
    addToast(`⚠ ${pred.nickname}（${pd.name}）吞掉了 ${prey.nickname}（${qd.name}）！大型鱼和体型小的鱼混养要小心…`, 3.6);
    AUDIO.sfx('chomp');
    const newLv = levelFromXp(pred.xp);
    if (newLv > pred.level) {
      pred.level = newLv;
      addFloat(pred.x, pred.y - 44, '升级!', '#ffd23f');
    }
    if (ui.hoverFish === prey) { ui.hoverFish = null; ui.hoverFishAt = t; }
    if (ui.hoverLock === prey.species && !state.fish.some((f) => f.species === prey.species)) ui.hoverLock = null;
    markDirty();
    saveNow();
    return true;
  }

  function startHunt(pred, prey) {
    if (!canEat(pred, prey)) return false;
    if (pred.dead || pred.state === 'hunt' || pred.state === 'breed' || pred.state === 'seek' || pred.state === 'joy' || pred.state === 'heart') return false;
    pred.state = 'hunt';
    pred.huntTarget = prey;
    pred.huntTimer = HUNT_MAX_TIME;
    pred.pellet = null;
    pred.retarget = 0;
    huntStats.started += 1;
    addFloat(pred.x, pred.y - 26, '狩猎!', '#ff9d8c');
    AUDIO.sfx('hunt');
    return true;
  }

  /** 每帧：推进追猎计时，并按概率发现猎物 */
  function updatePredation(dt) {
    for (const f of state.fish) {
      if (f.dead) continue;
      if (f.huntCd > 0) f.huntCd = Math.max(0, f.huntCd - dt);
      if (f.state === 'hunt') {
        f.huntTimer -= dt;
        const prey = f.huntTarget;
        const invalid = !prey || prey.dead || !state.fish.includes(prey) || f.huntTimer <= 0;
        if (invalid) {
          f.state = 'wander';
          f.retarget = 0;
          f.huntTarget = null;
          f.huntTimer = 0;
          f.huntCd = Math.max(f.huntCd, rnd(18, 28));
        }
      }
    }
    if (!autoHuntEnabled) return;
    huntRollAcc += dt;
    if (huntRollAcc < HUNT_CHECK_INTERVAL) return;
    huntRollAcc = 0;
    for (const f of state.fish) {
      if (f.dead) continue;
      const def = SPECIES[f.species];
      if (!def || !def.predator) continue;
      if (f.state !== 'wander' || f.huntCd > 0 || !isGrown(f)) continue;
      // 在附近找最合适的小鱼（体型差 ≥2、可吞食）
      let best = null, bestD = 120 * 120;
      for (const o of state.fish) {
        if (!canEat(f, o)) continue;
        const d = dist2(f.x, f.y, o.x, o.y);
        if (d < bestD) { bestD = d; best = o; }
      }
      if (!best) continue;
      const appetite = clamp((100 - f.fullness) / 35, 0, 1);
      const roll = huntRollOverride != null ? huntRollOverride : Math.random() < PREDATION_CHANCE * appetite;
      if (roll) startHunt(f, best);
      else f.huntCd = rnd(2.5, 4.5);
    }
  }

  /** 出售一条存活的小鱼：品质越高价格越高，金币立即入账 */
  function sellFish(f) {
    if (!f) return 0;
    const idx = state.fish.indexOf(f);
    if (idx < 0) return 0;
    if (f.dead) {
      notify('死鱼卖不出价钱，先点它捞走吧～', 'error');
      AUDIO.sfx('deny');
      return 0;
    }
    if (!isGrown(f)) {
      notify(`${f.nickname} 还是${growthStage(f)}，等它长大成鱼（${Math.ceil(GROW_SECONDS - f.grow)} 秒）再卖吧～`, 'error');
      AUDIO.sfx('deny');
      return 0;
    }
    const price = sellPrice(f);
    const q = qualityOf(f);
    const def = SPECIES[f.species];
    state.fish.splice(idx, 1);
    state.coins += price;
    state.totalCoins += price;
    if (ui.sellConfirm === f.uid) ui.sellConfirm = null;
    if (ui.tappedFish === f) ui.tappedFish = null;
    ui.coinPulse = 1;
    for (let i = 0; i < 6; i++) spawnSparkles(f.x, f.y - 6, 1, 14, { size: pick([7, 9]) });
    for (let i = 0; i < 3; i++) spawnBubble(f.x + rnd(-8, 8), f.y - 6, { size: pick([6, 8]), vy: -rnd(18, 30) });
    addFloat(f.x, f.y - 24, `+${price} 金币`, '#ffe36a');
    notify(`已出售 ${f.nickname}（${q.name}·${def.name}），入账 +${price} 金币`, 'ok');
    AUDIO.sfx('sell');
    if (ui.hoverFish === f) { ui.hoverFish = null; ui.hoverFishAt = t; }
    if (ui.hoverLock === f.species) ui.hoverLock = null;
    markDirty();
    saveNow();
    return price;
  }

  /** 商店鱼缸页：已拥有则换上，未拥有则购买并换上 */
  function buyOrEquipTank(id) {
    const style = WORLD.TANKS[id];
    if (!style) return false;
    if (!state.tanks.includes(id)) {
      if (state.coins < style.price) {
        notify(`金币还差 ${style.price - state.coins} 枚，多摸摸小鱼或出售小鱼吧～`, 'error');
        AUDIO.sfx('deny');
        return false;
      }
      state.coins -= style.price;
      state.tanks.push(id);
      notify(`买下了「${style.name}」并换上啦！`, 'ok');
      AUDIO.sfx('buy');
    } else {
      if (state.tank === id) {
        notify(`现在用的就是「${style.name}」～`, 'ok');
        AUDIO.sfx('click');
        return true;
      }
      notify(`已换上「${style.name}」`, 'ok');
      AUDIO.sfx('click');
    }
    state.tank = id;
    ui.coinPulse = 0;
    markDirty();
    saveNow();
    return true;
  }

  /** 自动喂食器：500 金币买断；已安装后点击只提示状态 */
  function buyFeeder() {
    if (state.autoFeeder) {
      notify(`自动喂食器运行中 · 距离下次喂食还有 ${fmtLeft(state.feederTimer)}`, 'info');
      AUDIO.sfx('click');
      return false;
    }
    if (state.coins < FEEDER_PRICE) {
      notify(`自动喂食器还差 ${FEEDER_PRICE - state.coins} 枚金币，多摸摸小鱼或出售小鱼吧～`, 'error');
      AUDIO.sfx('deny');
      return false;
    }
    state.coins -= FEEDER_PRICE;
    state.autoFeeder = true;
    state.feederTimer = AUTO_FEED_INTERVAL;
    markDirty();
    saveNow();
    AUDIO.sfx('buy');
    spawnSparkles(feederPos().x + 10, feederPos().y + 14, 8, 18, { size: 7 });
    notify('自动喂食器安装好啦！界面开着时每 30 分钟自动喂一次鱼～', 'ok');
    return true;
  }

  // ------------------------------------------------------------------
  // 文本 / 面板绘制
  // ------------------------------------------------------------------
  function fontStr(size) {
    if (IS_LOWPOLY) {
      // 低多边形风格使用现代无衬线字体，不加载像素字体
      return `${IS_LOWPOLY ? '500 ' : ''}${size}px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Segoe UI", sans-serif`;
    }
    return `${size}px ${fontOk ? 'FusionPixel, ' : ''}"Microsoft YaHei", "PingFang SC", sans-serif`;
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

  /** 切角像素矩形：用两个交叠矩形做出 45° 像素切角 */
  function shadeColor(hex, amt) {
    if (typeof hex !== 'string' || hex[0] !== '#' || (hex.length !== 7 && hex.length !== 4)) return hex;
    let h = hex.slice(1);
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    const to = amt >= 0 ? 255 : 0;
    const k = Math.abs(amt);
    const r = Math.round(((n >> 16) & 255) * (1 - k) + to * k);
    const g = Math.round(((n >> 8) & 255) * (1 - k) + to * k);
    const b = Math.round((n & 255) * (1 - k) + to * k);
    return `rgb(${r},${g},${b})`;
  }

  function pxRect(x, y, w, h, color, cut = 0) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    if (w <= 0 || h <= 0) return;
    ctx.fillStyle = color;
    if (IS_LOWPOLY) {
      if (cut <= 0) { ctx.fillRect(x, y, w, h); return; }
      const r = Math.min(w / 2, h / 2, Math.max(2, cut * 2));
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fill();
      return;
    }
    const c = Math.min(cut, Math.floor(w / 2), Math.floor(h / 2));
    if (c <= 0) { ctx.fillRect(x, y, w, h); return; }
    ctx.fillRect(x + c, y, w - 2 * c, h);
    ctx.fillRect(x, y + c, w, h - 2 * c);
  }

  function panel(x, y, w, h, opt = {}) {
    const fill = opt.fill || '#0b2a3b';
    const border = opt.border || '#05111d';
    const cut = opt.cut ?? 3;
    const shadow = opt.shadow !== false;
    if (IS_LOWPOLY) {
      // 低多边形风格：圆润玻璃卡片 + 柔和投影 + 纵向渐变
      const r = Math.min(w / 2, h / 2, Math.max(6, cut * 2.2));
      if (shadow) {
        ctx.save();
        ctx.shadowColor = 'rgba(2,8,18,0.50)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetY = 5;
        ctx.fillStyle = border;
        ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = border;
        ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
      }
      const g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, shadeColor(fill, 0.13));
      g.addColorStop(0.45, fill);
      g.addColorStop(1, shadeColor(fill, -0.14));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.roundRect(x + 1.6, y + 1.6, w - 3.2, h - 3.2, Math.max(0, r - 1.6)); ctx.fill();
      if (opt.hi !== false) {
        ctx.strokeStyle = 'rgba(180,240,255,0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(x + 2.6, y + 2.6, w - 5.2, h - 5.2, Math.max(0, r - 2.4)); ctx.stroke();
      }
      return;
    }
    if (shadow) pxRect(x + 3, y + 4, w, h, 'rgba(2,8,18,0.42)', cut);
    pxRect(x, y, w, h, border, cut);
    pxRect(x + 2, y + 2, w - 4, h - 4, fill, Math.max(0, cut - 1));
    if (opt.hi !== false) {
      ctx.fillStyle = 'rgba(165,235,248,0.22)';
      ctx.fillRect(x + cut + 1, y + 2, w - 2 * cut - 2, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      ctx.fillRect(x + cut + 1, y + h - 3, w - 2 * cut - 2, 1);
    }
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
    if (!ui.modal && !ui.menu && mouse.inside && mouse.y > 32) {
      hf = hitFishAt(mouse.x, mouse.y);
    }
    if (hf !== ui.hoverFish) {
      ui.hoverFish = hf;
      ui.hoverFishAt = t;
    }
    ui.hoverTurtle = !ui.modal && !ui.menu && mouse.inside && mouse.y > 32 && !hf && hitTurtleAt(mouse.x, mouse.y);
    ui.hoverChest = !ui.modal && !ui.menu && mouse.inside && mouse.y > 32 && !hf && !ui.hoverTurtle && hitChestAt(mouse.x, mouse.y);
  }

  function fishDrawScale(f) {
    return (f.dead ? 1 : growthFactor(f)) * FISH_SCALE * f.genes.size *
      (SP.FISH[f.species].displayScale || 1) * CREATURE_SCALE;
  }

  function fishInset(f) {
    const sp=SP.FISH[f.species];
    return sp.w * Math.max(1,fishDrawScale(f)) + 4;
  }

  function hitFishAt(x, y) {
    for (let i = fishOrder.length - 1; i >= 0; i--) {
      const f = fishOrder[i];
      const sp = SP.FISH[f.species];
      const puff = !f.dead && f.species === 'puffer' && f.puffTimer > 0;
      const g = fishDrawScale(f);
      const hw = (puff ? 32 : sp.w) * 0.95 * g;
      const hh = (puff ? 32 : sp.h) * 0.82 * g;
      const bob = f.dead ? 0 : fishBob(f) * g;
      const dx = (x - f.x) / Math.max(8, hw);
      const dy = (y - (f.y + bob)) / Math.max(8, hh);
      if (dx * dx + dy * dy <= 1) return f;
    }
    return null;
  }

  function hitTurtleAt(x, y) {
    if (!turtle.active) return false;
    const bob = Math.sin(t * 1.6 + turtle.phase) * 2;
    const dx = (x - turtle.x) / (36 * CREATURE_SCALE);
    const dy = (y - (turtle.y + bob)) / (22 * CREATURE_SCALE);
    return dx * dx + dy * dy <= 1;
  }

  function fishBob(f) {
    return Math.round(Math.sin(t * 2.5 + f.phase) * 1.1);
  }

  // ------------------------------------------------------------------
  // 粒子与提示
  // ------------------------------------------------------------------
  function addToast(text, dur = 2.2) {
    toasts.push({ text, life: dur, dur });
    if (toasts.length > 3) toasts.shift();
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

  function spawnBubble(x, y, opt = {}) {
    particles.push({
      type: 'bubble', baseX: x, x, y,
      vy: opt.vy ?? -rnd(18, 34), wob: opt.wob ?? rnd(3.5, 8), phase: rnd(0, 6.28),
      size: opt.size ?? pick([6, 8, 8, 10, 10, 12]), age: 0, life: opt.life ?? rnd(3.5, 7),
    });
  }

  function spawnHeart(x, y, opt = {}) {
    particles.push({
      type: 'heart', baseX: x, x, y,
      vx: opt.vx ?? rnd(-8, 8), vy: opt.vy ?? -rnd(15, 26), wob: rnd(2, 5), phase: rnd(0, 6.28),
      size: opt.size ?? 9, age: 0, life: opt.life ?? rnd(0.9, 1.4),
    });
  }

  function spawnSparkles(x, y, n = 4, spread = 14, opt = {}) {
    for (let i = 0; i < n; i++) {
      particles.push({
        type: 'sparkle', baseX: x + rnd(-spread, spread), baseY: y + rnd(-spread * 0.7, spread * 0.7),
        x: 0, y: 0, vx: rnd(-5, 5), vy: rnd(-14, -3), g: rnd(4, 12),
        size: opt.size ?? pick([5, 7, 7, 9]), age: 0, life: rnd(0.4, 0.8),
      });
    }
  }

  function spawnPuffs(x, y, n = 4, color = '#f2d89b') {
    for (let i = 0; i < n; i++) {
      particles.push({
        type: 'puff', x: x + rnd(-3, 3), y: y + rnd(-1, 1), vx: rnd(-14, 14), vy: rnd(-16, -4),
        size: pick([1, 2]), color, age: 0, life: rnd(0.35, 0.7),
      });
    }
  }

  function spawnMote() {
    particles.push({
      type: 'mote', baseX: rnd(28, 452), baseY: rnd(50, 205), x: 0, y: 0,
      vy: rnd(2, 6), wob: rnd(4, 12), phase: rnd(0, 6.28),
      color: pick(['#a9efff', '#fff0a8', '#ffc0ef']), alpha: rnd(0.5, 0.95),
      size: pick([1, 2]), age: 0, life: rnd(3.2, 5.6),
    });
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
          p.x = p.baseX + Math.sin(p.age * 2.4 + p.phase) * p.wob;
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
      if (alive) particles[w++] = p;
    }
    particles.length = w;
  }

  // ------------------------------------------------------------------
  // 金币特效
  // ------------------------------------------------------------------
  function spawnCoin(x, y, value) {
    // 收益发生时结算，金币飞行动画可以被中断。
    state.coins += value;
    state.totalCoins += value;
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
        const dur = 0.62;
        const u = clamp(c.t / dur, 0, 1);
        const e = u * u * (3 - 2 * u);
        c.x = c.sx + (15 - c.sx) * e;
        c.y = c.sy + (15 - c.sy) * e - Math.sin(u * Math.PI) * (10 + (c.phase % 7));
        if (u >= 1) {
          c.dead = true;
          ui.coinPulse = 1;
          if (t - coinSfxAt > 0.09) { AUDIO.sfx('coin'); coinSfxAt = t; }
          spawnSparkles(16, 15, 3, 7);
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
    let w = 0;
    for (let i = 0; i < toasts.length; i++) {
      toasts[i].life -= dt;
      if (toasts[i].life > 0) toasts[w++] = toasts[i];
    }
    toasts.length = w;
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
    for (let i = 0; i < AUTO_FEED_PELLETS; i++) {
      const target = queue[i];
      spawnPelletAt(target ? target.x + rnd(-8,8) : 50 + i*68, dropY + rnd(0,8));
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

  function assignFeeders() {
    if (pellets.length === 0) return;
    for (const p of pellets) {
      if (p.dead) continue;
      if (state.fish.some(f => !f.dead && f.state === 'seek' && f.pellet === p)) continue;
      const reserved = p.forFish && !p.forFish.dead && state.fish.includes(p.forFish) && p.age < 15 && p.life > 28;
      let best, score = Infinity;
      for (const f of state.fish) {
        if (f.dead || f.state !== 'wander' || f.coverTime > 0 || (reserved && p.forFish !== f)) continue;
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
    // 吃到一口就回满，并重新开始 6 小时断粮倒计时
    f.sinceFed = 0;
    f.fullness = 100;
    f.warnedLast = false;
    f.xp += 1;
    f.happyTimer = 0.8;
    f.boost = 0.4;
    state.totalFed += 1;
    state.tutorialDone = true;
    markDirty();
    addFloat(f.x, f.y - 26, '+1', '#ffe9a0');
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
    // 吃到鱼食很开心：绕着鼠标转一圈
    startJoy(f);
  }

  /** 超过 6 小时没吃到鱼食：小鱼饿死，肚皮朝上漂到水面附近，等玩家点击捞走 */
  function killFish(f) {
    if (f.dead) return;
    f.dead = true;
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
    addFloat(f.x, f.y - 26, '饿死了…', '#ff9d8c');
    addToast(`${f.nickname}（${SPECIES[f.species].name}）超过 6 小时没吃东西，饿死了…点击它把死鱼捞走`, 3.4);
    AUDIO.sfx('dead');
    markDirty();
  }

  /** 死鱼：肚皮朝上慢慢浮到水面附近，随水轻漂 */
  function updateDeadFish(f, dt) {
    f.deadT += dt;
    const halfW = SP.FISH[f.species].w + 6;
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

  function onFishGrown(f) {
    const def = SPECIES[f.species];
    addFloat(f.x, f.y - 28, '长大了!', '#9ff0b9');
    spawnSparkles(f.x, f.y - 6, 8, 18, { size: pick([7, 9]) });
    for (let i = 0; i < 2; i++) spawnHeart(f.x + rnd(-8, 8), f.y - 14 - i * 4, { size: 9 });
    addToast(`${f.nickname}（${def.name}）长大了！现在可以出售或配对繁殖啦`, 2.6);
    AUDIO.sfx('levelup');
    markDirty();
  }

  function updateFish(f, dt) {
    if (f.dead) {
      updateDeadFish(f, dt);
      return;
    }
    const def = SPECIES[f.species];
    f.petCooldown = Math.max(0, f.petCooldown - dt);
    f.breedCooldown = Math.max(0, f.breedCooldown - dt);
    f.happyTimer = Math.max(0, f.happyTimer - dt);
    f.boost = Math.max(0, f.boost - dt);
    f.joyCd = Math.max(0, (f.joyCd || 0) - dt);

    // 生长：鱼苗 → 幼鱼 → 少年鱼 → 成鱼（共 1 分钟）
    if (!isGrown(f)) {
      f.grow = Math.min(GROW_SECONDS, f.grow + dt);
      if (isGrown(f)) onFishGrown(f);
    }

    if (f.puffTimer > 0) {
      f.puffTimer -= dt;
      if (f.puffTimer <= 1.2 && f.puffTimer + dt > 1.2) {
        spawnBubble(f.x, f.y - 12, { size: 8 });
      }
      if (f.puffTimer < 0) f.puffTimer = 0;
    }

    // 饥饿：距上次吃到鱼食越久饱食度越低，6 小时（21600 秒）整耗尽即饿死
    f.sinceFed = Math.min(FEED_SECONDS + 1, f.sinceFed + dt);
    f.fullness = fullnessAt(f.sinceFed);
    if (f.sinceFed >= FEED_SECONDS) {
      killFish(f);
      return;
    }
    if (!f.warnedLast && f.sinceFed >= HUNGER_LAST_CALL) {
      f.warnedLast = true;
      addToast(`${f.nickname} 饿得发晕啦！约 ${fmtHuman(FEED_SECONDS - f.sinceFed)}内再不喂就会饿死…`, 2.8);
      AUDIO.sfx('deny');
    }

    const puffed = f.species === 'puffer' && f.puffTimer > 0;
    const grown = isGrown(f);
    let speed = def.speed * (puffed ? 0.5 : 1) * (f.fullness < 25 ? 0.75 : 1) * (f.boost > 0 ? 1.25 : 1) * (grown ? 1 : 0.82);
    if (f.genes.temper === '活泼') speed *= 1.12;
    let tx = f.x, ty = f.y;
    if (f.coverTime > 0) {
      const refuge = layout.refuge(f);
      f.coverTime = refuge && refuge.distance <= refuge.radius + 5 ? Math.max(0,f.coverTime-dt) : 0;
      if (f.coverTime > 0) {
        f.x += (refuge.x - f.x) * dt * 1.6;
        f.y += (refuge.y - f.y) * dt * 1.6;
        f.vx = f.vy = 0;
        return;
      }
      f.retarget = 0;
    }

    // 追食目标失效：回到闲游
    if (f.state === 'seek' && (!f.pellet || f.pellet.dead)) {
      f.state = 'wander';
      f.pellet = null;
      f.retarget = 0;
    }

    // 被掠食者盯上：小鱼进入逃命（提高速度并背向捕食者）
    let fleeing = false;
    let hunter = null;
    for (const o of state.fish) {
      if (o !== f && !o.dead && o.state === 'hunt' && o.huntTarget === f) { fleeing = true; hunter = o; break; }
    }
    if (fleeing && (f.state === 'seek' || f.state === 'wander' || f.state === 'joy' || f.state === 'heart')) {
      // 被盯上了：放弃转圈 / 心形巡游，先逃命
      if (f.joy) { f.joy = null; f.joyCd = Math.max(f.joyCd || 0, 4); }
      f.heartEv = null;
      f.state = 'wander';
      f.pellet = null;
      f.retarget = 0.25;
    }

    if (f.state === 'hunt') {
      const prey = f.huntTarget;
      if (!prey || prey.dead || !state.fish.includes(prey)) {
        f.state = 'wander';
        f.huntTarget = null;
        f.huntTimer = 0;
        f.retarget = 0;
      } else {
        tx = prey.x;
        ty = prey.y;
        speed = Math.max(def.speed * 2.6, 22) * (f.fullness < 25 ? 0.85 : 1);
      }
    }
    if (f.state === 'breed') {
      const ev = breedingFor(f.species);
      if (!ev || (ev.a !== f && ev.b !== f)) {
        f.state = 'wander';
        f.retarget = 0;
      } else {
        // 两条亲鱼绕着爱巢缓缓打转守候
        const side = ev.a === f ? -1 : 1;
        tx = ev.x + side * 35 + Math.cos(t * 2.1 + f.phase) * 3;
        ty = ev.y - 5 + Math.sin(t * 1.7 + f.phase) * 4;
        speed = Math.max(13, def.speed * 1.1);
      }
    }
    if (f.state === 'joy') {
      const j = f.joy;
      if (!j) { f.state = 'wander'; f.retarget = 0; }
      else {
        const c = joyCenter();
        const hw = SP.FISH[f.species].w + 4;
        let tcx = j.cx, tcy = j.cy;
        if (c) { tcx = c.x; tcy = c.y; }
        // 圆心夹在缸内：整圈都不会游出玻璃
        tcx = clamp(tcx, TANK_VIEW.x + j.r + hw, TANK_VIEW.x + TANK_VIEW.w - j.r - hw);
        tcy = clamp(tcy, TANK_VIEW.y + 18 + j.r * 0.78, 190 - j.r * 0.78);
        // 圆心柔和地追着鼠标，而不是死死绑在鼠标上：轨迹更顺滑自然
        const follow = 1 - Math.exp(-dt * 3.4);
        j.cx += (tcx - j.cx) * follow;
        j.cy += (tcy - j.cy) * follow;
        j.age += dt;
        const u = clamp(j.age / j.dur, 0, 1);
        // 缓起缓收的角速度 + 从当前远近平滑收拢到绕圈半径 + 轻微摆动，避免机械正圆
        const prog = u - (0.5 / (Math.PI * 2)) * Math.sin(Math.PI * 2 * u);
        j.ang = j.ang0 + j.dir * Math.PI * 2 * prog;
        const rb = smoothStep(0, 0.32, u);
        const wob = Math.sin(j.ang * 2 + j.phase) * 1.6 * Math.sin(Math.PI * u);
        const rr = j.r0 + (j.r - j.r0) * rb + wob;
        tx = j.cx + Math.cos(j.ang) * rr;
        ty = j.cy + Math.sin(j.ang) * rr * 0.78;
        speed = Math.max(def.speed * 3, 72);
        j.trail -= dt;
        if (j.trail <= 0) {
          j.trail = 0.2;
          spawnHeart(f.x + rnd(-4, 4), f.y - 8, { size: pick([7, 9]), life: rnd(0.7, 1.1) });
          if (Math.random() < 0.5) spawnSparkles(f.x, f.y - 4, 1, 6, { size: 5 });
        }
        if (j.age >= j.dur) endJoy(f);
      }
    }
    if (f.state === 'heart') {
      const ev = f.heartEv;
      if (!ev || (ev.a !== f && ev.b !== f)) { f.state = 'wander'; f.heartEv = null; f.retarget = 0; }
      else {
        // 沿磨圆后的心形平滑曲线前进：两端稍缓，中段轻快；两条鱼一左一右并排而非简单缩放
        const u = clamp(ev.age / ev.dur, 0, 1);
        const base = u - (0.45 / (Math.PI * 2)) * Math.sin(Math.PI * 2 * u);
        const lag = f === ev.a ? 0 : HEART_LAG;
        const s = (base - lag) * ev.dir;
        const pt = heartPoint(ev, s, { x: 0, y: 0 });
        const eps = 0.004 * (ev.dir >= 0 ? 1 : -1);
        const pt2 = heartPoint(ev, s + eps, { x: 0, y: 0 });
        const pt1 = heartPoint(ev, s - eps, { x: 0, y: 0 });
        let dxn = pt2.x - pt1.x, dyn = pt2.y - pt1.y;
        const nl = Math.hypot(dxn, dyn) || 1;
        const nx = -dyn / nl, ny = dxn / nl; // 垂直于游动方向的并排法线
        const lane = (f === ev.a ? -1 : 1) * 3.4;
        const pathX = pt.x + nx * lane, pathY = pt.y + ny * lane;
        // 开场从配对结束时的位置缓缓并入心形轨迹，不瞬移也不生硬拐弯
        const p0 = f === ev.a ? ev.p0a : ev.p0b;
        const w = smoothStep(0, ev.enter, ev.age);
        tx = p0.x + (pathX - p0.x) * w;
        ty = p0.y + (pathY - p0.y) * w;
        speed = Math.max(def.speed * 2.2, 58);
      }
    }
    if (f.state === 'seek' && f.pellet && !f.pellet.dead) {
      const p = f.pellet;
      tx = p.x;
      ty = Math.min(p.y - 4, WORLD.sandTop(p.x) - 9);
      speed *= 1.8;
    } else if (f.state === 'wander' && fleeing && hunter) {
      let ax = 0, ay = 0;
      for (const o of state.fish) {
        if (o === f || o.dead || o.state !== 'hunt' || o.huntTarget !== f) continue;
        const ox = f.x - o.x, oy = f.y - o.y;
        const ol = Math.hypot(ox, oy) || 1;
        const w0 = 1 / Math.max(20, ol);
        ax += (ox / ol) * w0;
        ay += (oy / ol) * w0;
      }
      const al = Math.hypot(ax, ay) || 1;
      tx = f.x + (ax / al) * 70;
      ty = f.y + (ay / al) * 46;
      const refuge = layout.refuge(f);
      if (refuge && refuge.distance < (!grown ? 280 : 155)) {
        tx = refuge.x; ty = refuge.y;
        if (refuge.distance <= refuge.radius) {
          for (const o of state.fish) if (o.huntTarget === f) {
            o.huntTarget = null; o.state = 'wander'; o.huntCd = rnd(18,28); o.huntTimer = 0;
          }
          f.coverTime = 5;
          spawnBubble(f.x, f.y-8, {size:8});
          return;
        }
        speed *= 1.35;
      }
      speed *= f.genes.temper === '胆小' ? 1.24 : 1.06;
    } else if (f.state === 'wander') {
      f.retarget -= dt;
      const dTarget = Math.hypot(f.tx - f.x, f.ty - f.y);
      if (f.retarget <= 0 || dTarget < 9) {
        chooseWanderTarget(f, def);
        f.retarget = rnd(2.0, 5.2);
      }
      habitat.school(state.fish, f, dt, mouse);
      tx = f.tx;
      ty = f.ty;
    } else if (f.state === 'seek') {
      f.state = 'wander';
    }

    if (f.state === 'joy' || f.state === 'heart') {
      // 特殊巡游：比例逼近目标点并限速，不走鱼群避让与边界回推，保证轨迹就是完整的圆 / 心形
      const halfW = fishInset(f);
      const gain = 9;
      let wx = (tx - f.x) * gain, wy = (ty - f.y) * gain;
      const ws = Math.hypot(wx, wy);
      const cap = Math.max(speed * 1.6, 60);
      if (ws > cap) { wx *= cap / ws; wy *= cap / ws; }
      const kk = Math.min(1, dt * 14);
      f.vx += (wx - f.vx) * kk;
      f.vy += (wy - f.vy) * kk;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.x = clamp(f.x, TANK_VIEW.x + halfW, TANK_VIEW.x + TANK_VIEW.w - halfW);
      f.y = clamp(f.y, TANK_VIEW.y + 12, Math.min(204, WORLD.sandTop(f.x) - 11));
      if (Math.abs(f.vx) > 2.8) {
        const dir = f.vx > 0 ? 1 : -1;
        if (dir !== f.facing) {
          f.faceHold += dt;
          if (f.faceHold > 0.09) { f.facing = dir; f.faceHold = 0; }
        } else f.faceHold = 0;
      }
      return;
    }

    let dx = tx - f.x;
    let dy = ty - f.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;

    // 鱼与鱼之间保持一点私人空间（横向椭圆避让：鱼身宽、高度矮，所以横向让得更开）
    // 掠食鱼扑向目标猎物时不避让，否则会被「私人空间」推得永远咬不到
    for (const o of state.fish) {
      if (o === f || o.dead || o.coverTime > 0) continue;
      if ((f.state === 'hunt' && f.huntTarget === o) || (fleeing && o === hunter)) continue;
      const ox = f.x - o.x;
      const oy = f.y - o.y;
      const span = SP.FISH[f.species].w * growthFactor(f) + SP.FISH[o.species].w * growthFactor(o);
      const nx = ox / clamp(span*0.95, 22, 72);
      const ny = oy / clamp(span*0.6, 16, 40);
      const d2 = nx * nx + ny * ny;
      if (d2 < 1 && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const w = (1 - d) * 0.95;
        dx += (nx / d) * w;
        dy += (ny / d) * w * 0.7;
      }
    }

    // 边界柔性回推：按每种鱼的绘制半宽留出玻璃壁厚度，别让鱼身被缸体切掉
    const halfW = fishInset(f);
    const minX = TANK_VIEW.x + halfW, maxX = TANK_VIEW.x + TANK_VIEW.w - halfW;
    if (f.x < minX) dx += (minX - f.x) * 0.09;
    if (f.x > maxX) dx -= (f.x - maxX) * 0.09;
    const topMin = Math.max(def.yMin, TANK_VIEW.y + 16);
    if (f.y < topMin) dy += (topMin - f.y) * 0.1;
    if (f.state !== 'seek' && f.y > def.yMax) dy -= (f.y - def.yMax) * 0.1;

    const dl = Math.hypot(dx, dy);
    if (dl > 1.55) { dx /= dl; dy /= dl; }
    const stateSeek = f.state === 'seek';
    const k = Math.min(1, dt * (stateSeek ? 5.2 : 2.2));
    let dvx = dx * speed;
    let dvy = dy * speed;
    if (f.state === 'wander' && !fleeing) {
      dvy += Math.sin(t * def.bobRate + f.phase) * def.bobAmp * (def.speed * 0.32);
    }
    f.vx += (dvx - f.vx) * k;
    f.vy += (dvy - f.vy) * k;
    f.x += f.vx * dt;
    f.y += f.vy * dt;

    // 硬边界（同样给玻璃壁留出鱼身宽度）
    f.x = clamp(f.x, TANK_VIEW.x + halfW, TANK_VIEW.x + TANK_VIEW.w - halfW);
    const lowLimit = f.state === 'seek' && f.pellet ? Math.min(WORLD.sandTop(f.x) - 6, TANK_VIEW.y + TANK_VIEW.h - 22) : Math.min(204, WORLD.sandTop(f.x) - 11);
    if (f.y > lowLimit) { f.y = lowLimit; if (f.vy > 0) f.vy *= -0.25; }
    f.y = Math.max(TANK_VIEW.y + 12, f.y);

    // 朝向：短暂保持，避免原地抖动
    if (Math.abs(f.vx) > 2.8) {
      const dir = f.vx > 0 ? 1 : -1;
      if (dir !== f.facing) {
        f.faceHold += dt;
        if (f.faceHold > 0.09) { f.facing = dir; f.faceHold = 0; }
      } else f.faceHold = 0;
    }

    // 掠食者追上猎物 → 一口吞掉
    if (f.state === 'hunt' && f.huntTarget && !f.huntTarget.dead) {
      const prey = f.huntTarget;
      const psp = SP.FISH[prey.species];
      const reach = Math.max(8, (psp ? psp.w : 20) * growthFactor(prey) * FISH_SCALE * 0.55);
      if (dist2(f.x, f.y, prey.x, prey.y) <= reach * reach) {
        eatPrey(f, prey);
        return;
      }
    }

    // 吃到了鱼食！
    if (f.state === 'seek' && f.pellet && !f.pellet.dead) {
      const p = f.pellet;
      const d2 = dist2(f.x, f.y + 2, p.x, p.y - 2);
      if (d2 <= 15 * 15) {
        eatPellet(f, p);
      }
    }

    // 吃饱并成鱼后定时吐金币
    if (isGrown(f) && f.fullness >= 45) {
      f.coinTimer -= dt;
      if (f.coinTimer <= 0) {
        f.coinTimer = coinInterval(f) * rnd(0.9, 1.12);
        spawnCoin(f.x + f.facing * rnd(2, 8), f.y - 14, coinValue(f));
        if (Math.random() < 0.55) spawnBubble(f.x + rnd(-6, 6), f.y - 10, { size: 6, vy: -rnd(16, 26) });
      }
    } else {
      f.coinTimer = Math.max(f.coinTimer, 1.4);
    }

    // 偶尔吐个小泡泡
    f.bubbleTimer -= dt;
    if (f.bubbleTimer <= 0) {
      f.bubbleTimer = rnd(6, 12);
      spawnBubble(f.x + f.facing * (SP.FISH[f.species].w * 0.7), f.y - 6, { size: pick([6, 6, 8]), vy: -rnd(12, 22), wob: rnd(2, 5) });
    }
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
    if (f?.coverTime > 0) return false;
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
      requestLabel({
        kind: 'mini', x: ev.cx, y: ev.cy - 13.6 * ev.k - 20,
        w: Math.max(18, Math.ceil(measureText(label)) + 8), h: 17, priority: 7,
        text: label, bg: '#4b1b32', border: '#04111c', color: '#ffe1ee',
      });
    }
  }

  function chooseWanderTarget(f, def) {
    // 默认闲游范围略收进玻璃壁，鱼身不会贴着木框
    const inset = SP.FISH[f.species].w + 12;
    let xMin = TANK_VIEW.x + inset, xMax = TANK_VIEW.x + TANK_VIEW.w - inset, yMin = Math.max(def.yMin, TANK_VIEW.y + 22), yMax = def.yMax;
    if (f.species === 'ray') {
      xMin = 70; xMax = W - 70; yMin = Math.max(def.yMin, 160); yMax = def.yMax + 4;
    } else if (f.species === 'jelly') {
      xMin = 60; xMax = W - 60;
    } else if (f.species === 'seahorse') {
      xMin = 48; xMax = W - 48; yMin = Math.max(def.yMin, 112); yMax = def.yMax - 4;
    } else if (f.species === 'mermaid') {
      xMin = 72; xMax = W - 72; yMin = Math.max(def.yMin, 78); yMax = def.yMax - 4;
    }
    if (xMax < xMin + 20) { const mid = (xMin + xMax) / 2; xMin = mid - 10; xMax = mid + 10; }
    // 随机取 6 个候选点，优先选择离其他小鱼最远的一处，让鱼群自然散开不扎堆
    let bestX = rnd(xMin, xMax), bestY = rnd(yMin, yMax), bestScore = -1;
    for (let k = 0; k < 6; k++) {
      const cx = rnd(xMin, xMax);
      const cy = rnd(yMin, yMax);
      let nearest = 1e9;
      for (const o of state.fish) {
        if (o === f) continue;
        const d = Math.hypot(o.x - cx, (o.y - cy) * 1.35);
        if (d < nearest) nearest = d;
      }
      if (nearest > bestScore) { bestScore = nearest; bestX = cx; bestY = cy; }
    }
    f.tx = bestX;
    f.ty = bestY;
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
    state.tutorialDone = true;
    for (let i = 0; i < 3; i++) {
      spawnHeart(f.x + rnd(-10, 10), f.y - 14 - i * 3, { size: i === 0 ? 12 : 9 });
    }
    spawnSparkles(f.x, f.y - 8, 3, 12);
    let gotCoin = false;
    if (f.petCooldown <= 0) {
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
  function updateTurtle(dt) {
    if (!turtle.active) {
      turtle.timer -= dt;
      if (turtle.timer <= 0) {
        turtle.active = true;
        turtle.dir = Math.random() < 0.5 ? 1 : -1;
        turtle.x = turtle.dir > 0 ? -48 : W + 48;
        turtle.y = rnd(60, 82);
        turtle.speed = rnd(13, 17);
        turtle.phase = rnd(0, 6.28);
        turtle.rewarded = false;
      }
      return;
    }
    turtle.x += turtle.dir * turtle.speed * dt;
    turtle.y += Math.sin(t * 0.7 + turtle.phase) * 2.0 * dt;
    if ((turtle.dir > 0 && turtle.x > W + 52) || (turtle.dir < 0 && turtle.x < -52)) {
      turtle.active = false;
      turtle.timer = rnd(42, 78);
    }
  }

  function drawTurtle() {
    if (!turtle.active) return;
    const sp = SP.FISH.turtle;
    const idx = sp.lookup[((Math.floor(t * 4.6 + turtle.phase * 3) % 4) + 4) % 4];
    const dw = sp.w * 2, dh = sp.h * 2;
    const bob = Math.round(Math.sin(t * 1.6 + turtle.phase) * 2);
    const cxp = Math.round(turtle.x), cyp = Math.round(turtle.y + bob);
    ctx.save();
    ctx.translate(cxp, cyp);
    ctx.scale(turtle.dir * CREATURE_SCALE, CREATURE_SCALE);
    ctx.drawImage(sp.frames[idx], -Math.floor(dw / 2), -Math.floor(dh / 2), dw, dh);
    ctx.restore();
  }

  // ------------------------------------------------------------------
  // 夜晚小事件：偶尔飘来的发光宝箱（沿用海龟访客的出现方式）
  // ------------------------------------------------------------------
  const CHEST_SPR = (IS_LOWPOLY && LOW_ART && LOW_ART.chest) ? LOW_ART.chest : (() => {
    const p = new SP.Painter(28, 22);
    // 箱盖拱形
    p.rect(4, 3, 20, 4, '#b96b2d');
    p.rect(5, 2, 18, 2, '#d58a3f');
    p.rect(6, 1, 16, 1, '#e8a556');
    p.rect(7, 3, 8, 1, '#f1bb6c');
    // 箱身
    p.rect(3, 11, 22, 9, '#7a451d');
    p.rect(4, 12, 20, 7, '#8f5324');
    p.rect(4, 17, 20, 2, '#6a3a17');
    // 金色竖带
    p.rect(6, 4, 2, 16, '#f2c23e');
    p.rect(6, 4, 1, 16, '#ffe98a');
    p.rect(20, 4, 2, 16, '#f2c23e');
    p.rect(20, 4, 1, 16, '#ffe98a');
    // 盖缝金边
    p.rect(3, 10, 22, 2, '#ffd24a');
    p.rect(3, 10, 22, 1, '#fff0a4');
    // 锁扣
    p.rect(12, 9, 4, 6, '#f2c23e');
    p.rect(13, 10, 2, 3, '#6b3d12');
    p.rect(13, 12, 2, 2, '#fff0a4');
    p.px(4, 12, '#ffe98a');
    p.px(23, 12, '#ffe98a');
    return p.finish('#2a1408', (pp) => {
      pp.px(6, 3, '#ffe6a8');
      pp.px(13, 1, '#fff3c8');
      pp.px(17, 21, '#ffd24a');
    });
  })();
  const CHEST_DRAW_W = (IS_LOWPOLY && LOW_ART) ? 28 : (CHEST_SPR.logicalW || 28);
  const CHEST_DRAW_H = (IS_LOWPOLY && LOW_ART) ? 22 : (CHEST_SPR.logicalH || 22);

  // 自动喂食器小精灵：挂在缸壁右上方的投食机
  const FEEDER_SPR = (IS_LOWPOLY && LOW_ART && LOW_ART.feeder) ? LOW_ART.feeder : (() => {
    const p = new SP.Painter(24, 18);
    p.rect(9, 0, 6, 2, '#203544');       // 顶部挂架
    p.rect(3, 2, 18, 10, '#2b4d63');     // 机身
    p.rect(4, 3, 16, 8, '#3d6b84');
    p.rect(4, 3, 16, 1, '#7fb6cc');
    p.rect(6, 5, 7, 5, '#0b2230');       // 储粮仓透明窗
    p.rect(7, 6, 5, 3, '#d99a45');
    p.rect(8, 6, 2, 1, '#ffd27a');
    p.rect(15, 5, 4, 3, '#142d3d');      // 出料口与指示灯
    p.rect(16, 6, 2, 1, '#9ff0b9');
    p.rect(11, 12, 4, 3, '#1d3b4f');     // 出料嘴
    p.rect(12, 14, 2, 2, '#0c1d29');
    p.px(18, 9, '#ffd76a');
    p.px(10, 16, '#e9b25e');
    p.px(13, 17, '#e9b25e');
    return p.finish('#0a1a26', (pp) => {
      pp.px(5, 4, '#d9f4ff');
      pp.px(16, 5, '#9ff0b9');
      pp.px(12, 13, '#7fb6cc');
    });
  })();
  const FEEDER_DRAW_W = (IS_LOWPOLY && LOW_ART) ? 24 : (FEEDER_SPR.logicalW || 24);
  const FEEDER_DRAW_H = (IS_LOWPOLY && LOW_ART) ? 18 : (FEEDER_SPR.logicalH || 18);

  function drawFeeder() {
    if (!state || !state.autoFeeder) return;
    const fp = feederPos();
    const x = Math.round(fp.x), y = Math.round(fp.y);
    ctx.drawImage(FEEDER_SPR, x, y, FEEDER_DRAW_W, FEEDER_DRAW_H);
    // 工作中的指示灯呼吸闪烁（低多边形精灵自带灯，不再叠像素块）
    if (!IS_LOWPOLY && Math.sin(t * 3.2) > -0.3) {
      ctx.fillStyle = '#b6ffd0';
      ctx.fillRect(x + 16, y + 6, 2, 2);
    }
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
        amb.stone = rnd(0.13, 0.22);
        const [x,y] = layout.point('bubbler',157,226);
        spawnBubble(x+rnd(-3,3), y, { size: pick([6,8,8,10,12]), vy: -rnd(30,46), wob:rnd(4,8), life:rnd(4,6) });
      }
    }
    if (state.decor.bigBranch || state.decor.mossTree || state.decor.driftwood) {
      // 沉木 / 树桩上的莫斯偶尔冒出小气泡
      amb.moss -= dt;
      if (amb.moss <= 0) {
        amb.moss = rnd(1.6, 3.4);
        const spots = [];
        if (state.decor.bigBranch) spots.push(layout.point('bigBranch',60,148), layout.point('bigBranch',104,138));
        if (state.decor.mossTree) spots.push(layout.point('mossTree',322,202));
        if (state.decor.driftwood) spots.push(layout.point('driftwood',65,213));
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
        spawnBubble(...layout.point('rockery',361,216), {size:7, vy:-rnd(10,18), wob:3});
      }
    }
    if (state.decor.gundam) {
      // 高达残骸偶尔迸出电子火花
      amb.gundam -= dt;
      if (amb.gundam <= 0) {
        amb.gundam = rnd(2.4, 4.6);
        spawnSparkles(...layout.point('gundam',238,172),1,2,{size:7});
      }
    }
    if (state.decor.clam) {
      amb.clam -= dt;
      if (amb.clam <= 0) {
        amb.clam = rnd(2.2, 4.4);
        const pos = layout.point('clam',334,236);
        spawnSparkles(...pos, 1, 3, {size:7});
        if (Math.random() < 0.5) spawnBubble(...pos,{size:6,vy:-rnd(12,20),wob:3});
      }
    }
    if (state.decor.carpet) {
      // 草毯冒「珍珠」小气泡
      amb.carpet -= dt;
      if (amb.carpet <= 0) {
        amb.carpet = rnd(0.9, 2.0);
        const pos = Math.random()<0.5 ? layout.point('carpet',111,234) : layout.point('carpet2',301,234);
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
    updateFeeder(dt);
    updatePellets(dt);
    shrimp.update(dt, pellets, t);
    assignFeeders();
    for (const f of state.fish.slice()) updateFish(f, dt);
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
  function drawFanCoral() {
    const sway = Math.round(Math.sin(t * 0.9 + 0.4) * 0.8);
    ctx.drawImage(DECOR_SPR.fanCoral, 56 + sway, 184);
  }

  function drawRocks() {
    ctx.drawImage(DECOR_SPR.rockLeft, 0, 193);
    ctx.drawImage(DECOR_SPR.rockRight, 394, 196);
  }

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

  function drawCrown(cx, topY) {
    if (IS_LOWPOLY) {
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
      return;
    }
    ctx.fillStyle = '#081726';
    ctx.fillRect(cx - 5, topY - 1, 10, 8);
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(cx - 4, topY + 1, 8, 4);
    ctx.fillRect(cx - 4, topY, 1, 2);
    ctx.fillRect(cx - 1, topY, 2, 2);
    ctx.fillRect(cx + 3, topY, 1, 2);
    ctx.fillStyle = '#fff0a0';
    ctx.fillRect(cx - 3, topY + 1, 6, 1);
    ctx.fillStyle = '#ff5c8a';
    ctx.fillRect(cx - 1, topY + 2, 1, 1);
    ctx.fillRect(cx + 1, topY + 2, 1, 1);
  }

  // ------------------------------------------------------------------
  // 头顶标签：先统一收集，再防重叠排版后绘制
  // （饥饿合并为「×N 饿」、死鱼「捞」横向错开、心形 / 孕育 / 成长标签互不遮挡且避开鱼身与顶部通知）
  // ------------------------------------------------------------------
  function requestLabel(spec) { labelQueue.push(spec); }
  function resetLabels() { labelQueue.length = 0; }
  function labelOverlapArea(ax, ay, aw, ah, bx, by, bw, bh) {
    const ox = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
    if (ox <= 0) return 0;
    const oy = Math.min(ay + ah, by + bh) - Math.max(ay, by);
    return oy > 0 ? ox * oy : 0;
  }
  function drawRequestedLabel(r, x, y, w, h) {
    switch (r.kind) {
      case 'hunger': {
        const pulse = 0.74 + 0.26 * Math.sin(t * 6 + x * 0.11);
        ctx.save();
        ctx.globalAlpha *= pulse;
        pxRect(x, y, w, h, '#3b0f0e', 2);
        pxRect(x + 1, y + 1, w - 2, h - 2, '#c7382b', 1);
        ctx.fillStyle = 'rgba(255,214,170,0.35)';
        ctx.fillRect(x + 3, y + 1, w - 6, 1);
        txt(r.text, x + w / 2, y + 1, { align: 'center', color: '#fff0d8', shadow: false });
        ctx.restore();
        break;
      }
      case 'scoop': {
        scoopTargets.push({ x, y, w, h, fish:r.fish });
        pxRect(x, y, w, h, '#2d1708', 2);
        pxRect(x + 1, y + 1, w - 2, h - 2, '#ffd76a', 1);
        ctx.fillStyle = '#fff3c0';
        ctx.fillRect(x + 3, y + 1, w - 6, 1);
        txt('捞', x + w / 2, y + 2, { align: 'center', color: '#3d1e05', shadow: false });
        break;
      }
      case 'mini': {
        pxRect(x, y, w, h, r.border || '#04111c', 2);
        pxRect(x + 1, y + 1, w - 2, h - 2, r.bg || '#4b1b32', 1);
        txt(r.text, x + w / 2, y + 1, { align: 'center', color: r.color || '#ffe1ee', shadow: false });
        break;
      }
      case 'grow': {
        const f = r.f;
        pxRect(x, y, w, h, '#04111c', 2);
        pxRect(x + 1, y + 1, w - 2, h - 2, '#0d3550', 1);
        ctx.fillStyle = 'rgba(160,235,255,0.25)';
        ctx.fillRect(x + 3, y + 1, w - 6, 1);
        txt(r.text, x + w / 2, y + 1, { align: 'center', color: '#f2fbff', shadow: false });
        const p = growthPercent(f);
        ctx.fillStyle = '#04111c';
        ctx.fillRect(x + 3, y + 14, w - 6, 4);
        ctx.fillStyle = '#7fe08a';
        ctx.fillRect(x + 3, y + 14, Math.max(1, Math.round((w - 6) * p)), 4);
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.fillRect(x + 3, y + 14, Math.max(1, Math.round((w - 6) * p)), 1);
        break;
      }
      case 'breed': {
        const b = r.b;
        const p = clamp(b.age / b.dur, 0, 1);
        const pw = w - 2;
        pxRect(x, y, w, 20, '#04111c', 2);
        pxRect(x + 1, y + 1, w - 2, 18, b.mermaid ? '#4a3410' : '#4b1b32', 1);
        ctx.drawImage(ICONS.heart, x + 5, y + 4, 12, 12);
        txt(r.text, x + 23, y + 3, { color: b.mermaid ? '#ffe7a8' : '#ffe1ee', shadow: false });
        const bw = pw - 8;
        pxRect(x + 4, y + 22, bw + 2, 7, '#04111c', 0);
        ctx.fillStyle = '#123246';
        ctx.fillRect(x + 5, y + 23, bw, 5);
        ctx.fillStyle = b.mermaid ? '#ffd76a' : '#ff9cc2';
        ctx.fillRect(x + 5, y + 23, Math.max(1, Math.round(bw * p)), 5);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillRect(x + 5, y + 23, Math.max(1, Math.round(bw * p)), 1);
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
    const toastCount = toasts.length ? Math.min(2, toasts.length) : 0;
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
      // 像素风双层光环：内圈实线 + 外圈旋转虚线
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
      const label = `孕育中 ${remain}s`;
      const tw = Math.ceil(measureText(label));
      const pw = tw + 32;
      const py0 = Math.max(TANK_VIEW.y + 4, Math.round(b.y - 58 - Math.sin(t * 3 + b.x * 0.1) * 1.5));
      requestLabel({ kind: 'breed', x: b.x, y: py0 - 1, w: pw, h: 29, priority: 8, b, text: label });
    }
  }

  function drawFishAll() {
    fishOrder = state.fish.slice().sort((a, b) => a.y - b.y);
    const hunted = new Set();
    for (const o of state.fish) {
      if (!o.dead && o.state === 'hunt' && o.huntTarget) hunted.add(o.huntTarget);
    }
    // 饥饿鱼按相近位置聚类：同一片区域只合成一枚「×N 饿」，不再挤成一团压住鱼
    const hungryFish = state.fish.filter((f) => !f.dead && f.fullness < 25);
    const hungerClusters = [];
    for (const f of hungryFish) {
      const near = hungerClusters.find((c) => c.some((m) => Math.hypot(m.x - f.x, (m.y - f.y) * 1.25) < 60));
      if (near) near.push(f); else hungerClusters.push([f]);
    }
    const fishTops = new Map();
    for (const f of fishOrder) {
      const sp = SP.FISH[f.species];
      const idx = sp.lookup[((Math.floor(t * SPECIES[f.species].rate + f.phase * 3) % 4) + 4) % 4];
      const puffed = !f.dead && f.species === 'puffer' && f.puffTimer > 0;
      const frame = habitat.paint(puffed ? sp.puff[idx] : sp.frames[idx], f.genes);
      const g = fishDrawScale(f);
      const sw = puffed ? 32 : sp.w;
      const sh = puffed ? 32 : sp.h;
      const dw = sw * 2 * g, dh = sh * 2 * g;
      const bob = f.dead ? 0 : fishBob(f) * g;
      const cxp = Math.round(f.x);
      const cyp = Math.round(f.y + bob);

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

      ctx.save();
      if (f.coverTime > 0) ctx.globalAlpha = 0.38;
      if (f.genes.color === '星辉') { ctx.shadowColor = '#51ffed'; ctx.shadowBlur = 9; }
      ctx.translate(cxp, cyp);
      ctx.scale(f.facing < 0 ? -g : g, g);
      const baseDw = sw * 2, baseDh = sh * 2;
      ctx.drawImage(frame, -Math.floor(baseDw / 2), -Math.floor(baseDh / 2), baseDw, baseDh);
      ctx.restore();
      const topY = cyp - Math.ceil(dh / 2);
      fishTops.set(f, { x: cxp, topY });
      if (f.level >= 5 && isGrown(f)) drawCrown(cxp, topY - 5);
      // 品质标识：传说金色闪光，史诗紫色小徽点
      if (f.quality === 'legendary') {
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 2.6 + f.phase));
        ctx.save();
        ctx.globalAlpha = tw;
        ctx.drawImage(ICONS.sparkle, cxp + Math.floor(dw / 2) - 3, topY + 1, 7, 7);
        ctx.restore();
      } else if (f.quality === 'epic') {
        ctx.save();
        ctx.globalAlpha = 0.55 + 0.35 * Math.abs(Math.sin(t * 2.2 + f.phase));
        ctx.fillStyle = '#c89cff';
        ctx.fillRect(cxp + Math.floor(dw / 2) - 4, topY + 2, 3, 3);
        ctx.fillStyle = '#f0e0ff';
        ctx.fillRect(cxp + Math.floor(dw / 2) - 4, topY + 2, 1, 1);
        ctx.restore();
      }
      // 成长标签：鱼苗 / 幼鱼 / 少年鱼（带 1 分钟进度条）
      if (!isGrown(f)) {
        const label = growthStage(f);
        requestLabel({
          kind: 'grow', f, text: label, x: cxp,
          y: topY - 21 - (f.level >= 5 ? 8 : 0),
          w: Math.max(32, Math.ceil(measureText(label)) + 10), h: 20, priority: 5,
        });
      }
      // 捕食 / 逃命标签
      if (f.coverTime > 0) {
        requestLabel({ kind:'mini', text:'藏', x:cxp, y:topY-16,w:20,h:17,priority:6,bg:'#095041',border:'#082820',color:'#9effbd' });
      } else if (f.state === 'hunt') {
        const label = '猎';
        requestLabel({ kind: 'mini', text: label, x: cxp, y: topY - 16, w: Math.max(16, Math.ceil(measureText(label)) + 8), h: 17, priority: 4, bg: '#5a1414', border: '#260606', color: '#ffd3c4' });
      } else if (hunted.has(f)) {
        const label = '逃';
        requestLabel({ kind: 'mini', text: label, x: cxp, y: topY - 16, w: Math.max(16, Math.ceil(measureText(label)) + 8), h: 17, priority: 4, bg: '#0c3a4e', border: '#03141d', color: '#bff0ff' });
      }
    }
    // 饥饿标签：单条显示「饿」，同区域两条以上合成「×N 饿」
    for (const c of hungerClusters) {
      if (!c.length) continue;
      const tops = c.map((f) => fishTops.get(f)).filter(Boolean);
      if (!tops.length) continue;
      const topMin = Math.min(...tops.map((o) => o.topY));
      if (c.length >= 2) {
        const text = `×${c.length} 饿`;
        const ax = tops.reduce((s, o) => s + o.x, 0) / tops.length;
        requestLabel({
          kind: 'hunger', text, x: ax, y: topMin - 18,
          w: Math.max(14, Math.ceil(measureText(text)) + 10), h: 16, priority: 9,
        });
      } else {
        requestLabel({ kind: 'hunger', text: '饿', x: tops[0].x, y: topMin - 16, w: 14, h: 16, priority: 9 });
      }
    }
  }

  function drawNightGlow() {
    const n = light.night;
    if (n < 0.12) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const f of state.fish) {
      if (f.dead) continue;
      if (f.species === 'jelly') {
        const r = 30 + Math.sin(t * 2 + f.phase) * 4;
        const g = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, r);
        g.addColorStop(0, `rgba(255,140,228,${0.26 * n})`);
        g.addColorStop(0.5, `rgba(200,120,255,${0.1 * n})`);
        g.addColorStop(1, 'rgba(160,100,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, Math.PI * 2); ctx.fill();
      } else if (f.species === 'mermaid') {
        // 美人鱼：金粉色的传说柔光
        const r = 26 + Math.sin(t * 1.8 + f.phase) * 3;
        const g = ctx.createRadialGradient(f.x, f.y, 2, f.x, f.y, r);
        g.addColorStop(0, `rgba(255,214,150,${0.24 * n})`);
        g.addColorStop(0.5, `rgba(255,140,200,${0.10 * n})`);
        g.addColorStop(1, 'rgba(255,120,190,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(f.x, f.y, r, 0, Math.PI * 2); ctx.fill();
      } else if (f.species === 'lantern') {
        // 灯笼鱼：头顶暖黄小灯笼
        const lx = f.x + f.facing * 7 * fishDrawScale(f), ly = f.y - 14 * fishDrawScale(f);
        const r = 22 + Math.sin(t * 2.4 + f.phase) * 3;
        const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, r);
        g.addColorStop(0, `rgba(255,224,130,${0.42 * n})`);
        g.addColorStop(0.5, `rgba(255,180,80,${0.14 * n})`);
        g.addColorStop(1, 'rgba(255,150,50,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(lx, ly, r, 0, Math.PI * 2); ctx.fill();
      } else if (f.species === 'eel') {
        // 电鳗：青蓝电弧微光
        const fl = 0.6 + 0.4 * Math.abs(Math.sin(t * 6 + f.phase));
        const g = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, 26);
        g.addColorStop(0, `rgba(120,230,255,${0.20 * fl * n})`);
        g.addColorStop(1, 'rgba(60,170,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(f.x, f.y, 26, 0, Math.PI * 2); ctx.fill();
      } else if (f.species === 'mandarin' || f.species === 'seahorse') {
        const g = ctx.createRadialGradient(f.x, f.y, 1, f.x, f.y, 18);
        g.addColorStop(0, `rgba(130,240,255,${0.10 * n})`);
        g.addColorStop(1, 'rgba(80,200,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(f.x, f.y, 18, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (state.decor.gundam) {
      // 高达残骸的绿色电子眼
      const [gx,gy] = layout.point('gundam',238,173);
      const gg = ctx.createRadialGradient(gx,gy,1,gx,gy,16);
      gg.addColorStop(0, `rgba(90,255,150,${0.55 * n})`);
      gg.addColorStop(1, 'rgba(60,255,140,0)');
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(gx,gy,16,0,Math.PI*2); ctx.fill();
    }
    if (state.decor.clam) {
      const [px,py] = layout.point('clam',336,236);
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

  function drawFxCoins() {
    for (const c of fxCoins) {
      const x = Math.round(c.x), y = Math.round(c.y);
      // 金币周围的一圈微光
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = '#ffe36a';
      ctx.beginPath(); ctx.arc(x, y, 8 + Math.sin(t * 8 + c.phase) * 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.drawImage(ICONS.coinBig, x - 6, y - 6);
      if (c.value > 1) {
        txt('+' + c.value, x + 7, y - 12, { size: 12, color: '#ffe36a' });
      }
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
    ctx.imageSmoothingEnabled = SMOOTH;
    ctx.clearRect(0, 0, W, H);
    // 海水、小鱼、装饰、光效全部裁在玻璃口内；最后再叠上缸体
    ctx.save();
    ctx.beginPath();
    ctx.rect(TANK_VIEW.x, TANK_VIEW.y, TANK_VIEW.w, TANK_VIEW.h);
    ctx.clip();
    resetLabels();
    WORLD.drawBackdrop(ctx, t, light);
    scoopTargets.length = 0;
    WORLD.drawBackPlants(ctx, t, null);
    layout.draw(false,t);
    if (ART_STYLE !== 'reef') drawFanCoral();
    if (ART_STYLE !== 'reef') drawRocks();
    drawTurtle();
    drawChest();
    drawPellets();
    // 黄昏暖色只染背景与远景，之后画的小鱼保持原色（橙黄鱼在黄昏也清晰醒目）
    WORLD.drawDuskTint(ctx, light, t);
    drawHeartFx();
    drawFishAll();
    drawBreedingFx();
    layout.draw(true,t);
    shrimp.draw(ctx, WORLD.sandTop, t, WORLD.drawShrimp, CREATURE_SCALE);
    drawFeeder();
    WORLD.drawForeground(ctx, t);
    WORLD.drawLighting(ctx, light, t);
    drawNightGlow();
    drawParticles();
    drawFxCoins();
    WORLD.drawGlass(ctx, t, light);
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
    pxRect(x, y, w, h, '#04101b', 2);
    pxRect(x + 1, y + 1, w - 2, h - 2, hov ? '#1d5067' : '#0f3145', 1);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(x + 3, y + 1, w - 6, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(x + 3, y + h - 2, w - 6, 1);
    renderer(hov);
    addHot(id, x, y, w, h);
  }

  function drawSpeakerIcon(cx, cy, muted) {
    if (IS_LOWPOLY) {
      const col = muted ? '#7f98a6' : '#e9f6f7';
      ctx.save();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(cx - 4.6, cy - 1.4); ctx.lineTo(cx - 2.4, cy - 1.4); ctx.lineTo(cx + 0.4, cy - 3.8);
      ctx.lineTo(cx + 0.4, cy + 3.8); ctx.lineTo(cx - 2.4, cy + 1.4); ctx.lineTo(cx - 4.6, cy + 1.4);
      ctx.closePath(); ctx.fill();
      ctx.lineCap = 'round';
      if (!muted) {
        ctx.strokeStyle = col; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.arc(cx + 0.8, cy, 2.4, -0.75, 0.75); ctx.stroke();
        ctx.strokeStyle = 'rgba(233,246,247,0.65)'; ctx.lineWidth = 0.9;
        ctx.beginPath(); ctx.arc(cx + 0.8, cy, 4.2, -0.65, 0.65); ctx.stroke();
      } else {
        ctx.strokeStyle = '#ff8f7a'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(cx - 4, cy + 4); ctx.lineTo(cx + 4.4, cy - 4); ctx.stroke();
      }
      ctx.restore();
      return;
    }
    const col = muted ? '#7f98a6' : '#e9f6f7';
    ctx.fillStyle = col;
    ctx.fillRect(cx - 5, cy - 1, 2, 3);
    ctx.fillRect(cx - 3, cy - 2, 2, 5);
    ctx.fillRect(cx - 1, cy - 3, 2, 7);
    if (!muted) {
      ctx.fillRect(cx + 2, cy - 2, 1, 1);
      ctx.fillRect(cx + 3, cy - 1, 1, 2);
      ctx.fillRect(cx + 2, cy + 1, 1, 1);
      ctx.fillRect(cx + 5, cy - 4, 1, 2);
      ctx.fillRect(cx + 6, cy - 2, 1, 4);
      ctx.fillRect(cx + 5, cy + 2, 1, 2);
    } else {
      ctx.fillStyle = '#ff8f7a';
      for (let i = 0; i < 8; i++) ctx.fillRect(cx - 4 + i, cy + 4 - i, 2, 2);
    }
  }

  function drawDotsIcon(cx, cy) {
    ctx.fillStyle = '#e9f6f7';
    if (IS_LOWPOLY) {
      for (const dy of [-3.8, 0, 3.8]) { ctx.beginPath(); ctx.arc(cx, cy + dy, 1.25, 0, Math.PI * 2); ctx.fill(); }
      return;
    }
    ctx.fillRect(cx - 1, cy - 4, 2, 2);
    ctx.fillRect(cx - 1, cy - 1, 2, 2);
    ctx.fillRect(cx - 1, cy + 2, 2, 2);
  }

  function drawHUD() {
    if (ART_STYLE === 'reef') {
      ctx.save();
      WORLD.drawTrim(ctx);
      const ink={color:'#402c20',shadow:false};
      ctx.drawImage(ICONS.coin,92,8);
      txt(fmtNum(state.coins),108,8,ink);
      ctx.drawImage(ICONS.food,154,7);
      txt(state.food+'/'+state.foodMax,173,8,ink);
      for(const [id,a,width] of [['hud:shop',384,42],['hud:sound',429,21],['hud:menu',453,22]]){
        ctx.beginPath(); ctx.roundRect(a,5,width,17,3);
        if(ui.hover===id){ctx.fillStyle='#ffefb8';ctx.fill();}
        if(id==='hud:shop')ctx.stroke();
        addHot(id,a,4,width,21);
      }
      txt('商店',393,8,ink);
      txt(state.muted?'×':'♪',435,7,ink);
      for(const a of [459,464,469]){
        ctx.beginPath();ctx.arc(a,14,1.35,0,Math.PI*2);ctx.fillStyle='#432f23';ctx.fill();
      }
      ctx.restore();
    } else {
      // 左侧资源条
      pxRect(5, 4, 114, 21, 'rgba(4,18,33,0.86)', 2);
      pxRect(6, 5, 112, 19, 'rgba(10,38,57,0.76)', 1);
      ctx.fillStyle = 'rgba(160,230,245,0.18)';
      ctx.fillRect(9, 5, 106, 1);
      ctx.drawImage(ICONS.coin, 9, 9);
      txt(fmtNum(state.coins), 24, 8, { color: ui.coinPulse > 0 ? '#fff6bf' : '#ffe36a' });
      ctx.fillStyle = 'rgba(190,230,238,0.34)';
      ctx.fillRect(54, 9, 1, 2);
      ctx.fillRect(54, 15, 1, 2);
      ctx.drawImage(ICONS.food, 58, 7);
      const foodFull = state.food >= state.foodMax;
      txt(`${state.food}/${state.foodMax}`, 76, 8, { color: foodFull ? '#ffd9a0' : '#e9f6f7' });

      // 商店按钮（暖金色，主行动点）
      {
        const id = 'hud:shop';
        const hov = ui.hover === id;
        pxRect(384, 4, 42, 21, '#04101b', 2);
        pxRect(385, 5, 40, 19, hov ? '#ffe9a0' : '#f1bc3d', 1);
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.fillRect(388, 5, 34, 1);
        ctx.fillStyle = 'rgba(130,74,10,0.35)';
        ctx.fillRect(388, 22, 34, 1);
        txt('商店', 405, 8, { align: 'center', color: '#2a1908', shadow: false });
        addHot(id, 384, 4, 42, 21);
      }

      drawHudButton('hud:sound', 429, 4, 21, 21, () => drawSpeakerIcon(439, 14, state.muted));
      drawHudButton('hud:menu', 453, 4, 22, 21, () => drawDotsIcon(464, 14));

    }
    // 顶部按钮的悬停说明
    if (!ui.modal && !ui.menu && HUD_TIPS[ui.hover]) {
      let label = HUD_TIPS[ui.hover];
      if (ui.hover === 'hud:sound') label = state.muted ? '开启音效' : '静音';
      const cx = ui.hover === 'hud:shop' ? 405 : ui.hover === 'hud:sound' ? 439 : 464;
      drawPill(label, cx, 31);
    }
  }

  function drawPill(text, cx, y, opt = {}) {
    const size = opt.size || 12;
    const alpha = opt.alpha ?? 1;
    const w = Math.ceil(measureText(text, size)) + 22;
    const h = 20;
    const x = clamp(Math.round(cx - w / 2), 4, W - w - 4);
    ctx.save();
    ctx.globalAlpha *= alpha;
    pxRect(x + 2, y + 2, w, h, 'rgba(2,8,18,0.35)', 2);
    pxRect(x, y, w, h, opt.border || 'rgba(5,17,29,0.96)', 2);
    pxRect(x + 1, y + 1, w - 2, h - 2, opt.fill || 'rgba(9,34,53,0.94)', 1);
    if (!opt.noTopLine) {
      ctx.fillStyle = 'rgba(165,235,248,0.2)';
      ctx.fillRect(x + 3, y + 1, w - 6, 1);
    }
    txt(text, x + w / 2, y + 4, { align: 'center', color: opt.color || '#eef7f7', size, shadow: true });
    ctx.restore();
    return { x, y, w, h };
  }

  function drawHintAndToasts() {
    // 新玩家引导提示（第一次投喂/摸鱼后消失；本次会话超过 22 秒也会收起）
    const hudTipShowing = !ui.modal && !ui.menu && HUD_TIPS[ui.hover];
    if (!state.tutorialDone && sessionT < 22 && !toasts.length && !hudTipShowing) {
      const text = '点水面投喂 · 点小鱼摸摸头';
      const w = Math.ceil(measureText(text)) + 40;
      const x = Math.round((W - w) / 2);
      const y = 32;
      const a = 0.88 + 0.08 * Math.sin(t * 3);
      ctx.save();
      ctx.globalAlpha = a;
      pxRect(x + 2, y + 2, w, 21, 'rgba(2,8,18,0.32)', 2);
      pxRect(x, y, w, 21, 'rgba(74,56,24,0.95)', 2);
      pxRect(x + 1, y + 1, w - 2, 19, '#12324a', 1);
      ctx.drawImage(ICONS.sparkle, x + 9, y + 7, 7, 7);
      txt(text, x + 22, y + 5, { color: '#ffe9a8', shadow: true });
      ctx.restore();
    }

    // 通知条（最多同时显示 2 条，新的在下）
    const show = toasts.slice(-2);
    let ty = 32;
    for (const n of show) {
      const a = n.life < 0.35 ? clamp(n.life / 0.35, 0, 1) : 1;
      drawPill(n.text, W / 2, ty, { alpha: a, border: 'rgba(6,18,32,0.95)', fill: 'rgba(9,36,55,0.95)', color: '#fff3d0' });
      ty += 23;
    }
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

  function touchCardRect() {
    const w = 324, h = 166;
    return { x: Math.round((W - w) / 2), y: 70, w, h };
  }
  /** 触屏 / 手机版：点一下小鱼弹出的放大信息卡（字更大、无需悬停） */
  function drawTouchInfoCard(f) {
    const def = SPECIES[f.species], q = qualityOf(f);
    const left = Math.max(0, FEED_SECONDS - f.sinceFed);
    const { x, y, w, h } = touchCardRect();
    ctx.save();
    ctx.fillStyle = 'rgba(2,10,20,0.3)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    panel(x, y, w, h, { fill: '#082334', border: '#04101a', cut: 4, shadow: true });
    pxRect(x + 4, y + 4, w - 8, 34, '#0e3b4b', 2);
    txt(f.nickname, x + 12, y + 9, { size: 24, color: '#ffe9a8' });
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
    ctx.fillStyle = pct > 0.6 ? '#7fe08a' : pct > 0.3 ? '#ffd15a' : '#ff7c6e';
    ctx.fillRect(bx, by, Math.round(bw * pct), bh);
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(bx, by, Math.round(bw * pct), 1);
    txt(Math.round(f.fullness) + '%', bx + bw + 10, y + 70, { size: 15, color: '#e4f2f3' });
    // 断粮倒计时
    txt('断粮倒计时', x + 14, y + 94, { size: 15, color: '#8fb4c0' });
    txt(fmtLeft(left), x + w - 14, y + 94, { size: 15, align: 'right', color: left < 300 ? '#ff8c7a' : left < 1800 ? '#ffd15a' : '#e4f2f3' });
    // 成长进度 / 出售价
    if (!grown) {
      txt('成长期', x + 14, y + 118, { size: 15, color: '#9fd8ff' });
      txt(`${growthStage(f)} · 还剩 ${fmtLeft(GROW_SECONDS - f.grow)}`, x + w - 14, y + 118, { size: 15, align: 'right', color: '#bfeaff' });
    } else {
      txt('出售价', x + 14, y + 118, { size: 15, color: '#8fb4c0' });
      ctx.drawImage(ICONS.coin, x + w - 78, y + 120);
      txt(`+${sellPrice(f)}`, x + w - 64, y + 118, { size: 15, color: '#ffe36a' });
    }
    // 底部提示
    const hint = def.predator ? '掠食鱼：点它可吓停追猎 · 再点一下摸头 ♥' : '再点一下它：摸摸头 ♥';
    txt(hint, x + w / 2, y + h - 26, { size: 15, align: 'center', color: def.predator ? '#ffc2b4' : '#ffd0e2' });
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
        txt('饿死了… 点击捞起', x + 8, y + 23, { color: '#ffb199' });
        return;
      }
      const def = SPECIES[f.species];
      const q = qualityOf(f);
      const left = Math.max(0, FEED_SECONDS - f.sinceFed);
      if (!isGrown(f)) {
        // 成长中的鱼苗 / 幼鱼 / 少年鱼
        const w = 164, h = 98;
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
        ctx.fillStyle = pct > 0.6 ? '#7fe08a' : pct > 0.3 ? '#ffd15a' : '#ff7c6e';
        ctx.fillRect(bx, by, Math.round(bw * pct), bh);
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        ctx.fillRect(bx, by, Math.round(bw * pct), 1);
        txt(Math.round(f.fullness) + '%', bx + bw + 5, y + 52, { color: '#e4f2f3' });
        txt('断粮倒计时', x + 8, y + 68, { color: '#8fb4c0' });
        txt(fmtLeft(left), x + w - 8, y + 68, { align: 'right', color: left < 300 ? '#ff8c7a' : left < 1800 ? '#ffd15a' : '#e4f2f3' });
        txt('长大后才能出售 / 配对繁殖', x + w / 2, y + 83, { align: 'center', color: '#9fd8ff' });
        return;
      }
      const w = 180, h = 99;
      const x = clamp(Math.round(f.x) + 16, 6, W - w - 6);
      const y = clamp(Math.round(f.y) - 102, 34, H - h - 6);
      panel(x, y, w, h, { fill: '#082334', border: '#04101a', cut: 2, shadow: true });
      txt(f.nickname, x + 8, y + 5, { color: '#ffe9a8' });
      txt('Lv.'+f.level,x+w-8,y+5,{align:'right',color:'#ffe36a'});
      txt([habitat.describe(f)||'原色',f.genes.temper,'体型 '+Math.round(f.genes.size*100)+'%'].join(' · '),x+8,y+82,{color:'#8cddc5'});
      txt(q.name, x + 8, y + 20, { color: q.color });
      const qw = Math.ceil(measureText(q.name));
      txt('· ' + def.name, x + 8 + qw + 4, y + 20, { color: '#9fc6d2' });
      ctx.drawImage(ICONS.coin, x + w - 52, y + 21);
      txt(`+${coinValue(f)}/${Math.round(coinInterval(f))}s`, x + w - 8, y + 20, { align: 'right', color: '#ffe36a' });
      txt('饱食', x + 8, y + 38, { color: '#bcdbe2' });
      const bx = x + 37, by = y + 41, bw = 48, bh = 6;
      pxRect(bx - 1, by - 1, bw + 2, bh + 2, '#04111c', 0);
      ctx.fillStyle = '#123246';
      ctx.fillRect(bx, by, bw, bh);
      const pct = clamp(f.fullness / 100, 0, 1);
      ctx.fillStyle = pct > 0.6 ? '#7fe08a' : pct > 0.3 ? '#ffd15a' : '#ff7c6e';
      ctx.fillRect(bx, by, Math.round(bw * pct), bh);
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fillRect(bx, by, Math.round(bw * pct), 1);
      txt(Math.round(f.fullness) + '%', bx + bw + 5, y + 37, { color: '#e4f2f3' });
      // 断粮倒计时：归零就饿死
      txt('断粮倒计时', x + 8, y + 53, { color: '#8fb4c0' });
      txt(fmtLeft(left), x + w - 8, y + 53, { align: 'right', color: left < 300 ? '#ff8c7a' : left < 1800 ? '#ffd15a' : '#e4f2f3' });
      // 出售价（品质越高越值钱）
      txt('出售价', x + 8, y + 67, { color: '#8fb4c0' });
      ctx.drawImage(ICONS.coin, x + w - 48, y + 68);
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
  const HELP_ITEMS = [
    '点水面撒鱼食；摸头能摸出金币，开心时鱼会绕鼠标转一圈。',
    '6 小时没吃到鱼食会饿死，死鱼点一下捞走。',
    '同种两条成鱼自动配对，孵化后双亲会一起游个心形。',
    '宝宝 1 分钟长大；品质越高售价越高，1% 概率美人鱼。',
    '掠食鱼会追猎吞小鱼，点它一下能吓停；河豚、水母、美人鱼不可吞。',
    '商店有 15 种鱼、12 件造景（可收起）、4 款鱼缸、自动喂食器；夜里每小时飘来一只宝箱。',
  ];
  // 网页分享版：没有托盘 / 拖拽，换成浏览器里成立的说明
  const HELP_ITEMS_WEB = [
    '点水面撒鱼食；摸头能摸出金币，开心时鱼会绕鼠标转一圈。',
    '6 小时没吃到鱼食会饿死，死鱼点一下捞走。',
    '同种两条成鱼自动配对，孵化后双亲会一起游个心形。',
    '宝宝 1 分钟长大；品质越高售价越高，1% 概率美人鱼。',
    '掠食鱼会追猎吞小鱼，点它一下能吓停；河豚、水母、美人鱼不可吞。',
    '商店有 15 种鱼、12 件造景（可收起）、4 款鱼缸、自动喂食器；夜里每小时飘来一只宝箱；右键或「⋯」开菜单。',
  ];
  function helpItems() { return isDesktop ? HELP_ITEMS : HELP_ITEMS_WEB; }

  function wrapText(text, maxW, size = 12) {
    const lines = [];
    let cur = '';
    const noLineStart = '。，、；：！？）】」』…,.!?;:)';
    for (const ch of text) {
      if (measureText(cur + ch, size) > maxW && cur) {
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
    pxRect(x + 4, y + 4, w - 8, 30, '#0e3b4b', 2);
    txt('怎么玩', x + 14, y + 11, { size: 24, color: '#ffe7a8' });
    drawHudButton('modal:close', x + w - 28, y + 10, 20, 20, () => drawCloseIcon(x + w - 18, y + 20));

    // 条目（带自动换行）
    let cy = y + 44;
    const textX = x + 26;
    const maxW = w - 38;
    const items = helpItems();
    for (let i = 0; i < items.length; i++) {
      ctx.fillStyle = '#f1bc3d';
      ctx.fillRect(x + 14, cy + 5, 4, 4);
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(x + 15, cy + 6, 4, 4);
      const lines = wrapText(items[i], maxW);
      for (let j = 0; j < lines.length; j++) {
        txt(lines[j], textX, cy, { color: j === 0 ? '#e8f4f5' : '#c4dbe0' });
        cy += 16;
      }
      cy += 3;
    }

    // 小贴士与署名：预先拆成短行，避免中文 / 英文单词被生硬截断
    cy += 3;
    const tips = [
      ...wrapText('布置海草能让小鱼藏身，清洁虾会吃残饵。菜单可自由造景。', maxW),
      ...wrapText(
        isDesktop ? '设置与存档里可缩放、调透明度、设置老板键和备份。' : '设置与存档可导入导出。切到后台会暂停养鱼。',
        maxW
      ),
    ];
    for (const line of tips) {
      txt(line, x + 14, cy, { color: '#ffe08a' });
      cy += 15;
    }
    cy += 4;
    const credits = wrapText(IS_LOWPOLY ? '原创海洋美术与实时合成声音 · 界面使用系统字体' : '原创美术与声音 · 界面字体 Fusion Pixel Font (SIL OFL 1.1)', maxW);
    for (const line of credits) {
      txt(line, x + 14, cy, { color: '#7fa3b1' });
      cy += 14;
    }
  }

  function drawCloseIcon(cx, cy, color = '#e8f4f4') {
    if (IS_LOWPOLY) {
      ctx.save();
      ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 3.4, cy - 3.4); ctx.lineTo(cx + 3.4, cy + 3.4);
      ctx.moveTo(cx + 3.4, cy - 3.4); ctx.lineTo(cx - 3.4, cy + 3.4);
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.fillStyle = color;
    for (let i = -3; i <= 2; i++) {
      ctx.fillRect(cx + i, cy + i, 2, 2);
      ctx.fillRect(cx - 1 - i, cy + i, 2, 2);
    }
  }

  // ------------------------------------------------------------------
  // 海底鱼店
  // ------------------------------------------------------------------
  const SHOP = { x: 22, y: 12, w: 436, h: 244 };

  function drawTab(id, x, y, w, label, active) {
    const h = 20;
    const hov = ui.hover === id;
    pxRect(x, y, w, 20, '#04101b', 2);
    pxRect(x + 1, y + 1, w - 2, 18, active ? '#f1bc3d' : hov ? '#1c4c63' : '#0f3044', 1);
    if (active) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(x + 3, y + 1, w - 6, 1);
      txt(label, x + w / 2, y + 4, { align: 'center', color: '#2a1908', shadow: false });
    } else {
      txt(label, x + w / 2, y + 4, { align: 'center', color: hov ? '#ffffff' : '#cfe4e8' });
    }
    addHot(id, x, y, w, h);
  }

  function cardRect(idx, y0) {
    const col = idx % 5, row = Math.floor(idx / 5);
    return { x: SHOP.x + 12 + col * 83, y: y0 + row * 54, w: 79, h: 51 };
  }

  function cardFrame(x, y, w, h, hov) {
    pxRect(x, y, w, h, '#05131f', 2);
    pxRect(x + 1, y + 1, w - 2, h - 2, hov ? '#1a4c62' : '#103449', 1);
    if (hov) {
      ctx.fillStyle = 'rgba(255,226,150,0.9)';
      ctx.fillRect(x + 2, y + 1, w - 4, 1);
      ctx.fillRect(x + 2, y + h - 2, w - 4, 1);
      ctx.fillRect(x + 1, y + 2, 1, h - 4);
      ctx.fillRect(x + w - 2, y + 2, 1, h - 4);
    } else {
      ctx.fillStyle = 'rgba(160,220,240,0.08)';
      ctx.fillRect(x + 3, y + 1, w - 6, 1);
    }
  }

  function cardGlow(cx, cy, r, hov) {
    ctx.save();
    ctx.globalAlpha = hov ? 0.20 : 0.11;
    ctx.fillStyle = '#8fe6f2';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawPrice(x, cy, price, affordable) {
    const priceStr = String(price);
    const total = 11 + 3 + Math.ceil(measureText(priceStr));
    const sx = Math.round(x - total / 2);
    ctx.drawImage(ICONS.coin, sx, cy + 1);
    txt(priceStr, sx + 14, cy, { color: affordable ? '#ffe36a' : '#ff9d8c' });
  }

  function drawShopCard(id, idx, y0, kind, def, preview, affordable, owned) {
    const r = cardRect(idx, y0);
    const { x, y, w, h } = r;
    const hov = ui.hover === id;
    cardFrame(x, y, w, h, hov);
    // 紧凑预览图（放在卡片上半部）
    const sc = Math.min(1.0, 21 / preview.h, 62 / preview.w);
    const dw = Math.max(1, Math.round(preview.w * sc));
    const dh = Math.max(1, Math.round(preview.h * sc));
    const px = Math.round(x + (w - dw) / 2);
    const py = Math.round(y + 1 + (22 - dh) / 2);
    cardGlow(x + w / 2, y + 12, 17, hov);
    ctx.save();
    ctx.imageSmoothingEnabled = SMOOTH;
    ctx.drawImage(preview.sprite, px, py, dw, dh);
    ctx.restore();

    // 掠食鱼醒目标识：买之前一眼看出它会追猎吞小鱼
    if (def.predator) {
      const bw = Math.max(26, Math.ceil(measureText('掠食')) + 4);
      pxRect(x + 2, y + 2, bw, 14, '#2b0808', 1);
      pxRect(x + 3, y + 3, bw - 2, 12, '#6b1c1c', 0);
      txt('掠食', x + 2 + bw / 2, y + 2, { align: 'center', color: '#ffd3c4', shadow: false });
    }
    if (owned > 0) {
      const badge = `×${owned}`;
      txt(badge, x + w - 4, y + 2, { align: 'right', color: '#ffe08a' });
    }
    txt(def.name, x + w / 2, y + 23, { align: 'center', color: hov ? '#fff5d6' : '#e2f1f4' });

    if (breedingFor(def.id) && owned >= SPECIES_CAP - 1) {
      txt('宝宝已预留', x + w / 2, y + 36, { align: 'center', color: '#ffb3cf' });
    } else if (owned >= SPECIES_CAP) {
      txt(`已满 ${SPECIES_CAP}/${SPECIES_CAP}`, x + w / 2, y + 36, { align: 'center', color: '#8fa9b5', shadow: false });
    } else if (deadFishCount() > 0) {
      txt('先捞死鱼', x + w / 2, y + 36, { align: 'center', color: '#ff9d8c', shadow: false });
    } else if (fishCount() + breedings.length >= FISH_CAP) {
      txt('鱼缸已满', x + w / 2, y + 36, { align: 'center', color: '#ff9d8c', shadow: false });
    } else {
      // 左下：售价；右下：吐币速度（+每次枚数/间隔秒），买之前就能比较收益
      ctx.drawImage(ICONS.coin, x + 5, y + 37);
      txt(String(def.price), x + 18, y + 36, { color: affordable ? '#ffe36a' : '#ff9d8c', shadow: false });
      txt(`+${def.coin}/${def.interval}s`, x + w - 4, y + 36, { align: 'right', color: def.predator ? '#ffb3a6' : '#8fd8f0', shadow: false });
    }
    addHot(id, x, y, w, h);
  }

  function decorPreview(def) {
    const spriteMap = {
      coral: DECOR_SPR.coralGarden, bubbler: DECOR_SPR.bubbler, clam: DECOR_SPR.clam,
      carpet: DECOR_SPR.carpet, iwagumi: DECOR_SPR.iwagumi, driftwood: DECOR_SPR.driftwood,
      mossTree: DECOR_SPR.mossTree, holland: DECOR_SPR.holland, bigBranch: DECOR_SPR.bigBranch,
      rockery: DECOR_SPR.rockery, gundam: DECOR_SPR.gundam,
    };
    const sprite = def.id === 'kelp' ? PREVIEW.kelpForest : spriteMap[def.id];
    return { sprite, w: sprite.width, h: sprite.height, scale: Math.min(1.35, 58 / sprite.width, 36 / sprite.height) };
  }

  function drawDecorCard(id, idx, y0, def, preview, affordable, owned, placed) {
    const r = cardRect(idx, y0);
    const { x, y, w, h } = r;
    const hov = ui.hover === id;
    cardFrame(x, y, w, h, hov);
    // 紧凑预览图（放在卡片上半部，大件造景按比例缩小）
    const sc = Math.min(1.0, 21 / preview.h, 62 / preview.w);
    const dw = Math.max(1, Math.round(preview.w * sc));
    const dh = Math.max(1, Math.round(preview.h * sc));
    const px = Math.round(x + (w - dw) / 2);
    const py = Math.round(y + 1 + (22 - dh) / 2);
    cardGlow(x + w / 2, y + 12, 17, hov);
    ctx.save();
    ctx.imageSmoothingEnabled = SMOOTH;
    ctx.drawImage(preview.sprite, px, py, dw, dh);
    ctx.restore();
    txt(def.name, x + w / 2, y + 23, { align: 'center', color: hov ? '#fff5d6' : '#e2f1f4' });
    if (placed) {
      txt('已摆放', x + w / 2, y + 36, { align: 'center', color: '#9ff0b9', shadow: false });
    } else if (owned) {
      txt('已收起', x + w / 2, y + 36, { align: 'center', color: '#9fd8ff', shadow: false });
    } else {
      drawPrice(x + w / 2, y + 36, def.price, affordable);
    }
    addHot(id, x, y, w, h);
  }

  function drawSellCard(f, idx, y0) {
    const col = idx % 4, row = Math.floor(idx / 4);
    const x = SHOP.x + 12 + col * 104, y = y0 + row * 54, w = 100, h = 52;
    const id = 'sell:' + f.uid;
    const hov = ui.hover === id;
    const q = qualityOf(f);
    const sp = SP.FISH[f.species];
    const price = sellPrice(f);
    const selected = ui.sellConfirm === f.uid;
    cardFrame(x, y, w, h, hov || selected);
    if (selected) {
      ctx.fillStyle = '#ffe36a';
      ctx.fillRect(x + 1, y + 1, w - 2, 2);
      ctx.fillRect(x + 1, y + h - 3, w - 2, 2);
      ctx.fillRect(x + 1, y + 1, 2, h - 2);
      ctx.fillRect(x + w - 3, y + 1, 2, h - 2);
    }
    cardGlow(x + 16, y + 26, 14, hov);
    const sc = Math.min(1.05, 25 / sp.w, 25 / sp.h);
    const dw = Math.round(sp.w * sc), dh = Math.round(sp.h * sc);
    ctx.save();
    ctx.imageSmoothingEnabled = SMOOTH;
    ctx.drawImage(sp.frames[0], Math.round(x + 4 + (26 - dw) / 2), Math.round(y + 13 + (26 - dh) / 2), dw, dh);
    ctx.restore();
    txt(f.nickname, x + 33, y + 5, { color: hov ? '#fff5d6' : '#ffe9a8' });
    txt(`${q.name} Lv.${f.level}`, x + 33, y + 20, { color: q.color, shadow: false });
    if (!isGrown(f)) {
      txt(`${growthStage(f)} ${fmtLeft(GROW_SECONDS - f.grow)}`, x + 33, y + 35, { color: '#bfeaff', shadow: false });
    } else {
      ctx.drawImage(ICONS.coin, x + 33, y + 35);
      txt(`+${price}`, x + 47, y + 34, { color: '#ffe36a' });
    }
    addHot(id, x, y, w, h);
  }

  function drawTankCard(style, idx, y0) {
    const x = SHOP.x + 12 + idx * 104, y = y0, w = 100, h = 88;
    const id = 'tank:' + style.id;
    const hov = ui.hover === id;
    const owned = state.tanks.includes(style.id);
    const current = state.tank === style.id;
    cardFrame(x, y, w, h, hov);
    // 缸体缩略图：先铺一层水色，再盖预渲染缸体层
    pxRect(x + 6, y + 4, 88, 50, '#05131f', 1);
    const wg = ctx.createLinearGradient(0, y + 5, 0, y + 53);
    wg.addColorStop(0, '#237c96');
    wg.addColorStop(0.55, '#12526c');
    wg.addColorStop(1, '#0a2f44');
    ctx.fillStyle = wg;
    ctx.fillRect(x + 7, y + 5, 86, 48);
    // 水里的两粒高光，让缩略图不是一块死蓝
    ctx.fillStyle = 'rgba(190,245,255,0.22)';
    ctx.fillRect(x + 16, y + 14, 18, 2);
    ctx.fillRect(x + 48, y + 28, 24, 2);
    ctx.save();
    ctx.imageSmoothingEnabled = SMOOTH;
    ctx.drawImage(WORLD.tankLayer(style), x + 6, y + 4, 88, 50);
    ctx.restore();
    txt(style.name, x + w / 2, y + 58, { align: 'center', color: hov ? '#fff5d6' : '#e2f1f4' });
    if (current) {
      txt('使用中', x + w / 2, y + 72, { align: 'center', color: '#9ff0b9', shadow: false });
    } else if (owned) {
      txt('点击换上', x + w / 2, y + 72, { align: 'center', color: '#9fd8ff', shadow: false });
    } else {
      drawPrice(x + w / 2, y + 72, style.price, state.coins >= style.price);
    }
    addHot(id, x, y, w, h);
  }

  function drawFeederCard(y0) {
    const x = SHOP.x + 12, y = y0, w = SHOP.w - 24, h = 148;
    const id = 'device:feeder';
    const hov = ui.hover === id;
    const owned = Boolean(state.autoFeeder);
    cardFrame(x, y, w, h, hov);
    // 左侧设备预览
    pxRect(x + 8, y + 10, 92, 76, '#05131f', 2);
    pxRect(x + 9, y + 11, 90, 74, '#0a2a3d', 1);
    ctx.fillStyle = 'rgba(160,235,255,0.10)';
    ctx.fillRect(x + 12, y + 16, 36, 2);
    ctx.fillRect(x + 58, y + 44, 30, 2);
    ctx.save();
    ctx.imageSmoothingEnabled = SMOOTH;
    ctx.drawImage(FEEDER_SPR, x + 28, y + 24, 52, 39);
    ctx.restore();
    if (owned && Math.sin(t * 3.2) > -0.3) {
      ctx.fillStyle = '#b6ffd0';
      ctx.fillRect(x + 28 + 16 * 2 + 2, y + 24 + 6 * 2, 3, 3);
    }
    txt('自动喂食器', x + 112, y + 11, { size: 24, color: hov ? '#fff5d6' : '#ffe7a8' });
    txt(owned ? '已安装 · 自动运行中' : '商店设备 · 每 30 分钟自动喂食', x + 112, y + 41, { color: owned ? '#9ff0b9' : '#bfeaff', shadow: false });
    if (owned) {
      txt(`下次喂食：${fmtLeft(state.feederTimer)} 后`, x + 112, y + 62, { color: '#ffe36a' });
      txt(`每 ${AUTO_FEED_PELLETS} 粒 / 30 分钟 · 不消耗鱼食库存`, x + 112, y + 78, { color: '#9fc6d2', shadow: false });
    } else {
      drawPrice(x + 126, y + 62, FEEDER_PRICE, state.coins >= FEEDER_PRICE);
      txt(state.coins >= FEEDER_PRICE ? '点击卡片购买并安装' : `金币不足（还差 ${FEEDER_PRICE - state.coins}）`, x + 112, y + 78, { color: state.coins >= FEEDER_PRICE ? '#9ff0b9' : '#ffad9f', shadow: false });
    }
    const desc = owned
      ? '界面开着时自动计时，每 30 分钟向缸里撒 6 粒鱼食，小鱼会自己来吃；关闭或隐藏界面后计时暂停。'
      : '500 金币买断。装上后只要界面开着，每 30 分钟自动撒 6 粒鱼食，不怕忘记喂鱼；关闭 / 隐藏界面时暂停计时。';
    const lines = wrapText(desc, w - 24);
    for (let i = 0; i < Math.min(2, lines.length); i++) txt(lines[i], x + 12, y + 98 + i * 15, { color: '#c4dbe0', shadow: false });
    txt(owned ? '运行中' : '未安装', x + w - 12, y + 128, { align: 'right', color: owned ? '#9ff0b9' : '#8fb4c0', shadow: false });
    addHot(id, x, y, w, h);
  }

  const SHOP_TABS = [
    { id: 'fish', label: '小鱼' },
    { id: 'decor', label: '装饰' },
    { id: 'sell', label: '出售' },
    { id: 'tank', label: '鱼缸' },
    { id: 'device', label: '设备' },
  ];

  function drawShop() {
    ctx.fillStyle = 'rgba(3,14,28,0.58)';
    ctx.fillRect(0, 0, W, H);
    const { x, y, w } = SHOP;
    addHot('modal:backdrop', 0, 0, W, H); // 遮罩先登记，其余卡片的点击优先级更高
    panel(x, y, w, SHOP.h, { fill: '#082536', border: '#04111c', cut: 4 });

    // 标题栏
    pxRect(x + 4, y + 4, w - 8, 30, '#0e3b4b', 2);
    txt('海底鱼店', x + 14, y + 8, { size: 24, color: '#ffe7a8' });
    ctx.drawImage(ICONS.coin, x + w - 94, y + 14);
    txt(fmtNum(state.coins), x + w - 78, y + 14, { color: ui.coinPulse > 0 ? '#fff6bf' : '#ffe36a' });
    drawHudButton('modal:close', x + w - 28, y + 10, 20, 20, () => drawCloseIcon(x + w - 18, y + 20));

    // 页签（5 个：小鱼 / 装饰 / 出售 / 鱼缸 / 设备；繁殖改为缸内同种成鱼自动触发）
    const tabW = 80;
    for (let i = 0; i < SHOP_TABS.length; i++) {
      const tb = SHOP_TABS[i];
      drawTab('tab:' + tb.id, x + 10 + i * 84, y + 39, tabW, tb.label, ui.shopTab === tb.id);
    }
    if (!SHOP_TABS.some((t) => t.id === ui.shopTab)) ui.shopTab = 'fish';

    if (ui.shopTab === 'fish') {
      const y0 = y + 61; // 73
      for (let i = 0; i < SHOP_SPECIES.length; i++) {
        const id = SHOP_SPECIES[i];
        const def = SPECIES[id];
        const sp = SP.FISH[id];
        const owned = speciesCount(id);
        const affordable = state.coins >= def.price && owned < SPECIES_CAP && fishCount() < FISH_CAP;
        drawShopCard('buy:' + id, i, y0, 'fish', def, { sprite: sp.frames[0], w: sp.w, h: sp.h }, affordable, owned);
      }
    } else if (ui.shopTab === 'decor') {
      const y0 = y + 61; // 73，与小鱼页同样的紧凑网格（3 行 × 5 列）
      for (let i = 0; i < DECOR_DEFS.length; i++) {
        const def = DECOR_DEFS[i];
        const placed = Boolean(state.decor[def.id]);
        const owned = decorOwned(def.id);
        const affordable = !owned && state.coins >= def.price;
        drawDecorCard('decor:' + def.id, i, y0, def, decorPreview(def), affordable, owned, placed);
      }
    } else if (ui.shopTab === 'sell') {
      const y0 = y + 62;
      const alive = state.fish.filter((f) => !f.dead);
      if (alive.length === 0) {
        txt('缸里还没有可以出售的小鱼～', x + w / 2, y + 118, { align: 'center', color: '#9fc6d2' });
      } else {
        for (let i = 0; i < alive.length && i < FISH_CAP; i++) drawSellCard(alive[i], i, y0);
      }
    } else if (ui.shopTab === 'tank') {
      const y0 = y + 64;
      const order = ['classic', 'glass', 'modern', 'electronic'].filter((id) => WORLD.TANKS[id]);
      for (const id of order) drawTankCard(WORLD.TANKS[id], order.indexOf(id), y0);
      // 当前/悬停缸体说明面板
      const focus = ui.hover && ui.hover.startsWith('tank:') ? WORLD.TANKS[ui.hover.slice(5)] : tankStyle();
      const ix = x + 12, iy = y + 170, iw = w - 24, ih = 48;
      pxRect(ix, iy, iw, ih, '#051724', 2);
      pxRect(ix + 1, iy + 1, iw - 2, ih - 2, '#0c2e42', 1);
      ctx.drawImage(ICONS.sparkle, ix + 9, iy + 9, 7, 7);
      const owned = state.tanks.includes(focus.id);
      txt(`${focus.name} · ${state.tank === focus.id ? '使用中' : owned ? '已拥有' : `售价 ${focus.price} 金币`}`, ix + 21, iy + 6, { color: '#ffe08a' });
      const lines = wrapText(focus.desc, iw - 22);
      for (let i = 0; i < Math.min(2, lines.length); i++) txt(lines[i], ix + 10, iy + 24 + i * 14, { color: '#b9d7df' });
    } else if (ui.shopTab === 'device') {
      drawFeederCard(y + 61);
    }

    // 页脚：默认操作提示 / 悬停物品说明 / 操作反馈
    let footer, fcolor = '#8fb4c0';
    if (ui.shopMsg) {
      footer = ui.shopMsg.text;
      fcolor = ui.shopMsg.kind === 'error' ? '#ffad9f' : '#ffe08a';
    } else if (ui.hover && ui.hover.startsWith('buy:')) {
      const def = SPECIES[ui.hover.slice(4)];
      footer = `${def.name}：${def.desc}`;
      fcolor = '#d7e9ec';
    } else if (ui.hover && ui.hover.startsWith('decor:')) {
      const def = DECOR_MAP[ui.hover.slice(6)];
      if (def) {
        const placed = Boolean(state.decor[def.id]);
        const owned = decorOwned(def.id);
        if (placed) {
          footer = `${def.name}：已摆放（+6% 吐币）· 再点一下收起，可随时免费摆回`;
          fcolor = '#9ff0b9';
        } else if (owned) {
          footer = `${def.name}：已收起（已拥有）· 点一下重新摆上，免费`;
          fcolor = '#9fd8ff';
        } else {
          footer = `${def.name}：${def.desc}`;
          fcolor = '#d7e9ec';
        }
      }
    } else if (ui.hover && ui.hover.startsWith('sell:')) {
      const f = state.fish.find((o) => o.uid === ui.hover.slice(5));
      if (f) {
        const q = qualityOf(f);
        if (!isGrown(f)) {
          footer = `${f.nickname} 正在成长（${growthStage(f)}）· 还有 ${fmtLeft(GROW_SECONDS - f.grow)} 长大，长大才能出售`;
          fcolor = '#9fd8ff';
        } else {
          footer = `出售 ${f.nickname}（${q.name}·${SPECIES[f.species].name}）可得 ${sellPrice(f)} 金币`;
          fcolor = q.color;
        }
      }
    } else if (ui.hover && ui.hover.startsWith('tank:')) {
      const def = WORLD.TANKS[ui.hover.slice(5)];
      footer = `${def.name}：${def.desc}`;
      fcolor = '#d7e9ec';
    } else if (ui.hover && ui.hover.startsWith('device:')) {
      footer = state.autoFeeder
        ? `自动喂食器 · 运行中 · 下次喂食 ${fmtLeft(state.feederTimer)} 后 · 界面开着时每 30 分钟自动撒 6 粒鱼食`
        : `自动喂食器 · 售价 ${FEEDER_PRICE} 金币 · 界面开着时每 30 分钟自动撒 6 粒鱼食`;
      fcolor = state.autoFeeder ? '#9ff0b9' : '#ffe08a';
    } else if (deadFishCount() > 0 && ui.shopTab === 'fish') {
      footer = `缸里有 ${deadFishCount()} 条死鱼，先点它们捞走才能买新鱼`;
      fcolor = '#ffad9f';
    } else if (ui.shopTab === 'fish') {
      footer = `点卡片带回家 · ${SHOP_SPECIES.length} 种鱼 · 品质随机（1% 传说）· 鱼 ${fishCount()}/${FISH_CAP}`;
    } else if (ui.shopTab === 'decor') {
      footer = `已摆放 ${decorCount()}/${DECOR_DEFS.length} · 每件 +6% 吐币速度 · 点已摆放的可收起`;
    } else if (ui.shopTab === 'sell') {
      footer = `点卡片先选中，再点确认才出售 · 品质越高越值钱 · 鱼苗长大才能卖`;
    } else if (ui.shopTab === 'device') {
      footer = state.autoFeeder
        ? `自动喂食器运行中 · 下次喂食 ${fmtLeft(state.feederTimer)} 后 · 界面开着时每 30 分钟自动喂食`
        : `设备 · 自动喂食器 ${FEEDER_PRICE} 金币 · 界面开着时每 30 分钟自动撒 6 粒鱼食`;
    } else {
      footer = `点已拥有的鱼缸换上 · 没拥有的花金币买下并换上`;
    }
    txt(footer, x + 14, y + 226, { color: fcolor, alpha: 1 });
    // 出售确认框：选中卡片后才弹出，避免误点直接卖掉
    if (ui.sellConfirm) drawSellConfirm();
    if (pendingPredator) {
      panel(91,78,298,118,{fill:'#082334',border:'#04101a',cut:4});
      txt('混养提醒 · '+SPECIES[pendingPredator].name,240,89,{align:'center',color:'#ffe39a'});
      txt('以下小鱼可能被吞掉',240,110,{align:'center',color:'#ffbdad'});
      const risk=riskNames(pendingPredator);
      txt(risk.slice(0,4).join('、')+(risk.length>4?' 等'+risk.length+'条':''),240,129,{align:'center'});
      for (const [id,x,label] of [['pred:no',109,'再想想'],['pred:yes',247,'确认购买']]) {
        pxRect(x,157,122,26,id==='pred:no'?'#18536a':'#8b4738',3);
        txt(label,x+61,164,{align:'center'});addHot(id,x,157,122,26);
      }
    }
  }

  function sellDialogRect() {
    const w = 252, h = 112;
    return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h };
  }

  function drawSellConfirm() {
    const f = state.fish.find((o) => o.uid === ui.sellConfirm);
    if (!f || f.dead || !isGrown(f)) { ui.sellConfirm = null; return; }
    const r = sellDialogRect();
    const { x, y, w, h } = r;
    ctx.fillStyle = 'rgba(2,10,20,0.55)';
    ctx.fillRect(0, 0, W, H);
    panel(x, y, w, h, { fill: '#082536', border: '#04101c', cut: 4 });
    pxRect(x + 4, y + 4, w - 8, 30, '#3a2c12', 2);
    txt('确认出售？', x + 14, y + 8, { size: 24, color: '#ffe7a8' });
    const q = qualityOf(f);
    const def = SPECIES[f.species];
    txt(`${f.nickname}（${q.name}·${def.name}）`, x + 14, y + 42, { color: q.color });
    ctx.drawImage(ICONS.coin, x + 14, y + 62);
    txt(`出售可得 +${sellPrice(f)} 金币（卖出后无法找回）`, x + 28, y + 61, { color: '#ffe36a' });
    const by = y + 82, bh = 22;
    // 再想想
    pxRect(x + 14, by, 92, bh, '#04101b', 2);
    pxRect(x + 15, by + 1, 90, bh - 2, ui.hover === 'sell-no' ? '#1c4c63' : '#0f3044', 1);
    txt('再想想', x + 14 + 46, by + 4, { align: 'center', color: ui.hover === 'sell-no' ? '#ffffff' : '#cfe4e8' });
    addHot('sell-no', x + 14, by, 92, bh);
    // 确认出售
    const bw = 122, bx = x + w - 14 - bw;
    pxRect(bx, by, bw, bh, '#04101b', 2);
    pxRect(bx + 1, by + 1, bw - 2, bh - 2, ui.hover === 'sell-ok' ? '#ffe9a0' : '#f1bc3d', 1);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(bx + 3, by + 1, bw - 6, 1);
    txt('确认出售', bx + bw / 2, by + 4, { align: 'center', color: '#2a1908', shadow: false });
    addHot('sell-ok', bx, by, bw, bh);
  }

  // 商店预览专用：海草森林小图（用 sprites 的 Painter 现画一个 32×30 的小景）
  const PREVIEW = (IS_LOWPOLY && LOW_ART && LOW_ART.kelpForest) ? { kelpForest: LOW_ART.kelpForest } : (() => {
    const p = new SP.Painter(34, 34);
    // 三根海带
    const stalk = (bx, h, pal) => {
      for (let s = 0; s <= h; s += 2) {
        const k = s / h;
        const sway = Math.sin(s * 0.22 + bx) * 3.2 * k;
        const cx = Math.round(bx + sway);
        const y = 32 - s;
        p.rect(cx - 1, y, 4, 3, pal[0]);
        p.rect(cx, y, 2, 2, pal[1]);
        p.px(cx, y, pal[2]);
        if (s > 6 && s % 12 >= 4 && s % 12 < 9) {
          const dir = (s / 12 | 0) % 2 === 0 ? 1 : -1;
          for (let j = 0; j < 4; j++) {
            p.rect(cx + dir * (2 + j), y - (j > 1 ? 1 : 0), 2, 2, j < 2 ? pal[1] : pal[2]);
          }
        }
      }
    };
    stalk(9, 24, ['#0d3d47', '#2f9a63', '#8fdc8e']);
    stalk(19, 29, ['#163a2c', '#5c9e45', '#cbea8b']);
    stalk(28, 21, ['#0b3546', '#249086', '#7fe0c4']);
    p.rect(8, 31, 11, 2, '#1b6b56');
    p.rect(24, 31, 8, 2, '#14616b');
    return { kelpForest: p.finish('#061a24') };
  })();

  // ------------------------------------------------------------------
  // 菜单（⋯ 按钮 / 右键）
  // ------------------------------------------------------------------
  function riskNames(species) {
    return state.fish.filter(f=>{
      const d=SPECIES[f.species];
      return !f.dead && !d.inedible && !d.predator && SPECIES[species].size >= d.size + 2;
    }).map(f=>f.nickname);
  }

  function finishLayout(save) {
    if (!editing) return;
    if (!save) editing.cancel();
    editing = null;
    if (save) { markDirty(); saveNow(); }
    addToast(save ? '已应用布局 ' + (state.layoutIndex+1) : '已取消布置');
  }

  let backupList = [];
  function refreshBackups() { backupList = storage.backups(); }
  function drawPreferences() {
    pxRect(0,0,W,H,'rgba(1,12,24,0.50)');
    panel(36,30,408,226,{fill:'#082334',border:'#04101a',cut:4,shadow:true});
    const label = (str,x,y,color='#b5dddf') => txt(str,x,y,{color});
    function button(id,str,x,y,w,lit=false) {
      const hot = ui.hover === 'pref:'+id;
      pxRect(x,y,w,23,lit?'#f6d781':hot?'#21677a':'#10465c',3);
      txt(str,x+w/2,y+5,{align:'center',color:lit?'#102630':'#ebfff9',shadow:false});
      addHot('pref:'+id,x,y,w,23);
    }
    label('设置与存档',52,42,'#ffe6a6');
    button('close','关闭',374,36,54);
    if (pendingImport) {
      label('确认用这份存档替换当前进度？',68,91,'#ffe6a6');
      label(pendingImport.fish.length+' 条鱼    '+pendingImport.coins+' 金币',68,116);
      label('替换前会备份当前有效进度。',68,143);
      button('cancel','取消',75,190,142); button('accept','确认恢复',253,190,142,true);
      return;
    }
    if (isDesktop) {
      const row = (name,field,values,y) => {
        label(name,52,y+5);
        values.forEach((v,i)=>button(field+'='+v,field==='boss'?v:Math.round(v*100)+'%',132+i*60,y,57,desktopPrefs[field]===v));
      };
      row('窗口大小','scale',[0.5,0.75,1,1.5,2],65);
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
      button('cycle',(selectedBackup+1)+'/'+backupList.length+'   '+stamp+'  ›',132,183,186);
      button('restore','恢复这份',324,183,104);
    } else label('保存进度后自动备份，最多保留三份',132,189);
    label(storageNotice || (isDesktop?'老板键为 Ctrl + Alt + 所选键，按一次隐藏，再按恢复。':'游戏隐藏时暂停计时，点击备份时间可轮换。'),52,223,'#94d9c2');
  }
  async function preferenceAction(id) {
    if (id==='close') return closeModal();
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
      { id: 'menu:artstyle', label: ART_STYLE === 'reef' ? '美术：晴海绘卷' : IS_LOWPOLY ? '美术：低多边形' : '美术：像素', accent: IS_LOWPOLY ? '#bfeaff' : '#ffd76a' },
      ...(ART_STYLE==='reef' ? [{id:'menu:scene',label:'场景：'+WORLD.sceneName+'  ›',accent:'#ffdb89'}] : []),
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
    const w = 156, rowH = isDesktop && ART_STYLE==='reef' ? 19 : 20, sepH = 7, pad = 5;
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
        pxRect(L.x + 5, ry, L.w - 10, 19, '#1c4c63', 1);
        ctx.fillStyle = '#ffd76a';
        ctx.fillRect(L.x + 8, ry + 8, 3, 3);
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

    if (editing) { editing.render(); return; }
    if (ui.modal === 'prefs') {
      drawPreferences();
    } else if (ui.modal === 'shop') {
      drawShop();
    } else if (ui.modal === 'help') {
      drawHelp();
    } else {
      drawHUD();
      drawHintAndToasts();
      drawHoverCard();
      if (ui.menu) drawMenu();
    }

    // 弹窗打开时，全局通知仍显示在最上面（例如小鱼在商店打开时升级）
    if (ui.modal) {
      const show = toasts.slice(-2);
      let ty = 32;
      for (const n of show) {
        const a = n.life < 0.35 ? clamp(n.life / 0.35, 0, 1) : 1;
        drawPill(n.text, W / 2, ty, { alpha: a });
        ty += 23;
      }
    }
  }

  // ==================================================================
  // 交互动作
  // ==================================================================
  function openShop(tab) {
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

  function buyFish(species, confirmed = false) {
    const def = SPECIES[species];
    if (!def) return;
    // 缸里有死鱼时先不能买新鱼：必须先点击把死鱼捞走
    if (deadFishCount() > 0) {
      notify(`缸里有 ${deadFishCount()} 条死鱼，${DEAD_HINT}`, 'error');
      AUDIO.sfx('deny');
      return;
    }
    if (speciesCount(species) + Number(Boolean(breedingFor(species))) >= SPECIES_CAP) {
      notify(`${def.name}已经住满 ${SPECIES_CAP} 条啦，换一种吧～`, 'error');
      AUDIO.sfx('deny');
      return;
    }
    if (fishCount() + breedings.length >= FISH_CAP) {
      notify(breedings.length ? '已为孕育中的宝宝预留位置' : '鱼缸已满，出售后再购买吧', 'error');
      AUDIO.sfx('deny');
      return;
    }
    if (state.coins < def.price) {
      notify(`金币还差 ${def.price - state.coins} 枚，多摸摸小鱼吧～`, 'error');
      AUDIO.sfx('deny');
      return;
    }
    if (!confirmed && def.predator && riskNames(species).length) { pendingPredator = species; return; }
    state.coins -= def.price;
    const quality = rollBuyQuality();
    const f = addFishTo(state, species, {
      x: rnd(110, 370), y: rnd(Math.max(def.yMin, 96), Math.min(def.yMax, 168)),
      coinTimer:rnd(7,12),petCooldown:rnd(8,16),xp:0,quality,
      genes: habitat.genes({temper:pick(['活泼','胆小','亲人','温和'])}),
    });
    ui.coinPulse = 0;
    markDirty();
    saveNow();
    AUDIO.sfx('buy');
    // 入缸欢迎气泡与爱心
    for (let i = 0; i < 5; i++) spawnBubble(f.x + rnd(-14, 14), f.y + rnd(-8, 12), { size: pick([6, 8, 10]), vy: -rnd(20, 36) });
    spawnSparkles(f.x, f.y - 6, quality === 'legendary' || quality === 'epic' ? 12 : 7, quality === 'legendary' || quality === 'epic' ? 26 : 20, { size: 9 });
    spawnHeart(f.x, f.y - 22, { size: 12 });
    const q = QUALITIES[quality];
    notify(`欢迎 ${f.nickname}（${q.name}·${def.name}）入住小缸！`, 'ok');
    if (quality === 'legendary') AUDIO.sfx('legend');
    else if (quality === 'epic') AUDIO.sfx('levelup');
  }

  function decorPlaceFx(id) {
    const spots = {
      coral: [115, 230], kelp: [60, 214], bubbler: [157, 237], clam: [334, 234],
      carpet: [111, 238], iwagumi: [429, 219], mossTree: [320, 217], holland: [160, 216],
      driftwood: [58, 223], bigBranch: [102, 180], rockery: [374, 186], gundam: [244, 194],
    };
    const [x,y] = layout.point(id,...spots[id]);
    spawnSparkles(x,y,9,24,{size:9});
    if (id === 'bubbler') for (let i=0;i<12;i++) spawnBubble(x+rnd(-4,4),y-i*3,{size:8});
  }

  function buyDecor(id) {
    const def = DECOR_MAP[id];
    if (!def) return;
    if (!state.decorOwned) state.decorOwned = emptyDecor();
    // 已摆放：再点一下把它收起来（仍算已拥有，随时可以免费摆回；不退还金币）
    if (state.decor[id]) {
      state.decor[id] = false;
      markDirty();
      saveNow();
      AUDIO.sfx('click');
      notify(`已把「${def.name}」收起来啦（已拥有，再点一下可免费摆回，收起期间不加成）`, 'ok');
      return;
    }
    // 已拥有但正在收起：免费重新摆上
    if (decorOwned(id)) {
      state.decorOwned[id] = true;
      state.decor[id] = true;
      markDirty();
      saveNow();
      AUDIO.sfx('buy');
      decorPlaceFx(id);
      notify(`「${def.name}」重新摆上啦！吐金币速度 +6%`, 'ok');
      return;
    }
    if (state.coins < def.price) {
      notify(`金币还差 ${def.price - state.coins} 枚，多摸摸小鱼吧～`, 'error');
      AUDIO.sfx('deny');
      return;
    }
    state.coins -= def.price;
    state.decorOwned[id] = true;
    state.decor[id] = true;
    markDirty();
    saveNow();
    AUDIO.sfx('buy');
    decorPlaceFx(id);
    if (id === 'gundam') {
      notify('高达残骸入缸！夜里它的电子眼还会发光～（再点一下可收起）', 'ok');
      return;
    }
    notify(`${def.name}摆好啦！所有小鱼吐金币的速度 +6%`, 'ok');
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
    const q = qualityOf(f);
    ui.sellConfirm = f.uid;
    ui.shopMsg = { text: `已选中 ${f.nickname}（${q.name}·${SPECIES[f.species].name}）售价 +${sellPrice(f)}，点「确认出售」才卖出`, life: 3.4, kind: 'info' };
    AUDIO.sfx('click');
  }

  function performAction(id) {
    if (!id) return;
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
    if (id.startsWith('device:')) { buyFeeder(); return; }
    if (id.startsWith('tank:')) { buyOrEquipTank(id.slice(5)); return; }
    if (id.startsWith('tab:')) {
      const tab = id.slice(4);
      if (!SHOP_TABS.some((t) => t.id === tab)) return;
      if (ui.shopTab !== tab) { ui.shopTab = tab; ui.shopMsg = null; ui.sellConfirm = null; AUDIO.sfx('click'); }
      return;
    }
    switch (id) {
      case 'hud:shop': openShop(ui.shopTab || 'fish'); break;
      case 'hud:sound': toggleSound(); AUDIO.sfx('click'); break;
      case 'hud:menu':
        if (ui.menu) { ui.menu = null; AUDIO.sfx('close'); }
        else openMenu(W - 160, 27, true);
        break;
      case 'menu:sound': toggleSound(); break;
      case 'menu:scene':
        WORLD.nextScene(); ui.menu=null; AUDIO.sfx('click'); break;
      case 'menu:artstyle':
        ui.menu = null;
        if (window.setAQArtStyle) window.setAQArtStyle(({reef:'pixel',pixel:'lowpoly',lowpoly:'reef'})[ART_STYLE]);
        else location.reload();
        break;
      case 'menu:prefs':
        ui.menu = null; ui.modal = 'prefs'; selectedBackup=0; refreshBackups(); break;
      case 'menu:layout':
        ui.menu = null; ui.tappedFish = null;
        editing = layout.open();
        if (!editing) { openShop('decor'); notify('先买一件造景，再从菜单选择自由造景', 'info'); }
        else saveNow();
        break;
      case 'menu:help':
      case 'menu:about': openHelp(); break;
      case 'menu:ontop': toggleAlwaysOnTop(); break;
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
    mouse.x = p.x; mouse.y = p.y; mouse.inside = true;
  }

  function onPointerLeave() {
    mouse.inside = false;
  }

  function onPointerDown(e) {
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
    mouse.x = p.x; mouse.y = p.y; mouse.inside = true;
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
    if (pendingPredator) {
      const hit = topmostHotAt(p.x,p.y);
      const species = pendingPredator;
      pendingPredator = null;
      if (hit?.id === 'pred:yes') buyFish(species,true);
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
    if (hit) { performAction(hit.id); return; }
    // 点在缸体（顶梁 / 立柱 / 底柜）上：不投喂；之后「换缸」交互也从这里接管
    if (
      p.x < TANK_VIEW.x || p.x >= TANK_VIEW.x + TANK_VIEW.w ||
      p.y < TANK_VIEW.y || p.y >= TANK_VIEW.y + TANK_VIEW.h
    ) return;

    // 触屏信息卡：点卡片任意处也算再点一下（摸摸头）
    if (touchMode && ui.tappedFish && state.fish.includes(ui.tappedFish) && !ui.tappedFish.dead && t - ui.tappedAt < 6) {
      const cr = touchCardRect();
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

    // 否则就是往水里撒鱼食
    putFood(p.x, p.y);
  }

  function onContextMenu(e) {
    e.preventDefault();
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
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (editing) { finishLayout(false); return; }
      if (pendingPredator) { pendingPredator=null; return; }
      if (ui.menu) { ui.menu = null; AUDIO.sfx('close'); }
      else if (ui.modal === 'shop' && ui.sellConfirm) performAction('sell-no');
      else if (ui.modal) closeModal();
    });
    window.addEventListener('blur', () => { /* 不中断游戏，桌面常驻 */ });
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
    breedScan = 0; pendingPredator = null; editing = null;
    pellets = []; fxCoins = []; particles = []; floats = []; toasts = []; fishOrder = [];
    ui.modal = null; ui.menu = null; ui.shopMsg = null; ui.hover = null; ui.hoverFish = null; ui.hot = []; ui.hoverLock = null;
    ui.sellConfirm = null; ui.tappedFish = null; ui.tappedAt = -99; ui.hoverChest = false;
    turtle.active = false; turtle.timer = 14;
    chest.active = false; chest.timer = CHEST_FIRST_DELAY; chest.x = -40; chest.y = chest.baseY = 100; chest.dir = 1; chestWasNight = false;
    labelQueue.length = 0;
    ui.coinPulse = 0;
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
    if (!visible && !editing) saveNow();
    if (state) AUDIO.setEnabled(visible && !state.muted);
  }

  function frame(now) {
    if (sheetMode) return;
    requestAnimationFrame(frame);
    if (document.hidden || desktopHidden) { lastTs = 0; return; }
    const fps = lowPower ? 15 : now - lastInput < 3000 ? 60 : now - lastInput < 30000 ? 30 : 20;
    if (lastTs && now - lastTs < 1000/fps - 1) return;
    // 用小步长补足渲染间隔。系统休眠期间不推进游戏。
    let elapsed = lastTs ? Math.min(1, Math.max(0,(now-lastTs)/1000)) : 1/60;
    lastTs = now;
    while (!editing && elapsed > 1e-6) {
      const step = Math.min(elapsed,0.05);
      update(step);
      elapsed -= step;
    }
    drawScene();
    drawUI();
  }

  // ------------------------------------------------------------------
  // 调试：精灵总览图（测试模式用）
  // ------------------------------------------------------------------
  function renderSheet() {
    sheetMode = true;
    ctx.imageSmoothingEnabled = SMOOTH;
    ctx.fillStyle = '#103a50';
    ctx.fillRect(0, 0, W, H);
    // 网格 4 列 × 9 行，每格 120×30，原生 1× 像素绘制
    const cells = [];
    for (const id of [...SPECIES_ORDER, 'turtle', 'mermaid']) {
      const sp = SP.FISH[id];
      for (let f = 0; f < 3; f++) cells.push(sp.frames[f]);
      if (id === 'puffer') for (let f = 0; f < 3; f++) cells.push(sp.puff[f]);
    }
    for (const k of ['fanCoral', 'coralGarden', 'bubbler', 'clam', 'rockLeft', 'rockRight', 'iwagumi', 'driftwood', 'carpet', 'mossTree', 'holland', 'bigBranch', 'rockery', 'gundam']) cells.push(DECOR_SPR[k]);
    for (const k of ['coin', 'food', 'heart', 'pellet', 'starfish', 'shell']) cells.push(ICONS[k]);
    const cols = 4, cw = 120, ch = 30;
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
    try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
    state = newGameState();
    resetRuntime();
    hourOverride = null;
    sessionT = 0;
    AUDIO.setEnabled(false);
    state.muted = true;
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
    for (const id of ['coral', 'kelp', 'bubbler', 'clam', 'carpet', 'iwagumi', 'holland', 'driftwood', 'bigBranch', 'rockery', 'gundam']) { state.decor[id] = true; state.decorOwned[id] = true; }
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

  async function runScenarioAll() {
    const report = { window: null, shots: [] };
    const snap = async (name) => {
      const r = await shot(name);
      if (r) report.shots.push({ name, width: r.width, height: r.height });
    };
    try {
      if (api && api.test) {
        report.window = await api.test.action('getBounds');
        report.tray = await api.test.action('showTray');
      }
      resetToFresh();
      autoBreedEnabled = false; autoHuntEnabled = false;
      clearHoverAll();
      await wait(900);
      await snap('01-initial-day');

      // 互动一下：投喂 + 摸鱼（让画面里出现鱼食、爱心、金币）
      putFood(168, 150);
      putFood(310, 120);
      await wait(380);
      petFish(state.fish[0]);
      await wait(420);
      await snap('02-feeding-day');

      // 丰富鱼缸：十种鱼 + 四件装饰 + 海龟访客
      makeRichTank();
      clearHoverAll();
      turtle.active = true; turtle.dir = 1; turtle.x = 104; turtle.y = 62; turtle.phase = 0.5; turtle.speed = 12; turtle.rewarded = false;
      spawnCoin(206, 112, 2);
      spawnCoin(334, 142, 1);
      spawnHeart(176, 104, { size: 12 });
      await wait(360);
      await snap('03-rich-day');

      // 商店-小鱼页：悬停河豚卡片
      openShop('fish');
      await wait(140);
      testHover('buy:puffer');
      await wait(280);
      await snap('04-shop-fish');

      // 商店-装饰页：悬停莫斯树桩卡片
      performAction('tab:decor');
      await wait(140);
      testHover('decor:mossTree');
      await wait(280);
      await snap('05-shop-decor');

      // 买下莫斯树桩 → 吐币加成 +1 的反馈
      performAction('decor:mossTree');
      await wait(240);
      await snap('06-shop-buy-ok');
      const ownedBeforeCollect = decorOwnedCount();
      // 再点一次（已摆放）→ 收起来（仍算已拥有，不退币）；再点一次 → 免费摆回
      performAction('decor:mossTree');
      await wait(240);
      const collected = !state.decor.mossTree && decorOwned('mossTree');
      await snap('07-shop-collected');
      performAction('decor:mossTree');
      await wait(160);
      const toggleOk = collected && state.decor.mossTree === true && decorOwned('mossTree') && decorOwnedCount() === ownedBeforeCollect;
      report.decorToggle = toggleOk;
      if (!toggleOk) throw new Error('已摆放装饰的收起 / 重新摆上失败');
      closeModal();
      clearHoverAll();

      // 夜晚（23:00 左右）：荧光水母、暖光宝箱、浮游光点
      hourOverride = 22.0;
      turtle.active = true; turtle.dir = -1; turtle.x = 360; turtle.y = 62; turtle.phase = 0.9; turtle.speed = 11; turtle.rewarded = false;
      await wait(1000);
      await snap('08-night');

      // 黄昏（18:21）
      hourOverride = 18.35;
      await wait(800);
      await snap('09-dusk');

      // 玩法说明
      hourOverride = 15.0;
      clearHoverAll();
      openHelp();
      await wait(260);
      await snap('10-help');
      closeModal();

      // 顶栏菜单
      clearHoverAll();
      openMenu(W - 160, 27, true);
      await wait(260);
      await snap('11-menu');
      ui.menu = null;
      clearHoverAll();

      // 小鱼信息卡（锁定悬停在河豚「气气」身上）
      await wait(200);
      ui.hoverLock = 'puffer';
      await wait(650);
      await snap('12-hover-card');
      clearHoverAll();

      report.final = {
        coins: state.coins,
        fish: state.fish.length,
        decor: decorCount(),
        hoverShown: 'puffer',
        nightLabel: WORLD.lightingAt(22).label,
        tank: state.tank,
      };
    } catch (err) {
      report.error = String((err && err.stack) || err);
    }
    if (api && api.test) {
      await api.test.report('report-all', report);
      await api.test.quit();
    }
  }

  function clearHoverAll() {
    ui.hoverLock = null;
    ui.hoverFish = null;
    ui.hoverTurtle = false;
    mouse.inside = false;
    ui.hover = null;
  }

  async function runScenarioVerify() {
    const R = { checks: [], pass: 0, fail: 0 };
    const check = (name, cond, actual) => {
      R.checks.push({ name, ok: Boolean(cond), actual: actual === undefined ? null : actual });
      if (cond) R.pass++; else R.fail++;
    };
    const clickAt = async (lx, ly, button = 0) => {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + (lx / W) * rect.width;
      const cy = rect.top + (ly / H) * rect.height;
      canvas.dispatchEvent(new PointerEvent('pointerdown', {
        clientX: cx, clientY: cy, button: button || 0, buttons: button === 2 ? 2 : 1,
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true,
      }));
      await wait(70);
    };
    try {
      resetToFresh();
      autoBreedEnabled = false; autoHuntEnabled = false;
      await wait(600);
      check('初始有 3 条小鱼', state.fish.length === 3, state.fish.length);
      check('初始金币 15 / 鱼食 8', state.coins === 15 && state.food === 8, `${state.coins}/${state.food}`);
      check('缸体已启用（原木小缸，玻璃口 460×224）', Boolean(tankStyle() && tankStyle().id === 'classic') && state.tank === 'classic' && TANK_VIEW.w === 460 && TANK_VIEW.h === 224, `${tankStyle().id}/${state.tank} ${TANK_VIEW.w}x${TANK_VIEW.h}`);

      // 0) 点缸体（左立柱 / 底柜铭牌）不会误投喂，只有玻璃口里才算水面
      await clickAt(4, 150);
      await clickAt(240, 264);
      check('点缸体（立柱 / 底柜）不会误投喂', state.food === 8 && pellets.length === 0, `food=${state.food}, pellets=${pellets.length}`);

      // 1) 点击空白水面 → 掉鱼食
      await clickAt(60, 92);
      check('点水面：鱼食 -1 并掉落', state.food === 7 && pellets.length === 1, `food=${state.food}, pellets=${pellets.length}`);

      // 2) 等小鱼游过来吃掉（最近的小丑鱼约 2.5 秒）
      await wait(3800);
      check('小鱼游过来吃掉鱼食', state.totalFed === 1 && state.fish.some((f) => f.xp >= 1), `totalFed=${state.totalFed}, pellets=${pellets.length}, xp=${state.fish.map((f) => f.xp).join(',')}`);

      // 3) 点击小鱼 → 摸鱼
      const f0 = state.fish[0];
      const beforePet = state.totalPet;
      await clickAt(f0.x, f0.y);
      check('点小鱼：摸鱼互动生效', state.totalPet === beforePet + 1, `totalPet ${beforePet} → ${state.totalPet}`);

      // 4) 打开商店
      state.fish.forEach((f) => { f.coinTimer = 999; }); // 避免随机吐币干扰金额断言
      fxCoins.length = 0;
      await clickAt(405, 14);
      await wait(220);
      check('点「商店」打开海底鱼店', ui.modal === 'shop' && ui.shopTab === 'fish', ui.modal);

      // 5) 金币不足时买河豚失败
      await clickAt(34 + 4 * 83 + 40, 74 + 39);
      await wait(160);
      check('金币不足：购买失败并给出提示', speciesCount('puffer') === 0 && ui.shopMsg && ui.shopMsg.kind === 'error', ui.shopMsg && ui.shopMsg.text);

      // 6) 调整测试金币后连买 3 条河豚
      state.coins = 200;
      await wait(60);
      for (let i = 0; i < 3; i++) { await clickAt(34 + 4 * 83 + 40, 74 + 39); await wait(150); }
      check('买 3 条河豚成功并扣款 120', speciesCount('puffer') === 3 && state.coins === 80, `puffer=${speciesCount('puffer')}, coins=${state.coins}`);

      // 7) 第 4 条触发同种上限
      await clickAt(34 + 4 * 83 + 40, 74 + 39);
      await wait(160);
      check('同种上限 3 条：第 4 条被婉拒', speciesCount('puffer') === 3 && ui.shopMsg && ui.shopMsg.kind === 'error', ui.shopMsg && ui.shopMsg.text);

      // 8) 切换到装饰页并买珍珠贝
      await clickAt(188, 61);
      await wait(180);
      check('切换到「装饰」页', ui.shopTab === 'decor', ui.shopTab);
      await clickAt(34 + 3 * 83 + 40, 73 + 25);
      await wait(200);
      check('买珍珠贝成功并扣款 46', state.decor.clam === true && state.coins === 34, `clam=${state.decor.clam}, coins=${state.coins}`);

      // 9) 余额 34 买不起 78 的矮珍珠草毯
      await clickAt(34 + 4 * 83 + 40, 73 + 25);
      await wait(180);
      check('装饰金币不足：草毯未购买', state.decor.carpet === false && ui.shopMsg && ui.shopMsg.kind === 'error', ui.shopMsg && ui.shopMsg.text);

      // 10) 关闭商店
      await clickAt(SHOP.x + SHOP.w - 18, SHOP.y + 20);
      await wait(220);
      check('点 X 关闭商店', ui.modal === null, ui.modal);

      // 11) 存档落盘
      saveNow();
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { /* ignore */ }
      check('存档已写入 localStorage', saved && saved.fish.length === 6 && saved.fish.filter((f) => f.species === 'puffer').length === 3 && saved.decor.clam === true && saved.coins === 34, saved ? { coins: saved.coins, fish: saved.fish.length, puffer: saved.fish.filter((f) => f.species === 'puffer').length, clam: saved.decor.clam } : null);

      // 12) 真实窗口属性
      if (api && api.test) {
        const winInfo = api.info ? await api.info() : { screen: { width: 480, height: 270 } };
        const wb = await api.test.action('getBounds');
        // 高 DPI 分数缩放环境下，Windows 会把无边框透明窗口按物理像素取整，实测可能比目标多几像素
        // 窗口尺寸取主屏宽高各 1/4（占桌面 1/16）
        const expW = winInfo.screen.width;
        const expH = winInfo.screen.height;
        const nearTarget = wb && Math.abs(wb.bounds.width - expW) <= 8 && Math.abs(wb.bounds.height - expH) <= 8;
        check(`窗口尺寸取主屏宽高各 1/4（目标 ${expW}×${expH}，实测 ${wb && wb.bounds.width}×${wb && wb.bounds.height}，面积约 1/16 桌面）`, nearTarget, wb && wb.bounds);
        check('窗口默认显示在桌面最上方', wb && wb.alwaysOnTop === true, wb && wb.alwaysOnTop);
        check('窗口固定大小、不可缩放', wb && wb.resizable === false, wb && wb.resizable);
        check('窗口可见', wb && wb.visible === true, wb && wb.visible);
        const trayOk = await api.test.action('showTray');
        check('托盘图标已创建', trayOk === true, trayOk);
        await api.test.action('setClickThrough', true);
        await wait(150);
        const wb2 = await api.test.action('getBounds');
        check('鼠标穿透可开启', wb2 && wb2.clickThrough === true, wb2 && wb2.clickThrough);
        await api.test.action('setClickThrough', false);
        await wait(150);
        const wb3 = await api.test.action('getBounds');
        check('鼠标穿透可恢复', wb3 && wb3.clickThrough === false, wb3 && wb3.clickThrough);
        performAction('menu:prefs');
        await wait(160); await shot('settings');
        const large = await api.setPreference('scale',1.5);
        const resized = await api.test.action('getBounds');
        check('桌面放大到 150%', large.scale===1.5 && resized.bounds.width>wb3.bounds.width, resized.bounds);
        await api.setPreference('scale',1);
        const dim = await api.setPreference('opacity',0.5);
        check('不透明度 50%', dim.opacity===0.5 && Math.abs((await api.test.action('getBounds')).opacity-0.5)<0.02, dim);
        await api.setPreference('opacity',1);
        const key = await api.setPreference('boss','H');
        check('老板键选择与参数校验', key.boss==='H' && (await api.setPreference('boss','bogus')).boss==='H', key);
        await api.setPreference('boss','关闭');
        closeModal();
        // 置顶开关：菜单动作可关闭并恢复
        ui.menu = null;
        performAction('menu:ontop');
        await wait(180);
        const wb4 = await api.test.action('getBounds');
        const menuLabelOff = getMenuItems().find((it) => it.id === 'menu:ontop');
        check('设置里可关闭「显示在桌面最上方」，菜单状态同步为关', wb4 && wb4.alwaysOnTop === false && desktopOnTop === false && menuLabelOff && /关/.test(menuLabelOff.label), { alwaysOnTop: wb4 && wb4.alwaysOnTop, label: menuLabelOff && menuLabelOff.label });
        performAction('menu:ontop');
        await wait(180);
        const wb5 = await api.test.action('getBounds');
        check('再次切换可恢复显示在桌面最上方', wb5 && wb5.alwaysOnTop === true && desktopOnTop === true, { alwaysOnTop: wb5 && wb5.alwaysOnTop });
      }

      // 13) 音频引擎（合成配乐 + 音效）
      if (window.__aq && window.__aq.audioState) {
        state.muted = false;
        await AUDIO.setEnabled(true);
        await wait(450);
        const as = window.__aq.audioState();
        check('音频引擎运行并已排程配乐', as && as.state === 'running' && as.scheduler === true && as.ambient === true, as);
        try { AUDIO.sfx('coin'); AUDIO.sfx('buy'); AUDIO.sfx('pet'); R.sfxOk = true; } catch (e) { R.sfxOk = String(e); }
        check('交互音效可正常触发', R.sfxOk === true, R.sfxOk);
        state.muted = true;
        await AUDIO.setEnabled(false);
      }

      R.summary = { pass: R.pass, fail: R.fail, coins: state.coins, fish: state.fish.length, decor: decorCount() };
    } catch (err) {
      R.error = String((err && err.stack) || err);
    }
    if (api && api.test) {
      await api.test.report('report-verify', R);
      await api.test.quit();
    }
  }

  async function runScenarioReload() {
    const R = { checks: [], pass: 0, fail: 0 };
    const check = (name, cond, actual) => {
      R.checks.push({ name, ok: Boolean(cond), actual: actual === undefined ? null : actual });
      if (cond) R.pass++; else R.fail++;
    };
    await wait(500);
    check('重启后小鱼数量恢复为 6', state.fish.length === 6, state.fish.length);
    check('重启后 3 条河豚仍在', speciesCount('puffer') === 3, speciesCount('puffer'));
    check('重启后珍珠贝仍在鱼缸里', state.decor.clam === true, state.decor.clam);
    check('重启后金币保持 34', state.coins === 34, state.coins);
    check('重启后图鉴昵称保留', state.fish.some((f) => f.nickname === '气气') && state.fish.some((f) => f.nickname === '蓝波'), state.fish.map((f) => f.nickname).join(','));
    R.summary = { pass: R.pass, fail: R.fail };
    if (api && api.test) {
      await api.test.report('report-reload', R);
      await api.test.quit();
    }
  }

  async function runScenarioHunger() {
    const R = { checks: [], pass: 0, fail: 0 };
    const check = (name, cond, actual) => {
      R.checks.push({ name, ok: Boolean(cond), actual: actual === undefined ? null : actual });
      if (cond) R.pass++; else R.fail++;
    };
    const clickAt = async (lx, ly, button = 0) => {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + (lx / W) * rect.width;
      const cy = rect.top + (ly / H) * rect.height;
      canvas.dispatchEvent(new PointerEvent('pointerdown', {
        clientX: cx, clientY: cy, button: button || 0, buttons: button === 2 ? 2 : 1,
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true,
      }));
      await wait(70);
    };
    const clearHover = () => { ui.hoverLock = null; ui.hoverFish = null; mouse.inside = false; ui.hover = null; };
    const parkOthers = () => {
      for (const o of state.fish) {
        if (o.dead) continue;
        o.x = 380; o.y = 176; o.tx = 380; o.ty = 176; o.vx = 0; o.vy = 0; o.retarget = 8;
      }
    };
    try {
      resetToFresh();
      autoBreedEnabled = false; autoHuntEnabled = false;
      await wait(800);
      const s0 = state.fish;
      check('初始 3 条鱼满饱食（100%）、断粮计时从 0 开始', s0.length === 3 && s0.every((f) => !f.dead && f.fullness > 98 && f.sinceFed < 2), s0.map((f) => ({ name: f.nickname, full: Math.round(f.fullness), since: +f.sinceFed.toFixed(1) })));
      // 饱食度与 6 小时断粮倒计时一一对应：断粮 1 小时 → 约剩 83.3%
      __aq.ageFish(3600, 'clown');
      await wait(140);
      const hourFish = state.fish[0];
      check('饱食度随断粮时间线性下降：断粮 1 小时约剩 83%（6 小时耗尽）', !hourFish.dead && hourFish.fullness > 82 && hourFish.fullness < 84.5, { full: +hourFish.fullness.toFixed(2), since: Math.round(hourFish.sinceFed), feedSeconds: FEED_SECONDS });
      __aq.ageFish(-3600, 'clown');

      // 只让「橙橙」（第一条小丑鱼）进入饥饿阶段（断粮约 4 小时 45 分时饱食度跌破 25%）
      __aq.ageFish(17100, 'clown');
      await wait(240);
      const warn = state.fish[0];
      check('断粮约 4 小时 45 分：进入饥饿警戒（饱食度不足 25%，头顶冒「饿」）', !warn.dead && warn.fullness < 25 && warn.fullness > 15, { full: Math.round(warn.fullness), since: Math.round(warn.sinceFed) });
      clearHover();
      await wait(80);
      await shot('13-starving-warning');

      // 越过 6 小时：饿死
      __aq.ageFish(4600, 'clown');
      await wait(280);
      const dead = state.fish.filter((f) => f.dead);
      check('超过 6 小时没喂食：小鱼饿死（dead，饱食度 0）', dead.length === 1 && dead[0] === warn && warn.state === 'dead' && warn.fullness === 0, { dead: dead.map((f) => f.nickname), state: warn.state });
      parkOthers();
      await wait(1500); // 等死鱼浮到水面附近
      clearHover();
      await wait(100);
      await shot('14-dead-fish');
      // 悬停死鱼：信息卡提示「饿死了… 点击捞起」
      mouse.x = warn.x; mouse.y = warn.y; mouse.inside = true;
      await wait(280);
      await shot('14b-dead-hover');
      mouse.inside = false;
      await wait(80);

      // 死鱼不再吃鱼食、不会升级
      parkOthers();
      const xpBefore = warn.xp;
      putFood(Math.round(warn.x), Math.min(220, Math.round(warn.y) + 46));
      await wait(900);
      check('死鱼不再吃鱼食、不会升级或吐金币', warn.dead && warn.xp === xpBefore && warn.state === 'dead', { xp: warn.xp, state: warn.state });
      pellets.length = 0;

      // 商店：有死鱼时拒绝买新鱼（先冻结吐币，避免飞行中的金币干扰金额断言）
      for (const o of state.fish) o.coinTimer = 999;
      fxCoins.length = 0;
      const coinsBefore = state.coins;
      await clickAt(405, 14);
      await wait(220);
      check('点「商店」打开海底鱼店', ui.modal === 'shop', ui.modal);
      await clickAt(34 + 40, 74 + 39);
      await wait(180);
      check('缸里有死鱼：买新鱼被拒绝并提示先捞走死鱼', speciesCount('clown') === 1 && ui.shopMsg && ui.shopMsg.kind === 'error' && /死鱼/.test(ui.shopMsg.text), ui.shopMsg && ui.shopMsg.text);
      await shot('15-shop-blocked');
      await clickAt(SHOP.x + SHOP.w - 18, SHOP.y + 20);
      await wait(200);
      check('点 X 关闭商店', ui.modal === null, ui.modal);

      // 点击死鱼 → 捞走
      parkOthers();
      await wait(140);
      const dx = warn.x, dy = warn.y;
      await clickAt(dx, dy);
      await wait(220);
      check('点击死鱼：把它捞走并腾出鱼缸位置', !state.fish.includes(warn) && state.fish.length === 2 && deadFishCount() === 0, { fish: state.fish.map((f) => f.nickname) });

      // 捞完死鱼后可以买新鱼
      await clickAt(405, 14);
      await wait(220);
      await clickAt(34 + 40, 74 + 39);
      await wait(260);
      const newFish = state.fish.find((f) => f.species === 'clown');
      check('捞走死鱼后能买新鱼（小丑鱼 12 金币）', Boolean(newFish) && state.fish.length === 3 && state.coins === coinsBefore - 12, { fish: state.fish.map((f) => `${f.nickname}${f.dead ? '(死)' : ''}`), coins: state.coins });
      check('新鱼满饱食，重新开始 6 小时断粮倒计时', Boolean(newFish) && !newFish.dead && newFish.fullness > 98 && newFish.sinceFed < 3, newFish && { full: Math.round(newFish.fullness), since: +newFish.sinceFed.toFixed(1) });
      clearHover();
      await wait(240);
      await shot('16-new-fish');
      closeModal();
      await wait(120);

      // 存档记录饥饿与死亡状态
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { /* ignore */ }
      check('存档记录每条鱼的断粮计时与死鱼标记', Boolean(saved) && Array.isArray(saved.fish) && saved.fish.every((f) => typeof f.sinceFed === 'number' && typeof f.dead === 'boolean'), saved && saved.fish.map((f) => ({ n: f.nickname, since: f.sinceFed, dead: f.dead })));
      R.summary = { pass: R.pass, fail: R.fail, coins: state.coins, fish: state.fish.length };
    } catch (err) {
      R.error = String((err && err.stack) || err);
    }
    if (api && api.test) {
      await api.test.report('report-hunger', R);
      await api.test.quit();
    }
  }

  async function runScenarioEco() {
    const R = { checks: [], pass: 0, fail: 0 };
    const check = (name, cond, actual) => {
      R.checks.push({ name, ok: Boolean(cond), actual: actual === undefined ? null : actual });
      if (cond) R.pass++; else R.fail++;
    };
    const clickAt = async (lx, ly, button = 0) => {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + (lx / W) * rect.width;
      const cy = rect.top + (ly / H) * rect.height;
      canvas.dispatchEvent(new PointerEvent('pointerdown', {
        clientX: cx, clientY: cy, button: button || 0, buttons: button === 2 ? 2 : 1,
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true,
      }));
      await wait(80);
    };
    const clearHover = () => { ui.hoverLock = null; ui.hoverFish = null; mouse.inside = false; ui.hover = null; };
    const refreshFish = () => { for (const f of state.fish) { if (f.dead) continue; f.sinceFed = 0; f.fullness = 100; f.warnedLast = false; } };
    try {
      resetToFresh();
      autoBreedEnabled = false; autoHuntEnabled = false;
      await wait(700);
      state.tutorialDone = true;
      check('初始 3 条鱼均为普通品质，默认拥有原木小缸', state.fish.length === 3 && state.fish.every((f) => f.quality === 'common') && state.tanks.length === 1 && state.tanks[0] === 'classic' && state.tank === 'classic', { qualities: state.fish.map((f) => f.quality), tanks: state.tanks.slice(), tank: state.tank });
      check('四档品质倍率递增（普通 1 / 稀有 1.8 / 史诗 3.2 / 传说 6）', QUALITY_ORDER.join(',') === 'common,rare,epic,legendary' && QUALITIES.common.mult < QUALITIES.rare.mult && QUALITIES.rare.mult < QUALITIES.epic.mult && QUALITIES.epic.mult < QUALITIES.legendary.mult, QUALITY_ORDER.map((q) => `${q}:${QUALITIES[q].mult}`));
      check('造景重新设计为 12 件（含 4 件大型造景，均有精灵）', DECOR_DEFS.length === 12 && ['mossTree', 'bigBranch', 'rockery', 'gundam'].every((id) => DECOR_SPR[id] && DECOR_SPR[id].width >= 60) && DECOR_DEFS.every((d) => d.price > 0), DECOR_DEFS.map((d) => `${d.name}:${d.price}`));
      check('右下角宝箱已移除', !DECOR_SPR.chest, Object.keys(DECOR_SPR).join(','));
      check('所有鱼体型整体缩小（FISH_SCALE = 0.8）', FISH_SCALE === 0.8, FISH_SCALE);
      check('商店页签为小鱼 / 装饰 / 出售 / 鱼缸 / 设备（无繁殖页）', SHOP_TABS.map((t) => t.id).join(',') === 'fish,decor,sell,tank,device', SHOP_TABS.map((t) => t.id));
      check('可购鱼种扩充到 15 种，5 种新鱼都有 3 帧原创精灵', SHOP_SPECIES.length === 15 && ['parrot', 'lantern', 'lionfish', 'eel', 'sunfish'].every((id) => SPECIES[id] && SP.FISH[id] && SP.FISH[id].frames.length === 3 && SP.FISH[id].w > 0), SHOP_SPECIES.map((id) => `${id}:${SP.FISH[id].w}x${SP.FISH[id].h}`));

      // 金币不足时买缸被拒绝
      const poor = buyOrEquipTank('modern');
      check('金币不足时买新鱼缸被拒绝', poor === false && state.tanks.length === 1 && state.tank === 'classic' && state.coins === 15, { poor, coins: state.coins });

      // 加入不同品质的小丑鱼，检验售价公式
      const fC = addFishTo(state, 'clown', { quality: 'common', x: 100, y: 120 });
      const fR = addFishTo(state, 'clown', { quality: 'rare', x: 140, y: 120 });
      const fE = addFishTo(state, 'clown', { quality: 'epic', x: 180, y: 120 });
      const fL = addFishTo(state, 'clown', { quality: 'legendary', x: 220, y: 120 });
      const blue2 = addFishTo(state, 'blue', { quality: 'rare', x: 260, y: 160, nickname: '海蓝' });
      refreshFish();
      const prices = QUALITY_ORDER.map((q) => sellPrice(addFishTo(state, 'clown', { quality: q, x: 120, y: 140 })));
      // 移除临时用于计算价格的 4 条鱼，避免数量干扰后续断言
      state.fish.splice(-4);
      check('品质越高售价越高（普通 7 / 稀有 12 / 史诗 21 / 传说 40）', prices[0] < prices[1] && prices[1] < prices[2] && prices[2] < prices[3] && prices[0] === 7 && prices[1] === 12 && prices[2] === 21 && prices[3] === 40, prices);

      // 商店小鱼页（15 种紧凑卡片，无繁殖入口）与出售页截图
      toasts.length = 0;
      await clickAt(405, 14);
      await wait(220);
      clearHover();
      await wait(220);
      await shot('17-shop-fish15');
      check('商店里没有繁殖页签 / 繁殖卡片（繁殖改为缸内自动触发）', !ui.hot.some((h) => h.id.startsWith('breed:')) && !SHOP_TABS.some((t) => t.id === 'breed') && ui.hot.some((h) => h.id === 'buy:clown') && ui.hot.filter((h) => h.id.startsWith('buy:')).length === 15, { buys: ui.hot.filter((h) => h.id.startsWith('buy:')).length, tabs: SHOP_TABS.map((t) => t.id) });

      // 悬停出售页并真实点击出售稀有鱼「fR」
      performAction('tab:sell');
      clearHover();
      await wait(220);
      await shot('18-shop-sell');
      const coinsBeforeSell = state.coins;
      const sellHot = ui.hot.find((h) => h.id === 'sell:' + fR.uid);
      await clickAt(sellHot.x + sellHot.w / 2, sellHot.y + sellHot.h / 2);
      await wait(240);
      check('出售页点卡片先选中并弹出确认框（不会直接卖掉）', ui.sellConfirm === fR.uid && state.fish.includes(fR) && state.coins === coinsBeforeSell && Boolean(ui.hot.find((h) => h.id === 'sell-ok')) && Boolean(ui.hot.find((h) => h.id === 'sell-no')), { coins: state.coins, stillInTank: state.fish.includes(fR), confirm: ui.sellConfirm });
      await shot('19-sell-confirm');
      const okHot = ui.hot.find((h) => h.id === 'sell-ok');
      await clickAt(okHot.x + okHot.w / 2, okHot.y + okHot.h / 2);
      await wait(240);
      check('点击「确认出售」后：稀有鱼离开鱼缸、金币立即入账 +12', !state.fish.includes(fR) && state.coins === coinsBeforeSell + sellPrice(fR) && ui.shopMsg && /已出售/.test(ui.shopMsg.text), { coins: `${coinsBeforeSell}→${state.coins}`, msg: ui.shopMsg && ui.shopMsg.text });
      await shot('19-sell-done');
      closeModal();
      await wait(140);

      // 1% 美人鱼：强制命中（正式规则中同种成鱼在缸内自动配对，不再从商店触发）
      refreshFish();
      for (const f of state.fish) f.breedCooldown = 0;
      mermaidRollOverride = true;
      const evM = startBreeding('clown', { force: true });
      check('同种成鱼可配对：孕育计时 12 秒后才孵化', Boolean(evM) && evM.dur === 12 && evM.species === 'clown' && state.fish.filter((f) => f.species === 'mermaid').length === 0, evM && { species: evM.species, dur: evM.dur, mermaid: evM.mermaid });
      const childM = evM ? finishBreeding(evM) : null;
      mermaidRollOverride = null;
      check('1% 概率触发：生出美人鱼（传说品质）', Boolean(childM) && childM.species === 'mermaid' && childM.quality === 'legendary' && state.fish.includes(childM), childM && { species: childM.species, quality: childM.quality, name: childM.nickname });
      if (childM) childM.grow = GROW_SECONDS; // 让它直接长成成鱼便于后续出售价与外观展示
      check('美人鱼售价远高于普通传说小丑鱼', Boolean(childM) && sellPrice(childM) > 500 && sellPrice(childM) > sellPrice(fL) * 10, childM && { mermaid: sellPrice(childM), legendaryClown: sellPrice(fL) });

      // 显示全部 10 件装饰 + 美人鱼
      for (const k of Object.keys(state.decor)) { state.decor[k] = true; state.decorOwned[k] = true; }
      hourOverride = 14;
      refreshFish();
      await wait(500);
      clearHover();
      toasts.length = 0;
      spawnHeart(childM.x, childM.y - 30, { size: 12 });
      await wait(220);
      await shot('20-mermaid-day');
      // 悬停美人鱼看信息卡（品质 / 出售价）
      toasts.length = 0;
      clearHover();
      ui.hoverLock = 'mermaid';
      await wait(650);
      await shot('21-mermaid-hover');
      clearHover();
      ui.hoverLock = null;

      // 美人鱼不参与配对繁殖
      check('美人鱼是传说品质，不参与配对繁殖', startBreeding('mermaid', { force: false }) === null && startBreeding('mermaid', { force: true }) === null && state.fish.includes(childM), { fish: state.fish.length });

      // 死鱼不能出售，且暂停繁殖
      killFish(fC);
      await wait(120);
      const coinsBeforeDead = state.coins;
      check('死鱼出售价为 0 且无法卖出', sellPrice(fC) === 0 && sellFish(fC) === 0 && state.fish.includes(fC) && state.coins === coinsBeforeDead, { price: sellPrice(fC), coins: state.coins });
      refreshFish();
      for (const f of state.fish) f.breedCooldown = 0;
      const nDeadBlock = state.fish.length;
      const blockedDead = startBreeding('clown');
      check('缸里有死鱼时不能自动配对繁殖', blockedDead === null && state.fish.length === nDeadBlock, { blocked: blockedDead === null });
      scoopDeadFish(fC);
      check('点击捞走死鱼后移除', !state.fish.includes(fC) && deadFishCount() === 0, deadFishCount());

      // 鱼缸：购买三种新缸并切换
      state.coins = 2000;
      const bued = [];
      bued.push(buyOrEquipTank('glass') && state.tank === 'glass' && state.coins === 2000 - 128);
      bued.push(buyOrEquipTank('modern') && state.tank === 'modern' && state.coins === 2000 - 128 - 268);
      bued.push(buyOrEquipTank('electronic') && state.tank === 'electronic' && state.coins === 2000 - 128 - 268 - 520);
      check('可购买并换上玻璃缸 / 现代缸 / 电子缸（按价扣款）', bued.every(Boolean) && state.tanks.length === 4 && ['classic', 'glass', 'modern', 'electronic'].every((id) => state.tanks.includes(id)), { tanks: state.tanks.slice(), coins: state.coins });
      const coinsBeforeSwap = state.coins;
      buyOrEquipTank('classic');
      check('已拥有的原木小缸可免费换回', state.tank === 'classic' && state.coins === coinsBeforeSwap, { tank: state.tank, coins: state.coins });

      // 鱼缸页截图 + 各缸实景
      toasts.length = 0;
      await clickAt(405, 14);
      await wait(180);
      performAction('tab:tank');
      clearHover();
      await wait(240);
      await shot('22-shop-tank');
      closeModal();
      await wait(120);
      putFood(186, 150);
      putFood(320, 118);
      for (const id of ['glass', 'modern', 'electronic']) {
        buyOrEquipTank(id);
        clearHover();
        refreshFish();
        toasts.length = 0;
        await wait(480);
        await shot('23-tank-' + id);
      }
      buyOrEquipTank('modern');
      clearHover();
      toasts.length = 0;
      await wait(380);
      await shot('26-decor-all');

      // 商店装饰页（12 件）
      toasts.length = 0;
      await clickAt(405, 14);
      await wait(180);
      performAction('tab:decor');
      clearHover();
      await wait(240);
      await shot('27-shop-decor10');
      closeModal();

      // 设备页：自动喂食器（500 金币，界面开着时每 30 分钟自动喂食）
      openShop('device');
      clearHover();
      await wait(260);
      await shot('27b-shop-device');
      const feederHot = ui.hot.find((h) => h.id === 'device:feeder');
      check('设备页有自动喂食器卡片（售价 500 金币，30 分钟触发）', SHOP_TABS.some((t) => t.id === 'device') && Boolean(feederHot) && FEEDER_PRICE === 500 && AUTO_FEED_INTERVAL === 1800, { hot: Boolean(feederHot), price: FEEDER_PRICE, interval: AUTO_FEED_INTERVAL });
      state.coins = 499;
      const poorFeed = buyFeeder();
      check('金币不足时买自动喂食器被拒绝', poorFeed === false && state.autoFeeder === false && state.coins === 499, { bought: poorFeed, coins: state.coins });
      state.coins = 500;
      const boughtFeed = buyFeeder();
      // 立即记录交易余额，等待倒计时期间鱼仍然可以吐币。
      const balanceAtPurchase = state.coins;
      await wait(160);
      check('花 500 金币买下自动喂食器并开始 30 分钟倒计时', boughtFeed === true && state.autoFeeder === true && balanceAtPurchase === 0 && state.feederTimer > 1790 && state.feederTimer <= 1800, { owned: state.autoFeeder, coins: balanceAtPurchase, timer: Math.round(state.feederTimer) });
      clearHover();
      await wait(200);
      await shot('27c-shop-device-owned');
      const pelletsBeforeAuto = pellets.length;
      const agedFeed = window.__aq.ageFeeder(AUTO_FEED_INTERVAL + 1);
      check('到 30 分钟自动撒下 6 粒鱼食并重置倒计时', agedFeed.dropped === true && pellets.length >= pelletsBeforeAuto + AUTO_FEED_PELLETS && state.feederTimer > 1790 && state.feederTimer <= 1800, { dropped: agedFeed.dropped, pellets: `${pelletsBeforeAuto}→${pellets.length}`, timer: Math.round(state.feederTimer) });
      closeModal();
      await wait(120);

      // 存档字段
      saveNow();
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { /* ignore */ }
      check('存档记录 quality / grow / tanks / tank / breedCooldown / 自动喂食器', Boolean(saved) && saved.tank === 'modern' && Array.isArray(saved.tanks) && saved.tanks.length === 4 && saved.autoFeeder === true && typeof saved.feederTimer === 'number' && saved.feederTimer > 0 && saved.fish.every((f) => typeof f.quality === 'string' && typeof f.grow === 'number' && typeof f.breedCooldown === 'number') && saved.fish.some((f) => f.species === 'mermaid' && f.quality === 'legendary'), saved && { tank: saved.tank, tanks: saved.tanks, autoFeeder: saved.autoFeeder, feederTimer: saved.feederTimer, fish: saved.fish.length, mermaid: saved.fish.filter((f) => f.species === 'mermaid').length, grow: saved.fish.map((f) => f.grow) });
      R.summary = { pass: R.pass, fail: R.fail, fish: state.fish.length, coins: state.coins, tank: state.tank };
    } catch (err) {
      R.error = String((err && err.stack) || err);
    }
    mermaidRollOverride = null;
    if (api && api.test) {
      await api.test.report('report-eco', R);
      await api.test.quit();
    }
  }

  async function runScenarioNature() {
    const R = { checks: [], pass: 0, fail: 0 };
    const check = (name, cond, actual) => {
      R.checks.push({ name, ok: Boolean(cond), actual: actual === undefined ? null : actual });
      if (cond) R.pass++; else R.fail++;
    };
    const clickAt = async (lx, ly, button = 0) => {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + (lx / W) * rect.width;
      const cy = rect.top + (ly / H) * rect.height;
      canvas.dispatchEvent(new PointerEvent('pointerdown', {
        clientX: cx, clientY: cy, button: button || 0, buttons: button === 2 ? 2 : 1,
        bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true,
      }));
      await wait(80);
    };
    const clearHover = () => { ui.hoverLock = null; ui.hoverFish = null; ui.hoverTurtle = false; mouse.inside = false; ui.hover = null; };
    try {
      resetToFresh();
      autoBreedEnabled = false; autoHuntEnabled = false;
      await wait(600);
      check('店铺共 5 个页签：小鱼 / 装饰 / 出售 / 鱼缸 / 设备（无繁殖页）', SHOP_TABS.map((t) => t.id).join(',') === 'fish,decor,sell,tank,device', SHOP_TABS.map((t) => t.id));
      check('可购鱼种 15 种，5 种新鱼各 3 帧精灵', SHOP_SPECIES.length === 15 && ['parrot', 'lantern', 'lionfish', 'eel', 'sunfish'].every((id) => SPECIES[id] && SP.FISH[id] && SP.FISH[id].frames.length === 3), SHOP_SPECIES.map((id) => `${id}:${SP.FISH[id].w}x${SP.FISH[id].h}`));
      check('规则常数：孕育 12 秒 / 成长 60 秒 / 掠食概率 22% / 美人鱼 1% / 饿死 6 小时', BREED_DURATION === 12 && GROW_SECONDS === 60 && PREDATION_CHANCE === 0.22 && MERMAID_CHANCE === 0.01 && FEED_SECONDS === 6 * 3600, { BREED_DURATION, GROW_SECONDS, PREDATION_CHANCE, MERMAID_CHANCE, FEED_SECONDS });

      // 商店小鱼页：15 张卡、没有繁殖入口
      toasts.length = 0;
      openShop('fish');
      await wait(220);
      clearHover();
      await wait(220);
      await shot('28-shop-fish15');
      check('商店没有繁殖入口与繁殖卡片', !ui.hot.some((h) => h.id.startsWith('breed:')) && !SHOP_TABS.some((t) => t.id === 'breed') && ui.hot.filter((h) => h.id.startsWith('buy:')).length === 15, { buys: ui.hot.filter((h) => h.id.startsWith('buy:')).length, tabs: SHOP_TABS.map((t) => t.id), breedHot: ui.hot.filter((h) => h.id.startsWith('breed:')).length });
      closeModal();
      await wait(120);

      // ---------- 自动配对繁殖 + 孵化特效 ----------
      resetToFresh();
      autoBreedEnabled = false; autoHuntEnabled = false;
      await wait(160);
      state.fish = [];
      state.tutorialDone = true;
      const a = addFishTo(state, 'clown', { nickname: '橙橙', x: 180, y: 130 });
      const b = addFishTo(state, 'clown', { nickname: '小橘', x: 240, y: 130 });
      a.breedCooldown = 0; b.breedCooldown = 0;
      autoBreedEnabled = true; // 开启自动配对：仅因缸里有两条同种成鱼
      await wait(400);
      check('缸里同种两条成鱼自动开始配对（无需商店操作）', breedings.length === 1 && breedings[0].species === 'clown' && breedings[0].a && breedings[0].b && a.state === 'breed' && b.state === 'breed', { breedings: breedings.length, states: [a.state, b.state], started: huntStats.breedingStarted });
      check('配对后进入孕育期（12 秒），父母进入休息冷却且尚未生出宝宝', breedings[0] && breedings[0].dur === 12 && breedings[0].age < 1 && a.breedCooldown > 100 && b.breedCooldown > 100 && state.fish.length === 2, breedings[0] && { dur: breedings[0].dur, age: +breedings[0].age.toFixed(2), cd: [Math.round(a.breedCooldown), Math.round(b.breedCooldown)], fish: state.fish.length });
      autoBreedEnabled = false; // 后续手动推进
      await wait(1500);
      clearHover();
      await shot('29-breeding');
      check('孕育期间有爱心 / 气泡 / 光环特效，进度条推进', breedings.length === 1 && particles.some((p) => p.type === 'heart') && breedings[0].age > 1.2, { age: breedings[0] && +breedings[0].age.toFixed(2), hearts: particles.filter((p) => p.type === 'heart').length });

      window.__aq.ageBreeding(12);
      await wait(320);
      const baby = state.fish.find((f) => f !== a && f !== b);
      check('孕育完成：孵化出同种鱼苗（grow≈0），不占新的成鱼名额限制', Boolean(baby) && baby.species === 'clown' && baby.grow < 1 && !isGrown(baby) && growthStage(baby) === '鱼苗' && state.fish.length === 3, baby && { species: baby.species, quality: baby.quality, grow: +(baby.grow || 0).toFixed(2), stage: growthStage(baby) });
      clearHover();
      toasts.length = 0;
      floats.length = 0;
      await wait(240);
      await shot('30-fry-born');

      // ---------- 孵化后双亲一起游心形 ----------
      const heartEv = window.__aq.heartSwims[0];
      check('孵化后双亲一起游心形：进入 heart 状态并生成心形轨迹', Boolean(heartEv) && a.state === 'heart' && b.state === 'heart' && heartEv.dur === HEART_SWIM_SECONDS, heartEv && { states: [a.state, b.state], dur: heartEv.dur, k: +heartEv.k.toFixed(2), center: [Math.round(heartEv.cx), Math.round(heartEv.cy)] });
      await wait(1100);
      const onHeart = (f) => {
        if (!heartEv) return 99;
        const pt = { x: 0, y: 0 };
        const rad = f === heartEv.a ? 0.86 : 1.14;
        let best = 1e9;
        for (let i = 0; i < 96; i++) {
          heartPoint(heartEv, i / 96, pt);
          const hx = heartEv.cx + (pt.x - heartEv.cx) * rad;
          const hy = heartEv.cy + (pt.y - heartEv.cy) * rad;
          best = Math.min(best, Math.hypot(f.x - hx, f.y - hy));
        }
        return best;
      };
      const offA = onHeart(a), offB = onHeart(b);
      check('双亲沿心形轨迹并排游动（位置贴着心形轮廓）', offA < 16 && offB < 16, { offA: +offA.toFixed(1), offB: +offB.toFixed(1), a: [Math.round(a.x), Math.round(a.y)], b: [Math.round(b.x), Math.round(b.y)] });
      clearHover();
      toasts.length = 0;
      floats.length = 0;
      await wait(120);
      await shot('30b-heart-swim');
      window.__aq.ageHearts(99);
      await wait(220);
      check('心形游完后双亲回到闲游', a.state === 'wander' && b.state === 'wander' && window.__aq.heartSwims.length === 0, { states: [a.state, b.state], left: window.__aq.heartSwims.length });

      // ---------- 1 分钟成长过程 ----------
      window.__aq.ageGrowth(15);
      let gi = window.__aq.growthInfo(baby);
      check('成长 15 秒：仍为鱼苗，体型随进度放大', gi && !gi.grown && gi.stage === '鱼苗' && gi.factor > 0.4 && gi.factor < 0.85, gi);
      window.__aq.ageGrowth(15);
      gi = window.__aq.growthInfo(baby);
      check('成长 30 秒：进入幼鱼阶段', gi && !gi.grown && gi.stage === '幼鱼' && gi.factor > 0.58 && gi.factor < 0.95, gi);
      const babyPrice = sellPrice(baby);
      const babySell = sellFish(baby);
      check('成长中的鱼苗 / 幼鱼不能出售（售价 0，卖出被拒）', babyPrice === 0 && babySell === 0 && state.fish.includes(baby), { price: babyPrice, sell: babySell, fish: state.fish.length });
      toasts.length = 0;
      floats.length = 0;
      clearHover();
      await wait(520);
      floats.length = 0;
      await shot('31-fry-growing');
      // 未成年宝宝不会触发配对（父母仍在冷却，宝宝未成年）
      autoBreedEnabled = true;
      await wait(350);
      autoBreedEnabled = false;
      check('未成年鱼苗不会触发配对', breedings.length === 0, { breedings: breedings.length });
      window.__aq.ageGrowth(15);
      gi = window.__aq.growthInfo(baby);
      check('成长 45 秒：进入少年鱼阶段', gi && !gi.grown && gi.stage === '少年鱼' && gi.factor > 0.8, gi);
      window.__aq.ageGrowth(15);
      gi = window.__aq.growthInfo(baby);
      check('成长满 60 秒：长成成鱼，可出售', gi && gi.grown && gi.factor === 1 && growthStage(baby) === '成鱼' && sellPrice(baby) > 0, { ...gi, price: sellPrice(baby) });
      clearHover();
      toasts.length = 0;
      floats.length = 0;
      await wait(320);
      floats.length = 0;
      await shot('32-fry-grown');
      // 同种上限 3 条：先卖掉一条成鱼（顺便验证成鱼可正常出售），再把长大的宝宝和剩下的成鱼配对
      const soldParent = sellFish(a);
      check('成长后的成鱼可正常出售入账', soldParent > 0 && !state.fish.includes(a), { sold: soldParent, fish: state.fish.map((f) => f.nickname) });
      for (const f of state.fish) f.breedCooldown = 0;
      autoBreedEnabled = true;
      await wait(420);
      check('长成成鱼后即可参与配对（长大的宝宝和剩下的成鱼自动孕育新一窝）', breedings.length === 1 && breedings[0].species === 'clown' && (breedings[0].a === baby || breedings[0].b === baby), { breedings: breedings.length, pair: breedings[0] && [breedings[0].a.nickname, breedings[0].b.nickname] });
      autoBreedEnabled = false;
      if (breedings.length) {
        for (const ev of breedings.slice()) { if (ev.a) ev.a.state = 'wander'; if (ev.b) ev.b.state = 'wander'; }
        breedings.length = 0;
      }

      // ---------- 1% 美人鱼（强制命中验证） ----------
      resetToFresh();
      autoBreedEnabled = false; autoHuntEnabled = false;
      await wait(160);
      state.fish = [];
      state.tutorialDone = true;
      addFishTo(state, 'clown', { nickname: '橙橙', x: 200, y: 130 });
      addFishTo(state, 'clown', { nickname: '小橘', x: 250, y: 130 });
      mermaidRollOverride = true;
      const evM = startBreeding('clown', { force: true });
      check('配对孕育事件带 1% 美人鱼判定', Boolean(evM) && evM.mermaid === true && evM.dur === 12, evM && { mermaid: evM.mermaid, dur: evM.dur });
      const childM = evM ? finishBreeding(evM) : null;
      mermaidRollOverride = null;
      check('命中 1%：孵出传说品质美人鱼宝宝（同样从鱼苗开始成长）', Boolean(childM) && childM.species === 'mermaid' && childM.quality === 'legendary' && childM.grow < 1 && !isGrown(childM), childM && { species: childM.species, quality: childM.quality, grow: +(childM.grow || 0).toFixed(2) });
      if (childM) window.__aq.ageGrowth(60, 'mermaid');
      toasts.length = 0; floats.length = 0; particles.length = 0; clearHover();
      await wait(600);
      floats.length = 0; particles.length = 0; toasts.length = 0;
      if (childM) spawnHeart(childM.x + 14, childM.y - 26, { size: 12 });
      await wait(160);
      await shot('33-mermaid-grown');

      // ---------- 开心互动：绕鼠标快速游一圈 ----------
      resetToFresh();
      autoBreedEnabled = false; autoHuntEnabled = false;
      await wait(160);
      state.fish = [];
      state.tutorialDone = true;
      const jf = addFishTo(state, 'clown', { nickname: '欢欢', x: 200, y: 130 });
      window.__aq.setMouse(240, 130);
      await wait(120);
      const joyStarted = window.__aq.startJoy(jf);
      await wait(260);
      const ji = window.__aq.joyInfo(jf);
      check('开心时绕鼠标快速游一圈：进入 joy 状态，圆心就是鼠标位置', joyStarted && jf.state === 'joy' && Boolean(ji) && Math.abs(ji.cx - 240) < 1 && Math.abs(ji.cy - 130) < 1, { state: jf.state, joy: ji && { cx: Math.round(ji.cx), cy: Math.round(ji.cy), r: Math.round(ji.r), dur: +ji.dur.toFixed(2) } });
      const ang0 = ji ? ji.ang : 0;
      await wait(420);
      const ji2 = window.__aq.joyInfo(jf);
      const offCircle = ji2 ? Math.abs(Math.hypot(jf.x - ji2.cx, (jf.y - ji2.cy) / 0.78) - ji2.r) : 99;
      check('转圈过程：角度持续推进，鱼贴着圆周快速游', Boolean(ji2) && Math.abs(ji2.ang - ang0) > 0.3 && offCircle < 16, ji2 && { dAng: +(ji2.ang - ang0).toFixed(2), offCircle: +offCircle.toFixed(1), speed: Math.round(Math.hypot(jf.vx, jf.vy)) });
      clearHover();
      await wait(120);
      await shot('38-joy-circle');
      for (let i = 0; i < 60 && jf.state === 'joy'; i++) await wait(100);
      check('游完一圈后回到闲游并进入冷却', jf.state === 'wander' && jf.joyCd > 0, { state: jf.state, cd: +jf.joyCd.toFixed(1) });
      check('冷却中不会重复转圈', window.__aq.startJoy(jf) === false, { state: jf.state });
      // 摸头触发：点一下鱼，它就绕着鼠标转圈
      const jf2 = addFishTo(state, 'blue', { nickname: '乐乐', x: 180, y: 150 });
      await wait(220);
      window.__aq.setMouse(200, 150);
      await clickAt(jf2.x, jf2.y);
      await wait(180);
      check('摸头会让鱼开心并绕鼠标转圈', jf2.state === 'joy' && Boolean(window.__aq.joyInfo(jf2)), { state: jf2.state, joy: window.__aq.joyInfo(jf2) });
      clearHover();
      await wait(120);
      window.__aq.ageHearts(99);

      // ---------- 新鱼展示：白天 / 夜晚 ----------
      resetToFresh();
      autoBreedEnabled = false; autoHuntEnabled = false;
      await wait(160);
      state.fish = [];
      state.tutorialDone = true;
      state.decor = emptyDecor();
      state.decorOwned = emptyDecor();
      for (const id of ['coral', 'carpet', 'iwagumi', 'mossTree']) { state.decor[id] = true; state.decorOwned[id] = true; }
      hourOverride = 14;
      addFishTo(state, 'parrot', { nickname: '鹦鹦', x: 150, y: 120 });
      addFishTo(state, 'lantern', { nickname: '灯灯', x: 330, y: 98 });
      addFishTo(state, 'lionfish', { nickname: '狮狮', x: 100, y: 158 });
      addFishTo(state, 'eel', { nickname: '电电', x: 230, y: 178 });
      addFishTo(state, 'sunfish', { nickname: '圆圆', x: 300, y: 150 });
      for (const f of state.fish) f.huntCd = 999;
      await wait(650);
      clearHover();
      await shot('34-new-species-day');
      hourOverride = 22.0;
      await wait(750);
      clearHover();
      await shot('35-new-species-night');
      hourOverride = 14;

      // ---------- 捕食规则与概率 ----------
      resetToFresh();
      autoBreedEnabled = false; autoHuntEnabled = false;
      await wait(160);
      state.fish = [];
      state.tutorialDone = true;
      const fClown = addFishTo(state, 'clown', { nickname: '小橙', x: 200, y: 150 });
      const fButterfly = addFishTo(state, 'butterfly', { nickname: '蝶蝶', x: 250, y: 130 });
      const fPuffer = addFishTo(state, 'puffer', { nickname: '气气', x: 300, y: 150 });
      const fJelly = addFishTo(state, 'jelly', { nickname: '粉云', x: 330, y: 100 });
      const fMermaid = addFishTo(state, 'mermaid', { nickname: '汐汐', x: 350, y: 130 });
      const fRay = addFishTo(state, 'ray', { nickname: '蝠蝠', x: 280, y: 190 });
      const fLion = addFishTo(state, 'lionfish', { nickname: '狮狮', x: 170, y: 140 });
      const fEel = addFishTo(state, 'eel', { nickname: '电电', x: 180, y: 180 });
      const fSun = addFishTo(state, 'sunfish', { nickname: '圆圆', x: 220, y: 160 });
      const rules = {
        lion_clown: canEat(fLion, fClown), eel_clown: canEat(fEel, fClown), sun_butterfly: canEat(fSun, fButterfly),
        lion_butterfly: canEat(fLion, fButterfly), sun_ray: canEat(fSun, fRay), sun_lion: canEat(fSun, fLion),
        sun_puffer: canEat(fSun, fPuffer), sun_jelly: canEat(fSun, fJelly), sun_mermaid: canEat(fSun, fMermaid),
      };
      check('掠食规则：体型差≥2 才可吞（狮子鱼/电鳗吃小丑鱼，翻车鱼吃蝴蝶鱼）', rules.lion_clown && rules.eel_clown && rules.sun_butterfly, rules);
      check('掠食规则：体型差不足 / 掠食鱼之间互不吞食', !rules.lion_butterfly && !rules.sun_ray && !rules.sun_lion, rules);
      check('掠食规则：河豚 / 水母 / 美人鱼不可被吞', !rules.sun_puffer && !rules.sun_jelly && !rules.sun_mermaid, rules);

      // 概率与追猎：先关闭概率（forceHunt false）确认不出手，再开启确认出手并吞食
      state.fish = [];
      const pred1 = addFishTo(state, 'lionfish', { nickname: '狮狮', x: 200, y: 140 });
      const prey1 = addFishTo(state, 'yellow', { nickname: '金条', x: 250, y: 140 });
      const pinClose = () => {
        pred1.x = 200; pred1.y = 140; pred1.tx = 200; pred1.ty = 140; pred1.vx = 0; pred1.vy = 0; pred1.retarget = 9; pred1.huntCd = 0;
        prey1.x = 230; prey1.y = 140; prey1.tx = 230; prey1.ty = 140; prey1.vx = 0; prey1.vy = 0; prey1.retarget = 9; prey1.breedCooldown = 999;
      };
      pinClose();
      const startedBefore = huntStats.started;
      autoHuntEnabled = true; huntRollAcc = 0; huntRollOverride = false;
      await wait(1850);
      check('掠食概率未命中：掠食鱼按兵不动，小鱼安全', huntStats.started === startedBefore && pred1.state !== 'hunt' && state.fish.includes(prey1), { started: huntStats.started, state: pred1.state, fish: state.fish.map((f) => f.nickname) });
      pinClose(); huntRollAcc = 0; huntRollOverride = true;
      await wait(1800);
      const started = huntStats.started > startedBefore && (pred1.state === 'hunt' || !state.fish.includes(prey1));
      check('掠食概率命中：掠食鱼锁定小鱼开始追猎（头顶「猎」/ 小鱼「逃」）', started, { started: huntStats.started, state: pred1.state, prey: state.fish.some((f) => f === prey1) });
      // 拉近一点并截下追猎瞬间（不直接吞掉）
      if (state.fish.includes(prey1)) {
        pred1.x = 200; pred1.y = 140; pred1.vx = 0; pred1.vy = 0; pred1.huntTimer = HUNT_MAX_TIME;
        prey1.x = 230; prey1.y = 140; prey1.vx = 0; prey1.vy = 0;
      }
      clearHover();
      await wait(180);
      await shot('36-hunt');
      let eaten = false;
      for (let i = 0; i < 80; i++) {
        if (!state.fish.includes(prey1)) { eaten = true; break; }
        await wait(100);
      }
      check('掠食鱼追上后吞掉小鱼：小鱼直接消失（不是可捞死鱼）', eaten && huntStats.eaten >= 1 && deadFishCount() === 0, { eaten, eatenCount: huntStats.eaten, dead: deadFishCount(), fish: state.fish.map((f) => f.nickname) });
      check('吞食后掠食鱼经验 +2、饱食回满', pred1.xp >= 2 && pred1.fullness > 99 && pred1.sinceFed < 2 && pred1.state !== 'hunt', { xp: pred1.xp, full: Math.round(pred1.fullness), since: +pred1.sinceFed.toFixed(1), state: pred1.state });
      toasts.length = 0;
      await wait(180);
      await shot('37-after-hunt');

      saveNow();
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { /* ignore */ }
      check('存档记录 grow 字段与捕食后的鱼只', Boolean(saved) && Array.isArray(saved.fish) && saved.fish.every((f) => typeof f.grow === 'number') && saved.fish.some((f) => f.species === 'lionfish') && !saved.fish.some((f) => f.species === 'yellow'), saved && saved.fish.map((f) => `${f.species}:${f.grow}`));

      // ---------- 新互动：点掠食鱼一下可以吓停追猎 ----------
      resetToFresh();
      autoBreedEnabled = false; autoHuntEnabled = false;
      await wait(160);
      state.fish = [];
      state.tutorialDone = true;
      const scarePred = addFishTo(state, 'lionfish', { nickname: '狮狮', x: 210, y: 140 });
      const scarePrey = addFishTo(state, 'yellow', { nickname: '金条', x: 260, y: 140 });
      startHunt(scarePred, scarePrey);
      const huntingBefore = scarePred.state === 'hunt' && scarePred.huntTarget === scarePrey;
      window.__aq.pet(scarePred);
      check('点一下正在追猎的掠食鱼：吓停追猎、回到闲游，猎物安全', huntingBefore && scarePred.state === 'wander' && !scarePred.huntTarget && state.fish.includes(scarePrey), { before: huntingBefore, state: scarePred.state, preySafe: state.fish.includes(scarePrey) });

      // ---------- 新玩法：夜里的小事件（飘来夜光宝箱） ----------
      resetToFresh();
      autoBreedEnabled = false; autoHuntEnabled = false;
      await wait(160);
      state.fish = [];
      state.tutorialDone = true;
      hourOverride = 22;
      await wait(260);
      window.__aq.spawnNightChest(240, 108, 1);
      await wait(220);
      const chestBefore = window.__aq.chestInfo();
      const coinsBeforeChest = state.coins;
      clearHover();
      await shot('39-night-chest');
      await clickAt(chestBefore.x, chestBefore.y);
      await wait(260);
      const chestAfter = window.__aq.chestInfo();
      const prize = state.coins - coinsBeforeChest;
      await wait(1100);
      check('宝箱只结算一次，动画结束后余额不变', chestBefore.active && !chestAfter.active && prize >= 6 && prize <= 15 && state.coins === coinsBeforeChest + prize, { prize, total: state.coins });
      check('夜光宝箱每小时触发一次（下次刷新间隔约 3600 秒）', chestAfter.timer > 3590 && chestAfter.timer <= 3600, { timer: chestAfter.timer });
      hourOverride = 14;
      await wait(120);

      R.summary = { pass: R.pass, fail: R.fail, fish: state.fish.length, stats: { ...huntStats } };
    } catch (err) {
      R.error = String((err && err.stack) || err);
    }
    mermaidRollOverride = null;
    huntRollOverride = null;
    if (api && api.test) {
      await api.test.report('report-nature', R);
      await api.test.quit();
    }
  }

  async function boot() {
    // 字体加载：像素风格用 Fusion Pixel；低多边形风格用系统无衬线字体
    if (IS_LOWPOLY) {
      fontOk = false;
    } else {
      try {
        await Promise.all([
          document.fonts.load('12px FusionPixel', '摸鱼小缸 海底鱼店 0123456789'),
          document.fonts.load('24px FusionPixel', '摸鱼小缸 海底鱼店 怎么玩'),
        ]);
        fontOk = document.fonts.check('12px FusionPixel');
      } catch { fontOk = false; }
    }

    api = window.aquarium || null;
    isDesktop = Boolean(api && api.isDesktop);
    if (isDesktop) document.body.classList.add('desktop');
    let info = {};
    if (api && api.info) {
      try { info = await api.info(); } catch { info = {}; }
    }
    isTest = Boolean(info.isTest);
    scenario = info.scenario || '';
    if (isDesktop) desktopOnTop = info.alwaysOnTop !== false;
    desktopPrefs = info.preferences || {};
    // 浏览器预览参数
    const q = new URLSearchParams(location.search);
    if (q.get('fresh') === '1' && (isTest || ['localhost','127.0.0.1'].includes(location.hostname))) {
      try { localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY+':backups'); } catch {}
    }
    if (q.get('hour') != null && Number.isFinite(Number(q.get('hour')))) hourOverride = Number(q.get('hour'));
    if (q.get('scenario')) scenario = q.get('scenario');

    bindEvents();

    if (scenario === 'sheet') {
      renderSheet();
      if (isTest && api && api.test) {
        await wait(300);
        await shot('sprite-sheet');
        await api.test.quit();
      }
      return;
    }

    state = loadState();
    resetRuntime();
    currentHour(); // 初始化
    light = WORLD.lightingAt(currentHour());
    resumeNests();
    if (storageNotice) addToast(storageNotice, 6);
    // 音频：默认开启（state.muted 为真则保持静音）
    AUDIO.init().catch(() => {});
    if (state.muted) AUDIO.setEnabled(false);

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
    resetFresh() { resetToFresh(); },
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
    touchCardRect() { return touchCardRect(); },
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
})();
