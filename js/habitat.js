// 共享的鱼群行为、遗传和着色。每帧复用已经着色的精灵图。
'use strict';
window.AQHabitat = (() => {
  const colors = { 原色: '', 白化: '#fbebe6', 黄金: '#ffbd24', 夜蓝: '#344396', 星辉: '#52ffe3' };
  // 身体、尾鳍、鳍缘。绯红保留原画。
  const strains = ['绯红','白金','极光','黑曜','樱花','星河'];
  const palettes = {
    白金:['#fff8ec','#edc771','#fff8cc'], 极光:['#6c51cf','#255ada','#4afac5'],
    黑曜:['#17152b','#24182d','#d12d43'], 樱花:['#fff2f0','#f77fae','#ffeded'],
    星河:['#112467','#111947','#809aff'],
  };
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
    const palette = palettes[g.strain];
    if (!palette && g.color === '原色' && g.pattern === '素色') return frame;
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
    p.drawImage(frame, 0, 0);
    p.globalCompositeOperation = 'source-atop';
    if (palette) {
      const [body,tail,edge]=palette, w=c.width, h=c.height;
      const tint=p.createLinearGradient(0,0,w,0);
      for(const [stop,col] of [[0,edge],[.14,tail],[.47,tail],[.72,body],[1,body]]) tint.addColorStop(stop,col);
      p.fillStyle=tint; p.globalAlpha=g.strain==='黑曜'?.84:.72;
      p.fillRect(0,0,w*.85,h);
      p.fillRect(w*.85,0,w*.15,h*.34);p.fillRect(w*.85,h*.56,w*.15,h*.44);
      p.strokeStyle=edge; p.lineWidth=w*.007; p.globalAlpha=.85;
      for(let i=-4;i<=4;i++){
        if(g.strain==='星河') {
          const glow=p.createLinearGradient(0,0,w*.54,0);
          const pos=.5+.46*Math.sin((frame.finPhase||0)+i*.55);
          glow.addColorStop(0,'#324799');glow.addColorStop(pos,'#b3faff');glow.addColorStop(1,'#655eda');
          p.strokeStyle=glow;
        }
        p.beginPath();p.moveTo(w*.54,h*.52);
        p.quadraticCurveTo(w*.3,h*(.48+i*.035),w*.06,h*(.5+i*.115));p.stroke();
      }
      if(g.strain==='星河'){
        p.fillStyle='#f1ffff';
        for(let i=0;i<62;i++){
          p.globalAlpha=.64+.35*Math.cos((frame.finPhase||0)+i);
          p.beginPath();p.arc(w*((i*47)%83)/100,h*((i*29)%97)/100,w*(i%4?.004:.008),0,Math.PI*2);p.fill();
        }
      }
      if(g.strain==='樱花'){
        p.globalCompositeOperation='destination-out';p.globalAlpha=.34;p.fillRect(0,0,w*.47,h);
        p.globalCompositeOperation='source-atop';
      }
      p.globalAlpha=1;
    }
    if (colors[g.color]) {
      p.fillStyle = colors[g.color];
      p.globalAlpha = palette ? .23 : .54;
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
    } else if (f.genes.temper === '亲人' && mouse.inside && mouse.y > 40 && Math.abs(mouse.x - f.x) < 95) {
      f.tx = mouse.x; f.ty = mouse.y;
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
  return { strains, lineage, genes, inherit, describe, paint, clearPaint, cachedPixels:()=>pixels, school, shrimp };
})();
