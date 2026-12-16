// 共享的鱼群行为、遗传和着色。每帧复用已经着色的精灵图。
'use strict';
window.AQHabitat = (() => {
  const colors = { 原色: '', 白化: '#fbebe6', 黄金: '#ffbd24', 夜蓝: '#344396', 星辉: '#52ffe3' };
  const tempers = ['温和', '活泼', '胆小', '亲人'];
  const patterns = ['素色', '斑点', '条纹'];
  const choose = arr => arr[Math.floor(Math.random() * arr.length)];
  function genes(g) {
    return {
      color: Object.hasOwn(colors, g?.color) ? g.color : '原色',
      pattern: patterns.includes(g?.pattern) ? g.pattern : '素色',
      temper: tempers.includes(g?.temper) ? g.temper : '温和',
      size: [0.92, 1, 1.08].includes(g?.size) ? g.size : 1,
    };
  }
  function inherit(a, b) {
    const from = field => choose([a, b])[field];
    const roll = Math.random();
    return genes({
      color: roll < 0.005 ? '星辉' : roll < 0.08 ? choose(['白化','黄金','夜蓝']) : from('color'),
      pattern: Math.random() < 0.25 ? choose(patterns.slice(1)) : from('pattern'),
      size: Math.random() < 0.18 ? choose([0.92, 1.08]) : from('size'),
      temper: Math.random() < 0.25 ? choose(tempers) : from('temper'),
    });
  }
  function describe(f) {
    const g = f.genes;
    return (g.color === '原色' ? '' : g.color) + (g.pattern === '素色' ? '' : g.pattern);
  }
  const cache = new WeakMap();
  function paint(frame, g) {
    if (g.color === '原色' && g.pattern === '素色') return frame;
    if (!cache.has(frame)) cache.set(frame, new Map());
    const variants = cache.get(frame), key = g.color + g.pattern;
    if (variants.has(key)) return variants.get(key);
    const c = document.createElement('canvas');
    c.width = frame.width; c.height = frame.height;
    const p = c.getContext('2d');
    p.drawImage(frame, 0, 0);
    p.globalCompositeOperation = 'source-atop';
    if (colors[g.color]) {
      p.fillStyle = colors[g.color];
      p.globalAlpha = 0.54;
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
    return c;
  }

  // 对齐同种鱼的游向，幼鱼优先跟随仍在缸里的亲鱼。
  function school(fish, f, dt, mouse) {
    f.schoolIn = (f.schoolIn || 0) - dt;
    if (f.schoolIn > 0) return;
    f.schoolIn = 0.35;
    let count = 0, x = 0, y = 0, parent = null, nearest = Infinity;
    for (const other of fish) {
      if (other === f || other.dead || other.state === 'hunt' || other.coverTime > 0) continue;
      const dist = Math.hypot(f.x - other.x, f.y - other.y);
      if (f.grow < 60 && f.parents.includes(other.uid) && dist < nearest) {
        parent = other; nearest = dist;
      }
      if (other.species !== f.species || dist > 160) continue;
      x += other.x + other.vx * 1.4;
      y += other.y + other.vy * 1.4;
      count++;
    }
    if (parent) {
      f.tx = parent.x - parent.facing * 27;
      f.ty = parent.y + 14;
    } else if (f.genes.temper === '亲人' && mouse.inside && mouse.y > 40 && Math.abs(mouse.x - f.x) < 95) {
      f.tx = mouse.x; f.ty = mouse.y;
    } else if (count && Math.hypot(f.x - x / count, f.y - y / count) > 54) {
      f.tx = f.tx * 0.3 + x / count * 0.7;
      f.ty = f.ty * 0.3 + y / count * 0.7;
    } else return;
    f.retarget = 0.6;
  }

  function shrimp(startX=152) {
    let x = startX, dir = 1, nibble = 0, target = null;
    return {
      update(dt, pellets, time) {
        nibble = Math.max(0, nibble - dt);
        target = pellets.find(p => p.resting && !p.dead && p.life < 29);
        const dx = (target ? target.x : 230 + 155 * Math.sin(time / 14)) - x;
        if (Math.abs(dx) > 2) dir = Math.sign(dx);
        if (!nibble) x += Math.sign(dx) * Math.min(Math.abs(dx), dt * (target ? 19 : 7));
        if (target && Math.abs(dx) < 5) {
          target.dead = true;
          nibble = 1.8;
        }
      },
      draw(ctx, sandTop, t, render, scale=1) {
        ctx.save();
        ctx.translate(Math.round(x), Math.round(sandTop(x)) - 2);
        ctx.scale(dir*scale, scale);
        if (render) { render(ctx,t,nibble); ctx.restore(); return; }
        // 拱背、白节、尾扇、步足和触须。
        ctx.fillStyle = '#ec6843'; ctx.fillRect(-6,-6,12,4); ctx.fillRect(-8,-5,3,4);
        ctx.fillRect(-10,-3,3,2); ctx.fillRect(3,-5,5,4);
        ctx.fillStyle = '#fff2c7'; ctx.fillRect(-4,-6,2,4); ctx.fillRect(0,-6,2,4);
        ctx.fillRect(4,-6,3,2);
        ctx.fillStyle = '#182430'; ctx.fillRect(5,-6,1,2);
        ctx.fillStyle = '#ffb184';
        for (let i = -5; i <= 5; i += 2) ctx.fillRect(i + Math.round(Math.sin(t * 12 + i)), -2, 1, 3);
        for (let i = 0; i < 8; i++) ctx.fillRect(7 + i, -5 - Math.round(i * 0.5 + Math.sin(t * 4 + i / 4)), 1, 1);
        if (nibble) { ctx.fillStyle = '#ffe366'; ctx.fillRect(7, -2 - Math.round(Math.sin(t * 13)), 3, 3); }
        ctx.restore();
      },
    };
  }
  return { genes, inherit, describe, paint, school, shrimp };
})();
