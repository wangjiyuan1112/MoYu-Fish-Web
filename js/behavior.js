'use strict';
// ------------------------------------------------------------------
// 捕食：体型大 ≥2 档的掠食鱼有概率追猎并吞掉小鱼
//   河豚 / 水母 / 美人鱼不可吞，掠食鱼之间也互不吞食
// ------------------------------------------------------------------
function ediblePair(pd,qd) {
  return !!pd?.predator && !!qd && !qd.secret && !qd.inedible && !qd.predator && pd.size >= qd.size + 2;
}

function canEat(pred, prey) {
  if (!pred || !prey || pred === prey) return false;
  if (pred.dead || prey.dead || prey.coverTime > 0) return false;
  if (!state.fish.includes(pred) || !state.fish.includes(prey)) return false;
  const pd = SPECIES[pred.species], qd = SPECIES[prey.species];
  return ediblePair(pd,qd);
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
  for (const mate of state.fish) {
    if (!mate.dead && mate.species === prey.species && Math.hypot(mate.x-prey.x,mate.y-prey.y)<155) {
      mate.scatterUntil = t + rnd(1.6,2.6);
      mate.tx = clamp(mate.x + Math.sign(mate.x-pred.x)*95,45,435);
      mate.ty = clamp(mate.y + (mate.y>prey.y ? 52 : -52),SPECIES[mate.species].yMin,SPECIES[mate.species].yMax);
      mate.retarget = 3;
    }
  }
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
    if (!def || !def.predator || f.fullness <= 0) continue;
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


function turnEase(u) {
  u = clamp(u, 0, 1);
  return u < .5 ? 4 * u * u * u : 1 - ((-2 * u + 2) ** 3) / 2;
}

function fishUpright(species) {
  const sp = typeof SP !== 'undefined' && SP.FISH ? SP.FISH[species] : null;
  if (sp && typeof sp.upright === 'boolean') return sp.upright;
  return species === 'seahorse' || species === 'jelly' || species === 'mermaid';
}

function fishHead(species) {
  const sp = typeof SP !== 'undefined' && SP.FISH ? SP.FISH[species] : null;
  return sp && sp.head < 0 ? -1 : 1;
}

// along：0 是头，1 是尾。线性进度先错开，再做 ease，切面附近走得最快。
function poseSlice(f, along) {
  const span = fishUpright(f.species) ? 0 : .24;
  const u = clamp((f.turn || 0) * (1 + span) - along * span, 0, 1);
  const theta = turnEase(u) * Math.PI;
  const cos = Math.cos(theta);
  const from = f.turnFrom < 0 ? -1 : 1;
  return { u, theta, cos, scale: from * cos };
}

function bodyScaleX(f) {
  // 斗鱼的脊柱已随转弯旋转，整段按起始方向镜像。
  if (f && !f.dead && f.bettaTurn) return f.bettaTurn.from < 0 ? -1 : 1;
  if (!(f.turn > 0 && f.turn < 1)) return f.facing < 0 ? -1 : 1;
  return poseSlice(f, fishUpright(f.species) ? .5 : .42).scale;
}

function fishNose(f) {
  if (f && f.turn > 0 && f.turn < 1) {
    const s = poseSlice(f, 0).scale;
    if (s < 0) return -1;
    if (s > 0) return 1;
  }
  return f && f.facing < 0 ? -1 : 1;
}

// 只把弧线收回缸内，不把已经贴边的鱼再往里推一截。
function clampArcY(f, y) {
  const top = TANK_VIEW.y + 14;
  const sand = WORLD.sandTop(f.x);
  const bottom = Math.min(sand - 12, TANK_VIEW.y + TANK_VIEW.h - 14);
  return clamp(y, Math.min(0, top - f.y), Math.max(0, bottom - f.y));
}

function settlePose(f, facing) {
  f.turn = 0;
  f.facing = facing < 0 ? -1 : 1;
  f.turnFrom = f.facing;
  f.yaw = 1;
  f.bulk = 1;
  f.shade = 0;
  f.arcY = 0;
  f.arcDepth = 0;
  f.faceHold = 0;
}

function applyTurnVisuals(f, upright) {
  const chest = poseSlice(f, upright ? .5 : .42);
  f.yaw = Math.min(1, Math.abs(chest.cos));
  if (chest.scale < 0) f.facing = -1;
  else if (chest.scale > 0) f.facing = 1;
  const crest = Math.abs(Math.sin(chest.theta));
  f.bulk = 1 + (upright ? .045 : .068) * crest;
  const edge = Math.abs(chest.cos);
  f.shade = edge < .45 ? (1 - edge / .45) * (upright ? .12 : .18) : 0;
  const bank = f.bank < 0 ? -1 : 1;
  // 只让转身时的体型微微鼓一点。前后排序不读这个值，避免贴身的鱼被兜弯翻到前面。
  f.arcDepth = clamp(crest * bank * (upright ? .07 : .14), -.22, .22);
  f.arcY = clampArcY(f, crest * bank * (upright ? 2.1 : 4.4));
}

// 横移过零和朝向切换共用同一个转弯进度。
const BETTA_TURN_FRONT=.375;
function bettaVelocity(f,dt) {
  const turn=f.bettaTurn;
  const face=turn?.from ?? f.facing;
  const speed=Math.abs(f.vx);
  if (turn) {
    const front=BETTA_TURN_FRONT;
    if (turn.progress<front) {
      const coast=Math.cos(Math.PI*.5*turn.progress/front);
      return face*turn.entry*coast;
    }
    const exit=(turn.progress-front)/(1-front);
    const cruise=Math.max(turn.entry*.65,-face*f.vx);
    const target=cruise*(.86+.14*smoothStep(0,1,exit));
    turn.out+=(target-turn.out)*(1-Math.exp(-dt*7));
    return -face*turn.out*Math.sin(Math.PI*.5*exit);
  }
  const target=f.vx*face<0 ? face*Math.min(speed*.45,6) : f.vx;
  const previous=f.bettaVx ?? target;
  return previous+(target-previous)*(1-Math.exp(-dt*8));
}

function updateBettaPose(f,dt,effort,vertical) {
  // 清除通用 2D 折线转身显示字段，避免叠加 5 段切片与 2D 明暗。
  f.turn = 0; f.bulk = 1; f.shade = 0; f.arcY = 0;
  // 八秒一圈的近远弧线与摆尾分开计时。沿用各鱼的随机初相，前后景与侧游方向同步。
  f.bettaCycle=((f.bettaCycle ?? f.phase ?? 0)+dt*Math.PI/4)%(2*Math.PI);
  f.arcDepth=.32*Math.sin(f.bettaCycle)*(1-Math.abs(f.depth||0));
  // 先等反向速度稳定，再做完整的转弯。转弯进度只用于显示，不写进存档。
  const reversing=f.vx*f.facing < -2.8;
  f.faceHold=reversing ? (f.faceHold||0)+dt : 0;
  if (!f.bettaTurn && f.faceHold>.055) {
    // 起转时锁定时长，慢游 2 秒，常速 1.8 秒，冲刺 1.6 秒。
    const duration=effort<1 ? 2-.2*clamp((effort-.2)/.8,0,1) : 1.8-.2*(effort-1);
    const entry=Math.max(1.5,(f.bettaVx??0)*f.facing);
    f.bettaTurn={from:f.facing,progress:0,duration,entry,out:entry};
  }
  const turn=f.bettaTurn;
  if(turn){
    turn.progress=Math.min(1,turn.progress+dt/turn.duration);
    f.faceHold=0;
    f.facing=turn.progress<BETTA_TURN_FRONT ? turn.from : -turn.from;
    const arc=Math.sin(Math.PI*turn.progress)**2;
    f.yaw=1-.57*arc;
    f.arcY=clampArcY(f,3.6*arc*(f.bank<0?-1:1));
    // 尾扇在转身末段蓄力，随后用半秒消散余摆。
    f.bettaWake=smoothStep(.68,1,turn.progress);
    if(turn.progress===1)f.bettaTurn=null;
  }else {
    f.yaw=1;
    f.bettaWake=Math.max(0,(f.bettaWake||0)-dt/.5);
  }
  // 滑行需要有余波，速度变化先作用到鳍根，避免突然停摆。
  f.bettaDrive ??= effort;
  f.bettaDrive+=(effort-f.bettaDrive)*(1-Math.exp(-dt*5));
  const rate=.34*(1-.28*f.belly)+.46*f.bettaDrive+.16*(turn ? smoothStep(0,.4,turn.progress) : f.bettaWake);
  f.stroke=((f.stroke??0)+dt*rate)%1;
  const tilt=vertical*.27*f.facing+.026*Math.sin(2*Math.PI*f.stroke+.5);
  f.pitch=(f.pitch||0)+(tilt-(f.pitch||0))*(1-Math.exp(-dt*6));
}

function updatePose(f,dt) {
  if (f.dead) {
    f.turn = 0; f.yaw = 1; f.bulk = 1; f.shade = 0; f.arcY = 0; f.arcDepth = 0; f.bettaTurn = null;
    return;
  }
  const def=SPECIES[f.species];
  if (f.species === 'betta') {
    const effort=clamp(Math.hypot(f.vx,f.vy)/def.speed,0,2);
    return updateBettaPose(f,dt,effort,clamp(f.vy/def.speed,-1,1));
  }
  const upright=fishUpright(f.species);
  const face=f.facing < 0 ? -1 : 1;
  const reversing=f.vx*face < -Math.max(2.8,def.speed*.14);
  let started=false;
  if(!(f.turn>0 && f.turn<1)){
    f.faceHold=reversing ? (f.faceHold||0)+dt : 0;
    if(f.faceHold>.055){
      f.turnFrom=face;
      f.faceHold=0;
      f.turn=0;
      const depth=f.depth||0;
      f.bank=depth>.55 ? -1 : depth<-.45 ? 1 : (Math.sin((f.phase||0)*2.3)>=0 ? 1 : -1);
      started=true;
    }
  }
  if(started || (f.turn>0 && f.turn<1)){
    const from=f.turnFrom<0 ? -1 : 1;
    const crossed=!started && poseSlice(f,.42).cos<0;
    const dur=f.species==='koi' ? .68 : upright ? .5 : .42;
    if(!started && !reversing && !crossed) f.turn=Math.max(0,f.turn-dt/.26);
    else f.turn=Math.min(1,(f.turn||0)+dt/dur);
    if(f.turn>=1) settlePose(f,-from);
    else if(f.turn<=0) settlePose(f,from);
    else applyTurnVisuals(f,upright);
  } else {
    f.yaw=1; f.bulk=1; f.shade=0; f.arcY=0; f.arcDepth=0;
  }
  const effort=clamp(Math.hypot(f.vx,f.vy)/def.speed,0,2);
  const turnBend=f.turn>0 && f.turn<1 ? Math.sin(Math.PI*f.turn) : 0;
  const targetRate=def.rate*(.075*(1-.4*f.belly)+.16*effort)*(1+.65*turnBend);
  const koi=f.species==='koi';
  f.beatRate=(f.beatRate??targetRate)+(targetRate-(f.beatRate??targetRate))*(1-Math.exp(-dt*(koi?3.2:6)));
  const glide=1+(koi?.21:.1)*Math.sin((f.stroke||0)*Math.PI*2+.7);
  f.stroke=((f.stroke??0)+dt*f.beatRate*glide)%1;
  const vertical=clamp(f.vy/def.speed,-1,1);
  let tilt=vertical*(upright ? .08 : .29)*(f.facing||1);
  if(f.turn>0 && f.turn<1) tilt+=Math.sin(turnEase(f.turn)*Math.PI)*(upright ? .045 : .07)*(f.bank||1);
  f.pitch=(f.pitch||0)+(tilt-(f.pitch||0))*(1-Math.exp(-dt*6));
}


// 加速度响应、划水周期、停顿占比、冲刺幅度、上下起伏
const SWIM = {
  clown:[4.8,2.1,.14,.65,5], blue:[3.6,2.8,.05,.42,3], yellow:[2,4,.08,.28,2],
  butterfly:[3,3,.19,.42,8], puffer:[2.7,3.5,.29,.54,4], angel:[1.6,5,.05,.21,6],
  seahorse:[4,4.2,.43,.51,10], jelly:[2.9,2.6,.24,.62,13], mandarin:[5,1.8,.21,.69,6],
  parrot:[4,3.1,.23,.56,7], lantern:[1.9,4.4,.22,.34,5], ray:[1.3,6,0,.21,1],
  lionfish:[1.7,5.1,.26,.4,3], eel:[4.5,2.5,.1,.73,9], sunfish:[1.1,6.5,.12,.18,2],
  koi:[1.85,5.1,.04,.25,3.7], betta:[3.2,3.8,.2,.55,6], mermaid:[2,4.8,.08,.3,9],
};

// 水流在同一水层同步，越靠近沙底越平缓。
function waterFlow(y,time){
  return (.72*Math.sin(time*.54-y*.013)+.28*Math.sin(time*.97+y*.021))*(1-.002*y);
}

// 用奇遇主角的实际位置引导闲游鱼让开镜头，进出场平滑衰减。
function visitorSpace(x,y){
  if(!visit)return 0;
  const {id,age,duration}=visit;
  const u=age/duration;
  let cx,cy,rx,ry;
  if(id===0){cx=930*u-185;cy=86;rx=219;ry=75;}
  else if(id===1){[cx,cy]=dolphinPosition();rx=104;ry=99;}
  else if(id===2){cx=825*u-115;cy=187-u*158;rx=76;ry=71;}
  else if(id===3){cx=247;cy=187;rx=83;ry=76;}
  else return 0;
  return clamp(1-((x-cx)/rx)**2-((y-cy)/ry)**2,0,1)*Math.min(1,age/2,(duration-age)/2);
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

  // 生长：鱼苗 → 幼鱼 → 少年鱼 → 成鱼（共 10 分钟）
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

  // 饥饿：距上次吃到鱼食越久饱食度越低，6 小时（21600 秒）耗尽后虚弱
  f.sinceFed = Math.min(FEED_SECONDS + 1, f.sinceFed + dt);
  digestMeals(f,dt);
  const mobility = 1 - .5*f.belly;
  const weak = f.sinceFed >= FEED_SECONDS;
  if (!f.warnedLast && f.sinceFed >= HUNGER_LAST_CALL) {
    f.warnedLast = true;
    addToast(`${f.nickname} 饿得发晕啦！约 ${fmtHuman(FEED_SECONDS - f.sinceFed)}内再不喂就会虚弱…`, 2.8);
    AUDIO.sfx('deny');
  }

  const puffed = f.species === 'puffer' && f.puffTimer > 0;
  const grown = isGrown(f);
  let speed = def.speed * (puffed ? 0.5 : 1) * (f.fullness < 25 ? 0.75 : 1) * (f.boost > 0 ? 1.25 : 1) * (grown ? 1 : 0.82);
  if (f.genes.temper === '活泼') speed *= 1.12;
  let tx = f.x, ty = f.y, dancing = false;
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
      const hw = fishInset(f);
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
    if (f.scatterUntil > t) speed *= 1.45;
    else if(companionTarget(f,def)) {
      dancing = f.bond===100 && knock && f.curiousUntil>t && t-knock.at<5 && !weak && !f.belly;
      speed *= 1.25;
    } else {
      habitat.school(state.fish, f, dt, mouse);
      const crowd=visitorSpace(f.x,f.y);
      if(crowd>.1){
        // 按个体相位错开通道，避免所有鱼同时涌向同一个角落。
        const lane=.5+.5*Math.sin(f.phase*3);
        const mix=Math.min(1,dt*3*crowd);
        if(visit.id===1){
          f.tx+=(84+lane*138-f.tx)*mix;
        }else{
          const down=visit.id===0||(visit.id===2&&f.y>187-158*visit.age/visit.duration);
          const y=down?1-.31*lane:.33*lane;
          f.ty+=(def.yMin+(def.yMax-def.yMin)*y-f.ty)*mix;
        }
      }
      // 只有闲游有轻微的远慢近快，追食和追猎仍使用原速度。
      speed *= 1 + .11*f.depth;
    }
    if (weak) speed *= .45;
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
    const cap = Math.max(speed * 1.6, 60) * mobility;
    if (ws > cap) { wx *= cap / ws; wy *= cap / ws; }
    const kk = Math.min(1, dt * 14);
    f.vx += (wx - f.vx) * kk;
    f.vy += (wy - f.vy) * kk;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.x = clamp(f.x, TANK_VIEW.x + halfW, TANK_VIEW.x + TANK_VIEW.w - halfW);
    f.y = clamp(f.y, TANK_VIEW.y + 12, Math.min(204, WORLD.sandTop(f.x) - 11));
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
    const span = SP.FISH[f.species].w * fishDrawScale(f) + SP.FISH[o.species].w * fishDrawScale(o);
    const nx = ox / clamp(span*1.35, 22, 72);
    const ny = oy / clamp(span*.86, 16, 40);
    const d2 = nx * nx + ny * ny;
    if (d2 < 1 && d2 > 0.0001) {
      const d = Math.sqrt(d2);
      // 水层相隔较远的两条鱼可以交错而过。
      const separation = Math.max(0, 1 - Math.abs(f.depth - o.depth));
      const w = (1 - d) * .95 * separation;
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
  const gait = SWIM[f.species];
  const k = 1-Math.exp(-dt*(dancing ? 14 : stateSeek ? 5.6 : f.state === 'wander' && !fleeing ? gait[0] : 2.35));
  let dvx = dx * speed;
  let dvy = dy * speed;
  if (dancing) {
    // 适度加速靠近敲击位置，再贴着八字曲线游动。保留硬边界和转身动画。
    const gain=Math.min(10,Math.max(76,def.speed*3)/len);
    dvx=(tx-f.x)*gain;
    dvy=(ty-f.y)*gain;
  } else if (f.state === 'wander' && !fleeing) {
    // 顺势滑行并提前绕开玻璃，近目标缓行。主动觅食、躲避和巡游不受影响。
    const phase=t*def.bobRate+f.phase;
    const [,period,pause,burst,lift] = gait;
    const clock=t+f.phase*.22+.18*Math.sin(t*.72+f.phase)+.09*Math.sin(t*.43+2*f.phase);
    const beat=(clock/period+1)%1;
    const coast = f.scatterUntil > t ? 1 : beat < pause ? .12 :
      .86 + burst * Math.cos((beat-pause)/(1-pause)*Math.PI);
    dvy += lift * Math.sin(beat*2*Math.PI);
    const approach=clamp(len/38,.48,1);
    const vertical=f.species==='seahorse'||f.species==='jelly';
    const arc=Math.sin(phase*.51)*Math.min(1,len/45);
    dvx=(dvx-dy*speed*arc*.24)*coast*approach;
    dvy=(dvy+dx*speed*arc*.37)*coast*approach;
    dvy+=Math.sin(phase)*def.bobAmp*def.speed*(vertical ? .3 : .12);
    if (f.species==='jelly') dvy-=Math.sin(f.stroke*Math.PI*2)*5;
    // 不消耗玩法随机数。两种缓慢节拍交叠，形成不等长的停顿、滑翔与觅食动作。
    const accent=Math.max(0,Math.sin(phase*.31)+.36*Math.sin(phase*.53)-.36)**3;
    dvx+=waterFlow(f.y,t)*(vertical?4:2.1);
    switch(f.species){
      case 'clown': case 'mandarin': case 'butterfly':
        dvx*=1+.52*accent; dvy+=accent*6*Math.sin(phase*2); break;
      case 'yellow': case 'parrot':
        dvy+=accent*(clamp((def.yMax-f.y)*.55,-6,9)+4*Math.sin(phase*3)); break;
      case 'ray': case 'sunfish': case 'blue': case 'koi':
        dvx*=1-.29*accent; dvy+=accent*3*Math.cos(phase*.8); break;
      case 'seahorse': case 'jelly':
        dvx*=1-.74*accent; dvy+=accent*5*Math.sin(phase); break;
      case 'lionfish': case 'puffer': case 'angel': case 'lantern':
        dvx*=1-.58*accent; dvy*=1-.42*accent; break;
      case 'eel': case 'mermaid':
        dvy+=accent*7*Math.sin(phase*1.4); break;
    }
    const clearance=dvx>0?maxX-f.x:f.x-minX;
    if(clearance<24){
      dvx*=clamp(clearance/24,0,1);
      dvy+=(f.y>(topMin+def.yMax)/2?-1:1)*speed*.46*(1-clamp(clearance/24,0,1));
      if(clearance<9) f.retarget=0;
    }
  }
  // 起伏和冲刺也随消化恢复，保留原有惯性。
  if (!dancing && f.state==='wander' && !fleeing && visit?.id===4) {
    const flow=tideStrength()*clamp((maxX-f.x)/45,0,1);
    dvx += (Math.max(16,def.speed*.95)-dvx)*flow;
    dvy *= 1-.65*flow;
  }
  // 只给附近闲游的鱼一点顺流速度，沿用原有转身、惯性和边界处理。
  if (wake.length && !dancing && !fleeing && f.state==='wander' &&
      !ui.modal && !ui.menu && !editing && !(f.curiousUntil>t)) {
    for (let i=wake.length-1;i>=0;i--) {
      const point=wake[i], age=t-point.at;
      if (age>=.72) break;
      const distance=dist2(f.x,f.y,point.x,point.y);
      if (distance>=90*90) continue;
      const strength=(1-distance/(90*90))*(1-age/.72);
      dvx+=(point.dx*48-dvx)*strength;
      dvy+=(point.dy*32-dvy)*strength;
      break;
    }
  }
  // 反向目标先收速，再进入转身。特殊表演保持原定轨迹。
  const glide=f.species==='betta' && !dancing;
  const braking=glide && !f.bettaTurn && dvx*f.facing<0 && f.vx*f.facing>0;
  const response=braking ? Math.max(k,1-Math.exp(-dt*4)) : k;
  f.vx += (dvx * mobility - f.vx) * response;
  f.vy += (dvy * mobility - f.vy) * k;
  if (f.species==='betta') f.bettaVx=glide ? bettaVelocity(f,dt) : f.vx;
  f.x += (glide ? f.bettaVx : f.vx) * dt;
  f.y += f.vy * dt;

  // 硬边界（同样给玻璃壁留出鱼身宽度）
  f.x = clamp(f.x, TANK_VIEW.x + halfW, TANK_VIEW.x + TANK_VIEW.w - halfW);
  const lowLimit = f.state === 'seek' && f.pellet ? Math.min(WORLD.sandTop(f.x) - 6, TANK_VIEW.y + TANK_VIEW.h - 22) : Math.min(204, WORLD.sandTop(f.x) - 11);
  if (f.y > lowLimit) { f.y = lowLimit; if (f.vy > 0) f.vy *= -0.25; }
  f.y = Math.max(TANK_VIEW.y + 12, f.y);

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
      if (f.dead) return;
    }
  }

  // 吃饱并成鱼后定时吐金币
  if (isGrown(f) && f.fullness >= 45) {
    f.coinTimer -= dt;
    if (f.coinTimer <= 0) {
      f.coinTimer = coinInterval(f) * rnd(0.9, 1.12);
      spawnCoin(f.x + fishNose(f) * rnd(2, 8), f.y - 14, coinValue(f)*(visit?.id===0?2:1));
      if (Math.random() < 0.55) spawnBubble(f.x + rnd(-6, 6), f.y - 10, { size: 6, vy: -rnd(16, 26) });
    }
  } else {
    f.coinTimer = Math.max(f.coinTimer, 1.4);
  }

  // 偶尔吐个小泡泡
  f.bubbleTimer -= dt;
  if (f.bubbleTimer <= 0) {
    f.bubbleTimer = rnd(6, 12);
    spawnBubble(f.x + fishNose(f) * SP.FISH[f.species].w * fishDrawScale(f) * (f.yaw??1), f.y - 6, { size: pick([6, 6, 8]), vy: -rnd(12, 22), wob: rnd(2, 5) });
  }
}

