// 共享的鱼群行为、遗传和着色。每帧复用已经着色的精灵图。
'use strict';
window.AQHabitat = (() => {
  const colors = { 原色: '', 白化: '#fbebe6', 黄金: '#ffbd24', 夜蓝: '#344396', 星辉: '#52ffe3' };
  const strains = ['绯红','白金','极光','黑曜','樱花','星河'];
  const tempers = ['温和', '活泼', '胆小', '亲人'];
  const patterns = ['素色', '斑点', '条纹'];
  const choose = arr => arr[Math.floor(Math.random() * arr.length)];
  function genes(g) {
    return {
      strain: strains.includes(g?.strain) ? g.strain : strains[0],
      hidden: strains.includes(g?.hidden) ? g.hidden : (strains.includes(g?.strain) ? g.strain : strains[0]),
      hiddenColor: Object.hasOwn(colors,g?.hiddenColor) ? g.hiddenColor : (Object.hasOwn(colors,g?.color) ? g.color : '原色'),
      color: Object.hasOwn(colors, g?.color) ? g.color : '原色',
      pattern: patterns.includes(g?.pattern) ? g.pattern : '素色',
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
      pattern: Math.random() < BALANCE.pattern ? choose(patterns.slice(1)) : from('pattern'),
      size: Math.random() < BALANCE.resize ? choose([0.92, 1.08]) : from('size'),
      temper: Math.random() < BALANCE.temperament ? choose(tempers) : from('temper'),
    });
  }
  function describe(f) {
    const g = f.genes;
    return (f.species==='betta' ? g.strain : '') + (g.color === '原色' ? '' : g.color) + (g.pattern === '素色' ? '' : g.pattern);
  }
  // 变异贴图按实际像素预算淘汰，避免多个品种、花纹同时常驻。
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
    if (!variant && g.color === '原色' && g.pattern === '素色') return frame;
    if (!cache.has(frame)) cache.set(frame, new Map());
    const variants = cache.get(frame), key = g.strain + g.color + g.pattern;
    if (variants.has(key)) {
      const hit=variants.get(key), entry=recent.get(hit);
      recent.delete(hit); recent.set(hit,entry);
      return hit;
    }
    const c = document.createElement('canvas');
    c.width = frame.width; c.height = frame.height;
    const p = c.getContext('2d');
    // 斗鱼用对应色系绘制完整鳍膜、鳞片和眼睛，遗传花纹仍叠在原画上。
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
    if(!colors[g.color] && g.pattern==='素色')return c;
    const p=c.getContext('2d');
    p.save();
    p.globalCompositeOperation = 'source-atop';
    if (colors[g.color]) {
      p.fillStyle = colors[g.color];
      p.globalAlpha = variant ? .23 : .54;
      p.fillRect(0, 0, c.width, c.height);
    }
    p.globalAlpha = 0.73;
    p.scale(c.width / 32, c.height / 24);
    if (g.pattern === '条纹') {
      p.fillStyle = '#16344f';
      for (let i = 9; i <= 20; i += 5) {
        p.beginPath(); p.moveTo(i, 1); p.lineTo(i + 3, 1); p.lineTo(i - 1, 17); p.fill();
      }
    } else if (g.pattern === '斑点') {
      for (const [x, y] of [[8,10],[12,14],[15,8],[18,12],[21,9],[18,16]]) {
        p.fillStyle = '#173355'; p.fillRect(x - 1, y - 1, 3, 3);
        p.fillStyle = '#fff7af'; p.fillRect(x, y, 2, 2);
      }
    }
    p.restore();
    return c;
  }

  // 对齐同种鱼的游向，幼鱼优先跟随仍在缸里的亲鱼。
  function school(fish, f, dt, mouse) {
    f.schoolIn = (f.schoolIn || 0) - dt;
    if (f.schoolIn > 0) return;
    f.schoolIn = 0.35;
    const group = fish.filter(o => !o.dead && o.species === f.species && o.state === 'wander' && !(o.scatterUntil > t));
    const leader = group[0];
    const slot = group.indexOf(f);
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
    } else if (slot > 0) {
      const dir = Math.sign(leader.tx-leader.x) || leader.facing;
      const def = SPECIES[f.species];
      f.tx = clamp(leader.x + dir*(Math.min(65,Math.abs(leader.tx-leader.x))-32),36,444);
      f.ty = clamp(leader.y + leader.vy*.7 + (slot%2 ? 19 : -19),def.yMin,def.yMax);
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
  return { strains, lineage, genes, inherit, describe, paint, markings, clearPaint, cachedPixels:()=>pixels, school, shrimp };
})();
