'use strict';
function fishBuyPrice(id) {
  return id === 'clown' && state.clownOffer ? FIRST_CLOWN_PRICE : SPECIES[id].price;
}

// 余额与累计收入在结算、导入、重载时使用同一整数范围。
function creditCoins(amount) {
  const paid = Math.min(COIN_LIMIT - state.coins, amount);
  state.coins += paid;
  state.totalCoins = Math.min(COIN_LIMIT, state.totalCoins + paid);
  return paid;
}

function breedingParent(f) {
  return breedings.find(b => b.a === f || b.b === f);
}
function saleWarning(f) {
  if (f.species !== 'betta') return '';
  const name = f.gift ? '赠送斗鱼' : '这条斗鱼';
  return '卖出' + name + '，每次少收 ' + coinValue(f) + ' 枚';
}
function saleBlock(f) {
  if (f.relief) return '救济鱼不能出售';
  const nest = breedingParent(f);
  if (nest) return '正在孕育，' + Math.max(1, Math.ceil(nest.dur - nest.age)) + ' 秒后可出售';
  if (sellPrice(f) > COIN_LIMIT - state.coins) return '金币已达存储上限，请先消费再出售';
  return '';
}
function rollBuyQuality() {
  const r = Math.random();
  if (r < BALANCE.buyThresholds[0]) return 'common';
  if (r < BALANCE.buyThresholds[1]) return 'rare';
  if (r < BALANCE.buyThresholds[2]) return 'epic';
  return 'legendary';
}

function rollMermaid() {
  if (mermaidRollOverride != null) return mermaidRollOverride;
  return Math.random() < MERMAID_CHANCE;
}

/** 宝宝品质在父母较高品质附近浮动，偶尔变异升阶（普通<稀有<史诗，传说只属于美人鱼） */
function rollChildQuality(qa, qb) {
  const base = Math.max(QUALITY_ORDER.indexOf(qa), QUALITY_ORDER.indexOf(qb), 0);
  const r = Math.random() + (state.aerator ? AERATOR_BOOST : 0);
  let idx;
  if (r < BALANCE.childThresholds[0]) idx = base - 1;
  else if (r < BALANCE.childThresholds[1]) idx = base;
  else if (r < BALANCE.childThresholds[2]) idx = base + 1;
  else idx = base + 2;
  return QUALITY_ORDER[clamp(idx, 0, 2)];
}


function coinInterval(f) {
  const def = SPECIES[f.species];
  let iv = def.interval / ((1 + BALANCE.ownedBonus * decorOwnedCount() + BALANCE.decorBonus * decorCount()) *
    (1 + .03 * Math.max(0, QUALITY_ORDER.indexOf(f.quality))));
  if (f.level >= 4) iv *= BALANCE.levelInterval;
  return iv;
}
function coinValue(f) {
  const def = SPECIES[f.species];
  return def.coin + (f.level >= 3 ? 1 : 0) + (f.level >= 5 ? 1 : 0);
}

const ungraded = {id:null, name:'', color:'#ffe6ba', mult:1};
function qualityOf(f) { if (SPECIES[f?.species]?.noQuality) return ungraded; return QUALITIES[f && f.quality] || QUALITIES.common; }

/** 出售价 = 基础价 × 品质倍率（普通1 / 稀有1.8 / 史诗3.2 / 传说6）× 等级加成 */
function sellPrice(f) {
  if (!f || f.dead || f.relief) return 0;
  if (!isGrown(f)) return 0; // 鱼苗/幼鱼还在长大，暂不出售
  const def = SPECIES[f.species];
  if (!def) return 0;
  const q = qualityOf(f);
  // 先以原计价单位取整，确保每个品质和等级的回收价都精确放大。
  const full = FISH_PRICE_SCALE * Math.max(1, Math.round(def.price / FISH_PRICE_SCALE * q.mult * (BALANCE.saleBase + BALANCE.saleStep * (Math.max(1, f.level) - 1))));
  // 只对更新后出生的繁殖子代折价；旧收藏和商店鱼保持原价。
  if (f.bredHalf) return Math.max(1, Math.round(full * BRED_SALE_RATE));
  return full;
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
  const blocked = saleBlock(f);
  if (blocked) { notify(blocked,'error'); return 0; }
  const price = sellPrice(f);
  const q = qualityOf(f);
  const def = SPECIES[f.species];
  if (q.id === 'legendary' || q.id === 'epic') protectSave('出售前');
  state.fish.splice(idx, 1);
  creditCoins(price);
  if (ui.sellConfirm === f.uid) ui.sellConfirm = null;
  if (ui.tappedFish === f) ui.tappedFish = null;
  ui.coinPulse = 1;
  for (let i = 0; i < 6; i++) spawnSparkles(f.x, f.y - 6, 1, 14, { size: pick([7, 9]) });
  for (let i = 0; i < 3; i++) spawnBubble(f.x + rnd(-8, 8), f.y - 6, { size: pick([6, 8]), vy: -rnd(18, 30) });
  addFloat(f.x, f.y - 24, `+${price} 金币`, '#ffe36a');
  notify(`已出售 ${f.nickname}（${q.name?q.name+'·':''}${def.name}），入账 +${price} 金币`, 'ok');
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

function buyAerator() {
  if (state.aerator) {
    notify('打氧机已安装，繁殖加成持续生效','info');
    return false;
  }
  if (state.coins < AERATOR_PRICE) {
    notify(`打氧机还差 ${AERATOR_PRICE-state.coins} 枚金币`,'error');
    AUDIO.sfx('deny');
    return false;
  }
  state.coins -= AERATOR_PRICE;
  state.aerator = true;
  markDirty();
  saveNow();
  AUDIO.sfx('buy');
  notify('打氧机已安装，鱼苗更容易获得高品质','ok');
  return true;
}

/** 自动喂食器：50000 金币买断；已安装后点击只提示状态 */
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
