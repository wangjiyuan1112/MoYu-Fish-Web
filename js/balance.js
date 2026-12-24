'use strict';
const FISH_CAP = 24;
const RESERVE_CAP = 12;
const SPECIES_CAP = 8;

const FOOD_PERIOD = 6.5;
const COIN_LIMIT = Number.MAX_SAFE_INTEGER;
const FIRST_CLOWN_PRICE = 180;
const COIN_STOP_SECONDS = 5 * 3600;
const COIN_WARNING_SECONDS = COIN_STOP_SECONDS - 300;

const DIGEST_SECONDS = 60;
const FATAL_FULLNESS = 160;
const NICK_MAX = 6; // 改名、读档、家谱共用的昵称字数上限
const FEED_SECONDS = 6 * 3600;   // 6 小时
const HUNGER_LAST_CALL = FEED_SECONDS - 300; // 剩约 5 分钟时最后提醒一次
// 商店设备：自动喂食器（界面开着时每 30 分钟自动撒一次鱼食）
const AERATOR_PRICE = 68000;
const AERATOR_BOOST = .03;
const FEEDER_PRICE = 50000;
const AUTO_FEED_INTERVAL = 1800; // 30 分钟
const AUTO_FEED_PELLETS = 6;
// 互动：开心时绕着鼠标快速游一圈 / 孵化后双亲一起游一个心形
const JOY_MAX_FISH = 3;          // 同时最多几条鱼在绕鼠标转圈
const JOY_CD_MIN = 9;            // 单条鱼两次转圈的最小间隔（秒）
const JOY_CD_MAX = 15;
const HEART_SWIM_SECONDS = 7;    // 孵化后双亲一起游心形的时长
const HEART_LAG = 0.03;          // 两条鱼沿心形路径的前后间距（占整圈比例）
const BREED_COOLDOWN = 20 * 60;  // 配对后父母需要休息 20 分钟
const BREED_COOLDOWN_MAX = BREED_COOLDOWN; // 读档与入缸时冷却上限，避免 20 分钟休息被截短
const BREED_MIN_FULLNESS = 40;   // 配对所需的最低饱食度
const MERMAID_CHANCE = 0.01;     // 同种繁殖产出传说美人鱼的概率
const BREED_DURATION = 12;       // 同种成鱼自动配对后的孕育时长（有孵化特效）
const GROW_SECONDS = 10 * 60;    // 鱼宝宝从鱼苗长成成鱼需要 10 分钟
const LEGACY_GROW_SECONDS = 60;  // 旧档成长按 1 分钟计，读档时按比例迁到新时长
const SAVE_VERSION = 3;          // 3：成长改为 10 分钟，繁殖子代半价标记
const BRED_SALE_RATE = 0.5;      // 更新后出生的繁殖子代（含美人鱼）按原回收价一半出售
const CREATURE_SCALE = (2 / 3) ** 2; // 仅缩放缸内生物，保留原有觅食和繁殖距离。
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

