'use strict';
// ------------------------------------------------------------------
// 生长：鱼宝宝 10 分钟从鱼苗长成成鱼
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
  if (g < GROW_SECONDS / 3) return '鱼苗';
  if (g < GROW_SECONDS * 0.7) return '幼鱼';
  return '少年鱼';
}

function parentIdsOf(f) {
  if (Array.isArray(f?.parents) && f.parents.length) return f.parents;
  const rec = typeof state !== 'undefined' && state?.family?.find((o) => o.uid === f?.uid);
  return rec && Array.isArray(rec.parents) ? rec.parents : [];
}

/** 亲子，或同父 / 同母的鱼，不能配对。商店鱼没有父母记录，彼此仍可配对。 */
function kinBlocked(a, b) {
  if (!a || !b || a === b) return true;
  const ap = parentIdsOf(a), bp = parentIdsOf(b);
  if (ap.includes(b.uid) || bp.includes(a.uid)) return true;
  return ap.some((id) => bp.includes(id));
}

function canBreedPair(a, b) {
  return Boolean(a && b && a !== b && !a.relief && !b.relief && a.species === b.species && !a.mates.has(b) && !kinBlocked(a, b));
}

/** 旧档成长按 1 分钟计：已成年保持成年，鱼苗按比例迁到 10 分钟。 */
function migrateGrow(rawGrow, saveVersion) {
  if (rawGrow == null) return GROW_SECONDS;
  const g = Number(rawGrow) || 0;
  if (Number(saveVersion) >= SAVE_VERSION) return clamp(g, 0, GROW_SECONDS);
  if (g >= LEGACY_GROW_SECONDS - 0.001) return GROW_SECONDS;
  return clamp(g / LEGACY_GROW_SECONDS * GROW_SECONDS, 0, GROW_SECONDS);
}

// ------------------------------------------------------------------
// 繁殖：不在商店里，缸里同种两条成鱼会自动看对眼
//   追求/孕育（12 秒，有爱心光环与进度）→ 孵化宝宝（鱼苗，10 分钟长大）
//   每次配对有 1% 概率孵出传说品质美人鱼
//   同一对只能配一次；亲子、同父或同母不能配对
// ------------------------------------------------------------------
function breedingFor(species) {
  return breedings.find((b) => b.species === species) || null;
}
// 只保留仍在主缸或寄养中的配对，离缸的鱼不会被同伴长期引用。
function markPair(a,b) {
  a.mates.add(b);
  b.mates.add(a);
}

function savedPairs(s) {
  const fish=[...s.fish,...s.reserve];
  const pairs=[];
  for(let i=0;i<fish.length;i++) {
    for(let j=i+1;j<fish.length;j++) {
      if(fish[i].mates.has(fish[j])) pairs.push([fish[i].uid,fish[j].uid]);
    }
  }
  return pairs;
}

function restorePairs(s,pairs) {
  const byId=new Map([...s.fish,...s.reserve].map(f=>[f.uid,f]));
  function restore(x,y) {
    const a=byId.get(x), b=byId.get(y);
    if(a && b && a!==b && a.species===b.species) markPair(a,b);
  }
  if(Array.isArray(pairs)) {
    for(const pair of pairs) if(Array.isArray(pair)) restore(pair[0],pair[1]);
  }
  // 旧档从家谱与未完成的孕育补齐。读档续孵不经过新配对筛选。
  for(const child of s.family) restore(child.parents[0],child.parents[1]);
  for(const nest of s.nests || []) if(nest) restore(nest.a,nest.b);
}

function breedReadyFish(species) {
  if (SPECIES[species]?.noBreed) return [];
  return state.fish.filter(
    (f) => f.species === species && !f.dead && !f.relief && isGrown(f) && f.breedCooldown <= 0 && f.fullness >= BREED_MIN_FULLNESS
      && f.coverTime <= 0 && !['heart', 'joy', 'hunt', 'seek'].includes(f.state)
  );
}
/** 检查并开始一窝：只有在缸里同种成鱼 ≥2、没有死鱼、有位置、父母不饿不累时才会触发 */
function startBreeding(species, opt = {}) {
  const def = SPECIES[species];
  if (!def || def.secret || def.noBreed) return null;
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
        if (!canBreedPair(ready[i], ready[j])) continue;
        const d = dist2(ready[i].x, ready[i].y, ready[j].x, ready[j].y);
        if (d < bestD) { bestD = d; a = ready[i]; b = ready[j]; }
      }
    }
  }
  if (!canBreedPair(a, b)) return null;
  markPair(a,b);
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
  saveNow();
  return ev;
}

/** 孕育完成：在小窝处孵化鱼苗（未长大的鱼苗不能出售、不能配对） */
function finishBreeding(ev) {
  if (SPECIES[ev.species]?.noBreed) return null;
  if (!ev) return null;
  const idx = breedings.indexOf(ev);
  if (idx < 0) return null;
  if (ev.mermaid && ev.a && ev.b && !ev.a.dead && !ev.b.dead) protectSave('孵化前');
  breedings.splice(idx, 1);
  const a = ev.a, bp = ev.b;
  if (a && a.state === 'breed') { a.state = 'wander'; a.retarget = 0; }
  if (bp && bp.state === 'breed') { bp.state = 'wander'; bp.retarget = 0; }
  if (!a || !bp || a.dead || bp.dead || !state.fish.includes(a) || !state.fish.includes(bp)) return null;
  if (fishCount() >= FISH_CAP) return null;
  const species = ev.species;
  const def = SPECIES[species];
  const isMermaid = Boolean(ev.mermaid) && speciesCount('mermaid') < SPECIES_CAP;
  if (!isMermaid && speciesCount(species) >= SPECIES_CAP) return null;
  const childSpecies = isMermaid ? 'mermaid' : species;
  const quality = isMermaid ? 'legendary' : rollChildQuality(a.quality, bp.quality);
  const mx = clamp(ev.x + rnd(-8, 8), TANK_VIEW.x + 42, TANK_VIEW.x + TANK_VIEW.w - 42);
  const my = clamp(ev.y + rnd(-4, 4), 82, 178);
  const child = addFishTo(state, childSpecies, {
    genes: window.AQHabitat.inherit(a.genes, bp.genes, childSpecies), parents: [a.uid, bp.uid],
    x: mx, y: my, quality, grow: 0, bredHalf: true,
    coinTimer: rnd(12, 20), petCooldown: rnd(6, 12), breedCooldown: 0,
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
    addToast(`传说降临！${a.nickname} 和 ${bp.nickname} 孵出了美人鱼宝宝「${child.nickname}」！10 分钟后长大`, 4.2);
    AUDIO.sfx('legend');
  } else {
    spawnSparkles(mx, my - 4, 12, 22, { size: 9 });
    const qn = QUALITIES[child.quality].name + (species==='betta' ? '·'+child.genes.strain : '');
    addFloat(child.x, child.y - 24, `宝宝诞生! ${qn}`, QUALITIES[child.quality].color);
    addToast(`${a.nickname} 和 ${bp.nickname} 的宝宝「${child.nickname}」（${qn}·${def.name}）孵化了，10 分钟后长大～`, 3.2);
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
      if (!state.pausedSpecies.includes(species)) startBreeding(species);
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