function chooseWanderTarget(f, def) {
  // 默认闲游范围略收进玻璃壁，鱼身不会贴着木框
  const inset = fishInset(f) + 9;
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
  // 远景闲游时偶尔借道拱洞或草丛。目标选在另一侧的开阔水面，
  // 不让鱼停在石柱内部。没有改写觅食、受惊、跟随或手动召唤的目标。
  if (f.depth < -.46 && !(f.scatterUntil > t)) {
    const grass = layout.refuge(f);
    const cross = (cx,cy) => {
      f.tx = clamp(cx,xMin,xMax);
      f.ty = clamp(cy,yMin,yMax);
    };
    if (WORLD.sceneId === 'C' && f.x < 185 && f.y < 161) {
      if (f.x < 103 || f.x < 143 && f.facing > 0) return cross(163,120+14*Math.sin(f.phase));
      if (f.facing < 0) return cross(77,112+12*Math.cos(f.phase));
    }
    if (grass && grass.distance < 85) {
      return cross(grass.x + (f.x < grass.x ? 1 : -1)*grass.radius*1.75,grass.y-14);
    }
  }
  // 同时考虑鱼群间距、惯性方向和可用转弯空间。
  let bestX = rnd(xMin, xMax), bestY = rnd(yMin, yMax), bestScore = -Infinity;
  for (let k = 0; k < 6; k++) {
    const cx = rnd(xMin, xMax);
    const cy = rnd(yMin, yMax);
    let nearest = 1e9;
    for (const o of state.fish) {
      if (o === f || o.dead) continue;
      const d = Math.hypot(o.x-cx,(o.y-cy)*1.35)+18*Math.abs(f.depth-o.depth)
        -Math.min(17,SPECIES[o.species].size*3);
      if (d < nearest) nearest = d;
    }
    const forward=(cx-f.x)*f.facing;
    const room=f.facing>0?xMax-f.x:f.x-xMin;
    const distance=Math.hypot(cx-f.x,cy-f.y);
    const center=Math.max(0,1-Math.hypot((cx-240)/105,(cy-130)/63));
    const focus=f.species==='betta'||f.species==='koi'||f.species==='mermaid';
    const space=state.fish.length>8&&!focus?-21:focus?12:0;
    const score=center*space-visitorSpace(cx,cy)*100+Math.min(95,nearest)+clamp(forward/2,-28,35)*clamp(room/54,0,1)
      -Math.abs(distance-def.speed*4)*.25-Math.max(0,38-distance);
    if(score>bestScore){ bestScore=score; bestX=cx; bestY=cy; }
  }
  f.tx = bestX;
  f.ty = bestY;
}
