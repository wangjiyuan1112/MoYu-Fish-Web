'use strict';
// ------------------------------------------------------------------
// 海底鱼店
// ------------------------------------------------------------------
const SHOP = { x: 22, y: 12, w: 436, h: 244 };

function drawTab(id, x, y, w, label, active) {
  const h = 20;
  const hov = ui.hover === id;
  craft.button(ctx,x,y,w,h,active,hov);
  txt(label,x+w/2,y+4,{align:'center',color:active?'#39251a':'#f5e8cb',shadow:false});
  addHot(id, x, y, w, h);
}

function cardRect(idx, y0) {
  const col = idx % 5, row = Math.floor(idx / 5);
  return { x: SHOP.x + 12 + col * 83, y: y0 + row * 54, w: 79, h: 51 };
}

function cardFrame(x,y,w,h,hov) {
  craft.card(ctx,x,y,w,h,hov);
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
  drawCoin(sx, cy + 1);
  txt(priceStr, sx + 14, cy, { color: affordable ? '#ffe36a' : '#ff9d8c' });
}

function fishCardRect(idx) {
  return {x:SHOP.x+11+idx%4*104,y:SHOP.y+62+Math.floor(idx/4)*40,w:101,h:37};
}

function drawShopCard(idx,key) {
  const id='buy:'+key;
  const def=SPECIES[key],sp=SP.FISH[key],owned=speciesCount(key);
  const {x,y,w,h}=fishCardRect(idx);
  const hov=ui.hover===id;
  const special=key==='betta';
  craft.card(ctx,x,y,w,h,hov,special);
  const danger = riskNames(key).length > 0;
  const sc=Math.min(40/sp.w,(def.predator || danger?20:29)/sp.h);
  const dw=sp.w*sc,dh=sp.h*sc;
  const cy=y+(def.predator || danger?12:18);
  const phase=(t*def.rate*.147+idx*.37)%1;
  cardGlow(x+22,cy,14,hov);
  ctx.drawImage(sp.frames[Math.floor(phase*sp.frames.length)],x+22-dw/2,cy-dh/2,dw,dh);
  if(def.predator || danger){
    craft.box(ctx,x+6,y+23,32,11,2,'#79382d');
    txt(danger ? (def.predator?'会捕食':'被捕食') : '掠食',x+22,y+23.5,{size:10,align:'center',color:'#ffe0bc',shadow:false});
  }
  const name=owned?def.name+' ×'+owned:def.name;
  txt(name,x+45,y+2,{size:Math.min(12,Math.floor(51*12/measureText(name,12))),color:special?'#ffe29d':'#fff1d3',shadow:false});
  drawCoin(x+45,y+15,10);
  txt(String(def.price),x+58,y+14,{size:11,color:state.coins>=def.price?'#ffdc7b':'#ffab8e',shadow:false});
  let status='+'+def.coin+'/'+def.interval+'s';
  const limit=owned+Number(!!breedingFor(key))>=SPECIES_CAP;
  const blocked=deadFishCount()>0||fishCount()+breedings.length>=FISH_CAP||limit;
  if(deadFishCount())status='先捞死鱼';
  else if(limit)status=owned>=SPECIES_CAP?'同种已满':'鱼苗预留';
  else if(fishCount()+breedings.length>=FISH_CAP)status='鱼缸已满';
  txt(status,x+45,y+25,{size:10,color:blocked?'#f3b69a':'#abdfcf',shadow:false});
  addHot(previewMode?'preview:'+key:id,x,y,w,h);
}

