/*
 * 摸鱼小缸 · 低多边形美术（缸好有鱼风格）
 * ------------------------------------------------------------------
 * 与 sprites.js 像素美术并存：本文件只负责生成平滑的矢量低多边形精灵，
 * 不修改像素版的任何素材；通过 art_switch.js 在两种风格之间切换。
 *
 * 对外接口与像素版一致（window.AQSpritesLowPoly）：
 *   FISH / DECOR / ICONS / EXTRA（宝箱、喂食器、海草预览）
 * 鱼类帧画布按 3 倍分辨率渲染，游戏仍按逻辑尺寸 sp.w / sp.h 使用。
 */
(function () {
  'use strict';

  function newCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function hash2(x, y) {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  }

  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function hexToRgb(hex) {
    if (typeof hex !== 'string') return [255, 255, 255];
    let h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function rgba(hex, a) {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r},${g},${b},${a})`;
  }

  function mix(hexA, hexB, t) {
    const a = hexToRgb(hexA), b = hexToRgb(hexB);
    const r = Math.round(a[0] + (b[0] - a[0]) * t);
    const g = Math.round(a[1] + (b[1] - a[1]) * t);
    const bl = Math.round(a[2] + (b[2] - a[2]) * t);
    return `rgb(${r},${g},${bl})`;
  }

  function lighten(hex, t) { return mix(hex, '#ffffff', t); }
  function darken(hex, t) { return mix(hex, '#0a1220', t); }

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

  function path(ctx, pts, close) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (close !== false) ctx.closePath();
  }

  function poly(ctx, pts, fill, opt) {
    ctx.save();
    path(ctx, pts);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (opt && opt.stroke) {
      ctx.strokeStyle = opt.stroke;
      ctx.lineWidth = opt.lw || 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  function ellipse(ctx, cx, cy, rx, ry, fill, rot) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, rot || 0, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    ctx.restore();
  }

  function strokeLine(ctx, x0, y0, x1, y1, color, lw, cap) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw || 1;
    ctx.lineCap = cap || 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }

  function curve(ctx, fn, color, lw) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lw || 1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    fn(ctx);
    ctx.stroke();
    ctx.restore();
  }

  /** 在椭圆内叠加低多边形切面（半透明三角形，模拟平面着色的体积感） */
  function facets(ctx, cx, cy, rx, ry, seed, strength) {
    const r = rng(seed || 7);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a0 = r() * Math.PI * 2;
      const a1 = a0 + 0.8 + r() * 1.1;
      const rr = 0.55 + r() * 0.7;
      const x0 = cx + Math.cos(a0) * rx * rr;
      const y0 = cy + Math.sin(a0) * ry * rr;
      const x1 = cx + Math.cos(a1) * rx * (0.5 + r() * 0.6);
      const y1 = cy + Math.sin(a1) * ry * (0.5 + r() * 0.6);
      const x2 = cx + (r() - 0.5) * rx * 0.9;
      const y2 = cy + (r() - 0.5) * ry * 0.9;
      const light = r() > 0.48;
      ctx.fillStyle = light ? `rgba(255,255,255,${0.07 + 0.05 * r()})` : `rgba(6,20,40,${0.08 + 0.05 * r()})`;
      ctx.globalAlpha = strength == null ? 1 : strength;
      ctx.beginPath();
      ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** 卡通大眼：深色眼圈 + 渐变虹膜 + 两处高光 */
  function eye(ctx, x, y, r, opt) {
    opt = opt || {};
    ctx.save();
    // 稍深眼窝
    if (opt.sclera) {
      ellipse(ctx, x, y, r * 1.22, r * 1.22, opt.sclera || '#fffdf4');
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = rg(ctx, x, y, r * 0.1, r, [[0, '#0c121f'], [0.72, '#16233a'], [1, opt.ring || '#243b5c']]);
    ctx.fill();
    // 虹膜微光
    ctx.beginPath();
    ctx.arc(x + r * 0.08, y + r * 0.12, r * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = opt.iris || 'rgba(72,150,210,0.45)';
    ctx.fill();
    // 高光
    ctx.beginPath();
    ctx.arc(x - r * 0.32, y - r * 0.36, r * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + r * 0.34, y + r * 0.3, r * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    ctx.fill();
    ctx.restore();
  }

  function blush(ctx, x, y, r) {
    ctx.save();
    ctx.fillStyle = 'rgba(255,120,140,0.30)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  /** 摆动尾鳍：带弧度的分叉扇形 */
  function tailFin(ctx, x, y, len, halfH, bend, cTop, cMid, cBot) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x + 0.6, y);
    ctx.quadraticCurveTo(x - len * 0.45, y - halfH * 0.42, x - len, y - halfH + bend * 0.25);
    ctx.quadraticCurveTo(x - len * 0.64, y - halfH * 0.12, x - len * 0.55, y + bend * 0.18);
    ctx.quadraticCurveTo(x - len * 0.7, y + halfH * 0.1, x - len, y + halfH + bend * 0.25);
    ctx.quadraticCurveTo(x - len * 0.45, y + halfH * 0.42, x + 0.6, y);
    ctx.closePath();
    ctx.fillStyle = lg(ctx, x - len, y - halfH, x, y + halfH, [[0, cTop], [0.5, cMid || cTop], [1, cBot || cTop]]);
    ctx.fill();
    // 鳍条高光
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.lineWidth = Math.max(0.35, halfH * 0.075);
    ctx.beginPath();
    ctx.moveTo(x - len * 0.15, y);
    ctx.quadraticCurveTo(x - len * 0.55, y - halfH * 0.42, x - len * 0.9, y - halfH * 0.72 + bend * 0.2);
    ctx.moveTo(x - len * 0.15, y);
    ctx.quadraticCurveTo(x - len * 0.5, y + halfH * 0.38, x - len * 0.88, y + halfH * 0.68 + bend * 0.2);
    ctx.stroke();
    // 尾部暗缘
    ctx.strokeStyle = 'rgba(10,24,42,0.20)';
    ctx.lineWidth = Math.max(0.35, halfH * 0.06);
    ctx.beginPath();
    ctx.moveTo(x - len, y - halfH + bend * 0.25);
    ctx.quadraticCurveTo(x - len * 0.6, y, x - len, y + halfH + bend * 0.25);
    ctx.stroke();
    ctx.restore();
  }

  function fin(ctx, pts, c1, c2, opt) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].length === 4) ctx.quadraticCurveTo(pts[i][0], pts[i][1], pts[i][2], pts[i][3]);
      else ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.closePath();
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    ctx.fillStyle = lg(ctx, minX, minY, maxX, maxY, [[0, c1], [1, c2 || c1]]);
    ctx.fill();
    if (opt && opt.rays) {
      ctx.strokeStyle = opt.rayColor || 'rgba(255,255,255,0.25)';
      ctx.lineWidth = opt.rayWidth || 0.3;
      for (let i = 1; i <= opt.rays; i++) {
        const t = i / (opt.rays + 1);
        const bx = pts[0][0] + (pts[1][0] - pts[0][0]) * t;
        const by = pts[0][1] + (pts[1][1] - pts[0][1]) * t;
        const ex = maxX - (maxX - minX) * (0.2 + 0.5 * t);
        const ey = opt.rayDir === 'down' ? maxY : minY + (opt.rayDir === 'mid' ? (maxY - minY) * 0.5 : 0);
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke();
      }
    }
    if (opt && opt.stroke) {
      ctx.strokeStyle = opt.stroke;
      ctx.lineWidth = opt.lw || 0.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 通用鱼身：纵向渐变 + 低多边形切面 + 柔和轮廓 */
  function bodyBase(ctx, cx, cy, rx, ry, cTop, cMid, cBot, opt) {
    opt = opt || {};
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, opt.rot || 0, 0, Math.PI * 2);
    ctx.fillStyle = lg(ctx, cx, cy - ry, cx, cy + ry, [[0, cTop], [0.52, cMid], [1, cBot]]);
    ctx.fill();
    ctx.restore();
    if (opt.facets !== false) facets(ctx, cx, cy, rx, ry, opt.seed || 11, opt.facetStrength);
    if (opt.stroke !== false) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, opt.rot || 0, 0, Math.PI * 2);
      ctx.strokeStyle = opt.stroke || 'rgba(8,22,40,0.30)';
      ctx.lineWidth = opt.lw || 0.55;
      ctx.stroke();
      ctx.restore();
    }
  }

  /** 在椭圆内按回调绘制花纹（自动裁剪） */
  function clipEllipse(ctx, cx, cy, rx, ry, fn) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.clip();
    fn(ctx);
    ctx.restore();
  }

  // ==================================================================
  // 鱼类绘制（逻辑坐标 = 画布 w×h；朝向右侧）
  // ==================================================================
  function drawClown(ctx, f, W, H) {
    const bend = f === 1 ? 1 : f === 2 ? -1 : 0;
    tailFin(ctx, 9.0, 10.2, 6.2, 5.2, bend * 1.4, '#ffc05a', '#ff9a34', '#ee6f20');
    // 背鳍
    fin(ctx, [[11, 6.8], [13.2, 2.8, 16.8, 2.2], [20.6, 6.2], [16, 6.4]], '#ffcf6a', '#f68f2e', { rays: 3, rayDir: 'mid' });
    // 腹鳍
    fin(ctx, [[14.5, 14.2], [16.8, 18.6], [19.6, 17.4], [21, 13.8]], '#ffb24a', '#f07822');
    // 身体
    bodyBase(ctx, 17, 10.2, 8.6, 5.9, '#ffbb4f', '#ff8e2d', '#e8621b', { seed: 31 });
    // 三条白纹
    clipEllipse(ctx, 17, 10.2, 8.6, 5.9, () => {
      for (const bx of [10.4, 15.4, 20.0]) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(bx, 3);
        ctx.quadraticCurveTo(bx + 1.5, 10, bx, 17.5);
        ctx.lineTo(bx + 1.6, 17.5);
        ctx.quadraticCurveTo(bx + 3.1, 10, bx + 1.6, 3);
        ctx.closePath();
        ctx.fillStyle = lg(ctx, bx, 5, bx + 2, 16, [[0, '#fffaf0'], [0.6, '#ffe9c8'], [1, '#e8b77b']]);
        ctx.fill();
        ctx.strokeStyle = 'rgba(130,50,10,0.32)';
        ctx.lineWidth = 0.35;
        ctx.stroke();
        ctx.restore();
      }
      // 身体侧面的亮部
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath(); ctx.ellipse(19, 6.6, 6.4, 2.2, -0.15, 0, Math.PI * 2); ctx.fill();
    });
    // 胸鳍
    fin(ctx, [[15.6, 11.8], [18.8, 13.2, 17.0, 15.2], [13.8, 13.2]], 'rgba(255,190,110,0.85)', 'rgba(240,110,40,0.72)');
    // 眼睛与嘴
    eye(ctx, 22.9, 8.7, 1.85, { sclera: '#fff8ec' });
    blush(ctx, 23.4, 12.4, 1.4);
    curve(ctx, (c) => c.arc(24.2, 11.3, 1.5, 0.25, 1.25), 'rgba(100,34,12,0.75)', 0.55);
  }

  function drawBlue(ctx, f) {
    const bend = f === 1 ? 1 : f === 2 ? -1 : 0;
    // 黄色尾鳍
    tailFin(ctx, 8.8, 10.3, 6.2, 5.3, bend * 1.4, '#fff08a', '#ffd747', '#f2b21f');
    fin(ctx, [[11, 6.8], [13.4, 3.4, 17.6, 2.6], [21.8, 6.4], [16.6, 6.2]], '#2c58c8', '#14275e');
    fin(ctx, [[13.6, 13.8], [15.8, 17.8], [19.8, 17.2], [21.4, 13.6]], '#2c68dc', '#193a98');
    bodyBase(ctx, 16.6, 10.3, 8.5, 6.1, '#5aa4ff', '#2e70ea', '#1b49b4', { seed: 47 });
    clipEllipse(ctx, 16.6, 10.3, 8.5, 6.1, () => {
      // 黑色调色板状花纹
      ctx.fillStyle = '#122a5e';
      ctx.beginPath();
      ctx.moveTo(8.6, 9.4);
      ctx.quadraticCurveTo(14, 3.4, 22.2, 5.6);
      ctx.quadraticCurveTo(23.2, 8.6, 20.2, 8.0);
      ctx.quadraticCurveTo(14.4, 6.4, 10.8, 11.2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(8.8, 11.6);
      ctx.quadraticCurveTo(11, 15.6, 14.6, 15.8);
      ctx.quadraticCurveTo(11.6, 13.6, 10.8, 10.8);
      ctx.closePath();
      ctx.fill();
      // 背部高光
      ctx.fillStyle = 'rgba(190,225,255,0.28)';
      ctx.beginPath(); ctx.ellipse(15.6, 6.6, 6.4, 1.7, 0.08, 0, Math.PI * 2); ctx.fill();
      // 小黄点
      ctx.fillStyle = '#ffe36a';
      ctx.beginPath(); ctx.arc(20.6, 12.0, 1.0, 0, Math.PI * 2); ctx.fill();
    });
    fin(ctx, [[15, 11.6], [17.2, 13.4, 15.6, 14.6], [13.4, 12.8]], '#ffe36a', '#ffc935');
    eye(ctx, 22.8, 8.7, 1.8, { sclera: '#f6fbff' });
    blush(ctx, 23.0, 12.2, 1.2);
    curve(ctx, (c) => { c.moveTo(24.4, 11.8); c.quadraticCurveTo(25.4, 12.2, 25.6, 11.2); }, 'rgba(10,26,70,0.8)', 0.5);
  }

  function drawYellow(ctx, f) {
    const bend = f === 1 ? 1 : f === 2 ? -1 : 0;
    tailFin(ctx, 8.2, 11.2, 5.6, 5.6, bend * 1.3, '#fff5a6', '#ffe052', '#efb528');
    fin(ctx, [[7, 8], [10.4, 2.2, 15.2, 1.6], [20.6, 5.4], [22.0, 9.6], [14, 7.6]], '#fff3a0', '#ffd84c');
    fin(ctx, [[8.4, 14.2], [11, 19.8, 15, 21.0], [19.8, 19.2], [21.4, 13.8], [14, 15.0]], '#ffe879', '#f5b82e');
    bodyBase(ctx, 15.0, 11.2, 7.7, 7.8, '#fff28c', '#ffd440', '#e9a41e', { seed: 53 });
    clipEllipse(ctx, 15.0, 11.2, 7.7, 7.8, () => {
      // 细鳞纹（低多边形切面感）
      ctx.strokeStyle = 'rgba(190,130,20,0.22)';
      ctx.lineWidth = 0.35;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.arc(9 + i * 2.8, 11.2, 3.6, -0.9, 0.9);
        ctx.stroke();
      }
      // 顶部柔光
      ctx.fillStyle = 'rgba(255,255,235,0.28)';
      ctx.beginPath(); ctx.ellipse(14.4, 6.8, 5.2, 2.0, -0.2, 0, Math.PI * 2); ctx.fill();
      // 尾柄白棘（辨识特征）
      ctx.fillStyle = '#fffdf0';
      ctx.beginPath(); ctx.ellipse(8.4, 11.0, 1.3, 0.9, 0, 0, Math.PI * 2); ctx.fill();
    });
    // 尾柄白刺
    ellipse(ctx, 8.2, 11.2, 0.9, 0.7, '#fffdf2');
    fin(ctx, [[14.4, 12.8], [16.8, 14.8, 15.2, 15.8], [12.8, 13.9]], 'rgba(255,236,140,0.9)', 'rgba(255,200,70,0.8)');
    eye(ctx, 19.4, 9.4, 1.95, { sclera: '#fffdf2' });
    blush(ctx, 19.8, 13.2, 1.35);
    curve(ctx, (c) => c.arc(21.2, 12.7, 1.5, 0.2, 1.2), 'rgba(150,86,10,0.75)', 0.55);
  }

  function drawButterfly(ctx, f) {
    const bend = f === 1 ? 1 : f === 2 ? -1 : 0;
    tailFin(ctx, 6.9, 13, 4.6, 5.2, bend * 1.2, '#fff2a8', '#ffd251', '#eda92c');
    // 高背鳍
    fin(ctx, [[7.4, 11.5], [8.6, 5.6, 11.2, 2.0], [12.2, 1.8, 14.8, 2.0], [16.4, 5.2], [17.4, 9.2]], '#ffe484', '#f7a92c', { rays: 4, rayDir: 'mid' });
    // 长腹鳍
    fin(ctx, [[9.0, 16.0], [10.6, 20.6, 12.0, 23.4], [14.2, 24.4], [16.6, 21.2], [17.2, 16.2]], '#ffe072', '#ee9a28');
    bodyBase(ctx, 12.7, 13.0, 6.2, 7.4, '#fffaf0', '#fff0cf', '#e8cda0', { seed: 61 });
    clipEllipse(ctx, 12.7, 13.0, 6.2, 7.4, () => {
      // 后半身暖黄
      ctx.fillStyle = lg(ctx, 6, 0, 13, 0, [[0, '#ffdf6d'], [0.55, 'rgba(255,220,100,0.65)'], [1, 'rgba(255,220,100,0)']]);
      ctx.fillRect(5, 4, 9, 19);
      // 背部黑色鞍斑
      ctx.fillStyle = '#1c2b44';
      ctx.beginPath();
      ctx.moveTo(7.6, 8.4);
      ctx.quadraticCurveTo(10.4, 4.4, 13.6, 6.2);
      ctx.quadraticCurveTo(11.6, 9.6, 8.8, 11.2);
      ctx.closePath();
      ctx.fill();
      // 标志性眼带（竖穿眼睛）
      ctx.fillStyle = '#17243c';
      ctx.beginPath();
      ctx.moveTo(14.8, 5.4);
      ctx.quadraticCurveTo(17.0, 12.0, 15.6, 20.2);
      ctx.lineTo(18.4, 19.6);
      ctx.quadraticCurveTo(19.2, 12.0, 17.2, 5.2);
      ctx.closePath();
      ctx.fill();
      // 额头亮黄
      ctx.fillStyle = 'rgba(255,226,122,0.9)';
      ctx.beginPath(); ctx.ellipse(18.6, 14.8, 2.2, 3.4, 0.15, 0, Math.PI * 2); ctx.fill();
      // 高光
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.ellipse(11.2, 8.0, 4.2, 1.7, -0.35, 0, Math.PI * 2); ctx.fill();
    });
    // 眼睛（黑带中用白眼底）
    eye(ctx, 16.5, 11.6, 1.55, { sclera: '#fff9ec' });
    curve(ctx, (c) => { c.moveTo(19.8, 14.4); c.quadraticCurveTo(20.6, 15.2, 21.2, 14.4); }, 'rgba(150,100,40,0.8)', 0.5);
    // 背鳍飘丝
    curve(ctx, (c) => { c.moveTo(14.6, 2.2); c.quadraticCurveTo(18.2, 0.6, 20.4, 2.8 + bend * 0.2); }, 'rgba(255,248,220,0.9)', 0.5);
    curve(ctx, (c) => { c.moveTo(20.4, 2.8 + bend * 0.2); c.quadraticCurveTo(22.2, 4.4, 22.6, 6.6); }, 'rgba(255,248,220,0.85)', 0.45);
  }

  function drawAngel(ctx, f) {
    const bend = f === 1 ? 1 : f === 2 ? -1 : 0;
    tailFin(ctx, 7.6, 16.6, 4.8, 6.2, bend * 1.1, '#fff0a0', '#ffd348', '#eda92c');
    // 高耸背鳍
    fin(ctx, [[7.6, 11.2], [9.4, 6.0, 11.2, 2.4], [13.8, 1.1, 16.2, 1.4], [18.4, 6.8], [18.8, 12.4]], '#ffe788', '#f5b22e', { rays: 4, rayDir: 'mid' });
    // 长腹鳍
    fin(ctx, [[9.2, 21.0], [10.6, 26.0, 12.6, 29.0], [14.8, 29.2, 16.8, 28.4], [17.8, 23.6], [18.2, 20.6]], '#ffe37c', '#eda327', { rays: 3, rayDir: 'mid' });
    bodyBase(ctx, 13.5, 16.0, 6.6, 8.0, '#ffe98e', '#ffd248', '#e8a524', { seed: 73, stroke: 'rgba(70,80,30,0.28)' });
    clipEllipse(ctx, 13.5, 16.0, 6.6, 8.0, () => {
      // 蓝黄竖条
      for (let i = 0; i < 4; i++) {
        const bx = 7.0 + i * 3.3 + (i % 2 ? 0.4 : 0);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(44,124,244,0.92)' : 'rgba(255,224,96,0.0)';
        if (i % 2 === 0) {
          ctx.beginPath();
          ctx.moveTo(bx, 5);
          ctx.quadraticCurveTo(bx + 1.3, 16, bx, 27);
          ctx.lineTo(bx + 2.4, 27);
          ctx.quadraticCurveTo(bx + 3.5, 16, bx + 2.3, 5);
          ctx.closePath();
          ctx.fill();
        }
      }
      // 顶部亮光
      ctx.fillStyle = 'rgba(255,255,235,0.26)';
      ctx.beginPath(); ctx.ellipse(13.2, 9.6, 4.6, 2.0, -0.15, 0, Math.PI * 2); ctx.fill();
      // 眼部黑面罩
      ctx.fillStyle = '#10224a';
      ctx.beginPath(); ctx.ellipse(17.8, 12.8, 3.6, 3.2, 0.1, 0, Math.PI * 2); ctx.fill();
    });
    eye(ctx, 17.9, 12.8, 1.65, { sclera: '#fff9e6', iris: 'rgba(255,214,90,0.55)' });
    curve(ctx, (c) => { c.moveTo(19.8, 17.0); c.quadraticCurveTo(20.5, 17.8, 21.0, 16.9); }, 'rgba(130,80,20,0.75)', 0.5);
    // 鳍条蓝纹
    ctx.save();
    ctx.globalAlpha = 0.55;
    strokeLine(ctx, 11.6, 15.2, 12.2, 4.0, '#2a74ea', 0.45);
    strokeLine(ctx, 12.8, 22.6, 13.6, 28.2, '#2a74ea', 0.45);
    ctx.restore();
  }

  function drawPuffer(ctx, f, W, H, puff) {
    const bend = f === 1 ? 1 : f === 2 ? -1 : 0;
    const cx = W / 2, cy = H / 2 + (puff ? 0.4 : 0.2);
    const rx = puff ? W / 2 - 3.4 : W / 2 - 4.8;
    const ry = puff ? H / 2 - 3.6 : H / 2 - 4.0;
    // 尾鳍
    tailFin(ctx, cx - rx + 1.4, cy, puff ? 4.6 : 4.4, puff ? 4.6 : 4.2, bend * 1.2, '#ffe49a', '#f7b84e', '#e39332');
    // 背鳍 / 臀鳍
    fin(ctx, [[cx - 1, cy - ry + 1.0], [cx + 2.4, cy - ry - 1.4, cx + 5.4, cy - ry + 0.4], [cx + 3.6, cy - ry + 2.6]], '#ffd476', '#ee9c3a');
    fin(ctx, [[cx - 0.6, cy + ry - 1.4], [cx + 2.8, cy + ry + 1.2, cx + 5.4, cy + ry - 0.4], [cx + 3.6, cy + ry - 2.6]], '#ffd476', '#ee9c3a');
    // 小刺（周围一圈小三角）
    const spikes = puff ? 16 : 9;
    ctx.save();
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * Math.PI * 2 + 0.2;
      const r0 = 1.0;
      const len = puff ? 2.2 : 1.05;
      const sx = cx + Math.cos(a) * (rx - 0.6), sy = cy + Math.sin(a) * (ry - 0.6);
      const tx = cx + Math.cos(a) * (rx + len), ty = cy + Math.sin(a) * (ry + len);
      const pa = a + 0.12, pb = a - 0.12;
      poly(ctx, [[cx + Math.cos(pa) * (rx - 0.6), cy + Math.sin(pa) * (ry - 0.6)], [tx, ty], [cx + Math.cos(pb) * (rx - 0.6), cy + Math.sin(pb) * (ry - 0.6)]], i % 2 ? '#e9b45e' : '#f6cd7e');
    }
    ctx.restore();
    // 身体
    bodyBase(ctx, cx, cy, rx, ry, puff ? '#ffe7a4' : '#ffe49b', puff ? '#f8cb6c' : '#f4c565', '#f1e6c6', { seed: 81, stroke: 'rgba(110,64,20,0.32)' });
    clipEllipse(ctx, cx, cy, rx, ry, () => {
      // 奶油色肚皮
      ctx.fillStyle = 'rgba(255,250,236,0.92)';
      ctx.beginPath();
      ctx.ellipse(cx + rx * 0.06, cy + ry * 0.55, rx * 0.8, ry * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      // 背部斑点
      ctx.fillStyle = 'rgba(164,104,34,0.42)';
      const spots = [[-0.3, -0.5, 0.06], [0.05, -0.62, 0.05], [-0.5, -0.2, 0.05], [0.36, -0.4, 0.045], [-0.12, -0.28, 0.04]];
      for (const [sx, sy, sr] of spots) {
        ctx.beginPath(); ctx.arc(cx + sx * rx, cy + sy * ry, rx * sr * 2.2, 0, Math.PI * 2); ctx.fill();
      }
      // 高光
      ctx.fillStyle = 'rgba(255,255,240,0.30)';
      ctx.beginPath(); ctx.ellipse(cx + rx * 0.05, cy - ry * 0.55, rx * 0.55, ry * 0.22, 0.05, 0, Math.PI * 2); ctx.fill();
    });
    // 胸鳍
    fin(ctx, [[cx - 0.8, cy + 1.4], [cx + 2.2, cy + 3.6, cx + 1.4, cy + 6.2], [cx - 1.8, cy + 4.0]], 'rgba(255,214,130,0.85)', 'rgba(232,150,64,0.75)');
    // 眼睛与嘴
    const ex = cx + rx * 0.42, ey = cy - ry * 0.22;
    eye(ctx, ex, ey, puff ? 2.1 : 1.85, { sclera: '#fffdf2' });
    blush(ctx, ex + 0.4, ey + 3.1, 1.3);
    // 小嘟嘴
    ellipse(ctx, cx + rx * 0.88, cy + 0.7, 1.15, 0.85, '#d9873e');
    ellipse(ctx, cx + rx * 0.90, cy + 0.5, 0.65, 0.42, 'rgba(110,50,20,0.6)');
  }

  function drawSeahorse(ctx, f) {
    const sway = f === 1 ? 0.7 : f === 2 ? -0.7 : 0;
    // 尾部卷曲（粗描边弯成螺旋）
    const bodyGrad = lg(ctx, 6, 3, 14, 25, [[0, '#f2c679'], [0.45, '#e0a04e'], [1, '#c07630']]);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // 身体主线
    ctx.strokeStyle = bodyGrad;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(11.4, 8.6);
    ctx.bezierCurveTo(7.0 + sway * 0.2, 12.6, 11.8, 16.6, 9.4, 20.0);
    ctx.bezierCurveTo(8.0, 21.9, 10.6, 24.2, 12.6, 22.8);
    ctx.bezierCurveTo(13.8, 21.8, 12.8, 20.4, 11.6, 20.8);
    ctx.stroke();
    // 受光高光
    ctx.strokeStyle = 'rgba(255,236,190,0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(10.4, 10.4);
    ctx.bezierCurveTo(8.6, 12.6, 10.4, 15.4, 9.4, 17.8);
    ctx.stroke();
    // 肚皮浅色
    ctx.strokeStyle = 'rgba(255,244,210,0.55)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(12.8, 12.6);
    ctx.bezierCurveTo(12.4, 15.6, 12.4, 17.6, 11.2, 19.6);
    ctx.stroke();
    // 腹环
    ctx.strokeStyle = 'rgba(150,88,34,0.42)';
    ctx.lineWidth = 0.5;
    for (let i = 0; i < 5; i++) {
      const yy = 13.2 + i * 1.45;
      const xx = 9.8 + Math.sin(i * 0.9) * 1.0;
      ctx.beginPath(); ctx.moveTo(xx - 1.3, yy); ctx.lineTo(xx + 1.6, yy + 0.3); ctx.stroke();
    }
    ctx.restore();
    // 背鳍（透明小扇）
    fin(ctx, [[9.0, 11.8], [5.6, 11.4, 4.8, 14.2], [6.4, 16.2], [9.4, 15.6]], 'rgba(255,226,150,0.75)', 'rgba(240,160,80,0.55)');
    // 头顶冠
    poly(ctx, [[10.4, 4.8], [11.2, 2.4], [12.0, 4.5], [13.0, 2.8], [13.6, 5.4]], '#e2a24e');
    // 头
    ellipse(ctx, 12.0, 6.6, 3.5, 3.1, lg(ctx, 9, 4, 15, 9, [[0, '#f6cf86'], [0.6, '#e2a24e'], [1, '#c47a30']]));
    // 管状嘴
    ctx.save();
    ctx.fillStyle = lg(ctx, 14, 6.4, 19, 8.2, [[0, '#edb866'], [1, '#d28e3e']]);
    ctx.beginPath();
    ctx.moveTo(14.2, 6.2);
    ctx.quadraticCurveTo(17.6, 6.6, 18.8, 7.6);
    ctx.quadraticCurveTo(18.9, 8.6, 17.8, 8.6);
    ctx.quadraticCurveTo(16.4, 8.0, 14.2, 8.4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ellipse(ctx, 18.6, 8.0, 0.75, 0.45, 'rgba(120,60,24,0.55)');
    // 眼睛
    eye(ctx, 13.0, 6.4, 1.45, { sclera: '#fffaf0' });
    blush(ctx, 13.4, 8.2, 0.9);
  }

  function drawJelly(ctx, f) {
    const ph = f === 1 ? 0.7 : f === 2 ? -0.7 : 0.15;
    // 触手
    const cols = ['rgba(255,176,226,0.75)', 'rgba(214,170,255,0.70)', 'rgba(160,210,255,0.62)'];
    for (let i = 0; i < 5; i++) {
      const bx = 5.2 + i * 2.4;
      const len = 10.5 + (i % 2) * 3.2;
      ctx.save();
      ctx.strokeStyle = cols[i % 3];
      ctx.lineWidth = 1.15 - (i % 2) * 0.25;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, 14.0);
      ctx.bezierCurveTo(bx - 1.6 + ph, 17.2, bx + 1.8 - ph, 20.4, bx - 0.8 + ph * 0.8, 14.0 + len);
      ctx.stroke();
      ctx.restore();
    }
    // 两条飘带
    ctx.save();
    ctx.strokeStyle = 'rgba(255,214,244,0.46)';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(6.6, 13.4);
    ctx.bezierCurveTo(4.2 + ph, 17.4, 8.4 - ph, 20.2, 5.8 + ph, 23.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(13.4, 13.4);
    ctx.bezierCurveTo(15.8 + ph, 17.8, 11.6 - ph, 20.8, 14.2 + ph, 24.2);
    ctx.stroke();
    ctx.restore();
    // 伞盖
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(2.7, 11.0);
    ctx.bezierCurveTo(2.4, 3.4, 7.0, 2.2, 10, 2.2);
    ctx.bezierCurveTo(13.0, 2.2, 17.6, 3.4, 17.3, 11.0);
    ctx.quadraticCurveTo(15.6, 13.3, 13.8, 11.8);
    ctx.quadraticCurveTo(12.2, 13.8, 10, 12.4);
    ctx.quadraticCurveTo(7.8, 13.8, 6.2, 11.8);
    ctx.quadraticCurveTo(4.4, 13.3, 2.7, 11.0);
    ctx.closePath();
    ctx.fillStyle = lg(ctx, 4, 2, 15, 14, [[0, 'rgba(255,206,240,0.94)'], [0.5, 'rgba(224,168,255,0.88)'], [1, 'rgba(158,178,255,0.78)']]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,244,255,0.6)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    // 内部光晕
    ctx.beginPath();
    ctx.ellipse(10, 7.2, 4.4, 3.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = rg(ctx, 10, 7.0, 0.4, 4.8, [[0, 'rgba(255,255,255,0.60)'], [0.6, 'rgba(255,214,246,0.22)'], [1, 'rgba(255,214,246,0)']]);
    ctx.fill();
    // 伞盖高光
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(7.4, 5.2, 2.4, 1.15, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // 小眼睛
    eye(ctx, 8.2, 9.0, 0.95);
    eye(ctx, 11.8, 9.0, 0.95);
    curve(ctx, (c) => c.arc(10, 9.6, 1.0, 0.3, 1.2), 'rgba(110,60,140,0.65)', 0.45);
    blush(ctx, 6.8, 10.2, 0.8);
    blush(ctx, 13.2, 10.2, 0.8);
  }

  function drawMandarin(ctx, f) {
    const bend = f === 1 ? 1 : f === 2 ? -1 : 0;
    // 大扇形尾
    tailFin(ctx, 8.4, 10.3, 5.6, 5.8, bend * 1.2, '#63e3ea', '#3aa6e8', '#a066e8');
    // 背鳍
    fin(ctx, [[10.6, 7.0], [13.4, 2.8, 17.0, 2.2], [21.2, 6.4]], '#ffb44e', '#f0742e', { rays: 3, rayDir: 'mid' });
    fin(ctx, [[13.2, 14.0], [15.8, 18.2], [19.6, 17.4], [21.4, 13.8]], '#ffb44e', '#e86c3a');
    bodyBase(ctx, 15.4, 10.3, 7.7, 5.8, '#3b8cf0', '#2068d8', '#1748ae', { seed: 97 });
    clipEllipse(ctx, 15.4, 10.3, 7.7, 5.8, () => {
      // 迷幻撞色波纹
      ctx.lineCap = 'round';
      const ribbons = [
        ['#ff9e3e', 4.6, 'M9 6.2 C12 8.6, 16 5.6, 21.6 8.4'],
        ['#63e690', 2.0, 'M8.6 12.4 C12 14.8, 16 11.6, 22 14.0'],
        ['#5fe6f2', 1.5, 'M10 15.4 C13 12.4, 18 15.2, 21.4 11.6'],
        ['#ffd24e', 1.2, 'M11 4.8 C13.4 6.2, 16.6 4.6, 19.4 5.6'],
      ];
      for (const [col, lw, d] of ribbons) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw * 0.72;
        ctx.beginPath();
        ctx.moveTo(8, 7); ctx.bezierCurveTo(12, 8.6, 16, 5.6, 22, 8.6);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(8.6, 13.0); ctx.bezierCurveTo(12, 15.4, 16, 12.0, 22, 14.2);
        ctx.stroke();
      }
      // 深色眼斑
      ctx.fillStyle = '#10245c';
      ctx.beginPath(); ctx.ellipse(18.8, 8.0, 2.0, 1.4, 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath(); ctx.ellipse(14.6, 7.0, 4.8, 1.8, -0.1, 0, Math.PI * 2); ctx.fill();
    });
    fin(ctx, [[15.0, 12.2], [17.2, 13.8, 15.6, 15.2], [13.2, 13.4]], '#ffd86a', '#ff9a3a');
    eye(ctx, 22.2, 8.7, 1.75, { sclera: '#fff8e8' });
    blush(ctx, 22.4, 12.0, 1.1);
    curve(ctx, (c) => { c.moveTo(23.8, 11.6); c.quadraticCurveTo(24.8, 12.0, 25.0, 11.0); }, 'rgba(10,30,80,0.8)', 0.45);
  }

  function drawParrot(ctx, f) {
    const bend = f === 1 ? 1 : f === 2 ? -1 : 0;
    tailFin(ctx, 8.8, 12.2, 6.2, 6.2, bend * 1.3, '#7ff0d0', '#2dbfb2', '#c56bff');
    // 背鳍（粉橙）
    fin(ctx, [[12.2, 6.8], [15.0, 2.4, 19.8, 2.2], [24.6, 6.0], [18.6, 6.6]], '#ffb09a', '#ff7a8e', { rays: 3, rayDir: 'mid' });
    // 臀鳍
    fin(ctx, [[15.0, 17.2], [18.2, 21.0], [22.4, 19.6], [24.6, 16.4]], '#ffb09a', '#ff7a8e');
    bodyBase(ctx, 17.0, 12.0, 9.0, 7.0, '#7ee8cd', '#2fbca4', '#1a8a8c', { seed: 103, stroke: 'rgba(6,50,52,0.32)' });
    clipEllipse(ctx, 17.0, 12.0, 9.0, 7.0, () => {
      // 鳞片（菱形亮片）
      ctx.strokeStyle = 'rgba(220,255,240,0.28)';
      ctx.lineWidth = 0.4;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 7; c++) {
          const x = 10 + c * 2.6 + (r % 2) * 1.3;
          const y = 7.2 + r * 2.4;
          ctx.beginPath();
          ctx.arc(x, y, 1.8, 0.15, Math.PI - 0.15);
          ctx.stroke();
        }
      }
      // 背部亮粉鳞光
      ctx.fillStyle = 'rgba(255,180,200,0.20)';
      ctx.beginPath(); ctx.ellipse(18.4, 8.2, 6.4, 2.4, -0.12, 0, Math.PI * 2); ctx.fill();
      // 腮红区
      ctx.fillStyle = 'rgba(255,150,120,0.35)';
      ctx.beginPath(); ctx.ellipse(23.0, 13.8, 2.2, 1.6, 0, 0, Math.PI * 2); ctx.fill();
    });
    // 鹦鹉喙
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(24.6, 10.2);
    ctx.quadraticCurveTo(28.6, 10.4, 29.4, 12.6);
    ctx.quadraticCurveTo(28.4, 15.4, 25.0, 15.6);
    ctx.quadraticCurveTo(26.2, 13.0, 24.6, 10.2);
    ctx.closePath();
    ctx.fillStyle = lg(ctx, 24.6, 10, 29.4, 15.6, [[0, '#ffe0a0'], [0.5, '#ffad7a'], [1, '#ee7a66']]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,50,30,0.45)'; ctx.lineWidth = 0.5; ctx.stroke();
    // 喙缝
    curve(ctx, (c) => { c.moveTo(25.2, 13.0); c.quadraticCurveTo(27.4, 13.2, 28.6, 12.6); }, 'rgba(130,54,30,0.55)', 0.45);
    ctx.restore();
    fin(ctx, [[16.2, 12.6], [19.6, 14.4, 17.6, 16.6], [14.4, 14.4]], 'rgba(255,190,150,0.85)', 'rgba(255,120,130,0.75)');
    eye(ctx, 23.2, 9.2, 1.85, { sclera: '#fffdf4' });
    blush(ctx, 23.2, 12.4, 1.4);
  }

  function drawLantern(ctx, f) {
    const bend = f === 1 ? 1 : f === 2 ? -1 : 0;
    tailFin(ctx, 9.4, 14.2, 5.2, 5.0, bend * 1.2, '#3a4f8a', '#26386c', '#182750');
    // 背鳍 / 臀鳍
    fin(ctx, [[12.6, 8.8], [15.2, 5.2, 18.8, 4.6], [22.0, 8.2]], '#2c3e74', '#18264e');
    fin(ctx, [[14.0, 19.0], [16.8, 21.8], [20.0, 20.8], [21.8, 18.4]], '#2c3e74', '#18264e');
    bodyBase(ctx, 17.0, 14.0, 8.3, 6.3, '#3e579c', '#223468', '#121c40', { seed: 109, stroke: 'rgba(4,10,28,0.5)' });
    clipEllipse(ctx, 17.0, 14.0, 8.3, 6.3, () => {
      ctx.fillStyle = 'rgba(110,170,230,0.22)';
      ctx.beginPath(); ctx.ellipse(17.4, 9.8, 6.4, 2.0, -0.1, 0, Math.PI * 2); ctx.fill();
      // 侧线发光点
      ctx.fillStyle = 'rgba(130,230,255,0.72)';
      for (let i = 0; i < 5; i++) {
        ctx.beginPath(); ctx.arc(11.4 + i * 2.6, 16.8 - Math.sin(i * 0.6) * 1.2, 0.55, 0, Math.PI * 2); ctx.fill();
      }
      // 腹部淡色
      ctx.fillStyle = 'rgba(160,190,230,0.20)';
      ctx.beginPath(); ctx.ellipse(17.6, 18.6, 6.0, 2.4, 0, 0, Math.PI * 2); ctx.fill();
      // 大嘴
      ctx.fillStyle = 'rgba(8,12,30,0.75)';
      ctx.beginPath(); ctx.ellipse(24.4, 15.6, 2.0, 1.15, 0.2, 0, Math.PI * 2); ctx.fill();
    });
    // 小尖牙
    poly(ctx, [[23.2, 14.8], [23.8, 15.9], [24.4, 14.8]], '#eaf6ff');
    poly(ctx, [[24.8, 15.0], [25.4, 16.0], [26.0, 14.9]], '#eaf6ff');
    // 灯笼柄与发光诱饵
    curve(ctx, (c) => { c.moveTo(20.2, 9.0); c.quadraticCurveTo(22.6, 4.2, 23.4, 4.0); }, '#4a62a8', 0.9);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rg(ctx, 23.4, 4.4, 0.2, 8.2, [[0, 'rgba(140,245,255,0.75)'], [0.35, 'rgba(80,200,255,0.30)'], [1, 'rgba(40,120,255,0)']]);
    ctx.beginPath(); ctx.arc(23.4, 4.4, 8.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ellipse(ctx, 23.4, 4.4, 2.05, 2.05, rg(ctx, 22.8, 3.8, 0.2, 2.2, [[0, '#ffffff'], [0.5, '#b6fbff'], [1, '#3ec8ee']]));
    ellipse(ctx, 22.8, 3.8, 0.65, 0.55, 'rgba(255,255,255,0.85)');
    fin(ctx, [[15.8, 14.8], [18.2, 16.4, 16.4, 18.0], [14.2, 16.2]], 'rgba(70,100,170,0.8)', 'rgba(30,50,100,0.7)');
    eye(ctx, 22.0, 12.0, 2.05, { sclera: '#eaf8ff', iris: 'rgba(255,220,110,0.75)', ring: '#c99a3a' });
    blush(ctx, 22.2, 15.0, 1.0);
  }

  function drawRay(ctx, f) {
    const ph = f === 0 ? -1 : f === 1 ? 0 : 1;
    const tip = [1.6 + ph * 0.9, 20.4 - ph * 0.9];
    const tip2 = [1.6 - ph * 0.9, 20.4 + ph * 0.9];
    const cx = 19.5, cy = 11;
    // 长尾（先画）
    ctx.save();
    ctx.strokeStyle = '#3f7396';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(11.2, 11);
    ctx.quadraticCurveTo(6.2, 11 + ph * 1.2, 2.2, 9.6 + ph * 0.8);
    ctx.stroke();
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = '#5b93b5';
    ctx.beginPath(); ctx.moveTo(5.4, 10.4 + ph * 0.6); ctx.lineTo(2.0, 9.4 + ph * 0.8); ctx.stroke();
    ctx.restore();
    // 翼身一体菱形（圆润边缘）
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(31.4, 11.0);
    ctx.quadraticCurveTo(26.0, 8.2, 19.4, 2.4 + ph * 0.9);
    ctx.quadraticCurveTo(13.6, 5.6, 11.2, 11.0);
    ctx.quadraticCurveTo(13.6, 16.4, 19.4, 19.6 + ph * 0.9);
    ctx.quadraticCurveTo(26.0, 13.8, 31.4, 11.0);
    ctx.closePath();
    ctx.fillStyle = lg(ctx, 16, 2, 22, 21, [[0, '#a8dcee'], [0.45, '#5fa3c6'], [1, '#356f96']]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(12,44,68,0.35)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    // 剪裁画斑点与切面
    ctx.clip();
    const r = rng(131);
    for (let i = 0; i < 8; i++) {
      const x = 14 + r() * 14;
      const y = 4.6 + r() * 13;
      ctx.fillStyle = 'rgba(232,246,250,0.62)';
      ctx.beginPath(); ctx.ellipse(x, y, 0.9 + r() * 0.7, 0.55 + r() * 0.4, r() * 2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.moveTo(31.2, 11); ctx.lineTo(18.4, 3.2); ctx.lineTo(15.2, 11); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(31.2, 11); ctx.lineTo(18.6, 19.2); ctx.lineTo(15.2, 11); ctx.closePath(); ctx.fill();
    ctx.restore();
    // 眼睛（头侧上方）
    eye(ctx, 25.6, 9.3, 1.35, { sclera: '#f2fbff' });
    eye(ctx, 25.6, 12.7, 1.35, { sclera: '#f2fbff' });
    curve(ctx, (c) => c.arc(29.6, 11.0, 1.5, 0.3, 1.2), 'rgba(14,50,76,0.75)', 0.5);
  }

  function drawTurtle(ctx, f) {
    const flap = f === 0 ? -1 : f === 1 ? 0 : 1;
    // 后鳍
    ctx.save();
    ctx.translate(11.2, 18.2);
    ctx.rotate(-0.25 + flap * 0.22);
    ellipse(ctx, 0, 0, 4.4, 2.2, lg(ctx, -4, 0, 4, 0, [[0, '#5fb86a'], [1, '#87d488']]));
    ctx.restore();
    // 前鳍
    ctx.save();
    ctx.translate(27.4, 18.0);
    ctx.rotate(0.35 - flap * 0.38);
    ellipse(ctx, 0, 0, 5.4, 2.6, lg(ctx, -5, 0, 5, 0, [[0, '#6cc274'], [1, '#95df8f']]));
    ctx.restore();
    // 尾巴
    poly(ctx, [[7.6, 13.6], [4.8, 12.2], [7.8, 11.2]], '#5cb066');
    // 头颈
    ellipse(ctx, 30.0, 12.3, 4.6, 3.8, lg(ctx, 26, 8, 34, 16, [[0, '#a8e58e'], [0.6, '#6fc476'], [1, '#4e9d5c']]));
    ellipse(ctx, 27.4, 12.7, 3.4, 3.1, '#78cb7c');
    // 龟壳
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(18.4, 13.0, 10.8, 8.2, 0, Math.PI, Math.PI * 2);
    ctx.quadraticCurveTo(28.6, 18.8, 18.4, 20.8);
    ctx.quadraticCurveTo(8.2, 18.8, 7.6, 13.0);
    ctx.closePath();
    ctx.fillStyle = lg(ctx, 8, 4, 18, 21, [[0, '#9fe38a'], [0.45, '#58b76a'], [1, '#2d7c4e']]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(12,60,40,0.45)';
    ctx.lineWidth = 0.55;
    ctx.stroke();
    // 壳面六边形切面
    ctx.clip();
    ctx.strokeStyle = 'rgba(230,255,200,0.38)';
    ctx.lineWidth = 0.55;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) {
        const hx = 12.6 + i * 4.6 + (j ? 2.2 : 0);
        const hy = 11.4 + j * 4.2;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = Math.PI / 6 + k * Math.PI / 3;
          const px = hx + Math.cos(a) * 2.35, py = hy + Math.sin(a) * 1.75;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(255,255,220,0.22)';
    ctx.beginPath(); ctx.ellipse(15.6, 8.0, 6.4, 2.2, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // 壳缘
    curve(ctx, (c) => { c.moveTo(7.8, 14.4); c.quadraticCurveTo(18.4, 22.2, 29.0, 14.4); }, '#e7d68a', 1.25);
    curve(ctx, (c) => { c.moveTo(8.2, 14.0); c.quadraticCurveTo(18.4, 21.4, 28.6, 14.0); }, 'rgba(255,246,196,0.5)', 0.45);
    // 眼睛 + 嘴
    eye(ctx, 32.2, 11.6, 1.32, { sclera: '#fbfff2' });
    blush(ctx, 31.2, 14.0, 1.1);
    curve(ctx, (c) => c.arc(33.2, 13.2, 1.1, 0.25, 1.25), 'rgba(30,80,40,0.65)', 0.45);
  }

  function drawEel(ctx, f) {
    const ph = (f === 1 ? 1 : f === 2 ? -1 : 0) * 1.5;
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const x = 39.5 - t * 35.0;
      const y = 9.0 + Math.sin(t * 5.6 + ph * 0.45) * (1.6 + t * 1.4);
      pts.push([x, y]);
    }
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const drawPath = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    };
    // 外轮廓深青
    drawPath();
    ctx.strokeStyle = '#163f52';
    ctx.lineWidth = 5.6;
    ctx.stroke();
    // 主体
    drawPath();
    ctx.strokeStyle = lg(ctx, 4, 6, 40, 13, [[0, '#2a7b92'], [0.5, '#3e9cae'], [1, '#57bcc4']]);
    ctx.lineWidth = 4.4;
    ctx.stroke();
    // 腹部浅亮
    drawPath();
    ctx.strokeStyle = 'rgba(196,240,240,0.40)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // 黄色电纹（沿背部小段）
    for (let i = 1; i < pts.length - 1; i++) {
      if (i % 2 === 0) {
        const [px, py] = pts[i];
        ctx.fillStyle = '#ffe36a';
        ctx.beginPath(); ctx.ellipse(px, py - 1.3, 0.95, 0.75, 0.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
    // 头部（在右端）
    const hx = pts[0][0], hy = pts[0][1];
    ellipse(ctx, hx - 1.0, hy, 4.6, 3.5, lg(ctx, hx - 5, hy - 3, hx + 3, hy + 3, [[0, '#66c6cc'], [0.6, '#3a96a8'], [1, '#226a80']]));
    // 头侧电纹
    ellipse(ctx, hx - 0.6, hy - 2.2, 1.9, 0.55, 'rgba(255,227,106,0.8)');
    // 背鳍小扇
    fin(ctx, [[hx - 6, hy - 3.0], [hx - 9.2, hy - 5.2], [hx - 11.4, hy - 2.4], [hx - 7.6, hy - 1.8]], 'rgba(110,210,210,0.7)', 'rgba(50,140,160,0.6)');
    // 眼睛与嘴
    eye(ctx, hx + 0.6, hy - 0.8, 1.5, { sclera: '#f0fffa', iris: 'rgba(255,226,100,0.6)' });
    curve(ctx, (c) => { c.moveTo(hx + 2.8, hy + 1.2); c.quadraticCurveTo(hx + 1.6, hy + 1.9, hx + 0.6, hy + 1.5); }, 'rgba(8,40,56,0.8)', 0.5);
    // 电火花
    ctx.save();
    ctx.strokeStyle = 'rgba(255,236,120,0.85)';
    ctx.lineWidth = 0.55;
    ctx.lineCap = 'round';
    const sparks = f === 1 ? [[hx - 15, hy - 4.6], [hx - 22, hy + 4.2]] : f === 2 ? [[hx - 19, hy - 4.0], [hx - 27, hy + 3.6]] : [[hx - 13, hy + 4.0], [hx - 24, hy - 3.6]];
    for (const [sx, sy] of sparks) {
      ctx.beginPath();
      ctx.moveTo(sx, sy); ctx.lineTo(sx - 1.3, sy + 1.3); ctx.lineTo(sx - 0.2, sy + 1.6); ctx.lineTo(sx - 1.5, sy + 3.0);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSunfish(ctx, f) {
    const bend = f === 1 ? 1 : f === 2 ? -1 : 0;
    // 小尾鳍
    tailFin(ctx, 11.4, 18.2, 5.4, 5.6, bend * 0.8, '#9ec6d8', '#6d9ab0', '#4b7b94');
    // 高背鳍与长臀鳍
    fin(ctx, [[16.4, 8.4], [18.6, 3.6, 23.6, 1.4], [27.6, 5.6], [28.6, 12.2]], '#a9cfdf', '#5d8ca6', { rays: 4, rayDir: 'mid' });
    fin(ctx, [[16.0, 26.0], [18.4, 31.6, 23.0, 35.0], [27.2, 31.0], [28.6, 24.0]], '#a3c9da', '#54849e', { rays: 4, rayDir: 'mid' });
    bodyBase(ctx, 21.4, 18.0, 12.0, 11.2, '#b4d6e4', '#7ba9bf', '#d7e4e4', { seed: 149, stroke: 'rgba(20,50,70,0.38)' });
    clipEllipse(ctx, 21.4, 18.0, 12.0, 11.2, () => {
      // 斑驳色块与亮斑
      ctx.fillStyle = 'rgba(255,255,255,0.20)';
      ctx.beginPath(); ctx.ellipse(20.6, 11.2, 8.8, 3.4, -0.15, 0, Math.PI * 2); ctx.fill();
      const r = rng(151);
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = i % 2 ? 'rgba(232,246,250,0.32)' : 'rgba(60,110,135,0.25)';
        const x = 13 + r() * 15, y = 10 + r() * 15;
        ctx.beginPath(); ctx.ellipse(x, y, 1.4 + r() * 1.6, 1.0 + r() * 1.0, r() * 3, 0, Math.PI * 2); ctx.fill();
      }
      // 头顶大亮斑（翻车鱼特征）
      ctx.fillStyle = 'rgba(240,250,252,0.40)';
      ctx.beginPath(); ctx.ellipse(24.4, 12.6, 4.2, 2.8, 0.2, 0, Math.PI * 2); ctx.fill();
    });
    // 小圆胸鳍
    ellipse(ctx, 21.8, 19.4, 2.7, 2.1, 'rgba(150,196,214,0.85)');
    ellipse(ctx, 21.4, 18.9, 1.6, 1.1, 'rgba(225,245,250,0.45)');
    // 呆萌大眼睛 + 半垂眼皮
    eye(ctx, 26.8, 15.2, 2.25, { sclera: '#f4fbfd' });
    ctx.save();
    ctx.fillStyle = 'rgba(105,150,170,0.88)';
    ctx.beginPath(); ctx.ellipse(26.8, 13.7, 2.6, 1.25, 0, Math.PI, Math.PI * 2); ctx.fill();
    ctx.restore();
    blush(ctx, 28.4, 20.0, 1.3);
    // 小嘟嘴
    ellipse(ctx, 33.0, 21.4, 1.35, 1.0, '#5e8ea4');
    ellipse(ctx, 33.1, 21.2, 0.7, 0.5, 'rgba(20,50,70,0.55)');
  }

  function drawMermaid(ctx, f) {
    const sway = f === 1 ? 1.1 : f === 2 ? -1.1 : 0;
    const cx = 12;
    // 尾鳍（双叶）
    const fx = cx + sway * 1.2, fy = 34.4;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(sway * 0.10);
    ctx.beginPath();
    ctx.moveTo(0, -1.4);
    ctx.quadraticCurveTo(-4.6, 0.4, -5.4, 3.4);
    ctx.quadraticCurveTo(-2.0, 2.6, 0, 0.8);
    ctx.quadraticCurveTo(2.0, 2.6, 5.4, 3.4);
    ctx.quadraticCurveTo(4.6, 0.4, 0, -1.4);
    ctx.closePath();
    const tg = lg(ctx, -5, 0, 5, 3, [[0, '#7ff3e0'], [0.55, '#57c8ee'], [1, '#8e8bff']]);
    ctx.fillStyle = tg; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.4; ctx.stroke();
    ctx.restore();
    // 鱼尾主体（从腰部往下收拢再展开）
    ctx.save();
    const tailGrad = lg(ctx, cx - 4, 20, cx + 4, 35, [[0, '#ffd6a4'], [0.18, '#8ce8d7'], [0.55, '#57c5e6'], [1, '#8a86ff']]);
    ctx.fillStyle = tailGrad;
    ctx.beginPath();
    ctx.moveTo(cx - 3.1, 20.4);
    ctx.bezierCurveTo(cx - 4.2 + sway * 0.4, 25.0, cx - 2.4 + sway * 0.9, 29.0, cx - 1.6 + sway * 1.2, 33.8);
    ctx.quadraticCurveTo(cx + sway * 1.2, 35.0, cx + 1.6 + sway * 1.2, 33.8);
    ctx.bezierCurveTo(cx + 2.4 + sway * 0.9, 29.0, cx + 4.2 + sway * 0.4, 25.0, cx + 3.1, 20.4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,70,100,0.30)'; ctx.lineWidth = 0.5; ctx.stroke();
    // 鳞片弧线
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 0.4;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(cx, 22.0 + i * 3.0, 3.2, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
    ctx.restore();
    // 头发（后层，飘向左下）
    ctx.save();
    ctx.fillStyle = lg(ctx, 6, 3, 18, 20, [[0, '#58e0d2'], [0.55, '#2fb8c8'], [1, '#1f8db0']]);
    ctx.beginPath();
    ctx.moveTo(cx - 4.0, 5.0);
    ctx.bezierCurveTo(cx - 8.4, 8.0, cx - 6.2 + sway * 0.5, 15.0, cx - 4.4 + sway * 1.2, 19.6);
    ctx.quadraticCurveTo(cx - 2.4 + sway, 17.4, cx - 1.8, 12.0);
    ctx.bezierCurveTo(cx - 6.0, 9.0, cx - 3.2, 5.6, cx - 4.0, 5.0);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + 4.0, 5.0);
    ctx.bezierCurveTo(cx + 8.0, 8.4, cx + 6.0 + sway * 0.4, 14.0, cx + 4.8 + sway, 18.2);
    ctx.quadraticCurveTo(cx + 2.6 + sway * 0.8, 16.0, cx + 2.2, 11.4);
    ctx.bezierCurveTo(cx + 6.0, 8.8, cx + 3.4, 5.4, cx + 4.0, 5.0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // 躯干
    ctx.save();
    ctx.fillStyle = lg(ctx, cx - 3, 10, cx + 3, 21, [[0, '#ffe6c8'], [0.6, '#ffd0a8'], [1, '#f2ae86']]);
    ctx.beginPath();
    ctx.moveTo(cx - 3.0, 11.8);
    ctx.quadraticCurveTo(cx - 4.2, 16.2, cx - 3.2, 20.6);
    ctx.lineTo(cx + 3.2, 20.6);
    ctx.quadraticCurveTo(cx + 4.2, 16.2, cx + 3.0, 11.8);
    ctx.closePath();
    ctx.fill();
    // 手臂：一侧抬起挥手
    ctx.strokeStyle = '#ffd2aa';
    ctx.lineWidth = 2.0;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 2.8, 12.8);
    ctx.quadraticCurveTo(cx - 6.4, 13.8 + sway * 0.2, cx - 6.6, 10.2 - sway * 0.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 2.8, 12.8);
    ctx.quadraticCurveTo(cx + 5.4, 14.8, cx + 5.0 + sway * 0.3, 17.0);
    ctx.stroke();
    // 贝壳上衣
    ctx.fillStyle = '#ff8fb2';
    ctx.beginPath(); ctx.ellipse(cx - 1.9, 13.0, 1.8, 1.4, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 1.9, 13.0, 1.8, 1.4, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.ellipse(cx - 2.3, 12.5, 0.7, 0.4, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // 头
    ellipse(ctx, cx, 7.2, 4.3, 4.1, rg(ctx, cx - 1.2, 6.0, 0.6, 5.6, [[0, '#fff0da'], [0.6, '#ffd8b6'], [1, '#f0b48c']]));
    // 刘海
    ctx.save();
    ctx.fillStyle = lg(ctx, cx - 4, 2, cx + 4, 8, [[0, '#7af0df'], [0.6, '#3ac6d0'], [1, '#2298b8']]);
    ctx.beginPath();
    ctx.moveTo(cx - 4.3, 5.6);
    ctx.quadraticCurveTo(cx - 3.4, 1.2, cx, 1.4);
    ctx.quadraticCurveTo(cx + 3.6, 1.2, cx + 4.3, 5.6);
    ctx.quadraticCurveTo(cx + 1.8, 3.8, cx + 0.2, 5.2);
    ctx.quadraticCurveTo(cx - 1.8, 3.8, cx - 4.3, 5.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // 海星发饰
    ctx.save();
    ctx.translate(cx + 2.8, 3.0);
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const lr = i % 2 === 0 ? 1.7 : 0.75;
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const px = Math.cos(a) * lr, py = Math.sin(a) * lr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
    // 五官
    eye(ctx, cx - 1.6, 7.4, 0.95);
    eye(ctx, cx + 1.6, 7.4, 0.95);
    blush(ctx, cx - 2.7, 9.0, 0.85);
    blush(ctx, cx + 2.7, 9.0, 0.85);
    curve(ctx, (c) => c.arc(cx, 8.6, 1.0, 0.3, 1.2), 'rgba(150,60,50,0.7)', 0.48);
  }

  // 鱼类规格（逻辑宽高与像素版一致，物理/点击范围不变）
  const SIZES = {
    clown: [30, 20], blue: [30, 20], yellow: [28, 22], butterfly: [24, 26], angel: [26, 30],
    puffer: [26, 24], seahorse: [20, 26], jelly: [20, 26], mandarin: [26, 20], ray: [36, 22],
    turtle: [38, 26], mermaid: [24, 38],
    lionfish: [34, 28], parrot: [32, 24], lantern: [28, 26], eel: [44, 18], sunfish: [42, 36],
  };

  const DRAWERS = {
    clown: drawClown, blue: drawBlue, yellow: drawYellow, butterfly: drawButterfly,
    angel: drawAngel, seahorse: drawSeahorse, jelly: drawJelly, mandarin: drawMandarin,
    parrot: drawParrot, lantern: drawLantern, ray: drawRay, turtle: drawTurtle,
    eel: drawEel, sunfish: drawSunfish, mermaid: drawMermaid,
  };

  function drawLionfish(ctx, f) {
    const bend = f === 1 ? 1 : f === 2 ? -1 : 0;
    const cx = 17.4, cy = 14.2;
    // 大胸鳍（放射状毒棘扇）
    const finFan = (bx, by, ang, spread, len, colA, colB) => {
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(ang);
      for (let i = 0; i < 6; i++) {
        const a = -spread + (i / 5) * spread * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(len * 0.5, -1.8, len * (0.86 + (i % 2) * 0.14), -0.6);
        ctx.quadraticCurveTo(len * 0.5, 1.8, 0, 0);
        ctx.closePath();
        ctx.fillStyle = lg(ctx, 0, 0, len, 0, [[0, colA], [0.55, colB], [1, colA]]);
        ctx.globalAlpha = 0.86;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,246,232,0.45)';
        ctx.lineWidth = 0.35;
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    };
    finFan(14.0, 14.0, 2.35, 0.55, 12.5, '#f7e2c4', '#c84a40');
    finFan(15.2, 15.2, 0.75, 0.5, 10.5, '#f7e2c4', '#c84a40');
    // 尾鳍
    tailFin(ctx, 9.6, 14.0, 5.4, 5.2, bend * 1.2, '#ffd9b0', '#e86a52', '#b9372e');
    // 背棘
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const bx = 12.0 + i * 1.7;
      const by = 8.6 - Math.sin(i * 0.6) * 0.8;
      const tx = bx - 2.6 + i * 0.3, ty = 2.6 + (i % 2) * 0.6;
      ctx.strokeStyle = i % 2 ? '#f7e2c4' : '#d85a4a';
      ctx.lineWidth = 1.0;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx - 1.6, by - 2.6, tx, ty); ctx.stroke();
    }
    ctx.restore();
    bodyBase(ctx, cx, cy, 8.2, 6.4, '#ffe9cf', '#f5b99c', '#e2735c', { seed: 167, stroke: 'rgba(90,24,18,0.38)' });
    clipEllipse(ctx, cx, cy, 8.2, 6.4, () => {
      // 红白相间竖纹
      for (let i = 0; i < 4; i++) {
        const bx = 10.6 + i * 3.4;
        ctx.fillStyle = 'rgba(196,62,50,0.82)';
        ctx.beginPath();
        ctx.moveTo(bx, 6.6);
        ctx.quadraticCurveTo(bx + 1.7, 14.2, bx - 0.2, 21.2);
        ctx.lineTo(bx + 1.9, 21.2);
        ctx.quadraticCurveTo(bx + 3.6, 14.2, bx + 2.1, 6.6);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.20)';
      ctx.beginPath(); ctx.ellipse(17.4, 10.0, 6.0, 1.9, -0.12, 0, Math.PI * 2); ctx.fill();
    });
    fin(ctx, [[18.6, 10.4], [21.2, 5.0, 23.8, 4.4], [22.0, 9.2]], '#ffd9b0', '#e0604c');
    eye(ctx, 22.8, 12.3, 1.95, { sclera: '#fff9ec', iris: 'rgba(255,190,90,0.5)' });
    // 眉棘 + 嘴
    strokeLine(ctx, 21.2, 10.0, 24.2, 9.0, '#8a2f26', 0.75);
    blush(ctx, 22.8, 15.2, 1.2);
    curve(ctx, (c) => { c.moveTo(23.8, 15.1); c.quadraticCurveTo(24.8, 15.6, 25.2, 14.6); }, 'rgba(110,30,24,0.75)', 0.5);
  }
  DRAWERS.lionfish = drawLionfish;

  function drawPufferPuff(ctx, f) {
    drawPuffer(ctx, f, 32, 32, true);
  }

  const FISH = {};
  const RES = 3;
  for (const id of Object.keys(SIZES)) {
    const [w, h] = SIZES[id];
    const entry = { id, w, h, frames: [], lookup: id === 'ray' || id === 'turtle' ? [0, 1, 2, 1] : [0, 1, 0, 2] };
    for (let f = 0; f < 3; f++) {
      const c = newCanvas(w * RES, h * RES);
      const x = c.getContext('2d');
      x.scale(RES, RES);
      x.lineJoin = 'round';
      x.lineCap = 'round';
      if (id === 'puffer') drawPuffer(x, f, w, h, false);
      else DRAWERS[id](x, f, w, h);
      entry.frames.push(c);
    }
    if (id === 'puffer') {
      entry.puff = [];
      for (let f = 0; f < 3; f++) {
        const c = newCanvas(32 * RES, 32 * RES);
        const x = c.getContext('2d');
        x.scale(RES, RES);
        x.lineJoin = 'round';
        x.lineCap = 'round';
        drawPufferPuff(x, f);
        entry.puff.push(c);
      }
    }
    FISH[id] = entry;
  }

  // ==================================================================
  // 装饰（逻辑尺寸与像素版一致，画布 1:1 以保持摆放坐标）
  // ==================================================================
  function mkDecor(w, h, drawFn) {
    const c = newCanvas(w, h);
    const x = c.getContext('2d');
    x.lineJoin = 'round';
    x.lineCap = 'round';
    drawFn(x, w, h);
    return c;
  }

  /** 小石块切面 */
  function rock(ctx, cx, by, rw, rh, hue, seed) {
    const r = rng(seed || 3);
    const pts = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = Math.PI + (i / (n - 1)) * Math.PI;
      const rrx = rw * (0.82 + r() * 0.22);
      const rry = rh * (0.78 + r() * 0.28);
      pts.push([cx + Math.cos(a) * rrx * 0.92, by + Math.sin(a) * rry]);
    }
    pts.push([cx + rw, by]);
    pts.push([cx - rw, by]);
    ctx.save();
    // 石头主体
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = lg(ctx, cx - rw, by - rh * 2, cx + rw, by, [[0, lighten(hue, 0.28)], [0.5, hue], [1, darken(hue, 0.34)]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,26,44,0.42)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.clip();
    // 顶面亮切面
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.beginPath();
    ctx.moveTo(cx - rw * 0.46, by - rh * 1.52);
    ctx.lineTo(cx - rw * 0.06, by - rh * 1.98);
    ctx.lineTo(cx + rw * 0.26, by - rh * 1.62);
    ctx.lineTo(cx - rw * 0.12, by - rh * 1.16);
    ctx.closePath();
    ctx.fill();
    // 暗面
    ctx.fillStyle = 'rgba(8,30,52,0.22)';
    ctx.beginPath();
    ctx.moveTo(cx + rw * 0.06, by - rh * 1.36);
    ctx.lineTo(cx + rw * 0.86, by - rh * 0.74);
    ctx.lineTo(cx + rw, by);
    ctx.lineTo(cx + rw * 0.22, by);
    ctx.closePath();
    ctx.fill();
    // 苔藓斑
    ctx.fillStyle = 'rgba(120,200,138,0.42)';
    for (let i = 0; i < 4; i++) {
      const mx = cx - rw * 0.6 + r() * rw * 1.1;
      const my = by - rh * (0.7 + r() * 0.9);
      ctx.beginPath(); ctx.ellipse(mx, my, 1.8 + r() * 2.4, 1.1 + r() * 1.4, r(), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  /** 圆润的叶丛 / 苔藓球 */
  function leafClump(ctx, cx, cy, r, c1, c2, seed) {
    const rr = rng(seed || 9);
    ctx.save();
    const pts = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const rad = r * (0.82 + rr() * 0.26);
      pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.9]);
    }
    ctx.beginPath();
    ctx.moveTo((pts[0][0] + pts[6][0]) / 2, (pts[0][1] + pts[6][1]) / 2);
    for (let i = 0; i < 7; i++) {
      const p = pts[i], q = pts[(i + 1) % 7];
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    ctx.closePath();
    ctx.fillStyle = rg(ctx, cx - r * 0.3, cy - r * 0.35, r * 0.15, r * 1.25, [[0, lighten(c1, 0.28)], [0.55, c1], [1, c2]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,36,26,0.28)';
    ctx.lineWidth = 0.55;
    ctx.stroke();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath(); ctx.ellipse(cx - r * 0.28, cy - r * 0.36, r * 0.48, r * 0.28, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function ribbonKelp(ctx, bx, by, topX, topY, width, c1, c2, bend) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(bx - width * 0.5, by);
    ctx.bezierCurveTo(bx - width * 0.9 + bend, (by + topY) / 2, topX - width * 0.65, topY + (by - topY) * 0.3, topX, topY);
    ctx.bezierCurveTo(topX + width * 0.65, topY + (by - topY) * 0.3, bx + width * 0.9 + bend, (by + topY) / 2, bx + width * 0.5, by);
    ctx.closePath();
    ctx.fillStyle = lg(ctx, bx - width, topY, bx + width, by, [[0, c1], [0.55, c2], [1, darken(c2, 0.25)]]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(8,40,30,0.28)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    // 中脉
    curve(ctx, (c) => {
      c.moveTo(bx, by);
      c.bezierCurveTo(bx + bend * 0.3, (by + topY) / 2, topX + (topX - bx) * 0.2, topY + (by - topY) * 0.35, topX, topY);
    }, 'rgba(255,255,220,0.28)', 0.5);
    ctx.restore();
  }

  function mossyBranch(ctx, pts, thickness, c1, c2, opt) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // 外轮廓
    ctx.strokeStyle = darken(c2, 0.32);
    ctx.lineWidth = thickness + 1.1;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last[0], last[1]);
    ctx.stroke();
    // 主体
    ctx.strokeStyle = lg(ctx, pts[0][0], pts[0][1], last[0], last[1], [[0, c1], [0.55, c2], [1, darken(c2, 0.22)]]);
    ctx.lineWidth = thickness;
    ctx.stroke();
    // 受光高光
    ctx.strokeStyle = 'rgba(255,236,200,0.28)';
    ctx.lineWidth = Math.max(0.6, thickness * 0.22);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1] - thickness * 0.22);
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      ctx.quadraticCurveTo(p[0], p[1] - thickness * 0.22, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - thickness * 0.22);
    }
    ctx.stroke();
    ctx.restore();
  }

  const DECOR = {};

  // 扇形珊瑚（基础装饰）
  DECOR.fanCoral = mkDecor(34, 38, (x, w, h) => {
    const cx = w / 2, by = h - 2;
    x.fillStyle = lg(x, 8, 8, 28, 36, [[0, '#ffb6d2'], [0.55, '#ff7fae'], [1, '#d8508c']]);
    x.beginPath();
    x.moveTo(cx, by - 2);
    x.quadraticCurveTo(5, 24, 4, 11);
    x.quadraticCurveTo(8, 3, 17, 2.4);
    x.quadraticCurveTo(26, 3, 30, 11);
    x.quadraticCurveTo(29, 24, cx, by - 2);
    x.closePath();
    x.fill();
    x.strokeStyle = 'rgba(110,20,70,0.45)'; x.lineWidth = 0.6; x.stroke();
    x.save(); x.clip();
    // 扇形褶皱
    for (let i = 0; i < 7; i++) {
      const a = -1.25 + i * 0.4;
      x.strokeStyle = i % 2 ? 'rgba(255,225,240,0.42)' : 'rgba(160,40,100,0.35)';
      x.lineWidth = 1.15;
      x.beginPath();
      x.moveTo(cx, by - 2);
      x.lineTo(cx + Math.sin(a) * 27, by - 2 - Math.cos(a) * 30);
      x.stroke();
    }
    x.fillStyle = 'rgba(255,255,255,0.22)';
    x.beginPath(); x.ellipse(12, 9, 6, 3.2, -0.5, 0, Math.PI * 2); x.fill();
    x.restore();
    // 底部小枝
    ellipse(x, 12, by - 2.5, 4.2, 2.2, '#e0608e');
    ellipse(x, 22, by - 2.2, 4.6, 2.3, '#c74f92');
  });
  DECOR.fanCoral.width = 34; DECOR.fanCoral.height = 38;

  // 气泡石
  DECOR.bubbler = mkDecor(26, 16, (x, w, h) => {
    ellipse(x, 10.5, 12.2, 6.2, 3.2, lg(x, 4, 11, 18, 15, [[0, '#6f93a8'], [0.5, '#44687e'], [1, '#2c4759']]));
    ellipse(x, 9.8, 11.4, 4.6, 1.5, 'rgba(255,255,255,0.22)');
    ellipse(x, 12.4, 6.8, 2.4, 0.9, '#6b4932');
    for (const [bx, by, br] of [[8, 6.4, 2.2], [15, 4.6, 2.6], [19.8, 6.6, 1.6], [11.6, 2.8, 1.4]]) {
      ellipse(x, bx, by, br, br, rg(x, bx - br * 0.3, by - br * 0.3, 0.2, br, [[0, 'rgba(255,255,255,0.8)'], [0.6, 'rgba(190,240,250,0.32)'], [1, 'rgba(160,225,245,0.14)']]));
      x.strokeStyle = 'rgba(225,250,255,0.65)'; x.lineWidth = 0.45;
      x.beginPath(); x.arc(bx, by, br, 0, Math.PI * 2); x.stroke();
    }
  });

  // 珍珠贝
  DECOR.clam = mkDecor(44, 26, (x, w, h) => {
    const by = 24;
    // 后壳
    x.beginPath();
    x.moveTo(4, by);
    x.quadraticCurveTo(6, 10, 22, 7);
    x.quadraticCurveTo(38, 10, 40, by);
    x.closePath();
    x.fillStyle = lg(x, 8, 6, 36, 24, [[0, '#e6dcff'], [0.5, '#b8a6ec'], [1, '#8573c8']]);
    x.fill();
    x.strokeStyle = 'rgba(50,34,96,0.40)'; x.lineWidth = 0.6; x.stroke();
    x.save(); x.clip();
    for (let i = 0; i < 6; i++) {
      x.strokeStyle = 'rgba(255,255,255,0.30)'; x.lineWidth = 0.5;
      x.beginPath(); x.moveTo(22, 22); x.lineTo(9 + i * 5.2, 7); x.stroke();
    }
    x.restore();
    // 珍珠
    ellipse(x, 22, 18.6, 5.0, 4.6, rg(x, 20.6, 17.2, 0.4, 5.2, [[0, '#ffffff'], [0.5, '#ffeaf5'], [1, '#d9b6d8']]));
    ellipse(x, 20.6, 17.2, 1.5, 1.0, 'rgba(255,255,255,0.9)');
    // 前壳（张开的唇）
    x.beginPath();
    x.moveTo(4, by);
    x.quadraticCurveTo(8, 19.6, 22, 19.2);
    x.quadraticCurveTo(36, 19.6, 40, by);
    x.quadraticCurveTo(22, by + 1.6, 4, by);
    x.closePath();
    x.fillStyle = lg(x, 6, 19, 38, 25, [[0, '#d9ccff'], [0.5, '#a48fe4'], [1, '#6d5cb8']]);
    x.fill();
    x.strokeStyle = 'rgba(50,34,96,0.42)'; x.lineWidth = 0.6; x.stroke();
  });

  // 珊瑚花园
  DECOR.coralGarden = mkDecor(58, 36, (x, w, h) => {
    const by = h - 1.5;
    // 后景薄荷色小球藻
    for (const [cx, cy, r] of [[14, 26, 8], [46, 27, 7.4]]) leafClump(x, cx, cy, r, '#7fe0b4', '#2e9a80', cx);
    // 粉枝珊瑚
    for (const [x0, y0, x1, y1, x2, y2, lw] of [
      [28, 34, 24, 14, 18, 7, 3.0], [24, 20, 32, 10, 38, 5, 2.6], [28, 26, 37, 22, 41, 12, 2.2],
    ]) {
      x.save();
      x.strokeStyle = '#f06f94'; x.lineWidth = lw; x.lineCap = 'round';
      x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo(x1, y1, x2, y2); x.stroke();
      x.strokeStyle = 'rgba(255,210,225,0.55)'; x.lineWidth = lw * 0.35;
      x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo(x1, y1, x2, y2); x.stroke();
      x.restore();
      ellipse(x, x2, y2, lw * 0.85, lw * 0.85, '#ffa9c0');
    }
    // 橙色管状珊瑚
    for (const [bx, bh, c] of [[42, 12, '#ffb15e'], [47, 16, '#ff9346'], [51, 10, '#ffc370']]) {
      x.fillStyle = lg(x, bx - 3, by - bh, bx + 3, by, [[0, lighten(c, 0.25)], [1, c]]);
      x.beginPath();
      x.roundRect(bx - 2.8, by - bh, 5.6, bh, 2.8);
      x.fill();
      ellipse(x, bx, by - bh + 0.6, 2.8, 1.4, 'rgba(90,40,20,0.45)');
      ellipse(x, bx, by - bh - 0.2, 3.0, 1.5, c);
    }
    // 底部小石块
    rock(x, 28, by + 1, 25, 5.5, '#4d7a8c', 7);
  });

  // 草毯
  DECOR.carpet = mkDecor(66, 20, (x, w, h) => {
    const by = h - 1;
    const r = rng(21);
    for (let i = 0; i < 9; i++) {
      const cx = 6 + i * 6.6;
      const rh = 6 + r() * 6;
      const green = i % 3 === 0 ? '#74d68a' : i % 3 === 1 ? '#4fc478' : '#38aa6e';
      x.fillStyle = lg(x, cx, by - rh, cx, by, [[0, lighten(green, 0.25)], [0.6, green], [1, darken(green, 0.28)]]);
      x.beginPath();
      x.ellipse(cx, by, 5.4, rh, 0, Math.PI, Math.PI * 2);
      x.fill();
      x.strokeStyle = 'rgba(8,54,36,0.25)'; x.lineWidth = 0.5; x.stroke();
    }
    // 小叶片
    for (let i = 0; i < 12; i++) {
      const bx = 3 + r() * 60;
      x.fillStyle = 'rgba(200,255,190,0.45)';
      x.beginPath(); x.ellipse(bx, by - 4 - r() * 5, 1.2, 2.2, (r() - 0.5) * 0.7, 0, Math.PI * 2); x.fill();
    }
  });

  // 石景（iwagumi）
  DECOR.iwagumi = mkDecor(66, 50, (x, w, h) => {
    const by = h - 2;
    // 草影
    for (const bx of [10, 18, 48, 57]) {
      x.strokeStyle = 'rgba(120,210,150,0.8)'; x.lineWidth = 1.1; x.lineCap = 'round';
      x.beginPath(); x.moveTo(bx, by); x.quadraticCurveTo(bx + 2, by - 7, bx + (bx < 30 ? -2 : 3), by - 12); x.stroke();
    }
    rock(x, 44, by, 19, 14, '#5f849a', 31);
    rock(x, 20, by, 12.5, 9, '#6f96ac', 33);
    rock(x, 31, by, 17, 25, '#779fb6', 37);
    leafClump(x, 29, by - 25, 4.6, '#7ddc92', '#3a9a68', 39);
    leafClump(x, 41, by - 4, 4.0, '#6bcf84', '#318b60', 41);
    for (const bx of [11, 53, 58]) {
      x.strokeStyle = '#5fc080'; x.lineWidth = 1.0; x.lineCap = 'round';
      x.beginPath(); x.moveTo(bx, by); x.quadraticCurveTo(bx - 1.5, by - 5, bx + 1, by - 9); x.stroke();
    }
  });

  // 莫斯树
  DECOR.mossTree = mkDecor(60, 58, (x, w, h) => {
    const by = h - 1;
    mossyBranch(x, [[27, by], [29, 42], [25, 30], [22, 22]], 6.4, '#a9774c', '#6f4a2e');
    mossyBranch(x, [[27, 40], [36, 33], [44, 26]], 3.8, '#a9774c', '#6f4a2e');
    mossyBranch(x, [[26, 32], [18, 25], [13, 20]], 3.2, '#a9774c', '#6f4a2e');
    leafClump(x, 22, 16, 12.5, '#8fe388', '#3a9e5c', 51);
    leafClump(x, 37, 20, 11.5, '#7cdc86', '#2f9258', 52);
    leafClump(x, 13, 24, 8.2, '#6fd27c', '#2b8552', 53);
    leafClump(x, 48, 26, 6.8, '#84df8a', '#369a60', 54);
    leafClump(x, 30, 8, 8.4, '#9be88e', '#43a264', 55);
    rock(x, 28, by + 0.5, 17, 4.8, '#4e7386', 56);
    // 细枝与嫩芽
    x.strokeStyle = '#8a613c'; x.lineWidth = 1.4; x.lineCap = 'round';
    x.beginPath(); x.moveTo(25, 44); x.quadraticCurveTo(16, 40, 11, 42); x.stroke();
    x.fillStyle = '#a6ee9a'; x.beginPath(); x.ellipse(10.4, 41.8, 2.2, 1.4, -0.4, 0, Math.PI * 2); x.fill();
  });

  // 荷兰景水草丛
  DECOR.holland = mkDecor(80, 60, (x, w, h) => {
    const by = h - 1;
    const clumps = [
      [12, 46, 11, '#5ccf8e', '#1e7a5e'], [27, 40, 10, '#ff8e6e', '#c4483e'],
      [40, 34, 12.5, '#7ee08c', '#2f8e58'], [55, 42, 11, '#ffcf66', '#cf8a1e'],
      [68, 48, 10, '#73d6c8', '#237e80'],
    ];
    // 茎
    for (const [cx, cy, r, c1, c2] of clumps) {
      x.strokeStyle = darken(c2, 0.1); x.lineWidth = 1.3; x.lineCap = 'round';
      for (let i = -1; i <= 1; i++) {
        x.beginPath(); x.moveTo(cx + i * 2.2, by); x.quadraticCurveTo(cx + i * 3.4, (by + cy) / 2, cx + i * r * 0.32, cy); x.stroke();
      }
    }
    for (const [cx, cy, r, c1, c2] of clumps) {
      leafClump(x, cx, cy, r, c1, c2, cx + 3);
      leafClump(x, cx - r * 0.5, cy + r * 0.72, r * 0.62, lighten(c1, 0.08), c2, cx + 5);
      leafClump(x, cx + r * 0.55, cy + r * 0.86, r * 0.55, c1, darken(c2, 0.12), cx + 7);
    }
    for (const [bx, cy] of [[6, 54], [74, 55], [34, 56]]) leafClump(x, bx, cy, 4.2, '#7ddc8c', '#2f8a5a', bx);
    rock(x, 40, by + 0.6, 34, 4.2, '#4d7688', 71);
  });

  // 沉木
  DECOR.driftwood = mkDecor(76, 46, (x, w, h) => {
    const by = h - 1;
    mossyBranch(x, [[8, by - 4], [22, 32], [38, 26], [54, 18]], 7.0, '#b58a62', '#6e4a30');
    mossyBranch(x, [[28, 28], [36, 36], [48, 34], [58, 38]], 4.2, '#aa7c56', '#684630');
    mossyBranch(x, [[40, 25], [50, 30], [64, 28]], 3.2, '#b58a62', '#6e4a30');
    mossyBranch(x, [[20, 33], [14, 22], [6, 18]], 3.4, '#aa7c56', '#684630');
    leafClump(x, 34, 21, 7.4, '#86df8a', '#338f58', 81);
    leafClump(x, 57, 16, 6.2, '#7cdc86', '#2f8a58', 82);
    leafClump(x, 12, 15, 5.2, '#8be28d', '#338f58', 84);
    leafClump(x, 49, 35, 4.6, '#75d481', '#2b7e52', 85);
    rock(x, 28, by + 0.4, 26, 4.2, '#4c7284', 86);
  });

  // 巨枝沉木（大件）
  DECOR.bigBranch = mkDecor(176, 124, (x, w, h) => {
    // 主枝拱形
    mossyBranch(x, [[10, 118], [44, 86], [92, 58], [132, 38], [160, 20]], 15, '#b88b62', '#6a452d');
    mossyBranch(x, [[44, 86], [34, 52], [48, 20], [66, 8]], 8.5, '#b1845c', '#67432c');
    mossyBranch(x, [[92, 58], [110, 72], [132, 74], [152, 62]], 7.4, '#b1845c', '#67432c');
    mossyBranch(x, [[132, 38], [118, 20], [112, 6]], 6.2, '#b88b62', '#6a452d');
    mossyBranch(x, [[64, 70], [82, 92], [104, 104], [126, 100]], 6.4, '#aa7c56', '#643f29');
    mossyBranch(x, [[26, 98], [12, 72], [14, 52]], 5.2, '#aa7c56', '#643f29');
    mossyBranch(x, [[140, 48], [160, 56], [172, 44]], 4.6, '#b88b62', '#6a452d');
    // 苔藓团
    const clumps = [
      [54, 24, 16, '#8fe38c', '#348f5c', 111], [104, 50, 13, '#7fd98a', '#2f8a58', 112],
      [148, 22, 11, '#8de28d', '#348f5c', 113], [38, 72, 11.5, '#76d684', '#2b7e52', 114],
      [128, 70, 10, '#82dc8c', '#318c5a', 115], [86, 96, 9.5, '#74d482', '#2a7c52', 116],
      [20, 58, 8, '#8be38e', '#338f58', 117], [160, 40, 8.2, '#7edc88', '#2f8a58', 118],
      [70, 12, 9, '#96e892', '#3c9c64', 119],
    ];
    for (const [cx, cy, r, c1, c2, sd] of clumps) leafClump(x, cx, cy, r, c1, c2, sd);
    // 垂下的细枝与小叶
    for (const [x0, y0, x1, y1] of [[54, 38, 50, 62], [104, 62, 108, 84], [150, 32, 160, 46]]) {
      x.strokeStyle = 'rgba(112,74,46,0.95)'; x.lineWidth = 2.0; x.lineCap = 'round';
      x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo(x0 - 4, (y0 + y1) / 2, x1, y1); x.stroke();
      ellipse(x, x1, y1 + 1, 2.6, 1.7, '#97e896');
    }
    // 底部石与草
    for (const bx of [160, 168, 146]) {
      x.strokeStyle = 'rgba(120,210,150,0.8)'; x.lineWidth = 1.3; x.lineCap = 'round';
      x.beginPath(); x.moveTo(bx, 122); x.quadraticCurveTo(bx + 2, 112, bx - 1.5, 104); x.stroke();
    }
  });

  // 假山叠石 + 小瀑布
  DECOR.rockery = mkDecor(140, 108, (x, w, h) => {
    const by = h - 1;
    rock(x, 104, by, 28, 16, '#4f7b92', 201);
    rock(x, 32, by, 24, 12, '#547f96', 202);
    rock(x, 72, by, 42, 46, '#6d97b0', 203);
    rock(x, 58, by, 26, 24, '#7ea8c0', 204);
    rock(x, 88, by, 30, 22, '#5f8ba4', 205);
    leafClump(x, 40, 70, 9.5, '#82dd8e', '#318f5c', 206);
    leafClump(x, 104, 50, 10.5, '#8ce491', '#348f5c', 207);
    leafClump(x, 62, 34, 7.6, '#96e798', '#3b9a64', 208);
    leafClump(x, 118, 82, 8.2, '#79d786', '#2c8556', 209);
    // 小瀑布
    x.save();
    const wf = lg(x, 70, 36, 84, 104, [[0, 'rgba(225,250,255,0.0)'], [0.15, 'rgba(220,248,255,0.85)'], [0.8, 'rgba(190,238,252,0.72)'], [1, 'rgba(200,244,255,0.0)']]);
    x.fillStyle = wf;
    x.beginPath();
    x.moveTo(72, 38);
    x.quadraticCurveTo(78, 56, 73, 82);
    x.quadraticCurveTo(72, 97, 68, 104);
    x.lineTo(83, 104);
    x.quadraticCurveTo(87, 82, 86, 62);
    x.quadraticCurveTo(86, 46, 86, 38);
    x.closePath();
    x.fill();
    x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 0.7;
    x.beginPath(); x.moveTo(77, 40); x.quadraticCurveTo(80, 62, 76, 96); x.stroke();
    x.restore();
    ellipse(x, 76, 104, 16, 3.0, 'rgba(210,246,255,0.50)');
    // 底部水草
    for (const bx of [12, 22, 124, 132]) {
      x.strokeStyle = 'rgba(110,205,150,0.85)'; x.lineWidth = 1.5; x.lineCap = 'round';
      x.beginPath(); x.moveTo(bx, by - 2); x.quadraticCurveTo(bx + 2, by - 12, bx - 1, by - 20); x.stroke();
    }
  });

  // 破碎高达
  DECOR.gundam = mkDecor(112, 100, (x, w, h) => {
    const by = h - 1;
    rock(x, 56, by, 46, 12, '#4d788c', 301);
    // 躯干残骸（倾斜的白色胸甲）
    x.save();
    x.translate(54, 62);
    x.rotate(-0.18);
    // 胸甲（白蓝红黄）
    x.fillStyle = lg(x, -30, -26, 24, 24, [[0, '#f5f8fc'], [0.55, '#d5dfea'], [1, '#93a6ba']]);
    x.beginPath();
    x.moveTo(-26, -14); x.lineTo(-6, -26); x.lineTo(20, -18); x.lineTo(28, 2); x.lineTo(12, 20); x.lineTo(-16, 18); x.lineTo(-30, 2);
    x.closePath(); x.fill();
    x.strokeStyle = 'rgba(30,50,80,0.45)'; x.lineWidth = 0.8; x.stroke();
    // 蓝色胸甲块
    poly(x, [[-22, 2], [-4, -8], [10, 0], [-4, 10]], '#3577d4');
    poly(x, [[-22, 2], [-4, -8], [-4, 10]], '#255eb0');
    // 胸口红色散热片
    x.fillStyle = '#f05a4a';
    x.beginPath(); x.roundRect(-4, 10, 12, 7, 2); x.fill();
    x.fillStyle = 'rgba(255,220,120,0.9)';
    x.fillRect(-2, 12, 8, 2);
    // 机体切面高光
    x.fillStyle = 'rgba(255,255,255,0.35)';
    x.beginPath(); x.moveTo(-24, -12); x.lineTo(-6, -23); x.lineTo(18, -16); x.lineTo(-2, -12); x.closePath(); x.fill();
    x.restore();
    // 头部（歪倒在旁）
    x.save();
    x.translate(88, 72);
    x.rotate(0.42);
    x.fillStyle = lg(x, -12, -12, 12, 12, [[0, '#ffffff'], [0.6, '#e0e8f0'], [1, '#9fb2c4']]);
    x.beginPath();
    x.moveTo(-9, -4); x.lineTo(-6, -11); x.lineTo(5, -12); x.lineTo(10, -5); x.lineTo(9, 4); x.lineTo(4, 9); x.lineTo(-5, 8);
    x.closePath(); x.fill();
    x.strokeStyle = 'rgba(30,50,80,0.5)'; x.lineWidth = 0.7; x.stroke();
    // 黄色 V 字天线
    poly(x, [[-4, -11], [-13, -21], [-3, -13]], '#ffd23f');
    poly(x, [[4, -11], [13, -21], [3, -13]], '#ffd23f');
    // 红色下巴
    poly(x, [[-3, 3], [4, 3], [3, 9], [0, 10]], '#e8483c');
    // 电子眼（微弱绿光）
    x.fillStyle = 'rgba(80,255,180,0.9)';
    x.beginPath(); x.ellipse(0, -4.5, 5.2, 1.6, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = 'rgba(210,255,235,0.9)';
    x.beginPath(); x.ellipse(0, -4.6, 2.2, 0.7, 0, 0, Math.PI * 2); x.fill();
    x.restore();
    // 断臂 / 零件
    x.save();
    x.translate(22, 76);
    x.rotate(-0.5);
    x.fillStyle = lg(x, -14, -8, 14, 8, [[0, '#eef3f8'], [0.6, '#bccad9'], [1, '#8298ad']]);
    x.beginPath(); x.roundRect(-14, -7, 28, 14, 5); x.fill();
    x.strokeStyle = 'rgba(30,50,80,0.45)'; x.lineWidth = 0.7; x.stroke();
    poly(x, [[-8, -6], [-2, -6], [0, 6], [-7, 6]], '#3577d4');
    x.restore();
    // 爬山虎 / 青苔
    leafClump(x, 38, 56, 8.4, '#7fdb8b', '#2f8a58', 302);
    leafClump(x, 68, 44, 6.2, '#88e090', '#338f5c', 303);
    leafClump(x, 30, 86, 7.0, '#74d482', '#2b7c50', 304);
    leafClump(x, 96, 54, 5.6, '#8be391', '#338f5c', 305);
    rock(x, 82, by, 24, 9, '#587f95', 306);
  });

  // 两侧岩石
  function rockSprite(w, h, seed, hue) {
    return mkDecor(w, h, (x) => {
      const by = h - 1;
      rock(x, w * 0.36, by, w * 0.34, h * 0.46, hue || '#5f8ea4', seed);
      rock(x, w * 0.68, by, w * 0.27, h * 0.32, lighten(hue || '#5f8ea4', 0.1), seed + 3);
      leafClump(x, w * 0.22, by - h * 0.44, h * 0.14, '#7ddc8c', '#2f8a5a', seed + 5);
      leafClump(x, w * 0.58, by - h * 0.28, h * 0.11, '#8be091', '#34905c', seed + 6);
    });
  }
  DECOR.rockLeft = rockSprite(84, 52, 411, '#456f84');
  DECOR.rockRight = rockSprite(88, 46, 421, '#4a768c');
  DECOR.rockSmall = rockSprite(42, 20, 431, '#5f8ea4');

  // ==================================================================
  // 图标（逻辑尺寸与像素版一致）
  // ==================================================================
  const ICONS = {};

  ICONS.coin = mkDecor(11, 11, (x) => {
    ellipse(x, 5.5, 5.5, 4.7, 4.7, rg(x, 4.2, 4.0, 0.6, 5.2, [[0, '#fff3ae'], [0.55, '#ffd24a'], [1, '#e39c1c']]));
    x.strokeStyle = 'rgba(120,70,8,0.55)'; x.lineWidth = 0.7; x.beginPath(); x.arc(5.5, 5.5, 4.7, 0, Math.PI * 2); x.stroke();
    ellipse(x, 5.5, 5.5, 2.9, 2.9, 'rgba(255,244,180,0.45)');
    x.strokeStyle = '#c98a1a'; x.lineWidth = 0.9; x.beginPath(); x.moveTo(5.5, 3.4); x.lineTo(5.5, 7.6); x.stroke();
    ellipse(x, 4.0, 3.6, 1.1, 0.75, 'rgba(255,255,255,0.8)');
  });

  ICONS.coinBig = mkDecor(13, 13, (x) => {
    ellipse(x, 6.5, 6.5, 5.7, 5.7, rg(x, 5.0, 4.8, 0.7, 6.3, [[0, '#fff4b6'], [0.55, '#ffd24a'], [1, '#dd9618']]));
    x.strokeStyle = 'rgba(120,70,8,0.55)'; x.lineWidth = 0.8; x.beginPath(); x.arc(6.5, 6.5, 5.7, 0, Math.PI * 2); x.stroke();
    ellipse(x, 6.5, 6.5, 3.6, 3.6, 'rgba(255,244,180,0.45)');
    x.strokeStyle = '#c98a1a'; x.lineWidth = 1.0; x.beginPath(); x.moveTo(6.5, 4.0); x.lineTo(6.5, 9.0); x.stroke();
    ellipse(x, 4.6, 4.2, 1.4, 0.9, 'rgba(255,255,255,0.82)');
  });

  ICONS.food = mkDecor(14, 13, (x) => {
    // 低多边形小虾
    x.save();
    x.strokeStyle = '#f26a45'; x.lineWidth = 4.0; x.lineCap = 'round';
    x.beginPath(); x.moveTo(3.0, 9.8); x.quadraticCurveTo(4.6, 6.2, 8.2, 6.2); x.quadraticCurveTo(10.6, 6.2, 11.4, 8.2); x.stroke();
    x.strokeStyle = '#ff9a72'; x.lineWidth = 2.6;
    x.beginPath(); x.moveTo(3.2, 9.0); x.quadraticCurveTo(5.0, 6.6, 8.2, 6.5); x.stroke();
    x.restore();
    // 尾扇
    poly(x, [[2.8, 9.6], [0.6, 7.2], [1.2, 10.8], [3.6, 11.2]], '#ffd0a8');
    // 节纹
    for (const [a, b] of [[5.4, 6.6], [7.4, 6.2], [9.2, 7.0]]) {
      x.strokeStyle = 'rgba(255,225,205,0.75)'; x.lineWidth = 0.5;
      x.beginPath(); x.moveTo(a, b); x.lineTo(a + 0.4, b + 2.2); x.stroke();
    }
    // 头与眼
    ellipse(x, 11.2, 8.4, 2.2, 2.0, '#ffb08a');
    eye(x, 11.8, 8.2, 0.6);
    x.strokeStyle = '#e85c3a'; x.lineWidth = 0.45; x.lineCap = 'round';
    x.beginPath(); x.moveTo(12.4, 7.0); x.quadraticCurveTo(13.4, 5.4, 12.8, 4.2); x.stroke();
  });

  ICONS.heart = mkDecor(9, 9, (x) => {
    x.beginPath();
    x.moveTo(4.5, 8.2);
    x.bezierCurveTo(1.0, 5.6, 0.2, 3.6, 1.2, 2.0);
    x.bezierCurveTo(2.2, 0.6, 4.0, 0.8, 4.5, 2.2);
    x.bezierCurveTo(5.0, 0.8, 6.8, 0.6, 7.8, 2.0);
    x.bezierCurveTo(8.8, 3.6, 8.0, 5.6, 4.5, 8.2);
    x.closePath();
    x.fillStyle = lg(x, 2, 0.5, 7, 8, [[0, '#ffa6c2'], [0.55, '#ff6494'], [1, '#e23b74']]);
    x.fill();
    x.strokeStyle = 'rgba(120,24,64,0.45)'; x.lineWidth = 0.45; x.stroke();
    ellipse(x, 3.0, 2.7, 1.1, 0.7, 'rgba(255,255,255,0.72)');
  });

  ICONS.pellet = mkDecor(7, 7, (x) => {
    ellipse(x, 3.5, 3.5, 2.6, 2.4, rg(x, 2.8, 2.6, 0.3, 2.8, [[0, '#ffe0a4'], [0.55, '#f29745'], [1, '#b85a20']]));
    ellipse(x, 2.6, 2.4, 0.8, 0.55, 'rgba(255,255,255,0.75)');
  });

  ICONS.bubble = (() => {
    const c = newCanvas(10, 10);
    const x = c.getContext('2d');
    const g = x.createRadialGradient(3.6, 3.4, 0.4, 5, 5, 4.4);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.6, 'rgba(180,238,250,0.18)');
    g.addColorStop(1, 'rgba(150,225,245,0.08)');
    x.fillStyle = g;
    x.beginPath(); x.arc(5, 5, 4.2, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(215,248,255,0.72)'; x.lineWidth = 0.7;
    x.beginPath(); x.arc(5, 5, 4.2, 0, Math.PI * 2); x.stroke();
    x.fillStyle = 'rgba(255,255,255,0.95)';
    x.beginPath(); x.ellipse(3.3, 2.9, 1.1, 0.65, -0.6, 0, Math.PI * 2); x.fill();
    return c;
  })();

  ICONS.sparkle = mkDecor(7, 7, (x) => {
    x.save();
    x.fillStyle = rg(x, 3.5, 3.5, 0.2, 3.6, [[0, '#ffffff'], [0.5, '#fff6c8'], [1, 'rgba(255,236,160,0)']]);
    x.beginPath();
    x.moveTo(3.5, 0.2); x.quadraticCurveTo(3.9, 3.1, 6.8, 3.5); x.quadraticCurveTo(3.9, 3.9, 3.5, 6.8);
    x.quadraticCurveTo(3.1, 3.9, 0.2, 3.5); x.quadraticCurveTo(3.1, 3.1, 3.5, 0.2);
    x.closePath(); x.fill();
    x.restore();
  });

  ICONS.starfish = mkDecor(13, 13, (x) => {
    const cx = 6.5, cy = 6.8, R = 5.6;
    x.save();
    x.translate(cx, cy);
    x.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 === 0 ? R : R * 0.42;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
    }
    x.closePath();
    x.fillStyle = radial(x, 0, 0, 0.5, R, [[0, '#ffd08a'], [0.55, '#ff9e52'], [1, '#d9682e']]);
    x.fill();
    x.strokeStyle = 'rgba(110,44,16,0.42)'; x.lineWidth = 0.5; x.stroke();
    const dots = [[1.4, 0.6], [-1.6, 0.6], [0.2, -2.0], [0.4, 2.2], [-2.8, -1.6], [2.8, -1.6]];
    for (const [dx, dy] of dots) { x.fillStyle = 'rgba(255,236,186,0.8)'; x.beginPath(); x.arc(dx, dy, 0.55, 0, Math.PI * 2); x.fill(); }
    x.restore();
  });

  ICONS.shell = mkDecor(11, 9, (x) => {
    x.beginPath();
    x.moveTo(1.2, 7.8);
    x.quadraticCurveTo(1.0, 3.4, 5.5, 1.6);
    x.quadraticCurveTo(10.0, 3.4, 9.8, 7.8);
    x.quadraticCurveTo(5.5, 8.8, 1.2, 7.8);
    x.closePath();
    x.fillStyle = lg(x, 2, 1.5, 9, 8.5, [[0, '#fff4e0'], [0.55, '#f3d8b0'], [1, '#cfa676']]);
    x.fill();
    x.strokeStyle = 'rgba(120,84,48,0.45)'; x.lineWidth = 0.5; x.stroke();
    for (let i = 0; i < 5; i++) {
      x.strokeStyle = 'rgba(170,126,80,0.42)'; x.lineWidth = 0.5;
      x.beginPath(); x.moveTo(5.5, 7.8); x.lineTo(1.8 + i * 1.85, 2.2); x.stroke();
    }
    ellipse(x, 3.4, 3.4, 1.2, 0.7, 'rgba(255,255,255,0.65)');
  });

  function radial(ctx, x, y, r0, r1, stops) {
    const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
    for (const [p, c] of stops) g.addColorStop(p, c);
    return g;
  }

  // ==================================================================
  // 额外精灵：夜光宝箱、自动喂食器、海草预览（3 倍分辨率，绘制时按逻辑尺寸缩放）
  // ==================================================================
  const EXTRA = {};

  EXTRA.chest = (() => {
    const c = newCanvas(28 * 3, 22 * 3);
    const x = c.getContext('2d');
    x.scale(3, 3);
    x.lineJoin = 'round';
    // 光晕宝箱：暖木 + 金边 + 发光宝石
    // 箱底
    x.fillStyle = lg(x, 3, 9, 25, 21, [[0, '#c98a52'], [0.5, '#9b6438'], [1, '#6d4224']]);
    x.beginPath(); x.roundRect(3.2, 8.6, 21.6, 11.6, 2.4); x.fill();
    x.strokeStyle = 'rgba(50,24,8,0.55)'; x.lineWidth = 0.7; x.stroke();
    // 箱盖弧形
    x.beginPath();
    x.moveTo(3.4, 9.2);
    x.quadraticCurveTo(3.4, 3.0, 14, 2.6);
    x.quadraticCurveTo(24.6, 3.0, 24.6, 9.2);
    x.closePath();
    x.fillStyle = lg(x, 4, 2.5, 22, 9.5, [[0, '#e0a568'], [0.5, '#b57742'], [1, '#8c5a30']]);
    x.fill();
    x.strokeStyle = 'rgba(50,24,8,0.55)'; x.lineWidth = 0.7; x.stroke();
    // 金色竖带
    for (const bx of [6.6, 19.2]) {
      x.fillStyle = lg(x, bx, 3, bx + 2.4, 20, [[0, '#fff0a8'], [0.45, '#f2c445'], [1, '#c8911e']]);
      x.fillRect(bx, 3.0, 2.2, 4.6);
      x.fillRect(bx, 8.6, 2.2, 11.4);
    }
    // 金边
    x.fillStyle = lg(x, 3, 8, 25, 10.6, [[0, '#ffe27a'], [0.5, '#f0b437'], [1, '#b67d18']]);
    x.beginPath(); x.roundRect(2.8, 8.4, 22.4, 2.3, 1.1); x.fill();
    // 锁扣 + 发光宝石
    x.fillStyle = '#f2c445';
    x.beginPath(); x.roundRect(11.6, 8.4, 4.8, 5.4, 1.4); x.fill();
    x.beginPath(); x.arc(14, 10.6, 1.5, 0, Math.PI * 2);
    x.fillStyle = rg(x, 13.6, 10.2, 0.2, 1.6, [[0, '#ffffff'], [0.5, '#a8f6ff'], [1, '#42c4e8']]);
    x.fill();
    // 高光
    x.strokeStyle = 'rgba(255,240,200,0.55)'; x.lineWidth = 0.8; x.lineCap = 'round';
    x.beginPath(); x.moveTo(6.4, 5.0); x.quadraticCurveTo(10.4, 3.2, 14.4, 3.2); x.stroke();
    // 四角小星光
    for (const [sx, sy, sr] of [[2.2, 3.0, 1.0], [25.8, 5.2, 0.9], [24.2, 19.0, 0.8]]) {
      x.fillStyle = 'rgba(255,244,190,0.9)';
      x.beginPath();
      x.moveTo(sx, sy - sr * 1.6); x.lineTo(sx + sr * 0.5, sy - sr * 0.4); x.lineTo(sx + sr * 1.6, sy);
      x.lineTo(sx + sr * 0.5, sy + sr * 0.4); x.lineTo(sx, sy + sr * 1.6); x.lineTo(sx - sr * 0.5, sy + sr * 0.4);
      x.lineTo(sx - sr * 1.6, sy); x.lineTo(sx - sr * 0.5, sy - sr * 0.4);
      x.closePath(); x.fill();
    }
    c.logicalW = 28; c.logicalH = 22;
    return c;
  })();

  EXTRA.feeder = (() => {
    const c = newCanvas(24 * 3, 18 * 3);
    const x = c.getContext('2d');
    x.scale(3, 3);
    x.lineJoin = 'round';
    // 顶部挂架
    x.fillStyle = '#3a566c';
    x.beginPath(); x.roundRect(9, 0, 6, 2.6, 1); x.fill();
    // 机身（奶白+薄荷绿圆角盒）
    x.fillStyle = lg(x, 3, 2, 21, 13, [[0, '#f4fbfb'], [0.5, '#cfe8e8'], [1, '#8fc0c4']]);
    x.beginPath(); x.roundRect(2.6, 2.2, 18.8, 10.6, 3.2); x.fill();
    x.strokeStyle = 'rgba(24,62,74,0.55)'; x.lineWidth = 0.7; x.stroke();
    // 透明储粮窗
    x.fillStyle = '#143647';
    x.beginPath(); x.roundRect(5.2, 4.6, 7.6, 5.4, 1.8); x.fill();
    x.save();
    x.beginPath(); x.roundRect(5.2, 4.6, 7.6, 5.4, 1.8); x.clip();
    x.fillStyle = lg(x, 5, 6, 12, 10, [[0, '#ffd78a'], [0.6, '#e3a04a'], [1, '#b8772e']]);
    x.beginPath(); x.ellipse(9, 10.6, 5.2, 3.0, 0, 0, Math.PI * 2); x.fill();
    // 粮粒
    for (const [px, py] of [[7.2, 8.8], [9.2, 9.8], [10.8, 8.4], [8.4, 10.4]]) {
      x.fillStyle = '#fff0c2'; x.beginPath(); x.arc(px, py, 0.55, 0, Math.PI * 2); x.fill();
    }
    x.restore();
    x.fillStyle = 'rgba(255,255,255,0.55)';
    x.beginPath(); x.ellipse(7.2, 5.8, 1.6, 0.5, -0.35, 0, Math.PI * 2); x.fill();
    // 指示灯
    x.fillStyle = '#9ff0b9'; x.beginPath(); x.arc(16.2, 6.2, 1.25, 0, Math.PI * 2); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.8)'; x.beginPath(); x.arc(15.8, 5.8, 0.45, 0, Math.PI * 2); x.fill();
    // 按钮/装饰线
    x.fillStyle = 'rgba(40,88,100,0.5)'; x.beginPath(); x.roundRect(14.8, 8.8, 3.6, 1.3, 0.65); x.fill();
    // 出料嘴 + 鱼食颗粒
    x.fillStyle = lg(x, 9, 12, 15, 16, [[0, '#6fa3ad'], [1, '#3d6e7e']]);
    x.beginPath(); x.roundRect(10.2, 12.2, 3.8, 2.8, 1.1); x.fill();
    x.fillStyle = '#0f2a36';
    x.beginPath(); x.roundRect(11.0, 14.2, 2.2, 1.3, 0.5); x.fill();
    for (const [px, py] of [[10.2, 16.2], [13.2, 17.0], [12.0, 15.6]]) {
      x.fillStyle = '#ffcf7a'; x.beginPath(); x.arc(px, py, 0.75, 0, Math.PI * 2); x.fill();
    }
    c.logicalW = 24; c.logicalH = 18;
    return c;
  })();

  EXTRA.kelpForest = mkDecor(34, 34, (x, w, h) => {
    // 柔和海底背景
    x.fillStyle = lg(x, 0, 0, 0, h, [[0, '#3f9ec0'], [0.55, '#1d6f96'], [1, '#0e4a6a']]);
    x.beginPath(); x.roundRect(0, 0, w, h, 4); x.fill();
    ellipse(x, 17, 3, 13, 2.2, 'rgba(190,245,255,0.28)');
    x.fillStyle = '#0a3a52';
    x.beginPath(); x.ellipse(17, 32.4, 18, 4.6, 0, 0, Math.PI * 2); x.fill();
    ribbonKelp(x, 8, 32, 10, 5, 4.2, '#8be896', '#2e9e6c', -1.6);
    ribbonKelp(x, 19, 32, 17.6, 3.4, 4.6, '#a2eea0', '#359c6a', 1.6);
    ribbonKelp(x, 28, 32, 27, 9, 3.6, '#6fe0d2', '#1f8f98', 1.2);
    ribbonKelp(x, 14, 32, 13.4, 15, 3.0, '#7fe0c0', '#229a86', -0.8);
  });

  // ==================================================================
  // 导出
  // ==================================================================
  window.AQSpritesLowPoly = {
    lowpoly: true,
    newCanvas,
    clamp,
    hash2,
    FISH,
    DECOR,
    ICONS,
    EXTRA,
    drawIcon(ctx, name, x, y) {
      const c = ICONS[name];
      if (c) ctx.drawImage(c, Math.round(x), Math.round(y));
    },
  };
})();
