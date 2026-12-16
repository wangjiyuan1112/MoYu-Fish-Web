/*
 * 摸鱼小缸 · 低多边形海洋世界（缸好有鱼风格）
 * ------------------------------------------------------------------
 * 与 world.js 像素世界并存，接口与 window.AQWorldLowPoly 保持一致：
 *   W H BASE_Y sandTop lightingAt TANK_VIEW TANKS
 *   tankLayer drawTank drawBackdrop drawBackPlants drawForeground
 *   drawLighting drawDuskTint drawGlass drawKelp drawSeagrass KELP_PALETTES
 * 所有静态背景 / 缸体都按 2 倍分辨率预渲染，再以逻辑 480×270 坐标贴回。
 */
(function () {
  'use strict';

  const W = 480;
  const H = 270;
  const BASE_Y = 248;
  const TANK_VIEW = { x: 10, y: 26, w: 460, h: 224 };
  const SP = window.AQSpritesLowPoly;
  let nowT = 0; // 海草 / 前景绘制使用的当前时间

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function newCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function lg(ctx, x0, y0, x1, y1, stops) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const [p, c] of stops) g.addColorStop(p, c);
    return g;
  }

  function rg(ctx, x, y, r0, r1, stops) {
    const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
    for (const [p, c] of stops) g.addColorStop(p, c);
    return g;
  }

  function sandTop(x) {
    return (
      217 +
      Math.sin(x * 0.019 + 0.7) * 3.0 +
      Math.sin(x * 0.043 + 2.1) * 2.1 +
      Math.sin(x * 0.011 + 4.0) * 1.2
    );
  }

  function lightingAt(hour) {
    let night, dusk;
    if (hour >= 20 || hour < 5) night = 1;
    else if (hour >= 18.5) night = (hour - 18.5) / 1.5;
    else if (hour < 6.5) night = 1 - (hour - 5) / 1.5;
    else night = 0;
    night = clamp(night, 0, 1);
    const bell = (h, center, half) => {
      let d = Math.abs(h - center);
      d = Math.min(d, 24 - d);
      return clamp(1 - d / half, 0, 1);
    };
    dusk = Math.max(bell(hour, 18.35, 1.7), bell(hour, 6.1, 1.15) * 0.8);
    dusk *= 1 - night * 0.72;
    dusk = clamp(dusk, 0, 1);
    const day = clamp(1 - night - dusk * 0.55, 0, 1);
    let label = '白天';
    if (night > 0.55) label = '夜晚';
    else if (dusk > 0.45) label = '黄昏';
    else if (hour >= 5 && hour < 8.5) label = '清晨';
    return { night, dusk, day, label, hour };
  }

  // ==================================================================
  // 静态海水背景（2 倍分辨率预渲染）
  // ==================================================================
  function makeBackdrop() {
    const c = newCanvas(W * 2, H * 2);
    const x = c.getContext('2d');
    x.scale(2, 2);
    x.lineJoin = 'round';

    // 海水渐变：明亮通透的浅海蓝 → 深海青
    x.fillStyle = lg(x, 0, 0, 40, H, [[0, '#4bbbe0'], [0.3, '#2b96c4'], [0.65, '#1774a4'], [1, '#0d547f']]);
    x.fillRect(0, 0, W, H);
    // 左上方洒下的暖白阳光
    x.fillStyle = rg(x, 96, -30, 10, 320, [
      [0, 'rgba(255,250,225,0.55)'], [0.3, 'rgba(210,246,255,0.26)'], [0.62, 'rgba(150,225,250,0.08)'], [1, 'rgba(120,200,240,0)'],
    ]);
    x.fillRect(0, 0, W, H);

    // 远景：低多边形礁石山影（雾蓝，分层）
    const farRock = (pts, color) => {
      x.beginPath();
      x.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) x.lineTo(pts[i][0], pts[i][1]);
      x.closePath();
      x.fillStyle = color;
      x.fill();
    };
    farRock([[0, 188], [34, 166], [72, 176], [108, 152], [142, 170], [180, 184], [236, 190], [236, 230], [0, 230]], 'rgba(28,102,136,0.42)');
    farRock([[232, 196], [274, 172], [318, 154], [352, 166], [392, 146], [432, 160], [480, 150], [480, 236], [232, 236]], 'rgba(24,94,128,0.46)');
    // 远山受光切面
    farRock([[34, 166], [72, 176], [56, 200], [22, 196]], 'rgba(110,185,210,0.16)');
    farRock([[108, 152], [142, 170], [118, 190], [92, 182]], 'rgba(120,196,218,0.15)');
    farRock([[318, 154], [352, 166], [344, 194], [308, 186]], 'rgba(110,188,214,0.15)');
    farRock([[392, 146], [432, 160], [420, 188], [382, 180]], 'rgba(120,196,220,0.13)');
    farRock([[480, 150], [480, 196], [444, 186], [458, 162]], 'rgba(16,74,106,0.35)');

    // 远景剪影珊瑚 / 海草（模糊低多边形）
    x.save();
    x.globalAlpha = 0.42;
    for (const [bx, by, hh, col] of [[60, 206, 32, '#155a80'], [402, 204, 36, '#145478'], [462, 198, 28, '#123f60'], [176, 212, 22, '#165a80'], [250, 214, 20, '#124668']]) {
      x.strokeStyle = col;
      x.lineWidth = 3.2;
      x.lineCap = 'round';
      x.beginPath(); x.moveTo(bx, by); x.quadraticCurveTo(bx - 4, by - hh * 0.5, bx + 2, by - hh); x.stroke();
      x.lineWidth = 2.2;
      x.beginPath(); x.moveTo(bx - 1, by - hh * 0.45); x.quadraticCurveTo(bx - 9, by - hh * 0.66, bx - 8, by - hh * 0.86); x.stroke();
      x.beginPath(); x.moveTo(bx + 1, by - hh * 0.58); x.quadraticCurveTo(bx + 9, by - hh * 0.76, bx + 6, by - hh * 0.98); x.stroke();
    }
    x.restore();

    // 水面附近的浅色光斑（焦散柔光）
    for (const [cx, cy, r] of [[92, 62, 48], [206, 84, 36], [348, 58, 54], [430, 108, 34], [150, 128, 26]]) {
      x.fillStyle = rg(x, cx, cy, 2, r, [[0, 'rgba(190,246,255,0.13)'], [0.6, 'rgba(170,236,250,0.05)'], [1, 'rgba(160,230,250,0)']]);
      x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
    }

    // 沙地：顺着 sandTop 曲线铺一层暖米色低多边形沙滩
    x.beginPath();
    x.moveTo(0, H);
    x.lineTo(0, sandTop(0));
    for (let sx = 0; sx <= W; sx += 8) x.lineTo(sx, sandTop(sx));
    x.lineTo(W, sandTop(W));
    x.lineTo(W, H);
    x.closePath();
    x.fillStyle = lg(x, 0, 205, 0, H, [[0, '#f0dcae'], [0.36, '#dcc08d'], [0.72, '#b59266'], [1, '#8a6c4c']]);
    x.fill();
    // 沙面受光亮带
    x.save();
    x.clip();
    x.fillStyle = lg(x, 0, 212, 220, 270, [[0, 'rgba(255,248,220,0.55)'], [0.5, 'rgba(255,242,205,0.10)'], [1, 'rgba(255,240,200,0)']]);
    x.fillRect(0, 200, W, 70);
    // 低多边形沙丘明暗切面
    const r = (function (seed) {
      let s = seed >>> 0;
      return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    })(97);
    for (let i = 0; i < 16; i++) {
      const bx = -20 + i * 33 + r() * 14;
      const top = sandTop(bx);
      const bw = 26 + r() * 30;
      const bh = 7 + r() * 12;
      x.fillStyle = i % 2 ? 'rgba(255,244,214,0.14)' : 'rgba(120,86,54,0.10)';
      x.beginPath();
      x.moveTo(bx, top + 3);
      x.quadraticCurveTo(bx + bw * 0.55, top - bh * 0.2, bx + bw, top + 2 + r() * 4);
      x.quadraticCurveTo(bx + bw * 0.5, top + bh, bx, top + 3);
      x.closePath();
      x.fill();
    }
    // 沙纹
    x.strokeStyle = 'rgba(255,250,230,0.22)';
    x.lineWidth = 1.1;
    for (let i = 0; i < 6; i++) {
      const yy = 228 + i * 6.4;
      x.beginPath();
      for (let sx = -10; sx <= W + 10; sx += 14) {
        const py = yy + Math.sin(sx * 0.045 + i * 1.7) * 2.4;
        if (sx === -10) x.moveTo(sx, py); else x.lineTo(sx, py);
      }
      x.stroke();
    }
    x.restore();
    // 沙滩上的小卵石与海星、贝壳
    const peb = [[46, 234, 4.2], [120, 250, 3.4], [208, 240, 4.8], [300, 252, 3.6], [372, 236, 4.4], [438, 250, 3.2]];
    for (const [px, py, pr] of peb) {
      x.fillStyle = lg(x, px - pr, py - pr, px + pr, py + pr, [[0, 'rgba(230,214,186,0.95)'], [1, 'rgba(120,102,84,0.95)']]);
      x.beginPath(); x.ellipse(px, py, pr * 1.4, pr * 0.8, 0.1, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.32)';
      x.beginPath(); x.ellipse(px - pr * 0.35, py - pr * 0.28, pr * 0.55, pr * 0.28, 0.1, 0, Math.PI * 2); x.fill();
    }
    const icons = SP.ICONS;
    if (icons.starfish) x.drawImage(icons.starfish, 82, 238);
    if (icons.shell) x.drawImage(icons.shell, 352, 246);
    if (icons.starfish) x.drawImage(icons.starfish, 446, 232, 10, 10);

    // 沙与水的交界柔光
    x.save();
    x.beginPath();
    x.moveTo(0, sandTop(0));
    for (let sx = 0; sx <= W; sx += 8) x.lineTo(sx, sandTop(sx));
    x.lineWidth = 3.4;
    x.strokeStyle = 'rgba(205,246,255,0.28)';
    x.stroke();
    x.restore();
    return c;
  }

  const backdrop = makeBackdrop();

  // ==================================================================
  // 动态背景：光束、焦散、远处鱼群
  // ==================================================================
  function drawLightRays(ctx, t, light) {
    const day = 1 - (light.night || 0) * 0.72;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rays = [
      [26, 36, 86, 0.040, 0.33, 0.2], [96, 18, 72, 0.036, 0.27, 1.7],
      [158, 42, 112, 0.030, 0.22, 3.1], [236, 26, 84, 0.024, 0.19, 4.4],
    ];
    for (let i = 0; i < rays.length; i++) {
      const [rx, rw, skew, a, sp, ph] = rays[i];
      const sway = Math.sin(t * sp + ph) * 16;
      const topX = rx + Math.sin(t * sp * 0.6 + ph) * 5;
      const g = ctx.createLinearGradient(topX, 0, topX + skew, 230);
      g.addColorStop(0, `rgba(220,248,255,${a * day * 2.1})`);
      g.addColorStop(0.55, `rgba(190,238,255,${a * day * 0.8})`);
      g.addColorStop(1, 'rgba(160,225,250,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(topX, 0);
      ctx.lineTo(topX + rw, 0);
      ctx.lineTo(topX + rw + skew + sway, 240);
      ctx.lineTo(topX + skew - rw * 0.4 + sway, 240);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCaustics(ctx, t, light) {
    const day = 1 - (light.night || 0) * 0.8;
    if (day <= 0.05) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 20, W, 215);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const y = 34 + i * 27;
      const alpha = (0.026 + 0.015 * Math.sin(t * 0.7 + i * 1.3)) * day;
      ctx.strokeStyle = `rgba(200,246,255,${Math.max(0, alpha)})`;
      ctx.lineWidth = 6 + (i % 3) * 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let sx = -20; sx <= W + 20; sx += 18) {
        const py = y + Math.sin(sx * 0.022 + t * 0.55 + i * 1.1) * 9 + Math.sin(sx * 0.05 - t * 0.4 + i) * 3;
        if (sx === -20) ctx.moveTo(sx, py); else ctx.lineTo(sx, py);
      }
      ctx.stroke();
    }
    // 水面下的光斑
    for (let i = 0; i < 5; i++) {
      const bx = ((i * 113 + t * 9) % (W + 120)) - 60;
      const by = 46 + (i % 3) * 44 + Math.sin(t * 0.5 + i) * 8;
      const br = 22 + (i % 2) * 14;
      ctx.fillStyle = rg(ctx, bx, by, 2, br, [[0, `rgba(210,250,255,${0.06 * day})`], [1, 'rgba(210,250,255,0)']]);
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawFarSchools(ctx, t) {
    ctx.save();
    const schools = [
      { y: 86, x0: 20, sp: 10, n: 9, s: 0.8, a: 0.16, ph: 0 },
      { y: 150, x0: 310, sp: -7, n: 7, s: 1.0, a: 0.12, ph: 2.2 },
    ];
    for (const sc of schools) {
      for (let i = 0; i < sc.n; i++) {
        const fx = ((sc.x0 + sc.sp * t + i * 17 + Math.sin(t * 0.6 + i) * 4) % (W + 80) + (W + 80)) % (W + 80) - 40;
        const fy = sc.y + Math.sin(i * 1.7 + sc.ph + t * 0.5) * 8 + (i % 3) * 5;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.globalAlpha = sc.a;
        ctx.fillStyle = '#0f4568';
        ctx.beginPath();
        ctx.ellipse(0, 0, 4.2 * sc.s, 1.9 * sc.s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-3.6 * sc.s, 0); ctx.lineTo(-7 * sc.s, -2.4 * sc.s); ctx.lineTo(-7 * sc.s, 2.4 * sc.s);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawBackdrop(ctx, t, light) {
    nowT = t;
    ctx.drawImage(backdrop, 0, 0, W, H);
    drawFarSchools(ctx, t);
    drawLightRays(ctx, t, light);
    drawCaustics(ctx, t, light);
  }

  // ==================================================================
  // 海草（平滑低多边形丝带）
  // ==================================================================
  const KELP_PALETTES = {
    green: ['#8be68a', '#40ae68', '#1e7a52'],
    teal: ['#6ee6d8', '#259da2', '#14616e'],
    olive: ['#c8e17a', '#7fae3c', '#4d7a24'],
  };

  function kelpRibbon(ctx, baseX, baseY, height, phase, paletteName, thickness) {
    const pal = KELP_PALETTES[paletteName] || KELP_PALETTES.green;
    const sway = Math.sin(nowT * 0.9 + phase) * 0.9 + Math.sin(nowT * 0.45 + phase * 1.7) * 0.4;
    const segs = 7;
    const left = [], right = [];
    for (let i = 0; i <= segs; i++) {
      const k = i / segs;
      const y = baseY - height * k;
      const cx = baseX + Math.sin(k * 2.1 + phase + nowT * 0.75) * 7 * k + sway * 3 * k * k;
      const w = thickness * (1 - k * 0.58) * (0.85 + 0.3 * Math.sin(k * 4 + phase));
      left.push([cx - w * 0.5, y]);
      right.push([cx + w * 0.5, y]);
    }
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (let i = 1; i <= segs; i++) ctx.lineTo(left[i][0], left[i][1]);
    for (let i = segs; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
    ctx.fillStyle = lg(ctx, baseX - thickness, baseY - height, baseX + thickness, baseY, [[0, pal[0]], [0.55, pal[1]], [1, pal[2]]]);
    ctx.globalAlpha = 0.92;
    ctx.fill();
    ctx.globalAlpha = 1;
    // 中脉
    ctx.strokeStyle = 'rgba(235,255,220,0.28)';
    ctx.lineWidth = Math.max(0.6, thickness * 0.12);
    ctx.beginPath();
    for (let i = 0; i <= segs; i++) {
      const k = i / segs;
      const y = baseY - height * k;
      const cx = baseX + Math.sin(k * 2.1 + phase + nowT * 0.75) * 7 * k + sway * 3 * k * k;
      if (i === 0) ctx.moveTo(cx, y); else ctx.lineTo(cx, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function grassCluster(ctx, baseX, baseY, count, height, phase, paletteName) {
    const pal = KELP_PALETTES[paletteName] || KELP_PALETTES.olive;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * 3.2;
      const hh = height * (0.7 + 0.3 * Math.sin(i * 1.9 + baseX));
      const sway = Math.sin(nowT * 1.25 + phase + i * 0.8) * 5 * (0.4 + hh / height * 0.6);
      ctx.beginPath();
      ctx.moveTo(baseX + off - 1.4, baseY);
      ctx.quadraticCurveTo(baseX + off + sway * 0.35, baseY - hh * 0.55, baseX + off + sway, baseY - hh);
      ctx.quadraticCurveTo(baseX + off + sway * 0.4 + 1.6, baseY - hh * 0.5, baseX + off + 1.4, baseY);
      ctx.closePath();
      ctx.fillStyle = lg(ctx, baseX + off, baseY - hh, baseX + off + 4, baseY, [[0, pal[0]], [0.5, pal[1]], [1, pal[2]]]);
      ctx.globalAlpha = 0.88;
      ctx.fill();
    }
    ctx.restore();
  }

  function drawKelp(ctx, nowT, baseX, baseY, height, phase, paletteName, thickness) {
    kelpRibbon(ctx, baseX, baseY, height, phase, paletteName, thickness || 4);
  }

  function drawSeagrass(ctx, nowT, baseX, baseY, count, height, phase, paletteName) {
    grassCluster(ctx, baseX, baseY, count, height, phase, paletteName);
  }

  function drawBackPlants(ctx, t, decor) {
    nowT = t;
    // 左侧基础海带
    kelpRibbon(ctx, 16, 252, 96, 0.4, 'green', 7.5);
    kelpRibbon(ctx, 31, 254, 68, 2.2, 'teal', 6.8);
    kelpRibbon(ctx, 45, 250, 44, 3.4, 'olive', 5.6);
    grassCluster(ctx, 66, 250, 6, 24, 1.1, 'olive');
    // 右侧基础海草
    kelpRibbon(ctx, 464, 254, 86, 1.8, 'teal', 7.2);
    kelpRibbon(ctx, 448, 250, 58, 0.6, 'green', 6.2);
    grassCluster(ctx, 404, 248, 5, 24, 0.4, 'olive');
    grassCluster(ctx, 430, 252, 4, 18, 2.6, 'green');
    if (decor && decor.kelp) {
      kelpRibbon(ctx, 6, 256, 138, 1.3, 'green', 9.5);
      kelpRibbon(ctx, 24, 252, 112, 2.8, 'olive', 8.0);
      kelpRibbon(ctx, 44, 252, 86, 3.6, 'teal', 7.4);
      kelpRibbon(ctx, 130, 248, 76, 5.0, 'teal', 7.0);
      kelpRibbon(ctx, 474, 258, 132, 2.7, 'teal', 9.5);
      kelpRibbon(ctx, 456, 250, 102, 0.9, 'green', 8.0);
    }
  }

  // ==================================================================
  // 前景：沙脊柔光 + 前景海草
  // ==================================================================
  function drawForeground(ctx, t) {
    nowT = t;
    // 最前景的一层薄沙（只在底边，压出纵深）
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, 258);
    for (let sx = 0; sx <= W; sx += 16) {
      ctx.lineTo(sx, 258 + Math.sin(sx * 0.04 + 1.4) * 3 + Math.sin(sx * 0.014 + 0.3) * 2);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fillStyle = lg(ctx, 0, 252, 0, H, [[0, 'rgba(236,206,154,0)'], [0.4, 'rgba(232,200,146,0.65)'], [1, 'rgba(70,52,38,0.92)']]);
    ctx.fill();
    ctx.restore();
    // 前景海草（压暗、稍大的叶片增强景深）
    grassCluster(ctx, 22, 268, 5, 24, 0.3, 'green');
    grassCluster(ctx, 180, 263, 4, 17, 1.6, 'olive');
    grassCluster(ctx, 288, 264, 4, 16, 2.7, 'teal');
    grassCluster(ctx, 456, 268, 5, 23, 1.2, 'green');
    grassCluster(ctx, 404, 263, 3, 14, 0.8, 'olive');
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = '#041a2a';
    ctx.beginPath();
    ctx.moveTo(0, 263); ctx.quadraticCurveTo(120, 270, 240, 264); ctx.quadraticCurveTo(360, 270, 480, 262); ctx.lineTo(480, H); ctx.lineTo(0, H); ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // ==================================================================
  // 明暗时段
  // ==================================================================
  function drawDuskTint(ctx, light, t) {
    if (light.dusk <= 0.01) return;
    const d = light.dusk;
    ctx.save();
    // 夕照金橙：只叠暖光，不压暗蓝水（保持通透）
    const g = ctx.createLinearGradient(0, 0, 300, 230);
    g.addColorStop(0, `rgba(255,196,116,${0.40 * d})`);
    g.addColorStop(0.45, `rgba(255,160,100,${0.20 * d})`);
    g.addColorStop(1, 'rgba(255,136,86,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'screen';
    const sun = ctx.createRadialGradient(92, -14, 6, 92, -14, 290);
    sun.addColorStop(0, `rgba(255,214,140,${0.50 * d})`);
    sun.addColorStop(0.45, `rgba(255,170,96,${0.22 * d})`);
    sun.addColorStop(1, 'rgba(255,140,80,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawLighting(ctx, light, t) {
    ctx.save();
    if (light.night > 0.01) {
      const n = light.night;
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgb(${Math.round(255 - 122 * n)},${Math.round(240 - 84 * n)},${Math.round(255 - 16 * n)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      // 月光清辉
      const g = ctx.createRadialGradient(356, -16, 10, 356, -16, 330);
      g.addColorStop(0, `rgba(140,186,255,${0.32 * n})`);
      g.addColorStop(0.5, `rgba(92,142,238,${0.09 * n})`);
      g.addColorStop(1, 'rgba(40,80,180,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // 夜色压暗底部
      const v = ctx.createLinearGradient(0, 170, 0, H);
      v.addColorStop(0, 'rgba(4,10,32,0)');
      v.addColorStop(1, `rgba(4,10,32,${0.40 * n})`);
      ctx.fillStyle = v;
      ctx.fillRect(0, 160, W, H - 160);
    } else {
      const g = ctx.createRadialGradient(W / 2, H / 2, 130, W / 2, H / 2, 340);
      g.addColorStop(0, 'rgba(4,20,42,0)');
      g.addColorStop(1, 'rgba(4,20,42,0.20)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  function drawGlass(ctx, t, light) {
    const V = TANK_VIEW;
    ctx.save();
    ctx.beginPath();
    ctx.rect(V.x, V.y, V.w, V.h);
    ctx.clip();
    const nightF = light && light.night > 0.5 ? 0.6 : 1;
    // 斜向玻璃反光（柔和渐变）
    const sheen = (x0, x1, w, a) => {
      const g = ctx.createLinearGradient(x0, 0, x1, 0);
      g.addColorStop(0, 'rgba(230,252,255,0)');
      g.addColorStop(0.5, `rgba(230,252,255,${a * nightF})`);
      g.addColorStop(1, 'rgba(230,252,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x0, V.y); ctx.lineTo(x1, V.y); ctx.lineTo(x1 - 86, V.y + V.h); ctx.lineTo(x0 - 86, V.y + V.h);
      ctx.closePath();
      ctx.fill();
    };
    sheen(34, 64, 30, 0.10);
    sheen(76, 86, 10, 0.07);
    sheen(388, 412, 24, 0.055);
    // 水面波动亮线
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const yy = V.y + 1.2 + (i % 3) * 1.5;
      const x = ((i * 83 + t * (6 + i)) % (V.w + 80)) - 40;
      const len = 34 + (i % 3) * 22;
      const g = ctx.createLinearGradient(V.x + x, 0, V.x + x + len, 0);
      g.addColorStop(0, 'rgba(220,250,255,0)');
      g.addColorStop(0.5, `rgba(220,250,255,${0.28 + 0.12 * Math.sin(t * 1.4 + i)})`);
      g.addColorStop(1, 'rgba(220,250,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(V.x + x, yy, len, 1.1);
    }
    ctx.globalCompositeOperation = 'source-over';
    // 内侧轻微暗角
    const vg = ctx.createLinearGradient(V.x, 0, V.x + 26, 0);
    vg.addColorStop(0, 'rgba(3,16,28,0.30)'); vg.addColorStop(1, 'rgba(3,16,28,0)');
    ctx.fillStyle = vg; ctx.fillRect(V.x, V.y, 26, V.h);
    const vg2 = ctx.createLinearGradient(V.x + V.w, 0, V.x + V.w - 26, 0);
    vg2.addColorStop(0, 'rgba(3,16,28,0.30)'); vg2.addColorStop(1, 'rgba(3,16,28,0)');
    ctx.fillStyle = vg2; ctx.fillRect(V.x + V.w - 26, V.y, 26, V.h);
    ctx.restore();
  }

  // ==================================================================
  // 鱼缸：4 款低多边形缸体（2 倍分辨率预渲染）
  // ==================================================================
  const TANKS = {
    classic: {
      id: 'classic', shape: 'wood', name: '原木小缸', price: 0,
      desc: '暖色原木缸体，黄铜包边与小鱼铜徽，最经典的摸鱼起点。',
    },
    glass: {
      id: 'glass', shape: 'glass', name: '超白玻璃缸', price: 128,
      desc: '通透的无框超白玻璃，细窄缸沿与淡青水光，干净清亮。',
    },
    modern: {
      id: 'modern', shape: 'modern', name: '现代缸', price: 268,
      desc: '哑光石墨极简缸框，暖白 LED 灯条配浅灰推拉门底柜。',
    },
    electronic: {
      id: 'electronic', shape: 'electronic', name: '电子缸', price: 520,
      desc: '曜石黑机身配冰蓝与品红霓虹灯带，顶部带水质监测屏。',
    },
  };

  function rrect(x, px, py, w, h, r) {
    x.beginPath();
    x.roundRect(px, py, w, h, r);
  }

  function buildTankFrame(shape) {
    const c = newCanvas(W * 2, H * 2);
    const x = c.getContext('2d');
    x.scale(2, 2);
    x.lineJoin = 'round';
    const V = TANK_VIEW;
    // 透明挖出玻璃口（内部由游戏场景显示）
    x.clearRect(0, 0, W, H);

    const holePath = () => {
      x.beginPath();
      x.moveTo(V.x, V.y);
      x.lineTo(V.x + V.w, V.y);
      x.lineTo(V.x + V.w, V.y + V.h);
      x.lineTo(V.x, V.y + V.h);
      x.closePath();
    };
    const punch = () => {
      x.save();
      x.globalCompositeOperation = 'destination-out';
      holePath();
      x.fill();
      x.restore();
    };

    if (shape === 'wood') {
      // 整体外框描边 + 柔和投影
      x.save();
      x.shadowColor = 'rgba(4,10,18,0.55)'; x.shadowBlur = 8; x.shadowOffsetY = 3;
      x.fillStyle = '#6b4428';
      x.beginPath(); x.roundRect(0, 2, W, H - 2, 10); x.fill();
      x.restore();
      // 木质主体
      x.fillStyle = lg(x, 0, 0, 0, H, [[0, '#d9a06e'], [0.25, '#b97c4c'], [0.72, '#8a5630'], [1, '#5d3820']]);
      x.beginPath(); x.roundRect(0, 4, W, H - 4, 10); x.fill();
      // 顶梁圆润木条
      x.fillStyle = lg(x, 0, 0, 0, 30, [[0, '#f0c48e'], [0.45, '#cf9159'], [1, '#8f5a32']]);
      x.beginPath(); x.roundRect(4, 0, W - 8, 27, 9); x.fill();
      x.fillStyle = 'rgba(255,240,210,0.42)';
      x.beginPath(); x.roundRect(10, 3, W - 20, 3, 1.5); x.fill();
      // 木纹（几条柔和曲线）
      x.strokeStyle = 'rgba(92,52,24,0.20)'; x.lineWidth = 1;
      for (const yy of [10, 16, 21]) {
        x.beginPath();
        x.moveTo(30, yy);
        x.bezierCurveTo(150, yy - 2.5, 320, yy + 2.5, 452, yy - 1);
        x.stroke();
      }
      // 左右立柱
      x.fillStyle = lg(x, 0, 0, 12, 0, [[0, '#c58a56'], [0.5, '#a66b3c'], [1, '#774827']]);
      x.beginPath(); x.roundRect(0, 18, 11, 232, 5); x.fill();
      x.fillStyle = lg(x, W, 0, W - 12, 0, [[0, '#774827'], [0.5, '#a66b3c'], [1, '#c58a56']]);
      x.beginPath(); x.roundRect(W - 11, 18, 11, 232, 5); x.fill();
      // 底柜
      x.fillStyle = lg(x, 0, 248, 0, H, [[0, '#a86c3e'], [0.35, '#8c5731'], [1, '#5b3720']]);
      x.beginPath(); x.roundRect(0, 248, W, 22, 6); x.fill();
      x.fillStyle = 'rgba(255,232,198,0.30)';
      x.beginPath(); x.roundRect(12, 250, W - 24, 2, 1); x.fill();
      // 柜门缝与铜把手
      x.strokeStyle = 'rgba(50,26,12,0.45)'; x.lineWidth = 1.2;
      x.beginPath(); x.moveTo(W / 2, 252); x.lineTo(W / 2, H - 3); x.stroke();
      x.beginPath(); x.moveTo(14, 254); x.lineTo(W / 2 - 8, 254); x.moveTo(W / 2 + 8, 254); x.lineTo(W - 14, 254); x.stroke();
      for (const hx of [W / 2 - 14, W / 2 + 14]) {
        x.fillStyle = '#ffd98a'; x.beginPath(); x.arc(hx, 261, 2.3, 0, Math.PI * 2); x.fill();
        x.fillStyle = 'rgba(120,70,10,0.6)'; x.beginPath(); x.arc(hx + 0.5, 261.8, 1.2, 0, Math.PI * 2); x.fill();
      }
      // 黄铜包边（玻璃口）
      x.strokeStyle = lg(x, 0, 0, W, H, [[0, '#ffe6a0'], [0.4, '#e0a83c'], [1, '#9a6a1c']]);
      x.lineWidth = 2.2;
      x.beginPath(); x.roundRect(V.x - 1.6, V.y - 1.6, V.w + 3.2, V.h + 3.2, 5); x.stroke();
      x.strokeStyle = 'rgba(255,245,210,0.55)'; x.lineWidth = 0.8;
      x.beginPath(); x.roundRect(V.x - 0.2, V.y - 0.2, V.w + 0.4, V.h + 0.4, 4); x.stroke();
      // 铜质小鱼徽
      x.save();
      x.translate(52, 13);
      x.fillStyle = '#ffe08a';
      x.beginPath(); x.ellipse(0, 0, 6.5, 3.4, 0, 0, Math.PI * 2); x.fill();
      x.beginPath(); x.moveTo(-6, 0); x.lineTo(-11, -3.2); x.lineTo(-11, 3.2); x.closePath(); x.fill();
      x.fillStyle = '#8a5a18'; x.beginPath(); x.arc(2.4, -0.6, 0.9, 0, Math.PI * 2); x.fill();
      x.restore();
      punch();
      // 玻璃口柔性内阴影
      x.save();
      holePath(); x.clip();
      const sh = x.createLinearGradient(0, V.y, 0, V.y + 24);
      sh.addColorStop(0, 'rgba(4,14,24,0.44)'); sh.addColorStop(1, 'rgba(4,14,24,0)');
      x.fillStyle = sh; x.fillRect(V.x, V.y, V.w, 24);
      const sl = x.createLinearGradient(V.x, 0, V.x + 12, 0);
      sl.addColorStop(0, 'rgba(4,14,24,0.34)'); sl.addColorStop(1, 'rgba(4,14,24,0)');
      x.fillStyle = sl; x.fillRect(V.x, V.y, 12, V.h);
      const sr = x.createLinearGradient(V.x + V.w, 0, V.x + V.w - 12, 0);
      sr.addColorStop(0, 'rgba(4,14,24,0.34)'); sr.addColorStop(1, 'rgba(4,14,24,0)');
      x.fillStyle = sr; x.fillRect(V.x + V.w - 12, V.y, 12, V.h);
      x.restore();
    } else if (shape === 'glass') {
      // 超白玻璃：细窄玻璃沿 + 深色底垫 + 柔光
      x.save();
      x.shadowColor = 'rgba(4,10,18,0.5)'; x.shadowBlur = 10; x.shadowOffsetY = 4;
      x.fillStyle = 'rgba(18,40,56,0.9)';
      x.beginPath(); x.roundRect(0, 4, W, H - 4, 12); x.fill();
      x.restore();
      // 玻璃框体（半透明浅青）
      x.fillStyle = lg(x, 0, 0, W, H, [[0, 'rgba(205,244,250,0.92)'], [0.3, 'rgba(130,212,228,0.86)'], [0.75, 'rgba(64,152,176,0.88)'], [1, 'rgba(28,92,116,0.92)']]);
      x.beginPath(); x.roundRect(0, 2, W, H - 18, 10); x.fill();
      x.strokeStyle = 'rgba(238,252,255,0.85)'; x.lineWidth = 1.4;
      x.beginPath(); x.roundRect(1.4, 3.4, W - 2.8, H - 21, 9); x.stroke();
      // 顶沿高光
      x.fillStyle = 'rgba(255,255,255,0.62)';
      x.beginPath(); x.roundRect(12, 5, W * 0.45, 2.4, 1.2); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.32)';
      x.beginPath(); x.roundRect(W * 0.66, 5.6, W * 0.2, 1.8, 0.9); x.fill();
      // 底垫（深青灰沙垫）
      x.fillStyle = lg(x, 0, 248, 0, H, [[0, '#315a6e'], [0.4, '#22445a'], [1, '#132c3e']]);
      x.beginPath(); x.roundRect(0, 250, W, 20, 8); x.fill();
      x.fillStyle = 'rgba(210,246,255,0.20)';
      x.beginPath(); x.roundRect(16, 252, W - 32, 1.6, 0.8); x.fill();
      // 细窄玻璃沿高光
      x.strokeStyle = 'rgba(235,253,255,0.75)'; x.lineWidth = 1.2;
      x.beginPath(); x.roundRect(V.x - 1, V.y - 1, V.w + 2, V.h + 2, 4); x.stroke();
      // 角落反光
      x.save();
      holePath(); x.clip();
      x.fillStyle = lg(x, 0, 0, 36, 36, [[0, 'rgba(255,255,255,0.16)'], [1, 'rgba(255,255,255,0)']]);
      x.beginPath(); x.moveTo(V.x, V.y); x.lineTo(V.x + 46, V.y); x.lineTo(V.x, V.y + 60); x.closePath(); x.fill();
      x.restore();
      punch();
      x.save();
      holePath(); x.clip();
      const sh = x.createLinearGradient(0, V.y, 0, V.y + 16);
      sh.addColorStop(0, 'rgba(4,14,24,0.30)'); sh.addColorStop(1, 'rgba(4,14,24,0)');
      x.fillStyle = sh; x.fillRect(V.x, V.y, V.w, 16);
      x.restore();
    } else if (shape === 'modern') {
      // 现代缸：哑光石墨极简框 + 暖白 LED + 浅灰底柜
      x.save();
      x.shadowColor = 'rgba(4,10,18,0.55)'; x.shadowBlur = 10; x.shadowOffsetY = 4;
      x.fillStyle = '#262e37';
      x.beginPath(); x.roundRect(0, 2, W, H - 2, 10); x.fill();
      x.restore();
      // 石墨机身
      x.fillStyle = lg(x, 0, 0, 0, 250, [[0, '#4a5664'], [0.3, '#333d49'], [0.8, '#222a34'], [1, '#161c24']]);
      x.beginPath(); x.roundRect(0, 2, W, 248, 10); x.fill();
      // 顶部极简边框（宽平）
      x.fillStyle = lg(x, 0, 0, 0, 24, [[0, '#566270'], [0.5, '#3a4552'], [1, '#2a333d']]);
      x.beginPath(); x.roundRect(2, 1, W - 4, 25, 8); x.fill();
      x.fillStyle = 'rgba(255,255,255,0.28)';
      x.beginPath(); x.roundRect(14, 3.4, W - 28, 1.6, 0.8); x.fill();
      // LED 灯条（顶梁内侧暖白发光）
      x.save();
      x.shadowColor = 'rgba(255,226,150,0.9)'; x.shadowBlur = 12;
      x.fillStyle = '#fff6dc';
      x.beginPath(); x.roundRect(V.x + 6, V.y - 4.6, V.w - 12, 3.2, 1.6); x.fill();
      x.restore();
      x.fillStyle = 'rgba(255,238,190,0.55)';
      x.beginPath(); x.roundRect(V.x + 12, V.y + 1, V.w - 24, 1.6, 0.8); x.fill();
      // 左右细框
      x.fillStyle = lg(x, 0, 0, 10, 0, [[0, '#4b5764'], [0.6, '#2e3843'], [1, '#1d2530']]);
      x.beginPath(); x.roundRect(0, 20, 9, 230, 4); x.fill();
      x.fillStyle = lg(x, W, 0, W - 10, 0, [[0, '#1d2530'], [0.4, '#2e3843'], [1, '#4b5764']]);
      x.beginPath(); x.roundRect(W - 9, 20, 9, 230, 4); x.fill();
      // 浅灰底柜
      x.fillStyle = lg(x, 0, 248, 0, H, [[0, '#f0f2f4'], [0.35, '#d7dce1'], [1, '#a7b0ba']]);
      x.beginPath(); x.roundRect(4, 249, W - 8, 21, 7); x.fill();
      x.strokeStyle = 'rgba(70,82,94,0.42)'; x.lineWidth = 1; x.stroke();
      x.fillStyle = 'rgba(255,255,255,0.65)';
      x.beginPath(); x.roundRect(18, 251.4, W - 36, 1.6, 0.8); x.fill();
      // 推拉门缝
      x.strokeStyle = 'rgba(80,92,104,0.45)'; x.lineWidth = 1.2;
      x.beginPath(); x.moveTo(W * 0.36, 254); x.lineTo(W * 0.36, H - 3); x.moveTo(W * 0.64, 254); x.lineTo(W * 0.64, H - 3); x.stroke();
      // 小金色指示灯 / 旋钮
      x.fillStyle = '#ffd76a'; x.beginPath(); x.arc(W - 26, 260, 2.2, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(120,80,20,0.5)'; x.beginPath(); x.arc(W - 25.4, 260.5, 1.1, 0, Math.PI * 2); x.fill();
      punch();
      x.save();
      holePath(); x.clip();
      // LED 暖光柔和洒进水里
      const led = x.createLinearGradient(0, V.y, 0, V.y + 46);
      led.addColorStop(0, 'rgba(255,236,180,0.34)'); led.addColorStop(0.5, 'rgba(255,232,170,0.08)'); led.addColorStop(1, 'rgba(255,232,170,0)');
      x.fillStyle = led; x.fillRect(V.x, V.y, V.w, 46);
      const sl = x.createLinearGradient(V.x, 0, V.x + 10, 0);
      sl.addColorStop(0, 'rgba(4,10,18,0.34)'); sl.addColorStop(1, 'rgba(4,10,18,0)');
      x.fillStyle = sl; x.fillRect(V.x, V.y, 10, V.h);
      const sr = x.createLinearGradient(V.x + V.w, 0, V.x + V.w - 10, 0);
      sr.addColorStop(0, 'rgba(4,10,18,0.34)'); sr.addColorStop(1, 'rgba(4,10,18,0)');
      x.fillStyle = sr; x.fillRect(V.x + V.w - 10, V.y, 10, V.h);
      x.restore();
    } else {
      // 电子缸：曜石黑 + 冰蓝/品红霓虹
      x.save();
      x.shadowColor = 'rgba(2,6,14,0.65)'; x.shadowBlur = 12; x.shadowOffsetY = 4;
      x.fillStyle = '#0a1220';
      x.beginPath(); x.roundRect(0, 2, W, H - 2, 10); x.fill();
      x.restore();
      x.fillStyle = lg(x, 0, 0, W, H, [[0, '#1c2940'], [0.35, '#0e182a'], [0.75, '#080e1a'], [1, '#04080f']]);
      x.beginPath(); x.roundRect(0, 2, W, H - 2, 10); x.fill();
      // 顶梁斜切
      x.fillStyle = lg(x, 0, 0, 0, 26, [[0, '#2b3c58'], [0.5, '#141f34'], [1, '#0a1120']]);
      x.beginPath(); x.roundRect(2, 0, W - 4, 25, 8); x.fill();
      x.fillStyle = 'rgba(160,210,255,0.18)';
      x.beginPath(); x.roundRect(12, 2.8, W - 24, 1.6, 0.8); x.fill();
      // 霓虹灯带（顶部内侧）
      x.save();
      x.shadowColor = 'rgba(70,242,255,0.9)'; x.shadowBlur = 12;
      x.fillStyle = '#7df6ff';
      x.beginPath(); x.roundRect(V.x + 4, V.y - 4.4, V.w - 8, 2.4, 1.2); x.fill();
      x.restore();
      // 品红底光
      x.save();
      x.shadowColor = 'rgba(255,85,216,0.8)'; x.shadowBlur = 10;
      x.fillStyle = '#ff8ae6';
      x.beginPath(); x.roundRect(V.x + 20, 247.4, V.w - 40, 2, 1); x.fill();
      x.restore();
      // 侧框
      x.fillStyle = lg(x, 0, 0, 10, 0, [[0, '#26354e'], [0.6, '#111b2c'], [1, '#070c16']]);
      x.beginPath(); x.roundRect(0, 20, 9, 230, 4); x.fill();
      x.fillStyle = lg(x, W, 0, W - 10, 0, [[0, '#070c16'], [0.4, '#111b2c'], [1, '#26354e']]);
      x.beginPath(); x.roundRect(W - 9, 20, 9, 230, 4); x.fill();
      // 底柜
      x.fillStyle = lg(x, 0, 248, 0, H, [[0, '#1b2940'], [0.4, '#0d1524'], [1, '#05090f']]);
      x.beginPath(); x.roundRect(0, 249, W, 21, 7); x.fill();
      // 监测屏（底柜左侧）：青蓝波形
      x.fillStyle = '#05141e';
      x.beginPath(); x.roundRect(18, 253, 86, 13, 3); x.fill();
      x.strokeStyle = 'rgba(110,190,210,0.5)'; x.lineWidth = 0.8; x.stroke();
      x.save();
      x.beginPath(); x.roundRect(18, 253, 86, 13, 3); x.clip();
      x.strokeStyle = '#56f2ff'; x.lineWidth = 1.1; x.lineJoin = 'round';
      x.beginPath();
      for (let i = 0; i <= 22; i++) {
        const px = 22 + i * 3.7;
        const py = 259.5 + Math.sin(i * 0.9) * 3.2 * Math.sin(i * 0.35 + 1);
        if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
      }
      x.stroke();
      x.restore();
      // 右侧状态灯
      for (let i = 0; i < 3; i++) {
        x.save();
        x.shadowColor = i === 0 ? 'rgba(70,242,255,0.9)' : i === 1 ? 'rgba(255,214,90,0.9)' : 'rgba(255,85,216,0.9)';
        x.shadowBlur = 6;
        x.fillStyle = i === 0 ? '#7df6ff' : i === 1 ? '#ffd65a' : '#ff8ae6';
        x.beginPath(); x.arc(W - 24 - i * 10, 260, 1.9, 0, Math.PI * 2); x.fill();
        x.restore();
      }
      punch();
      x.save();
      holePath(); x.clip();
      const topGlow = x.createLinearGradient(0, V.y, 0, V.y + 30);
      topGlow.addColorStop(0, 'rgba(70,220,255,0.24)'); topGlow.addColorStop(1, 'rgba(70,220,255,0)');
      x.fillStyle = topGlow; x.fillRect(V.x, V.y, V.w, 30);
      const botGlow = x.createLinearGradient(0, V.y + V.h, 0, V.y + V.h - 24);
      botGlow.addColorStop(0, 'rgba(255,85,216,0.16)'); botGlow.addColorStop(1, 'rgba(255,85,216,0)');
      x.fillStyle = botGlow; x.fillRect(V.x, V.y + V.h - 24, V.w, 24);
      x.restore();
    }
    return c;
  }

  const tankLayers = new Map();
  function getTankLayer(style) {
    const key = (style && style.id) || 'classic';
    if (!tankLayers.has(key)) tankLayers.set(key, buildTankFrame(shapeOf(key)));
    return tankLayers.get(key);
  }
  function shapeOf(id) {
    if (id === 'glass' || id === 'modern' || id === 'electronic') return id;
    return 'wood';
  }

  function drawTank(ctx, t, light, style) {
    const id = (style && style.id) || 'classic';
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(getTankLayer(style || TANKS.classic), 0, 0, W, H);
    // 动态水面亮线（贴着玻璃口上沿）
    const V = TANK_VIEW;
    ctx.beginPath();
    ctx.rect(V.x, V.y, V.w, V.h);
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const xx = ((i * 97 + t * (8 + i * 2)) % (V.w + 60)) - 30;
      const len = 26 + (i % 3) * 14;
      const g = ctx.createLinearGradient(V.x + xx, 0, V.x + xx + len, 0);
      g.addColorStop(0, 'rgba(230,252,255,0)');
      g.addColorStop(0.5, `rgba(230,252,255,${0.34 + 0.16 * Math.sin(t * 1.6 + i)})`);
      g.addColorStop(1, 'rgba(230,252,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(V.x + xx, V.y + 0.4, len, 1.3);
    }
    if (light && light.night > 0.08) {
      const mg = ctx.createLinearGradient(V.x + V.w * 0.55, 0, V.x + V.w * 0.75, 0);
      mg.addColorStop(0, 'rgba(160,205,255,0)');
      mg.addColorStop(0.5, `rgba(170,215,255,${0.26 * light.night})`);
      mg.addColorStop(1, 'rgba(160,205,255,0)');
      ctx.fillStyle = mg;
      ctx.fillRect(V.x + V.w * 0.55, V.y + 1, V.w * 0.2, 2.2);
    }
    ctx.restore();
    if (id === 'electronic') {
      // 霓虹外溢光
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g1 = ctx.createLinearGradient(0, 0, 0, 40);
      g1.addColorStop(0, 'rgba(70,220,255,0.12)'); g1.addColorStop(1, 'rgba(70,220,255,0)');
      ctx.fillStyle = g1; ctx.fillRect(0, 0, W, 40);
      ctx.restore();
    }
  }

  window.AQWorldLowPoly = {
    lowpoly: true,
    W, H, BASE_Y,
    sandTop,
    lightingAt,
    TANK_VIEW,
    TANKS,
    tankLayer(style) { return getTankLayer(style || TANKS.classic); },
    drawTank,
    drawBackdrop,
    drawBackPlants,
    drawForeground,
    drawLighting,
    drawDuskTint,
    drawGlass,
    drawKelp,
    drawSeagrass,
    KELP_PALETTES,
  };
})();