function decorPreview(def) {
  const spriteMap = {
    coral: DECOR_SPR.coralGarden, bubbler: DECOR_SPR.bubbler, clam: DECOR_SPR.clam,
    carpet: DECOR_SPR.carpet, iwagumi: DECOR_SPR.iwagumi, driftwood: DECOR_SPR.driftwood,
    mossTree: DECOR_SPR.mossTree, holland: DECOR_SPR.holland, bigBranch: DECOR_SPR.bigBranch,
    rockery: DECOR_SPR.rockery, gundam: DECOR_SPR.gundam,
  };
  const sprite = def.id === 'kelp' ? PREVIEW.kelpForest : spriteMap[def.id];
  return { sprite, w: sprite.logicalW, h: sprite.logicalH };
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
  ctx.imageSmoothingEnabled = true;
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
  const id = management + ':' + f.uid;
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
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sp.frames[0], Math.round(x + 4 + (26 - dw) / 2), Math.round(y + 13 + (26 - dh) / 2), dw, dh);
  ctx.restore();
  txt(f.nickname, x + 33, y + 5, { size: Math.min(13,63/f.nickname.length), color: hov ? '#fff5d6' : '#ffe9a8' });
  txt(`${q.name} Lv.${f.level}`, x + 33, y + 20, { color: q.color, shadow: false });
  if (management !== 'sell') {
    txt(management==='store'?'寄养 →':'← 接回',x+33,y+34,{color:'#9ff0b9'});
  } else if (!isGrown(f)) {
    txt(`${growthStage(f)} ${fmtLeft(GROW_SECONDS - f.grow)}`, x + 33, y + 35, { color: '#bfeaff', shadow: false });
  } else {
    drawCoin(x + 33, y + 35);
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
  WORLD.drawPreview(ctx,style.id,x+6,y+4,88,50);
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
  craft.box(ctx,x+8,y+10,92,76,4,craft.brass);
  craft.box(ctx,x+9,y+11,90,74,3,craft.deep);
  ctx.fillStyle = 'rgba(160,235,255,0.10)';
  ctx.fillRect(x + 12, y + 16, 36, 2);
  ctx.fillRect(x + 58, y + 44, 30, 2);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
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
  { id: 'sell', label: '出售寄养' },
  { id: 'tank', label: '鱼缸' },
  { id: 'device', label: '设备' },
];

const categories = ['全部','非掠食','掠食','缸内','无冲突'];
const sorts = ['默认','低价先','收益高'];
let category=0, sorting=0, previewMode=false, previewKey=null, management='sell';

function transferFish(uid, returning) {
  const from = returning ? state.reserve : state.fish;
  const to = returning ? state.fish : state.reserve;
  const f = from.find(o=>o.uid===uid);
  if (!f || f.dead) return;
  if (to.length + (returning ? breedings.length : 0) >= FISH_CAP)
    return notify(returning?'主缸已满或已预留鱼苗位':'寄养位已满','error');
  if (!returning && breedings.some(b=>b.a===f || b.b===f)) return notify('孕育结束后才能寄养','error');
  if (returning && f.species!=='mermaid' && speciesCount(f.species)+Number(!!breedingFor(f.species))>=SPECIES_CAP)
    return notify('同种名额已满','error');
  if (returning && riskNames(f.species).length) return notify('混养有风险，请先移走冲突的鱼','error');
  from.splice(from.indexOf(f),1);
  f.state='wander'; f.pellet=null; f.huntTarget=null; f.retarget=0;
  to.push(f);
  markDirty(); saveNow();
  notify(f.nickname+(returning?'已接回':'已寄养'),'ok');
}

function drawPreview(key) {
  const d=SPECIES[key], paused=state.pausedSpecies.includes(key);
  panel(71,65,338,151,{fill:'#082334',border:'#04101a',cut:4});
  txt(d.name+' · '+d.price+' 金币 · 基础 +'+d.coin+'/'+d.interval+'秒',240,78,{align:'center',color:'#ffe39a'});
  txt(d.desc,240,101,{size:12,align:'center'});
  txt(riskNames(key).length?'当前混养有捕食风险':'当前无捕食冲突',240,122,{align:'center',color:'#ffcd99'});
  txt('稀有 / 史诗 / 传说吐币速度 +3% / 6% / 9%',240,143,{size:12,align:'center'});
  drawTab('breedSwitch',94,176,129,paused?'自动繁殖：关':'自动繁殖：开',!paused);
  drawTab('dismiss',234,176,66,'返回',false);
  drawTab('takeHome',310,176,76,'购买',true);
}

