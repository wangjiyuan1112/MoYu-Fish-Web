// 共享的鱼群行为、遗传和着色。每帧复用已经着色的精灵图。
'use strict';
window.AQHabitat = (() => {
  const colors = { 原色: '', 白化: '#fbebe6', 黄金: '#ffbd24', 夜蓝: '#344396', 星辉: '#52ffe3' };
  const koiColors=['橘白','红金','蓝金','黑金','白金'];
  const strains = ['绯红','白金','极光','黑曜','樱花','星河'];
  const tempers = ['温和', '活泼', '胆小', '亲人'];
  const choose = arr => arr[Math.floor(Math.random() * arr.length)];
  // 旧存档可能带有斑点或条纹。这里不读、不写该字段，加载后即为普通体色。
  function genes(g) {
    return {
      ...(koiColors.includes(g?.koi) ? {koi:g.koi} : {}),
      strain: strains.includes(g?.strain) ? g.strain : strains[0],
      hidden: strains.includes(g?.hidden) ? g.hidden : (strains.includes(g?.strain) ? g.strain : strains[0]),
      hiddenColor: Object.hasOwn(colors,g?.hiddenColor) ? g.hiddenColor : (Object.hasOwn(colors,g?.color) ? g.color : '原色'),
      color: Object.hasOwn(colors, g?.color) ? g.color : '原色',
      temper: tempers.includes(g?.temper) ? g.temper : '温和',
      size: [0.92, 1, 1.08].includes(g?.size) ? g.size : 1,
    };
  }
  function lineage(a,b) {
    // 双亲各遗传一个色系，随机决定显性；同色配对仍有机会出现新色。
    const allele = p => choose([p.strain,p.hidden]);
    const [first,second] = Math.random()<.5 ? [a,b] : [b,a];
    const roll=Math.random();
    const strain = roll<.01 ? '星河' : roll<.16 ? choose(strains.slice(1,5)) : first ? allele(first) : '绯红';
    return {strain, hidden:second ? allele(second) : strain};
  }
  function inherit(a, b, species) {
    const from = field => choose([a, b])[field];
    const [visible,latent]=Math.random()<.5?[a,b]:[b,a];
    const pigment = p=>choose([p.color,p.hiddenColor??p.color]);
    const roll = Math.random();
    return genes({
      ...(species==='betta' ? lineage(a,b) : {}),
      color: roll < BALANCE.star ? '星辉' : roll < BALANCE.mutation ? choose(['白化','黄金','夜蓝']) : pigment(visible),
      hiddenColor: pigment(latent),
      size: Math.random() < BALANCE.resize ? choose([0.92, 1.08]) : from('size'),
      temper: Math.random() < BALANCE.temperament ? choose(tempers) : from('temper'),
    });
  }
  function describe(f) {
    const g = f.genes;
    if(f.species==='koi') return g.koi||koiColors[0];
    return (f.species==='betta' ? g.strain : '') + (g.color === '原色' ? '' : g.color);
  }
  // 变异贴图按实际像素预算淘汰，避免多个品种、体色同时常驻。
  let cache = new WeakMap();
  const recent = new Map();
  let pixels = 0;
  function clearPaint() {
    cache = new WeakMap();
    recent.clear();
    pixels = 0;
  }
  function paint(frame, g) {
    const variant = frame.drawStrain && g.strain !== strains[0] && strains.includes(g.strain);
    if (!variant && g.color === '原色') return frame;
    if (!cache.has(frame)) cache.set(frame, new Map());
    const variants = cache.get(frame), key = g.strain + g.color;
    if (variants.has(key)) {
      const hit=variants.get(key), entry=recent.get(hit);
      recent.delete(hit); recent.set(hit,entry);
      return hit;
    }
    const c = document.createElement('canvas');
    c.width = frame.width; c.height = frame.height;
    const p = c.getContext('2d');
    // 斗鱼用对应色系绘制完整鳍膜、鳞片和眼睛，变异体色仍叠在原画上。
    if (variant) frame.drawStrain(p,g.strain);
    else p.drawImage(frame, 0, 0);
    markings(c,g,variant);
    variants.set(key, c);
    recent.set(c,{variants,key});
    pixels+=c.width*c.height;
    while (pixels>8*1024*1024) {
      const old=recent.keys().next().value;
      const entry=recent.get(old);
      entry.variants.delete(entry.key);
      recent.delete(old);
      pixels-=old.width*old.height;
    }
    return c;
  }
  // 掉头帧每次重绘，不能按画布引用缓存。
  function markings(c,g,variant){
    if(!colors[g.color])return c;
    const p=c.getContext('2d');
    p.save();
    p.globalCompositeOperation = 'source-atop';
    p.fillStyle = colors[g.color];
    p.globalAlpha = variant ? .23 : .54;
    p.fillRect(0, 0, c.width, c.height);
    p.restore();
    return c;
  }

  // 对齐同种鱼的游向，幼鱼优先跟随仍在缸里的亲鱼。
  function school(fish, f, dt, mouse) {
    // 斗鱼独立巡游，保留各自的目标点与换向时间。
    if (f.species === 'betta') return;
    f.schoolIn = (f.schoolIn || 0) - dt;
    if (f.schoolIn > 0) return;
    f.schoolIn = 0.35;
    const group = fish.filter(o => !o.dead && o.species === f.species && o.state === 'wander' && !(o.scatterUntil > t));
    // 每四条独立成群，第二排错开，避免多条鱼争抢同一个跟随点。
    const index=group.indexOf(f), slot=index%4;
    const leader=group[index-slot];
    let parent = null, nearest = Infinity;
    for (const other of fish) {
      if (other === f || other.dead || other.state === 'hunt' || other.coverTime > 0) continue;
      const dist = Math.hypot(f.x - other.x, f.y - other.y);
      if (f.grow < 60 && f.parents.includes(other.uid) && dist < nearest) {
        parent = other; nearest = dist;
      }

    }
    if (parent) {
      f.tx = parent.x - parent.facing * 27;
      f.ty = parent.y + 14;
    } else if (slot > 0 && Math.sin(t*.28+leader.phase)>-.42) {
      const dir = Math.sign(leader.tx-leader.x) || leader.facing;
      const def = SPECIES[f.species];
      const spacing=def.size>=3?49:34;
      const gap=slot===3?spacing*1.8:spacing;
      f.tx=clamp(leader.x+dir*(Math.min(48,Math.abs(leader.tx-leader.x))-gap),36,444);
      const lane=slot===3?0:slot===1?1:-1;
      f.ty=clamp(leader.y+leader.vy*.6+lane*spacing*.55+4*Math.sin(t*.9+f.phase),def.yMin,def.yMax);
    } else return;
    f.retarget = 0.6;
  }

  function shrimp(startX=152) {
    let x=startX, dir=1, nibble=0, target=null, vx=0, gait=0, turn=1;
    return {
      update(dt, pellets, time) {
        nibble = Math.max(0, nibble - dt);
        target = pellets.find(p => p.resting && !p.dead && p.life < 29);
        const dx = (target ? target.x : 230 + 155 * Math.sin(time / 14)) - x;
        const pace=target ? 19 : 7;
        const desired=nibble?0:Math.sign(dx)*Math.min(pace,Math.abs(dx)*1.65);
        vx+=(desired-vx)*(1-Math.exp(-dt*7));
        x+=vx*dt;
        gait+=dt*(nibble?16:2+Math.abs(vx)*.84);
        const reverse=vx*dir < -1;
        turn=Math.max(.26,Math.min(1,turn+dt*(reverse?-5:4)));
        if(reverse&&turn<=.26) dir*=-1;
        if (target && Math.abs(dx) < 5) {
          target.dead = true;
          nibble = 1.8;
        }
      },
      draw(ctx, sandTop, t, render, scale=1) {
        ctx.save();
        ctx.translate(x,sandTop(x)-2);
        ctx.scale(dir*turn*scale, scale);
        render(ctx,t,nibble,gait);
        ctx.restore();
      },
    };
  }
  return { koiColors, strains, lineage, genes, inherit, describe, paint, markings, clearPaint, cachedPixels:()=>pixels, school, shrimp };
})();
