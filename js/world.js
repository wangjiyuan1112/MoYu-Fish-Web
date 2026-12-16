/*
 * 摸鱼小缸 · 海洋世界
 * ------------------------------------------------------------------
 * 负责静态海水背景、沙地、光束、海草 / 海带、前景沙脊、明暗时段与玻璃质感。
 * 全部在 480×270 的逻辑画布上绘制，随后由 CSS 以像素化方式缩放。
 */
(function () {
  'use strict';

  const W = 480;
  const H = 270;
  const SP = window.AQSprites;
  const { Painter, clamp, hash2, newCanvas } = SP;

  const BASE_Y = 248; // 装饰与前景海草的基准落地点

  // 沙面曲线：小鱼不能游到沙子里，装饰则沿这条线摆放
  function sandTop(x) {
    return (
      217 +
      Math.sin(x * 0.019 + 0.7) * 3.0 +
      Math.sin(x * 0.043 + 2.1) * 2.1 +
      Math.sin(x * 0.011 + 4.0) * 1.2
    );
  }

  const BAYER = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ];

  function makeWater(ctx) {
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const stops = [
      [0, 66, 176, 192],
      [42, 42, 152, 178],
      [96, 25, 124, 158],
      [156, 15, 94, 136],
      [214, 11, 72, 112],
      [270, 7, 52, 90],
    ];
    const colors = []; // 预计算每行的基色
    for (let y = 0; y < H; y++) {
      let a = stops[0], b = stops[stops.length - 1];
      for (let i = 0; i < stops.length - 1; i++) {
        if (y >= stops[i][0] && y <= stops[i + 1][0]) {
          a = stops[i]; b = stops[i + 1]; break;
        }
      }
      const t = clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
      colors.push([a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]);
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const c = colors[y];
        // 左上方洒下的阳光
        const dx = (x - 95) / 300;
        const dy = (y + 50) / 300;
        const glow = Math.max(0, 1 - (dx * dx + dy * dy));
        // 右侧略深，形成体积感
        const side = clamp(1 - (x - 240) / 520, 0.78, 1.08);
        const bayer = BAYER[y & 3][x & 3] / 16 - 0.5;
        let r = (c[0] + glow * 46) * (0.9 + 0.1 * side);
        let g = (c[1] + glow * 34) * (0.92 + 0.08 * side);
        let b = c[2] + glow * 12;
        // 量化 + 有序抖动，得到细腻的像素色带
        const step = 7;
        const dith = bayer * 8;
        r = clamp(Math.round((r + dith) / step) * step, 0, 255);
        g = clamp(Math.round((g + dith) / step) * step, 0, 255);
        b = clamp(Math.round((b + dith) / step) * step, 0, 255);
        const i = (y * W + x) * 4;
        d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  function makeBackdropCache() {
    const c = newCanvas(W, H);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    makeWater(ctx);

    // ---------- 远景礁石剪影（雾蓝色，退到水里） ----------
    {
      const p = new Painter(W, H);
      const far1 = '#1b6f8f';
      const far2 = '#176586';
      const far3 = '#135a7c';
      // 远山
      p.poly([[0, 200], [22, 190], [46, 194], [70, 182], [96, 190], [120, 186], [150, 202], [190, 208], [240, 210], [292, 203], [332, 188], [356, 176], [386, 172], [414, 180], [440, 166], [460, 160], [480, 168], [480, 240], [0, 240]], (x, y) => {
        const h = hash2(x >> 1, y >> 1);
        if (y > 206 && h > 0.55) return far2;
        return far1;
      });
      // 远山受光面小点
      for (let i = 0; i < 70; i++) {
        const x = Math.floor(hash2(i, 5) * W);
        const y = 176 + Math.floor(hash2(i, 9) * 30);
        p.px(x, y, far2);
      }
      // 远处礁石坡
      p.poly([[0, 214], [24, 202], [48, 204], [72, 210], [102, 218], [150, 224], [0, 236]], far3);
      p.poly([[188, 224], [212, 215], [246, 212], [282, 218], [314, 226], [260, 234]], far2);
      p.poly([[332, 224], [358, 206], [382, 196], [404, 198], [426, 190], [452, 186], [480, 192], [480, 238], [330, 236]], (x, y) => (y < 204 ? far2 : far3));
      // 远处的枝状珊瑚剪影
      const farCoral = (bx, by, h, color) => {
        p.line(bx, by, bx, by - h, color, 2);
        p.line(bx, by - h * 0.45, bx - h * 0.28, by - h * 0.72, color, 2);
        p.line(bx, by - h * 0.55, bx + h * 0.3, by - h * 0.8, color, 2);
        p.line(bx - h * 0.28, by - h * 0.72, bx - h * 0.38, by - h, color, 2);
        p.line(bx + h * 0.3, by - h * 0.8, bx + h * 0.24, by - h * 1.1, color, 2);
        p.line(bx, by - h, bx - h * 0.1, by - h * 1.22, color, 2);
      };
      farCoral(66, 205, 24, far3);
      farCoral(400, 198, 26, far3);
      farCoral(462, 190, 22, far2);
      farCoral(174, 214, 15, far3);
      // 细碎远景点
      for (let i = 0; i < 90; i++) {
        const x = Math.floor(hash2(i, 21) * W);
        const y = 202 + Math.floor(hash2(i, 31) * 18);
        p.px(x, y, far1);
      }
      ctx.drawImage(p.canvas, 0, 0);
    }

    // ---------- 沙地 ----------
    {
      const img = ctx.getImageData(0, 0, W, H);
      const d = img.data;
      for (let x = 0; x < W; x++) {
        const top = Math.round(sandTop(x));
        for (let y = top; y < H; y++) {
          const dep = y - top;
          let r, g, b;
          if (dep <= 1) { r = 245; g = 222; b = 160; }
          else if (dep === 2) { r = 235; g = 204; b = 142; }
          else {
            // 从上到下的暖沙色
            const k = clamp(dep / 46, 0, 1);
            r = 227 - 44 * k;
            g = 192 - 54 * k;
            b = 125 - 42 * k;
            const bayer = BAYER[y & 3][x & 3] / 16 - 0.5;
            // 沙波纹明暗
            if (dep > 5 && dep < 30 && Math.sin(x * 0.045 + dep * 0.55 + Math.sin(x * 0.013) * 2) > 0.72) {
              r -= 14; g -= 16; b -= 14;
            }
            if (dep > 8 && dep < 26 && Math.sin(x * 0.03 - dep * 0.4 + 1.2) > 0.82) {
              r += 8; g += 8; b += 6;
            }
            r += bayer * 10; g += bayer * 10; b += bayer * 8;
          }
          const i = (y * W + x) * 4;
          d[i] = clamp(r, 0, 255);
          d[i + 1] = clamp(g, 0, 255);
          d[i + 2] = clamp(b, 0, 255);
          d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);

      // 沙粒与碎贝壳
      for (let i = 0; i < 420; i++) {
        const x = Math.floor(hash2(i, 41) * W);
        const top = sandTop(x);
        const y = Math.floor(top + 5 + hash2(i, 43) * (H - top - 5));
        if (y >= H) continue;
        const v = hash2(i, 47);
        if (v > 0.74) ctx.fillStyle = 'rgba(250,232,180,0.55)';
        else if (v > 0.42) ctx.fillStyle = 'rgba(166,120,72,0.46)';
        else ctx.fillStyle = 'rgba(214,172,112,0.6)';
        ctx.fillRect(x, y, v > 0.9 ? 2 : 1, 1);
      }

      // 小石子
      const pebble = (x, y, w, h, c1, c2) => {
        ctx.fillStyle = 'rgba(70,52,46,0.55)';
        ctx.fillRect(x - 1, y + h - 1, w + 2, 1);
        ctx.fillStyle = c1;
        ctx.fillRect(x, y, w, h);
        ctx.fillRect(x + 1, y - 1, w - 2, 1);
        ctx.fillStyle = c2;
        ctx.fillRect(x + 1, y, Math.max(1, w - 3), 1);
      };
      pebble(94, 253, 6, 3, '#9f8a7c', '#d8c3ac');
      pebble(100, 255, 4, 2, '#8f7b72', '#c7b29c');
      pebble(196, 252, 5, 3, '#a08b7c', '#d0bea8');
      pebble(271, 255, 4, 2, '#968176', '#cbb7a0');
      pebble(300, 257, 7, 3, '#8f7a70', '#c2ad98');
      pebble(352, 253, 4, 2, '#9a877d', '#d2bfa8');
      pebble(462, 254, 5, 3, '#8c7a72', '#c3b19c');
      pebble(46, 258, 5, 2, '#8f7c70', '#bfae9a');

      // 沙面上的小贝壳、海星
      ctx.drawImage(SP.ICONS.shell, 166, 246);
      ctx.drawImage(SP.ICONS.shell, 282, 236);
      ctx.drawImage(SP.ICONS.starfish, 298, 236);
      ctx.drawImage(SP.ICONS.shell, 370, 252);
    }

    // 细小的沙地阴影渐变（靠近底边更沉）
    const g = ctx.createLinearGradient(0, 228, 0, 270);
    g.addColorStop(0, 'rgba(20,40,70,0)');
    g.addColorStop(1, 'rgba(12,28,58,0.24)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 228, W, 42);

    return c;
  }

  // 前景沙脊：盖在鱼和装饰的脚下，制造景深
  function makeForegroundSand() {
    const c = newCanvas(W, H);
    const ctx = c.getContext('2d');
    for (let x = 0; x < W; x++) {
      const top = Math.round(261 + Math.sin(x * 0.045 + 0.4) * 2.2 + Math.sin(x * 0.02 + 1.3) * 1.5);
      for (let y = top; y < H; y++) {
        let col;
        if (y === top) col = '#e6c489';
        else if (y === top + 1) col = '#d3ad70';
        else col = y > 266 ? '#b48b5a' : '#c39b63';
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    for (let i = 0; i < 70; i++) {
      const x = Math.floor(hash2(i, 71) * W);
      const y = 263 + Math.floor(hash2(i, 73) * 7);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(247,229,180,0.6)' : 'rgba(120,86,56,0.45)';
      ctx.fillRect(x, y, 1, 1);
    }
    // 两角的小石头
    const rock = (x, y, w, h) => {
      ctx.fillStyle = SP.OUTLINE;
      ctx.fillRect(x - 1, y, w + 2, h + 1);
      ctx.fillRect(x, y - 1, w, 1);
      ctx.fillStyle = '#4c7a8f';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#7da9b9';
      ctx.fillRect(x + 1, y, Math.max(2, w - 3), 1);
      ctx.fillStyle = '#2f576e';
      ctx.fillRect(x + 1, y + h - 1, w - 1, 1);
    };
    rock(2, 260, 12, 7);
    rock(10, 263, 8, 5);
    rock(462, 261, 14, 7);
    rock(456, 264, 8, 4);
    return c;
  }

  const backdrop = makeBackdropCache();
  const foregroundSand = makeForegroundSand();

  // ------------------------------------------------------------------
  // 时段与光照
  // ------------------------------------------------------------------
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

  // ------------------------------------------------------------------
  // 远景光束、焦散、鱼群剪影
  // ------------------------------------------------------------------
  const rays = [
    { x: 26, w: 34, skew: 92, a: 0.075, sp: 0.33, ph: 0.2 },
    { x: 92, w: 20, skew: 74, a: 0.06, sp: 0.27, ph: 1.7 },
    { x: 150, w: 46, skew: 118, a: 0.05, sp: 0.22, ph: 3.1 },
    { x: 226, w: 24, skew: 86, a: 0.045, sp: 0.31, ph: 4.4 },
    { x: 300, w: 38, skew: 104, a: 0.035, sp: 0.19, ph: 5.2 },
  ];

  function drawLightRays(ctx, t, light) {
    const strength = light.day + light.dusk * 0.85 + light.night * 0.32;
    if (strength < 0.05) return;
    let col = [200, 247, 255];
    if (light.night > 0.5) col = [150, 190, 255];
    else if (light.dusk > 0.35) col = [255, 205, 150];
    ctx.save();
    for (const r of rays) {
      const sway = Math.sin(t * r.sp + r.ph) * 10;
      const alpha = r.a * strength * (0.72 + 0.28 * Math.sin(t * r.sp * 1.7 + r.ph));
      const g = ctx.createLinearGradient(0, 0, 0, 250);
      g.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${alpha})`);
      g.addColorStop(0.55, `rgba(${col[0]},${col[1]},${col[2]},${alpha * 0.45})`);
      g.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      const x0 = r.x + sway;
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0 + r.w, 0);
      ctx.lineTo(x0 + r.w + r.skew, 252);
      ctx.lineTo(x0 + r.skew, 252);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCaustics(ctx, t, light) {
    const a0 = light.day * 0.9 + light.dusk * 0.35;
    if (a0 < 0.06) return;
    ctx.save();
    for (let i = 0; i < 26; i++) {
      const speed = 4 + (i % 4) * 2.2;
      const x = ((i * 53 + t * speed) % 560) - 40;
      const y = 33 + ((i * 17) % 30) + Math.sin(t * 0.7 + i * 1.3) * 2.5;
      const w = 7 + ((i * 7) % 13);
      const a = (0.08 + 0.06 * Math.sin(t * 0.9 + i * 2.1)) * a0;
      ctx.fillStyle = `rgba(214,251,255,${Math.max(0, a)})`;
      ctx.fillRect(Math.round(x), Math.round(y), w, 1);
      if (i % 3 === 0) ctx.fillRect(Math.round(x) + 3, Math.round(y) + 1, Math.floor(w / 2), 1);
    }
    ctx.restore();
  }

  // 远景小鱼群：很淡的剪影，增加海水纵深
  const schools = [
    { dir: 1, y: 112, speed: 9, span: 150, phase: 0.0, count: 6, start: 0.25 },
    { dir: -1, y: 156, speed: 7, span: 190, phase: 0.3, count: 5, start: 0.62 },
    { dir: 1, y: 88, speed: 6, span: 130, phase: 0.7, count: 4, start: 0.8 },
  ];

  function drawFarSchools(ctx, t) {
    ctx.save();
    for (const s of schools) {
      const total = W + s.span + 60;
      const prog = ((t * s.speed + s.start * total) % total);
      const baseX = s.dir > 0 ? -s.span + prog : total - s.span - prog - 40;
      const baseY = s.y + Math.sin(t * 0.25 + s.phase) * 4;
      ctx.fillStyle = 'rgba(10,48,78,0.30)';
      for (let i = 0; i < s.count; i++) {
        const ox = i * 15 + (i % 2) * 5 + Math.sin(t * 0.8 + i) * 2;
        const oy = Math.sin(i * 1.7 + s.phase) * 6 + (i % 3) * 3;
        const x = Math.round(baseX + s.dir * ox);
        const y = Math.round(baseY + oy);
        if (x < -12 || x > W + 12) continue;
        ctx.fillRect(x, y, 6, 2);
        ctx.fillRect(x + 2, y - 1, 3, 4);
        ctx.fillRect(x - (s.dir > 0 ? 2 : -6), y - 1, 2, 1);
        ctx.fillRect(x - (s.dir > 0 ? 2 : -6), y + 2, 2, 1);
      }
    }
    ctx.restore();
  }

  // ------------------------------------------------------------------
  // 动态海水植物
  // ------------------------------------------------------------------
  const KELP_PALETTES = {
    green: { dark: '#0d3d47', deep: '#1b6b56', main: '#2f9a63', light: '#6fd17b', hi: '#a9e98a' },
    olive: { dark: '#1a3a2c', deep: '#2f6b3e', main: '#5c9e45', light: '#9bcf62', hi: '#cbea8b' },
    teal: { dark: '#0b3546', deep: '#14616b', main: '#249086', light: '#58c9ac', hi: '#9ae9cd' },
  };

  /** 高大摇曳的海带 */
  function drawKelp(ctx, t, baseX, baseY, height, phase, paletteName, thickness) {
    const pal = KELP_PALETTES[paletteName || 'green'];
    const th = thickness || 3;
    const step = 2;
    for (let s = 0; s <= height; s += step) {
      const k = s / height;
      const sway =
        (Math.sin(s * 0.055 - t * 1.25 + phase) * 10 + Math.sin(s * 0.027 + t * 0.75 + phase * 2.1) * 5.5) *
        Math.pow(k, 1.15);
      const cx = Math.round(baseX + sway);
      const y = Math.round(baseY - s);
      // 深色底
      ctx.fillStyle = pal.dark;
      ctx.fillRect(cx - Math.floor(th / 2) - 1, y, th + 2, step + 1);
      // 主色（带一点波浪明暗）
      const shade = Math.sin(s * 0.12 + phase) > 0.35 ? pal.light : pal.main;
      ctx.fillStyle = shade;
      ctx.fillRect(cx - Math.floor(th / 2), y, th, step);
      // 左侧亮边
      if (s % 4 === 0) {
        ctx.fillStyle = pal.hi;
        ctx.fillRect(cx - Math.floor(th / 2), y, 1, 1);
      }
      // 叶片
      const cyc = (s + Math.round(phase * 7)) % 26;
      if (s > 8 && cyc >= 4 && cyc < 15) {
        const dir = Math.floor((s + Math.round(phase * 3)) / 26) % 2 === 0 ? 1 : -1;
        const len = 5 + (cyc - 4);
        const leafSway = Math.round(Math.sin(t * 1.6 + s * 0.1 + phase) * 1.2);
        for (let j = 0; j < len; j++) {
          const lx = cx + dir * (Math.floor(th / 2) + j);
          const ly = y - 1 - Math.round(j * 0.45) + (j > 2 ? leafSway : 0) + (dir > 0 ? cyc - 4 : 0) * 0;
          const ly2 = y - Math.round(j * 0.3) + (j > len - 3 ? 1 : 0);
          ctx.fillStyle = pal.dark;
          ctx.fillRect(lx, ly + 1, 1, 2);
          ctx.fillStyle = j < len - 2 ? pal.main : pal.light;
          ctx.fillRect(lx, ly, 2, 2);
          ctx.fillStyle = j < 4 ? pal.light : pal.hi;
          ctx.fillRect(lx, ly, 1, 1);
          if (j > 2) ctx.fillRect(lx + 1, ly2, 1, 1);
        }
      }
    }
  }

  /** 前景小海草簇 */
  function drawSeagrass(ctx, t, baseX, baseY, count, height, phase, paletteName) {
    const pal = KELP_PALETTES[paletteName || 'green'];
    for (let b = 0; b < count; b++) {
      const off = b - (count - 1) / 2;
      const bx = baseX + Math.round(off * 3);
      const h = Math.round(height * (0.58 + hash2(b + Math.round(baseX), 17) * 0.5));
      const lean = off * 1.7;
      for (let s = 0; s <= h; s += 2) {
        const k = s / h;
        const sway = Math.sin(s * 0.16 - t * 1.8 + phase + b * 0.9) * (1.5 + 5 * k) * k + lean * k;
        const cx = Math.round(bx + sway);
        const y = Math.round(baseY - s);
        ctx.fillStyle = pal.dark;
        ctx.fillRect(cx - 1, y, 4, 3);
        ctx.fillStyle = k > 0.72 ? pal.light : (b % 2 === 0 ? pal.main : pal.deep);
        ctx.fillRect(cx, y, 2, 2);
        ctx.fillStyle = k > 0.5 ? pal.hi : pal.light;
        ctx.fillRect(cx, y, 1, 1);
      }
    }
  }

  /** 基础海带（始终存在）+ 装饰「海草森林」 */
  function drawBackPlants(ctx, t, decor) {
    // 左侧基础海带
    drawKelp(ctx, t, 16, 250, 74, 0.4, 'green', 3);
    drawKelp(ctx, t, 29, 252, 52, 2.2, 'teal', 3);
    drawSeagrass(ctx, t, 58, 248, 5, 20, 1.1, 'olive');
    // 右侧宝箱后的基础海草
    drawSeagrass(ctx, t, 406, 246, 4, 22, 0.4, 'olive');
    drawSeagrass(ctx, t, 466, 250, 4, 18, 2.0, 'green');

    if (decor && decor.kelp) {
      drawKelp(ctx, t, 7, 256, 132, 1.3, 'green', 4);
      drawKelp(ctx, t, 45, 252, 96, 3.6, 'olive', 3);
      drawKelp(ctx, t, 132, 248, 72, 5.0, 'teal', 3);
      drawKelp(ctx, t, 470, 258, 124, 2.7, 'teal', 4);
      drawKelp(ctx, t, 456, 250, 84, 0.9, 'green', 3);
    }
  }

  /** 最前景的海草（在鱼、装饰和前景沙脊之后绘制） */
  function drawFrontPlants(ctx, t) {
    drawSeagrass(ctx, t, 24, 268, 5, 22, 0.3, 'green');
    drawSeagrass(ctx, t, 178, 262, 4, 16, 1.6, 'olive');
    drawSeagrass(ctx, t, 286, 263, 4, 15, 2.7, 'teal');
    drawSeagrass(ctx, t, 454, 268, 5, 22, 1.2, 'green');
    drawSeagrass(ctx, t, 402, 262, 3, 13, 0.8, 'olive');
  }

  // ------------------------------------------------------------------
  // 水面明暗罩层、玻璃质感与边框
  // ------------------------------------------------------------------
  /** 黄昏暖色只染背景与远景（在画小鱼之前调用）：鱼群保持原色，橙黄色鱼不再糊进黄昏里 */
  function drawDuskTint(ctx, light, t) {
    if (light.dusk <= 0.01) return;
    ctx.save();
    const d = light.dusk;
    // 减弱后的暖橙正片叠底：只罩背景层，不再把鱼一起染橙
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `rgb(${Math.round(255 - 2 * d)},${Math.round(244 - 40 * d)},${Math.round(230 - 52 * d)})`;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    const g = ctx.createLinearGradient(0, 0, 260, 170);
    g.addColorStop(0, `rgba(255,170,98,${0.16 * d})`);
    g.addColorStop(0.55, `rgba(255,142,100,${0.06 * d})`);
    g.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawLighting(ctx, light, t) {
    ctx.save();
    if (light.night > 0.01) {
      const n = light.night;
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = `rgb(${Math.round(255 - 92 * n)},${Math.round(245 - 82 * n)},${Math.round(255 - 30 * n)})`;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      // 月光清辉（右上角的冷色光晕）
      const g = ctx.createRadialGradient(360, -10, 10, 360, -10, 320);
      g.addColorStop(0, `rgba(130,180,255,${0.26 * n})`);
      g.addColorStop(0.5, `rgba(90,140,235,${0.08 * n})`);
      g.addColorStop(1, 'rgba(40,80,180,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // 夜色压暗底部
      const v = ctx.createLinearGradient(0, 180, 0, H);
      v.addColorStop(0, 'rgba(4,10,32,0)');
      v.addColorStop(1, `rgba(4,10,32,${0.36 * n})`);
      ctx.fillStyle = v;
      ctx.fillRect(0, 150, W, H - 150);
    } else {
      // 白天：极淡的四周暗角，让视觉聚焦中心
      const g = ctx.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 330);
      g.addColorStop(0, 'rgba(4,20,42,0)');
      g.addColorStop(1, 'rgba(4,20,42,0.22)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  function drawGlass(ctx, t, light) {
    ctx.save();
    // 鱼缸玻璃上的斜向反光
    const sheen = light.night > 0.5 ? 0.028 : 0.05;
    ctx.fillStyle = `rgba(220,250,255,${sheen})`;
    ctx.beginPath();
    ctx.moveTo(36, 28); ctx.lineTo(66, 28); ctx.lineTo(6, 190); ctx.lineTo(6, 148); ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgba(220,250,255,${sheen * 0.7})`;
    ctx.beginPath();
    ctx.moveTo(76, 28); ctx.lineTo(86, 28); ctx.lineTo(18, 252); ctx.lineTo(8, 252); ctx.closePath(); ctx.fill();
    ctx.fillStyle = `rgba(220,250,255,${sheen * 0.45})`;
    ctx.beginPath();
    ctx.moveTo(390, 28); ctx.lineTo(410, 28); ctx.lineTo(344, 250); ctx.lineTo(324, 250); ctx.closePath(); ctx.fill();

    // 水面的波动亮边（贴在顶部 HUD 下缘一点点）
    for (let i = 0; i < 8; i++) {
      const x = ((i * 67 + t * 9) % 540) - 30;
      const a = 0.05 + 0.035 * Math.sin(t * 1.3 + i);
      ctx.fillStyle = `rgba(215,250,255,${Math.max(0.015, a)})`;
      ctx.fillRect(Math.round(x), 30 + (i % 2), 28 + (i % 3) * 10, 1);
    }

    // 像素描边：深色外框 + 内侧高光/暗边
    ctx.fillStyle = 'rgba(12,20,38,0.96)';
    ctx.fillRect(0, 0, W, 1); ctx.fillRect(0, H - 1, W, 1); ctx.fillRect(0, 0, 1, H); ctx.fillRect(W - 1, 0, 1, H);
    ctx.fillStyle = 'rgba(4,20,36,0.9)';
    ctx.fillRect(1, 1, W - 2, 1); ctx.fillRect(1, H - 2, W - 2, 1); ctx.fillRect(1, 1, 1, H - 2); ctx.fillRect(W - 2, 1, 1, H - 2);
    ctx.fillStyle = 'rgba(170,240,248,0.30)';
    ctx.fillRect(3, 2, W - 6, 1);
    ctx.fillStyle = 'rgba(10,30,52,0.55)';
    ctx.fillRect(3, H - 3, W - 6, 1);
    ctx.restore();
  }

  // ==================================================================
  // 缸体：玻璃缸口、木质顶梁 / 立柱 / 底柜
  // ------------------------------------------------------------------
  // 逻辑画布仍为 480×270；水面只画在 TANK_VIEW 这块「玻璃口」里，
  // 其余像素都是缸体。以后做「换缸」只要往 TANKS 里加一套样式，
  // drawTank 会自动套用，玩法坐标（TANK_VIEW）保持不变。
  // ==================================================================
  const TANK_VIEW = { x: 10, y: 26, w: 460, h: 224 };

  // 一套缸体样式 = 名称 + 描述 + 形状 + 调色板；形状（shape）决定画法，调色板决定配色
  const TANKS = {
    classic: {
      id: 'classic',
      shape: 'wood',
      name: '原木小缸',
      price: 0,
      desc: '暖色原木缸体，黄铜包边与小鱼铜徽，最经典的摸鱼起点。',
      pal: {
        outline: '#081521',
        woodHi: '#e2b077',
        woodLit: '#bf8450',
        wood: '#8a5430',
        woodShade: '#6e4126',
        woodDeep: '#553320',
        woodDark: '#3a2114',
        woodFoot: '#1d110b',
        brassHi: '#ffe08a',
        brass: '#d99b2e',
        brassLo: '#96621a',
        glassHi: '#d9f8ff',
        glass: '#63bdd4',
        glassLo: '#1e5f76',
        glassDark: '#0a2839',
        plaque: '#0d2c3e',
      },
    },
    glass: {
      id: 'glass',
      shape: 'glass',
      name: '超白玻璃缸',
      price: 128,
      desc: '通透的无框超白玻璃，细窄缸沿与淡青水光，干净清亮。',
      pal: {
        outline: '#0a2233',
        glassHi: '#f4feff',
        glassLit: '#c4f2fa',
        glass: '#8cdcec',
        glassMid: '#4ba9be',
        glassLo: '#2b7f95',
        glassDeep: '#15566b',
        glassDark: '#0c394b',
        seam: '#89cfdb',
        silicone: '#0c2d3c',
        mat: '#16394c',
        matHi: '#2a586e',
        matLo: '#0d2534',
        label: '#e8fbff',
      },
    },
    modern: {
      id: 'modern',
      shape: 'modern',
      name: '现代缸',
      price: 268,
      desc: '哑光石墨极简缸框，暖白 LED 灯条配浅灰推拉门底柜。',
      pal: {
        outline: '#070c12',
        frameHi: '#56616d',
        frameLit: '#39434e',
        frame: '#262e37',
        frameShade: '#1a2028',
        frameDeep: '#11161c',
        frameDark: '#0a0e13',
        ledCore: '#fffbe8',
        led: '#ffe7a6',
        ledGlow: 'rgba(255,226,150,0.20)',
        trimHi: '#d7dde2',
        trim: '#9aa4ad',
        trimLo: '#5f6a74',
        cabinetHi: '#eceff1',
        cabinet: '#d6dbe0',
        cabinetLo: '#aab3bb',
        cabinetDark: '#7d8791',
        seam: '#8c96a0',
        glassHi: '#dcf8ff',
        glass: '#6cc4da',
        glassLo: '#1f6076',
        glassDark: '#0a2839',
        accent: '#ffd76a',
      },
    },
    electronic: {
      id: 'electronic',
      shape: 'electronic',
      name: '电子缸',
      price: 520,
      desc: '曜石黑机身配冰蓝与品红霓虹灯带，顶部带水质监测屏。',
      pal: {
        outline: '#03060c',
        metalHi: '#3c4c66',
        metalLit: '#233149',
        metal: '#131e30',
        metalShade: '#0c1422',
        metalDeep: '#070c16',
        metalDark: '#04070d',
        neon: '#46f2ff',
        neonHi: '#c8fbff',
        neonLo: '#1689a8',
        neon2: '#ff55d8',
        neon2Hi: '#ffc4f2',
        screen: '#061c26',
        screenLit: '#0b303e',
        screenLine: '#52f2ff',
        amber: '#ffcf5a',
        glassHi: '#d9f8ff',
        glass: '#63bdd4',
        glassLo: '#1e5f76',
        glassDark: '#0a2839',
      },
    },
  };

  const tankLayers = new Map();

  /** 非木质缸体：超白玻璃缸 / 现代缸 / 电子缸（同一套玻璃口几何，不同框体画法） */
  function buildAltTank(g, R, P, shape, V) {
    const W_ = W;
    R(0, 0, W_, H, P.outline);

    if (shape === 'glass') {
      // ============ 超白玻璃缸：整圈通透玻璃边 + 细窄底垫 ============
      // 顶部玻璃缸沿
      R(1, 1, W_ - 2, 1, P.glassHi);
      R(1, 2, W_ - 2, 1, P.glassLit);
      R(1, 3, W_ - 2, 1, P.glass);
      R(1, 4, W_ - 2, 6, P.glassMid);
      R(1, 10, W_ - 2, 4, P.glassLo);
      // 玻璃里的折射亮纹
      for (let i = 0; i < 30; i++) {
        const x = 6 + Math.floor(hash2(i, 401) * (W_ - 80));
        const y = 4 + Math.floor(hash2(i, 403) * 9);
        const len = 14 + Math.floor(hash2(i, 407) * 56);
        R(x, y, len, 1, i % 3 === 0 ? P.glassHi : i % 3 === 1 ? P.glassLit : P.glassMid);
      }
      R(1, 14, W_ - 2, 1, P.glassHi);      // 缸沿倒角高光
      R(1, 15, W_ - 2, 1, P.glass);
      R(1, 16, W_ - 2, 3, P.glassLo);
      R(1, 19, W_ - 2, 2, P.glassDeep);
      R(1, 21, W_ - 2, 1, P.glassLit);     // 内沿反光
      R(1, 22, W_ - 2, 3, P.glassDeep);
      R(0, 25, W_, 1, P.outline);
      // 中央激光蚀刻小浪纹
      const cx = 240;
      R(cx - 22, 8, 44, 1, 'rgba(244,254,255,0.45)');
      for (let i = 0; i < 4; i++) {
        const wx = cx - 16 + i * 9;
        R(wx, 11, 5, 1, P.glassHi);
        R(wx + 4, 10, 4, 1, P.glassHi);
        R(wx + 7, 11, 2, 1, P.glassLit);
      }

      // 左右玻璃立柱
      const pillarL = (x0, flip) => {
        const P2 = flip ? [P.glassDeep, P.glassLo, P.glassMid, P.glass, P.glassLit, P.glassHi] : [P.glassHi, P.glassLit, P.glass, P.glassMid, P.glassLo, P.glassDeep];
        R(x0, 0, 1, H, P.outline);
        R(x0 + 1, 0, 1, H, P2[0]);
        R(x0 + 2, 0, 1, H, P2[1]);
        R(x0 + 3, 0, 2, H, P2[2]);
        R(x0 + 5, 0, 2, H, P2[3]);
        R(x0 + 7, 0, 1, H, P2[4]);
        R(x0 + 8, 0, 1, H, P2[5]);
        R(x0 + 9, 0, 1, H, P2[4]);
      };
      pillarL(0, false);
      pillarL(V.x + V.w - 1, true);
      R(W_ - 1, 0, 1, H, P.outline);
      // 玻璃柱上的断续水光反射
      for (let y = 28; y < V.y + V.h; y++) {
        for (const xx of [2, 5, 8, V.x + V.w + 1, V.x + V.w + 4, V.x + V.w + 7]) {
          const n = hash2(y, xx * 3 + 9);
          if (n > 0.86) R(xx, y, 1, 1, P.glassHi);
          else if (n > 0.78) R(xx, y, 1, 1, P.glassLit);
          else if (n < 0.05) R(xx, y, 1, 1, P.glassDeep);
        }
      }

      // 底座：薄玻璃底 + 深青底垫
      R(0, 250, W_, 1, P.glassHi);
      R(0, 251, W_, 1, P.glassLit);
      R(0, 252, W_, 1, P.glass);
      R(0, 253, W_, 1, P.glassLo);
      R(0, 254, W_, 1, P.silicone);
      R(0, 255, W_, 1, P.silicone);
      R(1, 256, W_ - 2, 1, P.matHi);
      R(1, 257, W_ - 2, 9, P.mat);
      R(1, 266, W_ - 2, 2, P.matLo);
      R(0, 268, W_, 1, P.outline);
      R(0, 269, W_, 1, P.outline);
      R(0, 256, 1, 13, P.outline);
      R(W_ - 1, 256, 1, 13, P.outline);
      // 底垫细水波刻线
      for (let i = 0; i < 7; i++) {
        const lx = 40 + i * 64;
        R(lx, 261, 18, 1, 'rgba(140,220,236,0.34)');
        R(lx + 15, 260, 8, 1, 'rgba(244,254,255,0.36)');
      }
      // 四角玻璃垫脚
      for (const bx of [10, W_ - 22]) {
        R(bx, 262, 12, 4, P.silicone);
        R(bx + 1, 262, 10, 1, P.glassLo);
      }
      return;
    }

    if (shape === 'modern') {
      // ============ 现代缸：哑光石墨框 + 顶部暖白 LED + 浅灰推拉门底柜 ============
      // 顶梁
      R(1, 1, W_ - 2, 1, P.frameHi);
      R(1, 2, W_ - 2, 1, P.frameLit);
      R(1, 3, W_ - 2, 16, P.frame);
      R(1, 3, W_ - 2, 1, 'rgba(255,255,255,0.06)');
      // LED 灯槽
      R(44, 5, W_ - 88, 9, P.frameDark);
      R(44, 5, W_ - 88, 1, P.frameDeep);
      R(46, 6, W_ - 92, 1, P.frameDeep);
      R(48, 8, W_ - 96, 2, P.ledCore);
      R(48, 7, W_ - 96, 1, P.led);
      R(48, 10, W_ - 96, 1, 'rgba(255,231,166,0.50)');
      R(48, 11, W_ - 96, 1, 'rgba(255,231,166,0.20)');
      R(48, 6, W_ - 96, 1, 'rgba(255,250,235,0.16)');
      // 灯槽两端金属端盖
      R(40, 4, 5, 11, P.frameDeep);
      R(40, 4, 5, 1, P.frameHi);
      R(41, 5, 3, 9, P.frameLit);
      R(W_ - 45, 4, 5, 11, P.frameDeep);
      R(W_ - 45, 4, 5, 1, P.frameHi);
      R(W_ - 44, 5, 3, 9, P.frameLit);
      // 拉丝铝饰条
      R(1, 17, W_ - 2, 1, P.trimHi);
      R(1, 18, W_ - 2, 1, P.trim);
      R(1, 19, W_ - 2, 1, P.trimLo);
      // 顶梁下沿
      R(1, 20, W_ - 2, 4, P.frameShade);
      R(1, 22, W_ - 2, 1, P.frameDeep);
      R(1, 24, W_ - 2, 1, P.frameDark);
      R(0, 25, W_, 1, P.outline);
      // 顶部铜色小铭牌（中央偏上）
      R(232, 21, 16, 2, P.trim);
      R(234, 21, 12, 1, P.accent);

      // 左右立柱
      const side = (x0, flip) => {
        const k = flip ? -1 : 1;
        R(x0, 0, 10, H, P.frame);
        R(x0, 0, 1, H, P.outline);
        R(x0 + (flip ? 8 : 1), 0, 1, H, P.frameHi);
        R(x0 + (flip ? 7 : 2), 0, 1, H, P.frameLit);
        R(x0 + (flip ? 4 : 5), 0, 1, H, P.frameShade);
        R(x0 + (flip ? 3 : 6), 0, 1, H, P.frameDeep);
        R(x0 + (flip ? 1 : 8), 0, 1, H, P.trimLo);
        R(x0 + (flip ? 0 : 9), 0, 1, H, P.glassMid);
        // 细拉丝高光
        for (let y = 2; y < H - 2; y += 7) {
          const n = hash2(y, x0 + k * 3 + 17);
          if (n > 0.5) R(x0 + (flip ? 6 : 3), y, 1, 3, 'rgba(160,178,194,0.28)');
        }
      };
      side(0, false);
      side(W_ - 10, true);

      // 底柜：玻璃底边 + 铝条 + 浅灰推拉门
      R(0, 250, W_, 1, P.glassHi);
      R(0, 251, W_, 1, P.glass);
      R(0, 252, W_, 1, P.glassLo);
      R(0, 253, W_, 1, P.glassDark);
      R(0, 254, W_, 1, P.trimHi);
      R(0, 255, W_, 1, P.trimLo);
      R(1, 256, W_ - 2, 1, P.cabinetHi);
      R(1, 257, W_ - 2, 8, P.cabinet);
      R(1, 265, W_ - 2, 1, P.cabinetLo);
      R(1, 266, W_ - 2, 1, P.cabinetDark);
      R(1, 267, W_ - 2, 2, P.frameDeep);
      R(0, 268, W_, 1, P.outline);
      R(0, 269, W_, 1, P.outline);
      R(0, 256, 1, 13, P.outline);
      R(W_ - 1, 256, 1, 13, P.outline);
      // 推拉门缝与嵌入式拉手
      for (const sx of [154, 326]) {
        R(sx, 257, 1, 9, P.seam);
        R(sx + 1, 257, 1, 9, 'rgba(255,255,255,0.5)');
      }
      // 门板拉手凹槽（两扇门靠中缝）
      R(140, 260, 8, 2, P.cabinetDark);
      R(140, 260, 8, 1, P.seam);
      R(332, 260, 8, 2, P.cabinetDark);
      R(332, 260, 8, 1, P.seam);
      // 柜脚暗影
      R(14, 266, 18, 2, P.frameDark);
      R(W_ - 32, 266, 18, 2, P.frameDark);
      return;
    }

    // ============ 电子缸：曜石黑金属 + 冰蓝 / 品红霓虹灯带 + 顶部监测屏 ============
    {
      R(1, 1, W_ - 2, 1, P.metalHi);
      R(1, 2, W_ - 2, 1, P.metalLit);
      R(1, 3, W_ - 2, 17, P.metal);
      R(1, 3, W_ - 2, 1, 'rgba(255,255,255,0.05)');
      R(1, 19, W_ - 2, 1, P.metalShade);
      R(1, 20, W_ - 2, 3, P.metalDeep);
      // 霓虹灯带（横贯顶梁下沿）
      R(10, 16, W_ - 20, 1, 'rgba(70,242,255,0.26)');
      R(10, 17, W_ - 20, 1, P.neonHi);
      R(10, 18, W_ - 20, 1, P.neon);
      R(10, 19, W_ - 20, 1, P.neonLo);
      for (let i = 0; i < 22; i++) {
        const x = 16 + Math.floor(hash2(i, 501) * (W_ - 60));
        R(x, 17, 2 + Math.floor(hash2(i, 503) * 5), 1, 'rgba(3,10,18,0.55)');
      }
      // 顶部监测屏
      R(206, 4, 68, 11, P.outline);
      R(207, 5, 66, 9, P.metalLit);
      R(209, 6, 62, 7, P.screen);
      R(210, 6, 60, 1, P.screenLit);
      // 屏内波形线
      for (let i = 0; i < 26; i++) {
        const yy = 9 + Math.round(Math.sin(i * 0.85) * 1.8);
        R(212 + i, yy, 2, 1, i % 5 === 0 ? P.neon2Hi : P.screenLine);
      }
      R(249, 7, 2, 2, P.amber);
      R(252, 7, 2, 2, P.neon);
      R(255, 7, 2, 2, P.neon2);
      // 屏两侧品红指示灯
      R(198, 9, 4, 2, P.neon2);
      R(198, 8, 4, 1, 'rgba(255,85,216,0.35)');
      R(278, 9, 4, 2, P.neon2);
      R(278, 8, 4, 1, 'rgba(255,85,216,0.35)');
      R(0, 25, W_, 1, P.outline);

      // 左右立柱：黑金属 + 内侧霓虹竖条
      const side = (x0, flip) => {
        R(x0, 0, 10, H, P.metal);
        R(x0, 0, 1, H, P.outline);
        R(x0 + (flip ? 8 : 1), 0, 1, H, P.metalHi);
        R(x0 + (flip ? 7 : 2), 0, 1, H, P.metalLit);
        R(x0 + (flip ? 5 : 4), 0, 1, H, P.metalShade);
        R(x0 + (flip ? 4 : 5), 0, 1, H, P.metalDeep);
        const nx = x0 + (flip ? 1 : 8);
        R(nx, 0, 1, H, P.neonLo);
        R(x0 + (flip ? 0 : 9), 0, 1, H, P.neon);
        R(x0 + (flip ? 0 : 9), 0, 1, H, 'rgba(200,251,255,0.35)');
        // 霓虹分段断点
        for (let y = 30; y < H - 10; y += 18) {
          R(x0 + (flip ? 0 : 9), y, 1, 2, P.metalDeep);
          R(nx, y + 7, 1, 2, 'rgba(70,242,255,0.30)');
        }
        // 立柱装饰指示灯
        for (const y of [60, 120, 180, 232]) {
          R(x0 + (flip ? 4 : 5), y, 2, 2, y === 120 ? P.neon2 : P.amber);
        }
      };
      side(0, false);
      side(W_ - 10, true);

      // 底座：金属底梁 + 散热格栅 + 底部霓虹
      R(0, 250, W_, 1, P.glassHi);
      R(0, 251, W_, 1, P.glass);
      R(0, 252, W_, 1, P.glassLo);
      R(0, 253, W_, 1, P.glassDark);
      R(0, 254, W_, 1, P.metalHi);
      R(0, 255, W_, 1, P.metalLit);
      R(1, 256, W_ - 2, 9, P.metal);
      R(1, 256, W_ - 2, 1, 'rgba(255,255,255,0.04)');
      R(1, 265, W_ - 2, 1, P.metalShade);
      // 散热格栅
      for (let i = 0; i < 20; i++) {
        const gx = 34 + i * 21;
        R(gx, 259, 13, 1, P.metalDeep);
        R(gx, 261, 13, 1, P.metalDeep);
        R(gx, 263, 13, 1, P.metalShade);
      }
      // 底部霓虹灯带
      R(20, 265, W_ - 40, 1, 'rgba(70,242,255,0.30)');
      R(20, 266, W_ - 40, 1, P.neon);
      R(20, 267, W_ - 40, 1, P.neonLo);
      R(20, 268, W_ - 40, 1, 'rgba(70,242,255,0.20)');
      // 两侧品红装饰块
      for (const bx of [6, W_ - 22]) {
        R(bx, 257, 16, 6, P.metalDeep);
        R(bx + 1, 258, 14, 1, P.neon2);
        R(bx + 1, 259, 14, 1, P.neon2Hi);
        R(bx + 1, 260, 8, 1, P.neon2);
      }
      R(0, 268, W_, 1, P.outline);
      R(0, 269, W_, 1, P.outline);
      R(0, 256, 1, 13, P.outline);
      R(W_ - 1, 256, 1, 13, P.outline);
    }
  }

  /** 预渲染静态缸体（透明区域即玻璃口），每套样式只生成一次 */
  function buildTankLayer(style) {
    const c = newCanvas(W, H);
    const g = c.getContext('2d');
    const P = style.pal;
    const V = TANK_VIEW;
    const R = (x, y, w, h, col) => {
      if (!col || w <= 0 || h <= 0) return;
      g.fillStyle = col;
      g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    };
    const shape = style.shape || 'wood';
    if (shape !== 'wood') {
      buildAltTank(g, R, P, shape, V);
      g.clearRect(V.x, V.y, V.w, V.h);
      return c;
    }

    // 先整张铺成描边色，最后再挖出玻璃口
    R(0, 0, W, H, P.outline);

    // ---------------- 左右立柱（x 0..9 / 470..479） ----------------
    {
      // 左柱（受光面）
      R(0, 0, 1, H, P.outline);
      R(1, 0, 1, H, P.woodHi);
      R(2, 0, 1, H, P.woodLit);
      R(3, 0, 3, H, P.wood);
      R(6, 0, 1, H, P.woodShade);
      R(7, 0, 1, H, P.woodDeep);
      R(8, 0, 1, H, P.glassHi);
      R(9, 0, 1, H, P.glassLo);
      // 左柱木纹
      for (let i = 0; i < 30; i++) {
        const y = 30 + Math.floor(hash2(i, 201) * 214);
        const x = 3 + Math.floor(hash2(i, 203) * 2);
        const len = Math.min(6 - x, 3 + Math.floor(hash2(i, 205) * 6));
        R(x, y, len, 1, i % 2 ? P.woodShade : 'rgba(226,176,119,0.32)');
      }
      // 左柱黄铜螺钉
      for (const y of [72, 138, 204]) {
        R(3, y, 2, 2, P.brass);
        R(3, y, 1, 1, P.brassHi);
        R(4, y + 1, 1, 1, P.brassLo);
      }
      // 玻璃竖边的断续反光
      for (let y = 28; y < V.y + V.h; y++) {
        const n = hash2(y, 7);
        if (n > 0.84) R(8, y, 1, 1, P.glass);
        else if (n > 0.74) R(8, y, 1, 1, '#f2fdff');
        if (hash2(y, 13) > 0.8) R(9, y, 1, 1, P.glassDark);
      }

      // 右柱（背光面）
      R(V.x + V.w, 0, 1, H, P.glassLo);
      R(V.x + V.w + 1, 0, 1, H, P.glassHi);
      R(V.x + V.w + 2, 0, 1, H, P.woodDeep);
      R(V.x + V.w + 3, 0, 1, H, P.woodShade);
      R(V.x + V.w + 4, 0, 3, H, P.wood);
      R(V.x + V.w + 7, 0, 1, H, P.woodShade);
      R(V.x + V.w + 8, 0, 1, H, P.woodDeep);
      R(W - 1, 0, 1, H, P.outline);
      R(V.x + V.w + 4, 0, 3, H, 'rgba(20,10,6,0.14)');
      // 右柱木纹
      for (let i = 0; i < 30; i++) {
        const y = 30 + Math.floor(hash2(i, 251) * 214);
        const x = V.x + V.w + 4 + Math.floor(hash2(i, 253) * 2);
        const len = Math.min(V.x + V.w + 7 - x, 3 + Math.floor(hash2(i, 255) * 6));
        R(x, y, len, 1, i % 2 ? 'rgba(40,22,12,0.45)' : 'rgba(200,150,100,0.22)');
      }
      // 右柱黄铜螺钉
      for (const y of [72, 138, 204]) {
        R(W - 5, y, 2, 2, P.brass);
        R(W - 5, y, 1, 1, P.brassHi);
        R(W - 4, y + 1, 1, 1, P.brassLo);
      }
      // 右侧玻璃竖边反光
      for (let y = 28; y < V.y + V.h; y++) {
        const n = hash2(y, 23);
        if (n > 0.86) R(V.x + V.w + 1, y, 1, 1, P.glass);
        else if (n > 0.78) R(V.x + V.w + 1, y, 1, 1, '#f2fdff');
        if (hash2(y, 29) > 0.82) R(V.x + V.w, y, 1, 1, P.glassDark);
      }
    }

    // ---------------- 顶部木质灯梁（y 0..25） ----------------
    {
      R(0, 0, W, 1, P.outline);
      R(1, 1, W - 2, 1, P.woodHi);
      R(1, 2, W - 2, 1, P.woodLit);
      R(1, 3, W - 2, 1, P.woodLit);
      R(1, 4, W - 2, 13, P.wood); // y 4..16
      R(1, 4, W - 2, 1, 'rgba(255,228,186,0.10)');

      // 木板拼缝
      for (const x of [136, 200, 264, 328]) {
        R(x, 4, 1, 13, P.woodShade);
        R(x + 1, 4, 1, 13, 'rgba(240,196,146,0.12)');
      }
      // 木纹
      for (let i = 0; i < 44; i++) {
        const x = 6 + Math.floor(hash2(i, 91) * (W - 40));
        const y = 5 + Math.floor(hash2(i, 93) * 10);
        const len = 5 + Math.floor(hash2(i, 97) * 14);
        R(x, y, len, 1, i % 3 === 0 ? 'rgba(232,184,132,0.20)' : 'rgba(56,30,15,0.36)');
      }
      R(1, 17, W - 2, 1, P.woodShade);
      R(1, 18, W - 2, 1, P.woodDeep);
      // 黄铜装饰条
      R(1, 19, W - 2, 1, P.brassHi);
      R(1, 20, W - 2, 1, P.brass);
      R(1, 21, W - 2, 1, P.brassLo);
      // 灯梁底面与下沿描边
      R(1, 22, W - 2, 3, P.woodDark);
      R(1, 22, W - 2, 1, 'rgba(0,0,0,0.25)');
      R(0, 25, W, 1, P.outline);

      // 中央铜质小鱼徽章
      const cx = 240;
      R(cx - 17, 7, 34, 12, 'rgba(24,12,6,0.42)');
      R(cx - 18, 5, 36, 1, P.brassHi);
      R(cx - 20, 6, 40, 1, P.brassHi);
      R(cx - 21, 7, 42, 8, P.brass);
      R(cx - 20, 15, 40, 1, P.brassLo);
      R(cx - 18, 16, 36, 1, P.brassLo);
      R(cx - 21, 7, 1, 8, P.brassHi);
      R(cx + 20, 7, 1, 8, P.brassLo);
      // 内嵌水色面板
      R(cx - 17, 8, 34, 6, P.plaque);
      R(cx - 16, 8, 32, 1, 'rgba(140,215,235,0.24)');
      // 金色小鱼（朝左，尾巴分叉）
      R(cx - 5, 9, 8, 4, P.brassHi);
      R(cx - 6, 10, 1, 2, P.brassHi);
      R(cx - 4, 9, 5, 1, '#fff3c0');
      R(cx - 4, 12, 6, 1, P.brass);
      R(cx - 4, 10, 1, 1, P.plaque); // 眼睛
      R(cx - 1, 10, 1, 2, P.brass); // 鳃线
      R(cx + 3, 9, 1, 4, P.brass);
      R(cx + 4, 8, 1, 6, P.brass);
      R(cx + 5, 8, 1, 2, P.brassHi);
      R(cx + 5, 12, 1, 2, P.brass);
      // 面板上的两粒气泡
      R(cx - 10, 9, 1, 1, '#8fe6f2');
      R(cx - 12, 12, 1, 1, '#6fc7dd');
    }

    // ---------------- 底座：玻璃底边 + 原木底柜（y 250..269） ----------------
    {
      // 玻璃底边
      R(0, 250, W, 1, P.glassHi);
      R(0, 251, W, 1, P.glass);
      R(0, 252, W, 1, P.glassLo);
      R(0, 253, W, 1, P.glassDark);
      // 底边断续反光
      for (let i = 0; i < 12; i++) {
        const x = 12 + Math.floor(hash2(i, 301) * (W - 70));
        R(x, 250, 10 + Math.floor(hash2(i, 303) * 26), 1, i % 2 ? '#f2fdff' : P.glass);
        R(x, 251, 6 + Math.floor(hash2(i, 305) * 16), 1, P.glassHi);
      }
      // 底柜木身
      R(1, 254, W - 2, 1, P.woodHi);
      R(1, 255, W - 2, 1, P.woodLit);
      R(1, 256, W - 2, 8, P.wood); // y 256..263
      R(1, 256, W - 2, 1, 'rgba(30,16,8,0.30)');
      // 木纹
      for (let i = 0; i < 46; i++) {
        const y = 257 + Math.floor(hash2(i, 311) * 7);
        const x = 16 + Math.floor(hash2(i, 313) * (W - 50));
        const len = 5 + Math.floor(hash2(i, 317) * 16);
        R(x, y, len, 1, i % 3 === 0 ? 'rgba(232,184,132,0.26)' : 'rgba(66,38,20,0.42)');
      }
      // 木板接缝
      for (const x of [74, 138, 202, 306, 370, 434]) {
        R(x, 255, 1, 9, P.woodShade);
        R(x + 1, 255, 1, 9, 'rgba(240,196,146,0.20)');
        R(x, 254, 1, 1, P.woodShade);
      }
      // 底沿阴影与收边
      R(0, 264, W, 1, P.woodDeep);
      R(1, 265, W - 2, 2, P.woodDark);
      R(1, 267, W - 2, 2, P.woodFoot);
      R(0, 269, W, 1, P.outline);
      R(0, 254, 1, 16, P.outline);
      R(W - 1, 254, 1, 16, P.outline);

      // 左右黄铜包角
      const bracket = (bx) => {
        R(bx, 254, 12, 1, P.brassHi);
        R(bx, 255, 12, 1, P.brass);
        R(bx, 256, 12, 8, P.brass);
        R(bx, 264, 12, 1, P.brassLo);
        R(bx, 256, 1, 8, P.brassHi);
        R(bx + 11, 256, 1, 8, P.brassLo);
        R(bx + 5, 259, 2, 2, P.brassLo);
        R(bx + 5, 259, 1, 1, P.brassHi);
      };
      bracket(1);
      bracket(W - 13);

      // 中央铜质铭牌（小海浪纹）
      const px0 = 208, pw = 64;
      R(px0 + 2, 256, pw, 11, 'rgba(18,9,5,0.45)');
      R(px0, 255, pw, 1, P.brassHi);
      R(px0, 256, pw, 2, P.brass);
      R(px0, 258, pw, 7, P.brass);
      R(px0, 265, pw, 1, P.brassLo);
      R(px0, 256, 1, 9, P.brassLo);
      R(px0 + pw - 1, 256, 1, 9, P.brassHi);
      R(px0 + 3, 258, pw - 6, 6, P.plaque);
      R(px0 + 4, 258, pw - 8, 1, 'rgba(130,205,225,0.24)');
      // 铭牌上的三道小浪
      R(px0 + 18, 261, 5, 1, '#f2c65e');
      R(px0 + 23, 260, 4, 1, '#f2c65e');
      R(px0 + 27, 261, 5, 1, '#f2c65e');
      R(px0 + 32, 260, 4, 1, '#f2c65e');
      R(px0 + 36, 261, 5, 1, '#f2c65e');
      R(px0 + 41, 260, 4, 1, '#f2c65e');
      R(px0 + 45, 261, 2, 1, '#f2c65e');
      R(px0 + 23, 260, 1, 1, P.brassHi);
      R(px0 + 32, 260, 1, 1, P.brassHi);
      R(px0 + 41, 260, 1, 1, P.brassHi);
    }

    // ---------------- 挖出玻璃口（透明区域透出海水与小鱼） ----------------
    g.clearRect(V.x, V.y, V.w, V.h);
    return c;
  }

  function getTankLayer(style) {
    const key = style.id || 'classic';
    if (!tankLayers.has(key)) tankLayers.set(key, buildTankLayer(style));
    return tankLayers.get(key);
  }

  /**
   * 在当前画面上叠画缸体：静态木框 + 动态水线波光与玻璃内壁阴影。
   * 调用前请先把海水场景裁剪在 TANK_VIEW 内；水面接缝由这里负责。
   */
  function drawTank(ctx, t, light, style) {
    const V = TANK_VIEW;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(getTankLayer(style || TANKS.classic), 0, 0);
    ctx.beginPath();
    ctx.rect(V.x, V.y, V.w, V.h);
    ctx.clip();

    // 玻璃内壁阴影：顶梁压下来的一圈暗部，让水有「装在缸里」的深度
    let g = ctx.createLinearGradient(0, V.y, 0, V.y + 22);
    g.addColorStop(0, 'rgba(2,11,20,0.46)');
    g.addColorStop(0.45, 'rgba(2,11,20,0.15)');
    g.addColorStop(1, 'rgba(2,11,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(V.x, V.y, V.w, 22);
    g = ctx.createLinearGradient(V.x, 0, V.x + 10, 0);
    g.addColorStop(0, 'rgba(2,11,20,0.34)');
    g.addColorStop(1, 'rgba(2,11,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(V.x, V.y, 10, V.h);
    g = ctx.createLinearGradient(V.x + V.w, 0, V.x + V.w - 10, 0);
    g.addColorStop(0, 'rgba(2,11,20,0.34)');
    g.addColorStop(1, 'rgba(2,11,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(V.x + V.w - 10, V.y, 10, V.h);
    g = ctx.createLinearGradient(0, V.y + V.h, 0, V.y + V.h - 14);
    g.addColorStop(0, 'rgba(2,11,20,0.30)');
    g.addColorStop(1, 'rgba(2,11,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(V.x, V.y + V.h - 14, V.w, 14);

    // 水面亮线（贴着顶梁下沿）
    const y0 = V.y;
    ctx.fillStyle = 'rgba(228,252,255,0.80)';
    ctx.fillRect(V.x, y0, V.w, 1);
    ctx.fillStyle = 'rgba(150,232,248,0.42)';
    ctx.fillRect(V.x, y0 + 1, V.w, 1);

    // 水面流动的短波光
    for (let i = 0; i < 14; i++) {
      const sp = 5 + (i % 4) * 2.4;
      const raw = (i * 71 + t * sp) % (V.w + 80);
      const len = 12 + ((i * 13) % 26);
      const xa = Math.max(V.x, V.x + raw - 40);
      const xb = Math.min(V.x + V.w, V.x + raw - 40 + len);
      if (xb <= xa) continue;
      const a = 0.16 + 0.16 * Math.sin(t * 1.2 + i * 1.9);
      ctx.fillStyle = `rgba(224,252,255,${Math.max(0.05, a)})`;
      ctx.fillRect(Math.round(xa), y0 + (i % 3 === 0 ? 0 : 1), Math.round(xb - xa), 1);
    }
    // 水面下方几缕更淡的波光
    for (let i = 0; i < 8; i++) {
      const sp = 3 + (i % 3) * 1.6;
      const dir = i % 2 === 0 ? 1 : -1;
      let raw = ((i * 97 + t * sp * dir) % (V.w + 60));
      if (raw < 0) raw += V.w + 60;
      const len = 8 + ((i * 11) % 18);
      const yy = y0 + 3 + (i % 4) * 2;
      const xa = Math.max(V.x + 1, V.x + raw - 30);
      const xb = Math.min(V.x + V.w - 1, V.x + raw - 30 + len);
      if (xb <= xa) continue;
      ctx.fillStyle = `rgba(190,245,255,${0.07 + 0.05 * Math.sin(t * 1.4 + i)})`;
      ctx.fillRect(Math.round(xa), yy, Math.round(xb - xa), 1);
    }

    // 夜里水面映一点冷色月光
    if (light && light.night > 0.08) {
      const n = light.night;
      const mg = ctx.createLinearGradient(V.x + V.w * 0.55, 0, V.x + V.w * 0.72, 0);
      mg.addColorStop(0, 'rgba(160,205,255,0)');
      mg.addColorStop(0.5, `rgba(170,215,255,${0.20 * n})`);
      mg.addColorStop(1, 'rgba(160,205,255,0)');
      ctx.fillStyle = mg;
      ctx.fillRect(V.x + V.w * 0.55, y0, V.w * 0.17, 2);
    }
    ctx.restore();
  }

  window.AQWorldPixel = {
    W, H, BASE_Y,
    sandTop,
    lightingAt,
    TANK_VIEW,
    TANKS,
    tankLayer(style) { return getTankLayer(style || TANKS.classic); },
    drawTank,
    drawBackdrop(ctx, t, light) {
      ctx.drawImage(backdrop, 0, 0);
      drawFarSchools(ctx, t);
      drawLightRays(ctx, t, light);
      drawCaustics(ctx, t, light);
    },
    drawBackPlants,
    drawForeground(ctx, t) {
      ctx.drawImage(foregroundSand, 0, 0);
      drawFrontPlants(ctx, t);
    },
    drawLighting,
    drawDuskTint,
    drawGlass,
    drawKelp,
    drawSeagrass,
    KELP_PALETTES,
  };
  window.AQWorld = window.AQWorldPixel;
})();