let portraitHover=null, portraitSince=0;
function drawShopPortrait(){
  const id=ui.hover;
  if(id!==portraitHover){portraitHover=id;portraitSince=t;}
  if(ui.touchUi || ui.shopTab!=='fish' || previewKey || pendingPredator ||
    !/^(buy|preview):/.test(id) || t-portraitSince<.32)return;
  const card=ui.hot.find(r=>r.id===id);
  if(!card)return;
  const key=id.split(':')[1],sp=SP.FISH[key],def=SPECIES[key];
  const x=card.x<240?card.x+card.w+5:card.x-153;
  const y=clamp(card.y-33,72,132);
  const ease=clamp((t-portraitSince-.32)/.15,0,1);
  ctx.save();ctx.globalAlpha=ease;
  panel(x,y,148,102,{fill:'#0a3143',border:'#dfbd79',cut:4,shadow:true});
  const scale=Math.min(130/sp.w,74/sp.h)*(.88+ease*.12);
  const w=sp.w*scale,h=sp.h*scale;
  cardGlow(x+74,y+42,36,true);
  ctx.drawImage(sp.frames[Math.floor(t*def.rate*.147*sp.frames.length)%sp.frames.length],
    x+74-w/2,y+42-h/2,w,h);
  txt(def.name,x+74,y+81,{size:14,align:'center',color:'#ffe3a3'});
  ctx.restore();
}
function drawShop() {
  ctx.fillStyle = 'rgba(3,14,28,0.58)';
  ctx.fillRect(0, 0, W, H);
  const { x, y, w } = SHOP;
  addHot('modal:backdrop', 0, 0, W, H); // 遮罩先登记，其余卡片的点击优先级更高
  panel(x, y, w, SHOP.h, { fill: '#082536', border: '#04111c', cut: 4 });

  craft.box(ctx,x+5,y+5,w-10,30,3,craft.paper);
  craft.fishSeal(ctx,x+22,y+20,1,'#215254');
  txt('海底鱼店',x+39,y+10,{size:19,color:'#442f21',shadow:false});
  for(const sign of [-1,1]){
    const u=x+w/2;
    ctx.fillStyle='#a47f47';
    ctx.fillRect(u+(sign<0?-65:8),y+20,57,.6);
    craft.gem(ctx,u+sign*65,y+20,1.8);
  }
  craft.gem(ctx,x+w/2,y+20,4,'#c78539','#6f4927');
  drawCoin(x+w-100,y+12,15);
  txt(fmtNum(state.coins),x+w-80,y+13,{color:'#442f21',shadow:false,size:13});
  drawHudButton('modal:close',x+w-29,y+10,20,20,()=>drawCloseIcon(x+w-19,y+20,'#fff0cd'));

  // 页签（5 个：小鱼 / 装饰 / 出售 / 鱼缸 / 设备；繁殖改为缸内同种成鱼自动触发）
  const tabW = 80;
  for (let i = 0; i < SHOP_TABS.length; i++) {
    const tb = SHOP_TABS[i];
    drawTab('tab:' + tb.id, x + 10 + i * 84, y + 39, tabW, tb.label, ui.shopTab === tb.id);
  }
  if (!SHOP_TABS.some((t) => t.id === ui.shopTab)) ui.shopTab = 'fish';

  if (ui.shopTab === 'fish') {
    drawTab('filter',x+120,y+10,66,categories[category],category!==0);
    drawTab('sort',x+189,y+10,66,sorts[sorting],sorting!==0);
    drawTab('mode',x+258,y+10,69,previewMode?'详情中':'看详情',previewMode);
    const keys = SHOP_SPECIES.filter(k => [true,!SPECIES[k].predator,!!SPECIES[k].predator,
      speciesCount(k)>0,!riskNames(k).length][category]);
    if (sorting) keys.sort((a,b)=>sorting===1 ? SPECIES[a].price-SPECIES[b].price :
      SPECIES[b].coin/SPECIES[b].interval-SPECIES[a].coin/SPECIES[a].interval);
    keys.forEach((key,i)=>drawShopCard(i,key));
    if (!keys.length) txt('暂无符合条件的鱼',240,135,{align:'center'});
  } else if (ui.shopTab === 'decor') {
    const y0 = y + 61; // 73，与小鱼页不同的网格（3 行 × 5 列）
    for (let i = 0; i < DECOR_DEFS.length; i++) {
      const def = DECOR_DEFS[i];
      const placed = Boolean(state.decor[def.id]);
      const owned = decorOwned(def.id);
      const affordable = !owned && state.coins >= def.price;
      drawDecorCard('decor:' + def.id, i, y0, def, decorPreview(def), affordable, owned, placed);
    }
  } else if (ui.shopTab === 'sell') {
    const y0 = y + 62;
    for (const [i,key,label] of [[0,'sell','出售'],[1,'store','寄养'],[2,'return','接回 '+state.reserve.length]]) {
      drawTab('manage:'+key,x+120+i*69,y+10,66,label,management===key);
    }
    const alive = management==='return'?state.reserve:state.fish.filter((f) => !f.dead);
    if (alive.length === 0) {
      txt('这里还没有小鱼～', x + w / 2, y + 118, { align: 'center', color: '#9fc6d2' });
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
    craft.card(ctx, ix, iy, iw, ih, false);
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
  } else if (toasts.length) {
    footer = toasts[0].text;
    fcolor = '#ffe09a';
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
        footer = `${def.name}：已拥有 +4% · 摆放 +2%· 再点一下收起，可随时免费摆回`;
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
    footer = previewMode ? '点鱼查看详情、设置自动繁殖 · 再点「详情中」回到购买' : `点卡片带回家 · ${SHOP_SPECIES.length} 种鱼 · 品质随机（1% 传说）· 鱼 ${fishCount()}/${FISH_CAP}`;
  } else if (ui.shopTab === 'decor') {
    footer = `已摆放 ${decorCount()}/${DECOR_DEFS.length} · 每件永久 +4% · 摆放再 +2%`;
  } else if (ui.shopTab === 'sell') {
    footer = management!=='sell' ? `主缸 ${fishCount()}/12 · 寄养 ${state.reserve.length}/12 · 寄养暂停成长、饥饿、繁殖和收益` : `点卡片先选中，再点确认才出售 · 品质越高越值钱 · 鱼苗长大才能卖`;
  } else if (ui.shopTab === 'device') {
    footer = state.autoFeeder
      ? `自动喂食器运行中 · 下次喂食 ${fmtLeft(state.feederTimer)} 后 · 界面开着时每 30 分钟自动喂食`
      : `设备 · 自动喂食器 ${FEEDER_PRICE} 金币 · 界面开着时每 30 分钟自动撒 6 粒鱼食`;
  } else {
    footer = `点已拥有的鱼缸换上 · 没拥有的花金币买下并换上`;
  }
  const footerWidth=w-26;
  txt(footer,x+w/2,y+225,{align:'center',color:fcolor,size:Math.min(12,12*footerWidth/Math.max(1,measureText(footer)))});
  // 出售确认框：选中卡片后才弹出，避免误点直接卖掉
  drawShopPortrait();
  if (previewKey) drawPreview(previewKey);
  if (ui.sellConfirm) drawSellConfirm();
  if (pendingPredator) {
    panel(91,78,298,118,{fill:'#082334',border:'#04101a',cut:4});
    txt('混养提醒 · '+SPECIES[pendingPredator].name,240,89,{align:'center',color:'#ffe39a'});
    txt(SPECIES[pendingPredator].predator?'以下小鱼可能被吞掉':'新鱼可能被以下掠食鱼吞掉',240,110,{align:'center',color:'#ffbdad'});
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
  drawCoin(x + 14, y + 62);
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
const PREVIEW = window.AQSprites.EXTRA;


function riskNames(species) {
  const d = SPECIES[species];
  return state.fish.filter(f=>!f.dead && (ediblePair(d,SPECIES[f.species]) ||
    ediblePair(SPECIES[f.species],d))).map(f=>f.nickname);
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
  if (!confirmed && riskNames(species).length) { pendingPredator = species; return; }
  const quality = rollBuyQuality();
  if (quality === 'legendary') protectSave('购买前');
  state.coins -= def.price;
  const f = addFishTo(state, species, {
    x: rnd(110, 370), y: rnd(Math.max(def.yMin, 96), Math.min(def.yMax, 168)),
    coinTimer:rnd(7,12),petCooldown:rnd(8,16),xp:0,quality,
    genes: habitat.genes({...(species==='betta' ? habitat.lineage() : {}),temper:pick(['活泼','胆小','亲人','温和'])}),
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
  notify(`欢迎 ${f.nickname}（${q.name}·${species==="betta"?f.genes.strain:""}${def.name}）入住小缸！`, 'ok');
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
    notify(`已把「${def.name}」收起来啦（已拥有，再点一下可免费摆回，保留 +4%）`, 'ok');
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
    notify(`「${def.name}」重新摆上啦！摆放额外 +2%`, 'ok');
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
    notify('探机残骸入缸！夜里它的电子眼还会发光～（再点一下可收起）', 'ok');
    return;
  }
  notify(`${def.name}摆好啦！永久 +4%，摆放再 +2%`, 'ok');
}