// ------------------------------------------------------------------
// 数据表
// ------------------------------------------------------------------
// size：体型等级（1 小 / 2 中小 / 3 大 / 4 巨型 / 5 超巨），掠食者体型至少大 2 档才能吞小鱼
const FISH_PRICE_SCALE = 20;
const SPECIES = {
  clown: { id: 'clown', name: '小丑鱼', price: FISH_PRICE_SCALE * 12, coin: 1, interval: 32, speed: 32, yMin: 62, yMax: 186, bobRate: 3.2, bobAmp: 1.2, rate: 7.2, size: 1, desc: '精力旺盛的贪吃鬼，哪儿有吃的就往哪儿冲。', names: ['橙橙', '小橘', '条条', '橘座'] },
  blue: { id: 'blue', name: '蓝吊', price: FISH_PRICE_SCALE * 20, coin: 1, interval: 28, speed: 29, yMin: 66, yMax: 184, bobRate: 2.6, bobAmp: 1.0, rate: 6.6, size: 1, desc: '记性不太好，但永远记得开饭时间。', names: ['蓝波', '海蓝', '蓝调', '小蓝'] },
  yellow: { id: 'yellow', name: '黄金吊', price: FISH_PRICE_SCALE * 20, coin: 1, interval: 32, speed: 25, yMin: 70, yMax: 180, bobRate: 2.1, bobAmp: 1.0, rate: 5.4, size: 1, desc: '明黄色的小太阳，游起来慢悠悠。', names: ['金条', '小黄', '柠柠', '元宝'] },
  butterfly: { id: 'butterfly', name: '蝴蝶鱼', price: FISH_PRICE_SCALE * 30, coin: 2, interval: 48, speed: 24, yMin: 62, yMax: 176, bobRate: 2.4, bobAmp: 0.9, rate: 5.0, size: 2, desc: '系着黑眼带的优雅舞者，喜欢啄啄珊瑚。', names: ['蝶蝶', '小斑', '舞舞', '白纱'] },
  puffer: { id: 'puffer', name: '河豚', price: FISH_PRICE_SCALE * 40, coin: 2, interval: 44, speed: 19, yMin: 84, yMax: 190, bobRate: 1.9, bobAmp: 1.3, rate: 4.6, size: 2, inedible: true, desc: '一摸就鼓成小球；有毒带刺，掠食者不敢吃它。', names: ['气气', '鼓鼓', '河河', '球球'] },
  angel: { id: 'angel', name: '神仙鱼', price: FISH_PRICE_SCALE * 52, coin: 2, interval: 40, speed: 20, yMin: 66, yMax: 178, bobRate: 1.8, bobAmp: 1.1, rate: 4.2, size: 2, desc: '高鳍长尾的皇家选手，游姿从容不迫。', names: ['皇叔', '仙仙', '高鳍', '小皇'] },
  seahorse: { id: 'seahorse', name: '海马', price: FISH_PRICE_SCALE * 62, coin: 3, interval: 48, speed: 15, yMin: 108, yMax: 188, bobRate: 1.5, bobAmp: 2.0, rate: 3.0, size: 2, desc: '喜欢贴在海草边发呆，尾巴卷卷的。', names: ['阿海', '卷卷', '小海', '慢慢'] },
  jelly: { id: 'jelly', name: '水母', price: FISH_PRICE_SCALE * 76, coin: 3, interval: 44, speed: 11, yMin: 64, yMax: 168, bobRate: 1.3, bobAmp: 2.8, rate: 2.6, size: 2, inedible: true, desc: '半透明的小夜灯，入夜后会发出柔和荧光，没人敢吃它。', names: ['粉云', '果冻', '灯灯', '软软'] },
  mandarin: { id: 'mandarin', name: '七彩麒麟鱼', price: FISH_PRICE_SCALE * 92, coin: 3, interval: 38, speed: 21, yMin: 86, yMax: 190, bobRate: 2.2, bobAmp: 1.0, rate: 6.2, size: 2, desc: '全身撞色花纹的「海底宝石」，少见又耀眼。', names: ['彩虹', '麒麟', '花花', '宝石'] },
  parrot: { id: 'parrot', name: '鹦嘴鱼', price: FISH_PRICE_SCALE * 74, coin: 3, interval: 40, speed: 22, yMin: 74, yMax: 184, bobRate: 2.2, bobAmp: 1.0, rate: 5.2, size: 2, desc: '蓝绿鳞身配粉橙鳍，爱用鹦鹉喙啃礁石海藻。', names: ['鹦鹦', '翡翠', '小鹦', '彩嘴'] },
  lantern: { id: 'lantern', name: '灯笼鱼', price: FISH_PRICE_SCALE * 148, coin: 4, interval: 42, speed: 15, yMin: 84, yMax: 178, bobRate: 1.6, bobAmp: 1.4, rate: 3.6, size: 2, desc: '头顶挂着一盏发光小灯笼，夜里像会游的灯。', names: ['灯灯', '小灯笼', '萤萤', '光光'] },
  ray: { id: 'ray', name: '鳐鱼', price: FISH_PRICE_SCALE * 118, coin: 4, interval: 44, speed: 25, yMin: 156, yMax: 196, bobRate: 1.2, bobAmp: 1.2, rate: 4.4, size: 4, desc: '贴着沙地滑翔的温柔大家伙，扇翅膀的节奏很治愈。', names: ['蝠蝠', '飞毯', '宽宽', '滑滑'] },
  lionfish: { id: 'lionfish', name: '狮子鱼', price: FISH_PRICE_SCALE * 86, coin: 3, interval: 42, speed: 18, yMin: 80, yMax: 186, bobRate: 1.7, bobAmp: 1.0, rate: 4.2, size: 3, predator: true, desc: '会追猎吞掉小很多的鱼；点它一下可吓停追猎。', names: ['狮狮', '条纹', '毒刺', '王者'] },
  eel: { id: 'eel', name: '电鳗', price: FISH_PRICE_SCALE * 176, coin: 5, interval: 48, speed: 19, yMin: 96, yMax: 188, bobRate: 2.6, bobAmp: 1.8, rate: 3.4, size: 3, predator: true, desc: '会追猎吞掉体型很小的鱼；点它一下可吓停追猎。', names: ['电电', '闪电', '长条', '滋滋'] },
  sunfish: { id: 'sunfish', name: '翻车鱼', price: FISH_PRICE_SCALE * 238, coin: 6, interval: 52, speed: 11, yMin: 112, yMax: 186, bobRate: 1.2, bobAmp: 1.6, rate: 2.4, size: 5, predator: true, desc: '会一口吞下小鱼的巨型呆萌大鱼；点它一下可吓停追猎。', names: ['圆圆', '呆呆', '大饼', '翻翻'] },
  betta: { id: 'betta', name: '斗鱼', price: FISH_PRICE_SCALE * 500, coin: 8, interval: 48, speed: 17, yMin: 71, yMax: 179, bobRate: 1.55, bobAmp: 1.5, rate: 2.65, size: 2, desc: '孔雀蓝的鳞片，绯红的半月长尾。小心和翻车鱼混养。', names: ['流霞', '绯羽', '绫波', '丹青'] },
  koi: { id:'koi', name:'锦鲤', price:20000, coin:13, interval:48, speed:16, yMin:70, yMax:180, bobRate:1.28, bobAmp:1.35, rate:2.8, size:2, noBreed:true, noQuality:true, desc:'五色随机，会让买它的人充满好运。', names:['鸿运','如意','锦年','丹霞'] },
  mermaid: { id: 'mermaid', name: '美人鱼', price: FISH_PRICE_SCALE * 220, coin: 6, interval: 24, speed: 13, yMin: 76, yMax: 176, bobRate: 1.5, bobAmp: 2.2, rate: 3.4, size: 2, inedible: true, secret: true, desc: '传说品质的海底歌姬，只在同种小鱼自动配对时以 1% 概率诞生。', names: ['汐汐', '珍珠', '月歌', '海莉'] },
};
const SPECIES_ORDER = ['clown', 'blue', 'yellow', 'butterfly', 'puffer', 'angel', 'seahorse', 'jelly', 'mandarin', 'parrot', 'lantern', 'ray', 'lionfish', 'eel', 'sunfish', 'betta', 'koi'];
const SHOP_SPECIES = SPECIES_ORDER; // 美人鱼不可购买，只通过繁殖获得
const PREDATOR_IDS = SPECIES_ORDER.filter((id) => SPECIES[id].predator);

// 装饰：全部重新设计，参考热门水草造景（沉木莫斯 / Iwagumi 岩组 / 荷兰草缸 / 假山叠石 / 模型入缸）
const DECOR_DEFS = [
  { id: 'coral', name: '珊瑚花园', price: 2600, desc: '鹿角珊瑚配管状珊瑚和海葵，礁石底座。' },
  { id: 'kelp', name: '海草森林', price: 3000, desc: '高大的海带随水流摇摆，是小鱼的避风港。' },
  { id: 'bubbler', name: '气泡石', price: 3400, desc: '咕噜咕噜不停冒泡，自带治愈白噪音。' },
  { id: 'clam', name: '珍珠贝', price: 4600, desc: '半张着壳晒太阳，珍珠会一闪一闪发光。' },
  { id: 'carpet', name: '矮珍珠草毯', price: 7800, desc: '一片会冒珍珠气泡的鲜绿草毯，铺在沙面上。' },
  { id: 'iwagumi', name: '石山岩组', price: 10800, desc: '一大两小三块青龙石配草皮，经典 Iwagumi 岩组。' },
  { id: 'mossTree', name: '莫斯树桩', price: 12800, desc: '老树桩顶着蓬松莫斯冠，气根垂在水中。' },
  { id: 'holland', name: '荷兰花圃', price: 14800, desc: '红橙粉紫十丛有茎草，热闹的荷兰式草缸。' },
  { id: 'driftwood', name: '沉木拱桥', price: 16800, desc: '深褐沉木盘成拱桥，枝头爬满亮绿莫斯。' },
  { id: 'bigBranch', name: '巨枝沉木', price: 19800, desc: '斜贯鱼缸的粗壮沉木，多级大枝挂满莫斯。' },
  { id: 'rockery', name: '假山叠石', price: 23800, desc: '三层叠石假山，带洞穴、小瀑布和苔藓。' },
  { id: 'gundam', name: '沉没探机', price: 29800, desc: '半埋在沙里的机体残骸，锈蚀青苔，夜里电子眼还会发光。' },
  { id:'conch', name:'星砂海螺', price:5800, desc:'一颗橙红海星倚着桃色海螺。' },
  { id:'fan', name:'紫霞海扇', price:8600, desc:'细密的紫色枝条在礁石上铺成一面扇。' },
  { id:'amphora', name:'古港陶罐', price:11600, desc:'海草从沉睡的双耳陶罐中长出。' },
  { id:'anchor', name:'锈铜船锚', price:15600, desc:'旧缆绳缠绕着覆满青苔的铜锚。' },
  { id:'quartz', name:'潮汐晶簇', price:20800, desc:'蓝绿晶柱从管珊瑚之间探出。' },
  { id:'temple', name:'白石神殿', price:26800, desc:'三根白石柱托起长满苔藓的残檐。' },
  { id:'beacon', name:'落日灯塔', price:32800, desc:'红白相间的灯塔守着金色灯火。' },
  { id:'wreck', name:'沉帆号', price:39800, desc:'断桅半帆，船舷下住着一丛珊瑚。' },
];
// 旧版已下架的造景：读档时按原价退还金币
const LEGACY_DECOR_PRICES = { statue: 68, crownGrass: 128 };
const DECOR_MAP = Object.fromEntries(DECOR_DEFS.map((d) => [d.id, d]));

const LEVEL_XP = [0, 2, 6, 13, 24];

const BALANCE = {
  buyThresholds: [.74,.94,.99],
  childThresholds: [.15,.55,.85],
  mutation: .08, star: .005, resize: .18, temperament: .25,
  ownedBonus: .04, decorBonus: .02, levelInterval: .9, saleBase: .55, saleStep: .1,
};
