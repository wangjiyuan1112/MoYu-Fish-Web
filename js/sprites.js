/*
 * 摸鱼小缸 · 像素精灵工坊
 * ------------------------------------------------------------------
 * 所有鱼、装饰、图标都在运行时用整数像素栅格手绘，再统一自动描边，
 * 不使用、不拆包任何商业游戏的美术素材；风格上只取「明快海洋像素」
 * 这一氛围方向。
 */
(function () {
  'use strict';

  const OUTLINE = '#0a1c30';
  const OUTLINE_PURPLE = '#2a1848';
  const OUTLINE_TEAL = '#082430';

  const C = {
    navy: '#0a1c30',
    white: '#fff7e6',
    pupil: '#09182a',
    gold: '#ffd23f',
    goldHi: '#fff3a0',
    goldLo: '#d8961e',
    orange: '#ff8a2e',
    orangeHi: '#ffb347',
  };

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  function rgbOf(hex) {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  /** 简单可复现的像素随机数（用于斑点、沙粒） */
  function hash2(x, y) {
    let n = (x | 0) * 374761393 + (y | 0) * 668265263;
    n = (n ^ (n >> 13)) * 1274126177;
    n = n ^ (n >> 16);
    return ((n >>> 0) % 10000) / 10000;
  }

  function newCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  // ------------------------------------------------------------------
  // Painter：以 1 像素为最小单位的微型像素画板
  // ------------------------------------------------------------------
  function Painter(w, h) {
    this.w = w;
    this.h = h;
    this.canvas = newCanvas(w, h);
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.ctx.imageSmoothingEnabled = false;
  }

  Painter.prototype.px = function (x, y, color) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || !color) return;
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, y, 1, 1);
  };

  Painter.prototype.rect = function (x, y, w, h, color) {
    if (!color) return;
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };

  Painter.prototype.poly = function (points, color) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of points) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    const x0 = Math.max(0, Math.floor(minX));
    const x1 = Math.min(this.w - 1, Math.ceil(maxX));
    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(this.h - 1, Math.ceil(maxY));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (pointInPoly(x, y, points)) {
          const c = typeof color === 'function' ? color(x, y) : color;
          this.px(x, y, c);
        }
      }
    }
  };

  function pointInPoly(px, py, pts) {
    const x = px + 0.5;
    const y = py + 0.5;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], yi = pts[i][1];
      const xj = pts[j][0], yj = pts[j][1];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  Painter.prototype.ellipse = function (cx, cy, rx, ry, color) {
    const x0 = Math.max(0, Math.floor(cx - rx - 1));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + rx + 1));
    const y0 = Math.max(0, Math.floor(cy - ry - 1));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + ry + 1));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        const d = dx * dx + dy * dy;
        if (d <= 1) {
          const c = typeof color === 'function' ? color(x, y, d) : color;
          this.px(x, y, c);
        }
      }
    }
  };

  Painter.prototype.line = function (x0, y0, x1, y1, color, thickness) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    const t = thickness || 1;
    const off = Math.floor((t - 1) / 2);
    for (;;) {
      const c = typeof color === 'function' ? color(x0, y0) : color;
      this.rect(x0 - off, y0 - off, t, t, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  };

  /** 4 邻域自动描边：让所有精灵都有统一的深色卡通轮廓 */
  Painter.prototype.outline = function (color) {
    const col = color || OUTLINE;
    const [r, g, b] = rgbOf(col);
    const img = this.ctx.getImageData(0, 0, this.w, this.h);
    const src = new Uint8ClampedArray(img.data);
    const w = this.w, h = this.h;
    const alphaAt = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : src[(y * w + x) * 4 + 3]);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (src[i + 3] > 0) continue;
        if (alphaAt(x - 1, y) > 0 || alphaAt(x + 1, y) > 0 || alphaAt(x, y - 1) > 0 || alphaAt(x, y + 1) > 0) {
          img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
        }
      }
    }
    this.ctx.putImageData(img, 0, 0);
  };

  /** 完成：自动描边 → 可选覆盖细节（胸鳍、高光等）→ 返回画布 */
  Painter.prototype.finish = function (outlineColor, overlay) {
    this.outline(outlineColor || OUTLINE);
    if (overlay) overlay(this);
    return this.canvas;
  };

  /** 生成三帧动画（尾鳍/触手左右摆动） */
  function makeFrames(w, h, drawFn, outlineColor) {
    const out = [];
    for (let f = 0; f < 3; f++) {
      const p = new Painter(w, h);
      const overlay = drawFn(p, f);
      out.push(p.finish(outlineColor || OUTLINE, overlay));
    }
    return out;
  }

  // 让精灵画布四周留 1px 描边空间的小工具：所有坐标都带 1px 内边距
  // （各个 draw 函数内部自行按画布尺寸摆放，下面统一以 canvas 中心对齐）

  // ------------------------------------------------------------------
  // 鱼类精灵（10 种可购买 + 1 只访客海龟）
  // ------------------------------------------------------------------
  function eye2(p, x, y, sclera, pupil) {
    p.rect(x, y, 2, 2, sclera || C.white);
    p.px(x + 1, y, pupil || C.pupil);
    p.px(x + 1, y + 1, pupil || C.pupil);
    p.px(x, y, '#ffffff');
  }

  function eye3(p, x, y, sclera, pupil) {
    p.rect(x, y, 3, 3, sclera || C.white);
    p.rect(x + 1, y, 2, 3, pupil || C.pupil);
    p.px(x, y, '#ffffff');
    p.px(x, y + 1, '#e8f6ff');
  }

  const painters = {};

  // 1. 小丑鱼 —— 橙底白纹，活泼贪吃
  painters.clown = function (p, f) {
    const ty = f === 1 ? -1 : f === 2 ? 1 : 0;
    // 尾鳍
    p.poly([[10, 10], [6.5, 4.5 + ty], [2.5, 5 + ty * 1.4], [6, 10], [2.5, 15 + ty * 1.4], [6.5, 15.5 + ty], [10, 10]], (x, y) => {
      if (x <= 4.5) return '#ffbd55';
      if (x <= 6.5 && y > 10) return '#f07a28';
      return '#ff9130';
    });
    // 背鳍
    p.poly([[10.5, 7], [12, 2.5], [14, 2.2], [17.5, 2.2], [21, 6.5]], (x, y) => {
      if (y <= 3) return '#ffc45c';
      return '#ff9432';
    });
    // 腹鳍
    p.poly([[13, 14], [15, 18.5], [18, 18], [20.5, 14.5]], (x, y) => (y > 16.5 ? '#f47e28' : '#ff9a35'));
    // 身体
    const cx = 17, cy = 10.3, rx = 8.5, ry = 5.7;
    p.ellipse(cx, cy, rx, ry, (x, y, d) => {
      let c = '#ff8c2e';
      if (y <= 7) c = '#ffb54a';
      if (y >= 12) c = '#f07426';
      if (d > 0.76 && y >= 12) c = '#cf5a1c';
      if (y <= 6 && x >= 11 && x <= 16 && d < 0.72) c = '#ffd27a';
      // 两道白纹
      if (x === 11 || x === 12) c = '#fff6e4';
      if (x === 13) c = '#f6d7a8';
      if (x === 19 || x === 20) c = '#fff6e4';
      if (x === 21) c = '#f6d7a8';
      if (y >= 13 && d > 0.55) {
        if (x === 11 || x === 12 || x === 19 || x === 20) c = '#ead7ba';
        if (x === 13 || x === 21) c = '#d4955e';
      }
      return c;
    });
    // 眼睛与嘴
    eye2(p, 22, 8);
    p.px(24, 12, '#7a2f16');
    p.px(25, 12, '#7a2f16');
    p.px(25, 11, '#a8431e');
    return (pp) => {
      const fy = f === 1 ? -1 : f === 2 ? 1 : 0;
      pp.poly([[15, 11], [19.5, 11 + fy], [17.5, 14.2 + fy]], (x, y) => (y <= 12 ? '#ffd27a' : '#ffb04a'));
    };
  };

  // 2. 蓝吊 —— 皇家蓝身体 + 黑纹 + 亮黄尾鳍
  painters.blue = function (p, f) {
    const ty = f === 1 ? -1 : f === 2 ? 1 : 0;
    p.poly([[10, 10], [6, 4 + ty], [2.5, 4.5 + ty], [6, 10], [2.5, 15.5 + ty], [6, 16 + ty], [10, 10]], (x, y) => {
      if (x <= 4) return '#ffe36a';
      return '#ffd23f';
    });
    p.poly([[10.5, 6.5], [12, 3], [16, 2], [21, 2.6], [23, 6]], (x, y) => (y <= 3 ? '#1b2f6b' : '#12234f'));
    p.poly([[13, 14.5], [15, 17.5], [19, 17.5], [21, 14]], (x, y) => (y >= 16.5 ? '#173a94' : '#1f4cba'));
    const cx = 17, cy = 10.2, rx = 8.6, ry = 5.9;
    p.ellipse(cx, cy, rx, ry, (x, y, d) => {
      let c = '#2e6fe8';
      if (y <= 7) c = '#4f95ff';
      if (y >= 12) c = '#1e4db4';
      if (y <= 6 && x >= 11 && x <= 17 && d < 0.7) c = '#86bcff';
      // 黑色调色板状花纹
      if ((x >= 13 && x <= 22 && y <= 7 && y >= 5) || (x >= 15 && x <= 21 && y === 8 && x >= 18)) c = '#0e2356';
      if ((x <= 11 && y >= 12) || (x <= 8 && y >= 8 && y <= 13)) c = '#0e2356';
      if (x >= 19 && x <= 22 && y >= 12 && y <= 13) c = '#2f78f0';
      return c;
    });
    eye2(p, 22, 8);
    p.px(25, 12, '#14317c');
    p.px(26, 11, '#14317c');
    return (pp) => {
      pp.poly([[15, 11], [19.5, 10.5], [18.5, 14]], (x, y) => (y >= 13 ? '#ffd95a' : '#ffe987'));
      pp.px(17, 12, '#e8a520');
    };
  };

  // 3. 黄金吊 —— 通体明黄，高身椭圆
  painters.yellow = function (p, f) {
    const ty = f === 1 ? -1 : f === 2 ? 1 : 0;
    // 尾鳍
    p.poly([[9, 10], [5.5, 5 + ty], [2.5, 5.5 + ty], [6, 10.5], [2.5, 16 + ty], [5.5, 16.5 + ty], [9, 11]], (x, y) => {
      if (x <= 4) return '#ffec8a';
      return '#ffd23f';
    });
    // 背鳍、臀鳍
    p.poly([[7, 8], [10.5, 2.5], [14, 1.8], [18, 2.5], [22, 8.5]], (x, y) => {
      if (y <= 4) return '#fff09a';
      if (y <= 6) return '#ffdf5e';
      return '#f2b52b';
    });
    p.poly([[8, 13.5], [10.5, 19.5], [14, 21], [18, 20.2], [21.5, 13.5]], (x, y) => (y >= 18 ? '#f0ad22' : '#ffd65a'));
    // 身体
    const cx = 15.5, cy = 11, rx = 7.4, ry = 7.4;
    p.ellipse(cx, cy, rx, ry, (x, y, d) => {
      let c = '#ffd23f';
      if (y <= 7) c = '#ffe25c';
      if (y <= 5 && x >= 10 && x <= 16 && d < 0.72) c = '#fff3a6';
      if (y >= 14) c = '#f2b52b';
      if (d > 0.8 && y >= 13) c = '#dd921b';
      // 细小的鳞片状亮纹
      if ((x + y * 2) % 7 === 0 && d < 0.7 && y > 7 && y < 16) c = '#ffe678';
      return c;
    });
    // 尾柄白色棘刺
    p.rect(8, 10, 2, 2, '#fff8e0');
    p.px(8, 12, '#e7c995');
    // 眼睛、嘴
    eye2(p, 19, 9);
    p.px(22, 13, '#c57a16');
    p.px(21, 13, '#e09a22');
    return (pp) => {
      const fy = f === 1 ? -1 : 0;
      pp.poly([[15, 11.5], [19, 11 + fy], [17.5, 14.5 + fy]], (x, y) => (y >= 14 ? '#ffc53d' : '#ffe678'));
      pp.px(8, 10, '#ffffff');
    };
  };

  // 4. 蝴蝶鱼 —— 奶油白身、黑眼带、橙黄鳍
  painters.butterfly = function (p, f) {
    const ty = f === 1 ? -1 : f === 2 ? 1 : 0;
    // 尾鳍
    p.poly([[8, 13], [4.5, 9 + ty], [3, 9.5 + ty], [5.5, 13], [3, 16.5 + ty], [4.5, 17 + ty], [8, 13]], (x, y) => (x <= 4 ? '#ffe27a' : '#ffbf45'));
    // 背鳍（高耸，带飘鳍）
    p.poly([[6.5, 11], [8.5, 6], [11.5, 2.5], [14.5, 1.8], [17.5, 4], [18.5, 8]], (x, y) => {
      if (y <= 4) return '#ffd76b';
      if (y <= 6) return '#ffc04d';
      return '#f5a53a';
    });
    // 腹鳍 / 臀鳍
    p.poly([[8, 15], [10, 21], [13.5, 24], [16.5, 22.5], [17.5, 16]], (x, y) => (y >= 21 ? '#f29a34' : '#ffc04d'));
    // 身体
    const cx = 12.5, cy = 13, rx = 6.2, ry = 6.5;
    p.ellipse(cx, cy, rx, ry, (x, y, d) => {
      let c = '#fff0c8';
      if (y <= 9) c = '#fff8e0';
      if (y >= 17) c = '#efd7a4';
      if (x <= 9) c = '#ffe27a';
      if (x <= 7 && y >= 15) c = '#f5c95a';
      if (d > 0.8 && y > 15) c = '#d9b87a';
      // 标志性黑眼带（穿过眼睛）
      if (x >= 15 && x <= 17 && y >= 7 && y <= 18) c = '#17243b';
      if (x === 14 && (y <= 9 || y >= 16)) c = '#2a3550';
      // 背部黑色鞍斑边缘
      if (x >= 8 && x <= 12 && y <= 8 && y >= 7) c = '#24314a';
      // 前额淡黄点
      if (x >= 19 && y >= 11 && y <= 12) c = '#ffe27a';
      return c;
    });
    // 眼睛（在黑带里留出白色眼眶）
    p.rect(16, 11, 2, 2, '#fff8dc');
    p.px(17, 11, '#0b1a2e');
    p.px(17, 12, '#0b1a2e');
    p.px(16, 11, '#ffffff');
    // 嘴
    p.px(20, 15, '#b5823c');
    p.px(19, 15, '#d6a45a');
    return (pp) => {
      const fy = f === 1 ? -1 : f === 2 ? 1 : 0;
      // 长长的白色背鳍丝（描边之后再画，保持纤细）
      pp.line(15, 3, 19, 2 + fy, '#fff3c4', 1);
      pp.line(19, 2 + fy, 21, 3 + fy, '#fff3c4', 1);
      pp.px(15, 4, '#d9b87a');
      pp.poly([[13, 14], [17, 13.5 + fy], [15, 17 + fy]], (x, y) => (y >= 16 ? '#ffca57' : '#ffe58a'));
    };
  };

  // 5. 神仙鱼 —— 蓝黄条纹 + 高鳍，优雅慢游
  painters.angel = function (p, f) {
    const ty = f === 1 ? -1 : f === 2 ? 1 : 0;
    // 尾鳍
    p.poly([[8, 17], [4, 11 + ty], [2.5, 12 + ty], [5, 17], [2.5, 22 + ty], [4, 23 + ty], [8, 17]], (x, y) => {
      if (x <= 4.2) return '#ffe98a';
      return '#ffd54a';
    });
    // 高耸背鳍
    p.poly([[7, 14], [9, 8], [10.5, 4], [13, 2], [15.5, 3], [18.5, 8], [19, 14]], (x, y) => {
      if (y <= 5) return '#ffec8f';
      if (y <= 8) return '#ffdd5c';
      if (x >= 11 && x <= 13 && y >= 5) return '#2d7bf0';
      return '#ffcf45';
    });
    // 长腹鳍
    p.poly([[9, 19], [10.5, 25], [13, 28.5], [15.5, 28], [17, 24], [18, 19]], (x, y) => {
      if (y >= 26) return '#ffec8f';
      if (x >= 11 && x <= 13 && y <= 24) return '#2468de';
      return '#ffd54a';
    });
    // 身体
    const cx = 13.5, cy = 16.5, rx = 6.9, ry = 7.2;
    p.ellipse(cx, cy, rx, ry, (x, y, d) => {
      // 蓝黄竖条，略带波浪
      const wob = Math.round(Math.sin((y + 2) * 0.75) * 0.9);
      const band = ((x + wob) % 4 + 4) % 4;
      let c = band <= 1 ? '#ffd94f' : '#256fe8';
      if (band === 2) c = '#3a8bff';
      if (y <= 11) c = band <= 1 ? '#fff08a' : '#58a7ff';
      if (y >= 21) c = band <= 1 ? '#e0a52e' : '#1748b4';
      if (d > 0.8 && y >= 20) c = '#133c9c';
      // 顶部亮光
      if (y <= 12 && x >= 10 && x <= 15 && d < 0.7 && band !== 2) c = '#fff3a6';
      return c;
    });
    // 眼部黑面罩
    p.rect(15, 12, 5, 5, '#0d1f44');
    eye2(p, 17, 13);
    p.px(19, 18, '#e8c14e');
    p.px(20, 17, '#0d1f44');
    return (pp) => {
      const fy = f === 1 ? -1 : f === 2 ? 1 : 0;
      pp.poly([[12, 17], [17.5, 16 + fy], [15, 20.5 + fy]], (x, y) => (y >= 19 ? '#ffc53a' : '#ffe678'));
      pp.px(14, 18, '#e8a520');
    };
  };

  // 6. 河豚 —— 圆滚滚，摸一摸会鼓成球
  painters.puffer = function (p, f, puff) {
    if (puff) {
      drawPuffer(p, f, true);
    } else {
      drawPuffer(p, f, false);
    }
  };

  function drawPuffer(p, f, puff) {
    const ty = f === 1 ? -1 : f === 2 ? 1 : 0;
    const cx = puff ? 15 : 12.5;
    const cy = puff ? 15.5 : 12;
    const R = puff ? 10.4 : 8.0;
    const cx2 = puff ? 15 : 13;
    // 尾鳍
    const tx = cx - R - 0.5;
    p.poly([[tx + 1, cy], [tx - 3, cy - 4 + ty], [tx - 5, cy - 3.5 + ty], [tx - 2.5, cy], [tx - 5, cy + 3.5 + ty], [tx - 3, cy + 4 + ty], [tx + 1, cy]], (x, y) => (x < tx - 3 ? '#ffd56b' : '#f0a63a'));
    // 背鳍
    p.poly([[cx - 3, cy - R + 2], [cx, cy - R - 2.5], [cx + 3.5, cy - R + 1.5], [cx + 4, cy - R + 3]], (x, y) => (y <= cy - R - 1 ? '#ffdf7d' : '#f2b04a'));
    // 棘刺
    const spikes = puff ? 12 : 9;
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * Math.PI * 2 + 0.24;
      // 避开右侧嘴巴和左侧尾巴
      if (Math.cos(a) > 0.86) continue;
      const sx = cx + Math.cos(a) * (R - 0.4);
      const sy = cy + Math.sin(a) * (R - 0.4) * 0.94;
      const len = puff ? 2.7 : 1.7;
      p.poly([[sx - 0.8, sy - 0.8], [sx + Math.cos(a) * len, sy + Math.sin(a) * len * 0.94], [sx + 0.8, sy + 0.8]], (x, y) => (Math.sin(a) < 0 ? '#ffe08a' : '#d4913f'));
    }
    // 身体
    p.ellipse(cx, cy, R, R * 0.94, (x, y, d) => {
      let c = '#f4bd62';
      if (y <= cy - R * 0.35) c = '#ffd987';
      if (y >= cy + R * 0.25) c = '#ffedbd';
      if (y >= cy + R * 0.22 && d > 0.72) c = '#e8b063';
      if (d > 0.82 && y < cy) c = '#d99843';
      // 背部褐色斑点
      if (y < cy + 1 && d < 0.8) {
        const h = hash2(x + 7, y + 13);
        if (h > 0.8) c = '#c07e3c';
        else if (h > 0.62) c = '#e4a857';
      }
      // 高光
      if (y <= cy - R * 0.5 && x >= cx - R * 0.55 && x <= cx - R * 0.1 && d < 0.72) c = '#fff0c2';
      if (puff && x >= cx + 1 && y >= cy + 1 && y <= cy + 3) c = '#ffb5a0';
      return c;
    });
    // 眼睛 & 表情
    if (puff) {
      p.rect(cx + 4, cy - 2, 3, 3, '#fff7e6');
      p.rect(cx + 5, cy - 2, 2, 3, C.pupil);
      p.px(cx + 4, cy - 2, '#ffffff');
      // 鼓成球时也保持小小的「v」字嘴，不突出身体轮廓
      p.px(cx + 7, cy + 2, '#c06a30');
      p.px(cx + 8, cy + 3, '#9a5024');
      p.px(cx + 9, cy + 2, '#c06a30');
    } else {
      p.rect(cx + 3, cy - 3, 3, 3, '#fff7e6');
      p.rect(cx + 4, cy - 3, 2, 3, C.pupil);
      p.px(cx + 3, cy - 3, '#ffffff');
      p.px(cx + 5, cy + 2, '#c06a30');
      p.px(cx + 6, cy + 3, '#9a5024');
      p.px(cx + 7, cy + 2, '#c06a30');
    }
    return (pp) => {
      const fy = f === 1 ? -1 : f === 2 ? 1 : 0;
      pp.poly([[cx - 1, cy + 2], [cx + 3.5, cy + 1 + fy], [cx + 2, cy + 4.5 + fy]], (x, y) => (y >= cy + 4 ? '#e9a446' : '#ffe08a'));
      if (puff) {
        pp.px(cx - 6, cy - 5, '#ffffff');
        pp.px(cx - 5, cy - 5, '#fff3c8');
      }
    };
  }

  // 7. 海马 —— 竖着游，卷尾巴
  painters.seahorse = function (p, f) {
    const fy = f === 1 ? -1 : f === 2 ? 1 : 0;
    // 背鳍（小巧透明感）
    p.poly([[6.5, 10], [3, 10.5 + fy], [2, 13 + fy], [4.5, 15.5 + fy], [7.5, 14.5]], (x, y) => (x <= 3.5 ? '#ffe58a' : '#ffd15c'));
    // 头顶小冠
    p.poly([[9.5, 4], [10.5, 1.5], [12, 3], [13, 2], [13, 4.2]], (x, y) => (y <= 2.5 ? '#ffe08a' : '#ffb43a'));
    // 身体：圆球叠成的 S 形
    const pts = [
      [11.2, 5.2, 2.9], [10.5, 7.6, 2.2], [9.8, 10.2, 2.8], [9.0, 13.0, 3.0],
      [8.0, 15.6, 2.6], [6.9, 18.0, 2.2], [5.9, 20.0, 1.85], [6.3, 21.8, 1.5],
      [7.8, 22.8, 1.25], [9.2, 22.3, 1.0], [9.6, 21.2, 0.75], [8.6, 20.9, 0.55],
    ];
    // 先把身体 mask 画出来
    const inBody = (x, y) => {
      for (const [bx, by, br] of pts) {
        const dx = x + 0.5 - bx, dy = y + 0.5 - by;
        if (dx * dx + dy * dy <= br * br) return { bx, by, br };
      }
      return null;
    };
    for (let y = 1; y < p.h - 1; y++) {
      for (let x = 1; x < p.w - 1; x++) {
        const hit = inBody(x, y);
        if (!hit) continue;
        let c = '#ffab30';
        if (x + 0.5 < hit.bx - 0.2 || y + 0.5 < hit.by - 0.3) c = '#ffd467';
        if (x + 0.5 > hit.bx + hit.br * 0.35 || y + 0.5 > hit.by + hit.br * 0.6) c = '#dc7a1e';
        // 腹部浅色环纹
        if (y >= 8 && y <= 15 && x >= 8 && (y % 2 === 0)) c = '#ffe08a';
        if (x <= 7 && y >= 9 && y <= 10) c = '#ffe08a';
        p.px(x, y, c);
      }
    }
    // 管状长嘴
    p.rect(12, 4, 4, 2, '#ffb43a');
    p.rect(12, 4, 4, 1, '#ffd467');
    p.px(15, 5, '#a95517');
    // 眼睛
    p.rect(11, 4, 2, 2, '#fff7e6');
    p.px(12, 4, C.pupil);
    p.px(12, 5, C.pupil);
    p.px(11, 4, '#ffffff');
    // 腮红
    p.px(11, 7, '#ff8e6e');
    return (pp) => {
      // 胸鳍覆盖
      pp.poly([[10, 8.5], [13.5, 8 + fy], [12, 11 + fy]], (x, y) => (y >= 10 ? '#ffcf5a' : '#ffe9a0'));
      // 腹部亮点
      pp.px(7, 11, '#fff0b8');
      pp.px(6, 14, '#fff0b8');
    };
  };

  // 8. 水母 —— 粉紫小伞，触手飘摇
  painters.jelly = function (p, f) {
    const w1 = f === 0 ? 0 : f === 1 ? 1 : -1;
    const w2 = f === 0 ? 0 : f === 1 ? -1 : 1;
    // 触手（先画，会被伞盖压住根部）
    const tentacles = [
      { x: 4.5, c: '#ff9be0', a: w1 },
      { x: 7.5, c: '#d684ff', a: w2 },
      { x: 11.0, c: '#ffb7ec', a: w1 },
      { x: 14.0, c: '#d684ff', a: w2 },
      { x: 16.5, c: '#ff9be0', a: w1 },
    ];
    for (const t of tentacles) {
      for (let y = 11; y <= 22; y++) {
        const k = (y - 11) / 11;
        const off = Math.sin(k * Math.PI * 1.5 + t.a * 0.9) * (1.2 + k * 1.3);
        const c = y >= 21 ? '#c86cf0' : y >= 18 ? '#ff8fd8' : t.c;
        p.px(Math.round(t.x + off), y, c);
        if (y < 19) p.px(Math.round(t.x + off) + 1, y, c);
      }
    }
    // 两条中央口腕（更粗、带波浪）
    for (let y = 11; y <= 19; y++) {
      const off = Math.round(Math.sin((y - 11) * 0.8 + w2 * 0.9) * 1.1);
      p.rect(9 + off, y, 2, 1, y > 16 ? '#ffc4ef' : '#ffe0f8');
      p.rect(12 + (y % 2 === 0 ? 0 : 0) - off, y, 1, 1, '#ffd0f2');
    }
    // 伞盖
    const cx = 10.5, cy = 8.6, rx = 7.3, ry = 6.3;
    p.ellipse(cx, cy, rx, ry, (x, y, d) => {
      if (y > 11.6) return null;
      let c = '#ff8fdb';
      if (y <= 5) c = '#ffc4f0';
      if (y <= 4 && x >= 7 && x <= 12) c = '#ffe4fa';
      if (y >= 10) c = '#d96ad0';
      if (d > 0.8 && y > 7) c = '#b852bc';
      if (y >= 9 && ((x === 5) || (x === 8) || (x === 12) || (x === 15))) c = y === 9 ? '#ffb1e8' : '#ffd6f5';
      return c;
    });
    // 裙边小波浪
    for (const [sx, sy] of [[4, 12], [6, 13], [9, 13], [12, 13], [15, 12], [17, 11]]) {
      p.px(sx, sy, '#ff9be0');
      p.px(sx, sy - 1, '#e27ad8');
    }
    // 伞盖斑点
    p.px(8, 6, '#fff0fb');
    p.px(12, 5, '#fff0fb');
    p.px(10, 7, '#ffb7ec');
    // 闭眼微笑
    p.px(8, 9, '#6a2478');
    p.px(9, 9, '#6a2478');
    p.px(12, 9, '#6a2478');
    p.px(13, 9, '#6a2478');
    p.px(10, 10, '#ff5cae');
    p.px(11, 10, '#ff5cae');
    p.px(7, 10, '#ff5cae');
    p.px(14, 10, '#ff5cae');
    return null;
  };

  // 9. 七彩麒麟鱼 —— 全身撞色花纹的「海底宝石」
  painters.mandarin = function (p, f) {
    const ty = f === 1 ? -1 : f === 2 ? 1 : 0;
    // 大扇形尾鳍
    p.poly([[8, 10], [4.5, 4.5 + ty], [2, 6 + ty], [3.5, 10], [2, 16 + ty], [4.5, 16.5 + ty], [8, 11]], (x, y) => {
      if ((x + y) % 3 === 0) return '#ffd24a';
      if (x <= 4) return '#2b59ff';
      return '#1fb89a';
    });
    // 背鳍
    p.poly([[9, 7], [12, 3], [17, 2.5], [21.5, 5.5], [22, 7.5]], (x, y) => {
      if (y <= 4) return '#ffe066';
      if (x % 3 === 0) return '#2b59ff';
      return '#27c99c';
    });
    p.poly([[12, 13], [15, 17.5], [19, 17], [21, 13]], (x, y) => (y >= 16 ? '#ffd24a' : '#ff9a3c'));
    const cx = 14, cy = 10.2, rx = 8.0, ry = 5.7;
    p.ellipse(cx, cy, rx, ry, (x, y, d) => {
      let c = '#22bd9a';
      // 蓝紫色波浪纵纹
      const wave = x + Math.round(Math.sin(y * 0.95 + 1) * 1.3);
      if (((wave % 5) + 5) % 5 === 0) c = '#2b5cff';
      if (((wave % 5) + 5) % 5 === 1) c = '#35d3ac';
      if (y <= 6) c = ((wave % 5) + 5) % 5 === 0 ? '#5b8dff' : '#6bf0c8';
      if (y >= 13) c = ((wave % 5) + 5) % 5 === 0 ? '#2443c4' : '#1a9c84';
      // 橙色色块
      if (x >= 16 && y >= 9 && d < 0.85) c = '#ff9a35';
      if (x <= 11 && y >= 12) c = '#ff8f2e';
      if (x >= 18 && y <= 7) c = '#3b6eff';
      if (d > 0.82 && y >= 12) c = '#137c70';
      return c;
    });
    // 黄色小亮点
    for (const [x, y] of [[11, 8], [13, 7], [10, 10], [15, 12], [17, 8]]) {
      if (hash2(x, y) > 0.2) p.px(x, y, '#ffe066');
    }
    // 橙色眼圈
    p.rect(19, 8, 3, 1, '#ffd24a');
    p.rect(19, 11, 3, 1, '#ffd24a');
    p.px(18, 9, '#ffd24a');
    p.rect(20, 9, 2, 2, '#fff7e6');
    p.px(21, 9, C.pupil);
    p.px(21, 10, C.pupil);
    p.px(20, 9, '#ffffff');
    // 嘴
    p.px(23, 12, '#8a3c1c');
    p.px(22, 12, '#b55a24');
    return (pp) => {
      const fy = f === 1 ? -1 : f === 2 ? 1 : 0;
      pp.poly([[14, 11], [19, 10.5 + fy], [17, 14 + fy]], (x, y) => (y >= 13 ? '#ffb43a' : '#ffe066'));
      pp.px(16, 12, '#e88a22');
    };
  };

  // 10. 鳐鱼 —— 翅膀一扇一扇滑过沙地
  painters.ray = function (p, f) {
    const amp = [7.8, 9.2, 6.4][f];
    // 尾巴
    const tailY = f === 1 ? 8.4 : f === 2 ? 9.6 : 9;
    p.line(9, 10.5, 2.5, tailY, (x) => (x < 5 ? '#5b9be0' : '#3a70b6'), 1);
    p.px(2, tailY, '#8ec4f2');
    // 菱形翼展（俯视）
    for (let x = 7; x <= 31; x++) {
      const u = clamp((x - 7) / 24, 0, 1);
      const taper = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.82)), 0.72);
      let half = amp * taper;
      if (u > 0.93) half = Math.min(half, 1.2);
      // 翼尖略微后掠
      const cy = 10.6 + Math.sin(u * Math.PI * 2) * 0.25;
      const yTop = Math.round(cy - half);
      const yBot = Math.round(cy + half);
      for (let y = yTop; y <= yBot; y++) {
        const d = Math.abs(y - cy) / Math.max(1, half);
        let c = '#2b5d9f';
        if (u > 0.58) c = '#3d79c4';
        if (u > 0.8) c = '#5a9be0';
        if (u < 0.25) c = '#1f4580';
        if (d > 0.78) c = '#1b3a6e';
        if (u > 0.55 && d < 0.35) c = '#4b88d2';
        // 浅色斑点
        const h = hash2(x * 2 + 3, y * 3 + 1);
        if (half > 2.5 && h > 0.86 && d < 0.82) c = '#bfe9f2';
        // 中央脊线
        if (Math.abs(y - cy) < 0.7 && x < 30) c = '#7fb7e8';
        p.px(x, y, c);
      }
    }
    // 头部眼睛 + 头鳍
    p.px(28, 9, '#0b1a2e');
    p.px(28, 11, '#0b1a2e');
    p.px(29, 9, '#ffffff');
    p.px(29, 11, '#ffffff');
    return (pp) => {
      // 两根黄色头鳍
      pp.rect(31, 9, 2, 1, '#ffd76b');
      pp.rect(31, 11, 2, 1, '#ffd76b');
      pp.px(33, 9, '#f0b33c');
      pp.px(33, 11, '#f0b33c');
      // 翼尖高光
      pp.px(8, 5, '#7fb7e8');
      pp.px(8, 16, '#4b86c8');
    };
  };

  // 访客：海龟爷爷
  painters.turtle = function (p, f) {
    const ty = f === 1 ? -1 : f === 2 ? 1 : 0;
    // 后鳍
    p.poly([[8, 15], [4, 18 + ty], [3, 20.5 + ty], [6.5, 18.5], [10, 16.5]], (x, y) => (y >= 19 ? '#4f9554' : '#6fb65f'));
    // 上举的前鳍
    p.poly([[21, 9], [25, 5 + ty * 0.5], [28.5, 4 + ty], [26, 8], [23, 11]], (x, y) => (y <= 6 + ty ? '#8ccb70' : '#5ca158'));
    // 下划的前鳍
    p.poly([[20, 14], [24, 18.5 - ty], [27.5, 21 - ty], [25.5, 17 - ty], [23, 14.5]], (x, y) => (x >= 26 ? '#4f9554' : '#79bd66'));
    // 小尾巴
    p.poly([[5, 13], [1.5, 12.5], [2, 15], [6.5, 14.5]], '#5ca158');
    // 龟壳
    const cx = 15, cy = 13, rx = 10.2, ry = 6.5;
    p.ellipse(cx, cy, rx, ry, (x, y, d) => {
      let c = '#3f8f5c';
      if (y <= 10) c = '#57a86a';
      if (y <= 9 && x >= 10 && x <= 16) c = '#8fd187';
      if (y >= 16) c = '#e2c07a';
      if (y === 16) c = '#f0d595';
      // 龟甲纹路
      const gx = Math.round((x - 6) / 4);
      const gy = Math.round((y - 8) / 3);
      if (d < 0.82 && ((x - 6 + gy * 2) % 5 === 0 || (y - 8 + (gx % 2) * 2) % 4 === 0)) c = '#276a47';
      if (d < 0.82 && hash2(x, y) > 0.88) c = '#2f7a50';
      return c;
    });
    // 脖子和头
    p.rect(24, 11, 4, 5, '#8ccb70');
    p.ellipse(29.5, 13, 3.4, 3.0, (x, y) => {
      if (y <= 12) return '#b4e08a';
      if (y >= 14) return '#6cae5f';
      return '#8ccb70';
    });
    eye2(p, 30, 11);
    p.px(32, 15, '#2d6b42');
    p.px(31, 15, '#4f9554');
    return (pp) => {
      pp.px(26, 12, '#d7efb0');
      pp.px(27, 12, '#d7efb0');
      pp.px(12, 10, '#b4e08a');
    };
  };

  // 11. 美人鱼 —— 繁殖 1% 概率诞生的传说品质鱼（原创像素造型：珊瑚粉长发 + 青绿鱼尾 + 金色尾鳍）
  painters.mermaid = function (p, f) {
    const sway = f === 0 ? 0 : f === 1 ? -2.2 : 2.2;
    const hx = f === 0 ? 0 : f === 1 ? -1 : 1;
    // ---- 飘动的长发（先画，压在身后） ----
    p.ellipse(11.2 + hx * 0.4, 8.4, 6.6, 6.4, (x, y) => {
      const k = Math.sin((y + x * 0.5) * 0.7 + f * 1.2);
      if (y <= 5) return '#ffb0c4';
      if (k > 0.55) return '#ff86a6';
      if (y >= 11) return '#e7587f';
      return '#ff6f91';
    });
    // 垂到肩下的两缕发尾
    for (let i = 0; i < 10; i++) {
      const w = Math.round(Math.sin(i * 0.9 + f * 1.3) * 1.4) + hx;
      const x = 6.5 + w + (i > 4 ? 1 : 0);
      const y = 11 + i;
      p.rect(x, y, 3, 2, i > 6 ? '#e7587f' : '#ff6f91');
      p.px(x, y, i < 4 ? '#ffb0c4' : '#ff8fae');
    }
    // ---- 金色尾鳍（分叉两瓣，随帧摆动） ----
    const tipX = 13 + sway * 1.7;
    const tipY = 32.5;
    p.poly([[tipX - 1.5, tipY - 1], [tipX - 6.5, tipY + 3.2 + sway * 0.4], [tipX - 4.2, tipY + 5.8], [tipX - 0.5, tipY + 3.4]], (x, y) => (x < tipX - 4 ? '#ffe680' : '#ffd23f'));
    p.poly([[tipX + 1.6, tipY - 1], [tipX + 6.2, tipY + 2.4 - sway * 0.4], [tipX + 5.0, tipY + 5.4], [tipX + 1.0, tipY + 3.2]], (x, y) => (x > tipX + 4 ? '#ffe680' : '#ffd23f'));
    // ---- 鱼尾（从腰部向下 S 形收细） ----
    for (let i = 0; i <= 15; i++) {
      const k = i / 15;
      const cx = 13.5 + Math.sin(k * Math.PI * 1.25 + f * 1.1) * (1.2 + 2.6 * k) + sway * k * k;
      const cy = 17.5 + k * 14.5;
      const rx = 3.5 - k * 1.7;
      const ry = 1.8 - k * 0.35;
      p.ellipse(cx, cy, rx, ry, (x, y, d) => {
        if (d > 0.72) return '#187e8a';
        if (y < cy - ry * 0.2) return '#9bfff0';
        if (((x + y * 2) % 4 + 4) % 4 === 0) return '#c5fff6';
        if (y > cy + ry * 0.35) return '#239e9f';
        return '#46d8cb';
      });
    }
    // 尾根金色腰带
    p.rect(9, 17, 9, 2, '#ffd76a');
    p.rect(9, 17, 9, 1, '#fff0a8');
    p.px(14, 18, '#ffb43a');
    // ---- 上身（肤色） ----
    p.ellipse(13.4, 14.8, 3.3, 4.0, (x, y) => {
      if (y >= 17) return '#e8b596';
      if (x <= 11 && y <= 15) return '#fff0e0';
      return '#ffe0c8';
    });
    // 贝壳上衣（金色小扇贝）
    p.ellipse(11.2, 13.4, 2.1, 1.7, (x, y) => (y <= 13 ? '#fff0a8' : '#ffd76a'));
    p.ellipse(15.8, 13.4, 2.1, 1.7, (x, y) => (y <= 13 ? '#fff0a8' : '#ffd76a'));
    p.px(11, 13, '#ff9fc0');
    p.px(16, 13, '#ff9fc0');
    // 手臂（自然垂下 / 微微抬起）
    if (f === 1) {
      p.line(10.6, 14.2, 7.6, 11.6, '#ffe0c8', 2);
      p.px(7, 11, '#ffe0c8');
    } else {
      p.line(10.6, 14.6, 8.6, 18.8, '#ffd2b8', 2);
      p.line(16.2, 14.6, 18.0, 18.6, '#ffe0c8', 2);
    }
    // ---- 脸 ----
    p.ellipse(13.6, 8.8, 4.2, 4.3, (x, y) => {
      if (y <= 6.4) return '#fff2e4';
      if (x >= 15 && y >= 10) return '#ffd2b8';
      return '#ffe0c8';
    });
    // 刘海
    p.ellipse(13.6, 4.7, 4.6, 2.4, (x, y) => (y <= 4 ? '#ff8fae' : '#ff6f91'));
    p.rect(9.5, 4, 8, 1, '#ffb0c4');
    p.px(11, 6, '#ff6f91');
    p.px(15, 6, '#ff6f91');
    // 眼睛（大眼 + 高光）
    p.rect(11, 8, 2, 3, '#fff7e6');
    p.rect(12, 8, 1, 3, '#1a2740');
    p.px(11, 8, '#ffffff');
    p.rect(15, 8, 2, 3, '#fff7e6');
    p.rect(15, 8, 1, 3, '#1a2740');
    p.px(16, 8, '#ffffff');
    // 腮红、微笑、小鼻子
    p.px(10, 10, '#ff9fb5');
    p.px(17, 10, '#ff9fb5');
    p.px(13, 11, '#d9687f');
    p.px(14, 11, '#d9687f');
    p.px(14, 10, '#e8a48c');
    // 金色海星发夹
    p.rect(7, 2, 2, 2, '#ffd76a');
    p.px(7, 1, '#ffe680');
    p.px(6, 2, '#ffe680');
    p.px(8, 2, '#ffe680');
    p.px(7, 3, '#ffe680');
    p.px(7, 2, '#fff6c8');
    return (pp) => {
      // 发丝高光 & 鱼尾鳞片亮点
      pp.px(9, 7, '#ffd0de');
      pp.px(10, 5, '#ffd0de');
      pp.px(14, 20, '#d8fff8');
      pp.px(12 + Math.round(sway), 24, '#d8fff8');
      pp.px(15 + Math.round(sway), 27, '#d8fff8');
      // 尾鳍金粉
      pp.px(tipX - 4, tipY + 3, '#fff3c0');
      pp.px(tipX + 4, tipY + 3, '#fff3c0');
      // 手腕泡泡珠
      pp.px(18, 19, '#ffd76a');
      pp.px(19, 18, '#fff0a8');
    };
  };

  // 12. 狮子鱼 —— 红橙奶油斑马纹 + 扇形胸鳍 + 毒棘（掠食者）
  painters.lionfish = function (p, f) {
    const ty = f === 1 ? -1 : f === 2 ? 1 : 0;
    // 尾鳍
    p.poly([[9, 14.5], [5, 10 + ty], [2, 10.5 + ty], [4, 14.5], [2, 18.5 + ty], [5, 19 + ty], [9, 15.5]], (x, y) => {
      if (x <= 4) return '#ffe1bd';
      return ((x + y) % 4 < 2) ? '#ff7f52' : '#ffe1bd';
    });
    // 背棘（长短交错）
    const spines = [[9, 10], [12, 9], [15, 8], [18, 7], [21, 8], [24, 9], [26, 11]];
    spines.forEach(([sx, sy], i) => {
      const tipY = sy - (i % 2 === 0 ? 6 : 5);
      p.line(sx, sy + 1, sx + (i < 3 ? -1 : i > 3 ? 1 : 0), tipY, i % 2 === 0 ? '#ff8f5e' : '#ffd6ae', 1);
    });
    // 大扇形胸鳍（身体后层）
    p.poly([[15, 16], [6, 21 + ty], [3, 25 + ty], [9, 25 + ty], [16, 21]], (x, y) => {
      if ((x + y * 2) % 5 < 2) return '#ffd0a4';
      if ((x + y * 2) % 5 < 4) return '#ff8654';
      return '#e04a35';
    });
    // 身体（斑马纹）
    p.ellipse(17, 15, 9.2, 6.3, (x, y, d) => {
      const band = ((Math.floor((x + Math.sin(y * 0.9) * 1.2) / 3.2)) % 3 + 3) % 3;
      let c = band === 0 ? '#d83c33' : band === 1 ? '#ff8b52' : '#fff0d2';
      if (y <= 12) c = band === 0 ? '#f25a42' : band === 1 ? '#ffb07a' : '#fff8ea';
      if (y >= 18) c = band === 0 ? '#a82b2b' : band === 1 ? '#cf5a32' : '#e6c59d';
      if (d > 0.82 && y >= 17) c = band === 0 ? '#7c1d23' : '#983726';
      return c;
    });
    // 眼睛与嘴
    p.rect(23, 12, 3, 3, '#fff7e6');
    p.rect(24, 12, 2, 3, '#1b0b15');
    p.px(23, 12, '#ffffff');
    p.px(27, 16, '#5a1420');
    p.px(28, 16, '#7c2026');
    p.px(28, 15, '#ffd6ae');
    return (pp) => {
      // 胸鳍鳍条
      pp.line(14, 17, 6, 22 + ty, '#ffe2c2', 1);
      pp.line(14, 18, 5, 24 + ty, '#ffd0a4', 1);
      pp.line(15, 19, 10, 24 + ty, '#ffe2c2', 1);
      pp.px(5, 22 + ty, '#fff1dc');
      // 体侧亮点
      pp.px(19, 12, '#fff9ee');
      pp.px(20, 11, '#ffe6c8');
      pp.px(12, 13, '#ffe6c8');
      spines.forEach(([sx, sy], i) => { if (i % 2 === 0) pp.px(sx, sy - 5, '#fff0d8'); });
    };
  };

  // 13. 鹦嘴鱼 —— 蓝绿渐变鳞身 + 粉橙鳍 + 鹦鹉喙
  painters.parrot = function (p, f) {
    const ty = f === 1 ? -1 : f === 2 ? 1 : 0;
    p.poly([[9, 12], [5, 7 + ty], [2, 8 + ty], [4, 12], [2, 16 + ty], [5, 16.5 + ty], [9, 13]], (x) => {
      if (x <= 4) return '#ff9fc0';
      return '#5fe3d2';
    });
    // 背鳍
    p.poly([[9, 8], [12, 4], [17, 2.5], [22, 4], [25, 8]], (x, y) => (y <= 4 ? '#ffd27a' : y <= 6 ? '#ffb05c' : '#ff8e8e'));
    // 臀鳍
    p.poly([[10, 16], [12, 20], [17, 22], [22, 20], [24, 16]], (x, y) => (y >= 20 ? '#ff7fa8' : '#ffa0b8'));
    // 身体（上青下粉，带鳞片）
    p.ellipse(17, 12, 10, 6.2, (x, y, d) => {
      let c = '#3fcdb6';
      if (y <= 8) c = '#54e4d4';
      if (y >= 15) c = '#ff9fb8';
      if (y >= 15 && x <= 9) c = '#e77a9d';
      if (d > 0.82 && y >= 16) c = '#d85f8c';
      const sc = hash2(x * 2 + 1, y * 3 + 2);
      if (d < 0.82 && sc > 0.84) c = y < 12 ? '#a8fff2' : '#ffd0e0';
      else if (d < 0.82 && sc < 0.12) c = y < 12 ? '#2e9f93' : '#e07098';
      if (x >= 24 && y >= 9 && y <= 14) c = y < 12 ? '#8ff0e6' : '#ffc6d6';
      return c;
    });
    // 鹦鹉喙
    p.rect(26, 10, 3, 4, '#fff3da');
    p.rect(27, 12, 3, 2, '#ffd8d0');
    p.rect(28, 11, 1, 2, '#fffaf0');
    p.px(28, 13, '#8a4458');
    p.px(29, 11, '#ffedc8');
    // 眼睛
    p.rect(22, 9, 3, 3, '#fff7e6');
    p.rect(23, 9, 2, 3, '#0c1a2a');
    p.px(22, 9, '#ffffff');
    return (pp) => {
      // 胸鳍
      pp.poly([[16, 14], [15, 18 + ty * 0.5], [19, 18], [20, 15]], (x, y) => (y >= 17 ? '#ffb8cc' : '#7cf0dc'));
      pp.px(17, 16, '#c8fff4');
      // 鳍条
      pp.line(13, 5, 16, 8, '#ffe6b0', 1);
      pp.line(18, 4, 19, 8, '#ffe6b0', 1);
      pp.line(12, 17, 16, 20, '#ffd0dc', 1);
      pp.px(21, 5, '#fff0c0');
      // 鳃线
      pp.px(24, 14, '#2e9f93');
      pp.px(25, 15, '#2e9f93');
    };
  };

  // 14. 灯笼鱼 —— 深蓝深海鱼身 + 头顶发光小灯笼
  painters.lantern = function (p, f) {
    const ty = f === 1 ? -1 : f === 2 ? 1 : 0;
    p.poly([[9, 16], [4, 11 + ty], [2, 12 + ty], [4.5, 16], [2, 20 + ty], [4, 21 + ty], [9, 17]], (x) => (x <= 4 ? '#3d6a96' : '#1d3a5c'));
    p.poly([[11, 11], [14, 7], [19, 6], [23, 9]], (x, y) => (y <= 8 ? '#3a6c9c' : '#1b3554'));
    p.ellipse(15, 16, 7.8, 6.4, (x, y, d) => {
      let c = '#244b73';
      if (y <= 12) c = '#33618f';
      if (y >= 19) c = '#11253f';
      if (y <= 11 && x >= 10 && x <= 16 && d < 0.7) c = '#4d84b8';
      if (d > 0.84 && y >= 18) c = '#0b1a2e';
      if (d < 0.8 && hash2(x + 3, y + 7) > 0.9) c = '#3f74a4';
      if (y >= 20 && x >= 14) c = '#1c3a5c';
      return c;
    });
    // 大嘴与尖牙
    p.poly([[19, 18], [24, 17], [23, 21], [18, 22]], (x, y) => (y <= 18 ? '#081322' : (y >= 21 ? '#1a3352' : '#0d1c30')));
    p.px(21, 17, '#fff2d0'); p.px(22, 17, '#fff2d0');
    p.px(21, 20, '#fff2d0'); p.px(20, 21, '#ffe2b0');
    // 眼睛
    p.rect(18, 13, 3, 3, '#ffe9a8');
    p.rect(19, 13, 2, 3, '#0a1728');
    p.px(18, 13, '#fff8e0');
    // 胸鳍
    p.poly([[12, 18], [9, 21 + ty * 0.5], [13, 21], [15, 19]], '#2c587f');
    // 灯笼柄与发光体
    p.line(16, 11, 20, 7, '#3a678a', 1);
    p.line(20, 7, 23, 5, '#2a4f70', 1);
    p.ellipse(24, 4.5, 2.6, 2.4, (x, y) => (x >= 24 && y <= 4 ? '#fffbe0' : y <= 5 ? '#ffe27a' : '#ffb84a'));
    return (pp) => {
      pp.px(24, 3, '#ffffff'); pp.px(23, 4, '#fff6c8'); pp.px(26, 4, '#ffe27a'); pp.px(24, 6, '#ffd15c');
      pp.px(13, 14, '#7fb2dd'); pp.px(11, 17, '#5f97c6');
      pp.px(22, 18, '#fffbe8');
      pp.line(14, 8, 16, 10, '#6aa0cc', 1);
      pp.line(18, 7, 19, 10, '#6aa0cc', 1);
    };
  };

  // 15. 电鳗 —— 长条波浪身形 + 黄腹 + 电光（掠食者）
  painters.eel = function (p, f) {
    const phase = f === 0 ? 0 : f === 1 ? -0.75 : 0.75;
    const waveAt = (k) => Math.sin(k * Math.PI * 1.9 + phase) * (0.9 + 2.0 * k);
    // 背鳍 / 臀鳍薄膜
    for (let i = 2; i <= 36; i++) {
      const k = i / 40;
      const cy = 9 + waveAt(k);
      const r = 1.7 + Math.sin(Math.min(1, k * 1.1) * Math.PI) * 1.4;
      p.rect(i, Math.round(cy - r - 1.5), 1, 2, k < 0.3 ? '#d9a93a' : '#eecb55');
      p.rect(i, Math.round(cy + r + 1.0), 1, 2, k < 0.3 ? '#b98a2e' : '#d9ab3f');
    }
    // 身体（尾巴→头）
    for (let i = 2; i <= 40; i++) {
      const k = i / 40;
      const cy = 9 + waveAt(k);
      const r = 1.7 + Math.sin(Math.min(1, k * 1.1) * Math.PI) * 1.5;
      p.ellipse(i, cy, 1.6, r, (x, y) => {
        const dy = y - cy;
        if (dy < -r * 0.35) return k > 0.82 ? '#5f8048' : '#47683a';
        if (dy > r * 0.35) return '#e8c84a';
        if (Math.abs(dy) < 0.9 && i % 5 === 0) return '#8fe9ff';
        return k > 0.8 ? '#73934f' : '#5b7f46';
      });
    }
    // 尾鳍
    const tyTail = 9 + waveAt(0.05);
    p.poly([[4, tyTail], [1, tyTail - 4], [1, tyTail + 4]], '#e8c84a');
    p.poly([[3, tyTail], [1, tyTail - 2], [1, tyTail + 2]], '#ffdf6a');
    // 头部
    const hx = 39;
    const hy = Math.round(9 + waveAt(0.98));
    p.ellipse(hx, hy, 3.2, 2.9, (x, y) => (y <= hy - 1 ? '#7c9c54' : y >= hy + 1.5 ? '#d9b44a' : '#6a8c4a'));
    p.rect(38, hy - 1, 2, 2, '#fff2c0');
    p.px(39, hy - 1, '#101a12');
    p.px(39, hy, '#101a12');
    p.px(41, hy + 2, '#2e3a18');
    p.px(42, hy + 1, '#3f4c20');
    return (pp) => {
      const e1 = 8 + (f * 3) % 9, e2 = 22 + (f * 5) % 8, e3 = 32 + f;
      pp.px(e1, Math.round(9 + waveAt(e1 / 40)) - 2, '#c8f7ff');
      pp.px(e2, Math.round(9 + waveAt(e2 / 40)) + 2, '#8fe9ff');
      pp.px(e3, Math.round(9 + waveAt(e3 / 40)) - 1, '#e8fcff');
      for (let i = 6; i <= 34; i += 6) {
        const k = i / 40;
        pp.px(i, Math.round(9 + waveAt(k) - 2.2), '#b8d68a');
      }
      for (let i = 5; i <= 33; i += 4) {
        const k = i / 40;
        pp.px(i, Math.round(9 + waveAt(k) + 2.0), '#fff0a0');
      }
      for (let i = 8; i <= 30; i += 7) {
        const k = i / 40;
        pp.px(i, Math.round(9 + waveAt(k) - 3.4), '#ffe27a');
      }
    };
  };

  // 16. 翻车鱼 —— 圆滚滚银灰巨身 + 上下翼鳍 + 截形尾（掠食者）
  painters.sunfish = function (p, f) {
    const sway = f === 0 ? 0 : f === 1 ? -1.6 : 1.6;
    // 截形尾（舵鳍）
    p.poly([[10, 20], [6, 11], [4 + sway, 9], [5 + sway * 0.5, 20], [4 + sway, 31], [6, 29], [10, 20]], (x, y) => {
      if (x <= 6) return '#8fb6c9';
      if (y % 5 === 0) return '#6f96ac';
      return '#a7c9d8';
    });
    // 高背鳍
    p.poly([[9, 16], [11, 7], [15 + sway * 0.3, 2], [20, 2.5], [24, 8], [26, 17]], (x, y) => {
      let c = '#7ba5ba';
      if (y <= 6) c = '#a9cbd9';
      if (x <= 15 && y >= 10) c = '#5f8aa2';
      if ((x + y) % 7 === 0) c = '#cfe4ec';
      return c;
    });
    // 臀鳍
    p.poly([[10, 24], [12, 31], [16 + sway * 0.3, 35], [21, 34], [25, 30], [27, 22]], (x, y) => {
      let c = '#6f99ae';
      if (y >= 32) c = '#94bacb';
      if (x <= 15 && y <= 27) c = '#557f96';
      if ((x + y) % 7 === 0) c = '#cfe4ec';
      return c;
    });
    // 身体
    p.ellipse(22, 20, 14.2, 10.6, (x, y, d) => {
      let c = '#90b7ca';
      if (y <= 14) c = '#b7d4e0';
      if (y <= 11 && x >= 14 && x <= 24 && d < 0.68) c = '#d8eaf0';
      if (y >= 25) c = '#5f8ba3';
      if (y >= 28 && d > 0.8) c = '#456e86';
      if (d > 0.86 && x <= 14) c = '#6c95ab';
      const sp = hash2(x * 2 + 5, y * 2 + 9);
      if (d < 0.86 && sp > 0.88) c = '#dceef4';
      else if (d < 0.86 && sp < 0.13) c = '#5d88a0';
      if (x === 27 && y >= 15 && y <= 25) c = '#6b95ab';
      return c;
    });
    // 大眼睛与小嘴
    p.rect(31, 17, 4, 4, '#fff7e6');
    p.rect(32, 17, 3, 4, '#0c1b28');
    p.px(31, 17, '#ffffff');
    p.px(32, 18, '#e6f4f8');
    p.rect(36, 22, 3, 2, '#4a748c');
    p.px(37, 23, '#2d5268');
    p.px(36, 21, '#c1dce7');
    // 胸鳍
    p.poly([[28, 22], [25, 27 + sway * 0.4], [30, 26], [32, 23]], '#a9cbda');
    return (pp) => {
      pp.line(13, 9, 16 + sway * 0.2, 3, '#d2e6ee', 1);
      pp.line(17, 8, 19, 3, '#d2e6ee', 1);
      pp.line(21, 9, 21, 4, '#d2e6ee', 1);
      pp.line(14, 30, 17 + sway * 0.2, 34, '#d2e6ee', 1);
      pp.line(18, 31, 20, 33, '#d2e6ee', 1);
      pp.px(5 + Math.round(sway), 11, '#e2f0f5');
      pp.px(4 + Math.round(sway), 20, '#e2f0f5');
      pp.px(5 + Math.round(sway), 29, '#e2f0f5');
      pp.px(18, 12, '#f2fafc');
      pp.px(20, 11, '#e2f0f5');
      pp.px(15, 22, '#c2dce7');
      pp.px(38, 22, '#e6f3f8');
    };
  };

  // ------------------------------------------------------------------
  // 构建所有鱼精灵
  // ------------------------------------------------------------------
  const SIZES = {
    clown: [30, 20], blue: [30, 20], yellow: [28, 22], butterfly: [24, 26], angel: [26, 30],
    puffer: [26, 24], seahorse: [20, 26], jelly: [20, 26], mandarin: [26, 20], ray: [36, 22], turtle: [38, 26],
    mermaid: [24, 38],
    lionfish: [34, 28], parrot: [32, 24], lantern: [28, 26], eel: [44, 18], sunfish: [42, 36],
  };
  const OUTLINE_COLORS = {
    jelly: OUTLINE_PURPLE, seahorse: '#3a1c10', ray: '#081b30', turtle: OUTLINE_TEAL,
    mermaid: '#30163c',
    lionfish: '#3a1218', parrot: '#0a2630', lantern: '#070f1c', eel: '#101a26', sunfish: '#0f2a33',
  };

  const FISH_SPRITES = {};
  for (const id of Object.keys(SIZES)) {
    const [w, h] = SIZES[id];
    const frames = makeFrames(w, h, (p, f) => painters[id](p, f), OUTLINE_COLORS[id]);
    const entry = {
      id,
      w,
      h,
      frames,
      lookup: id === 'ray' || id === 'turtle' ? [0, 1, 2, 1] : [0, 1, 0, 2],
    };
    if (id === 'puffer') {
      // 鼓起来的河豚用更大的画布
      entry.puff = [];
      for (let f = 0; f < 3; f++) {
        const p = new Painter(32, 32);
        const overlay = painters.puffer(p, f, true);
        p.outline(OUTLINE);
        if (overlay) overlay(p);
        entry.puff.push(p.canvas);
      }
    }
    FISH_SPRITES[id] = entry;
  }

  // ------------------------------------------------------------------
  // 装饰精灵
  // ------------------------------------------------------------------
  function buildDecor() {
    const D = {};

    // 粉色扇形珊瑚（基础装饰）
    {
      const p = new Painter(34, 38);
      const branches = [
        [[16, 35], [16, 27], [16, 20]],
        [[16, 28], [10, 22], [6, 14], [4, 9]],
        [[16, 26], [11, 18], [10, 9], [11, 4]],
        [[16, 26], [17, 17], [19, 8], [19, 4]],
        [[16, 27], [22, 21], [26, 13], [28, 8]],
        [[16, 31], [23, 27], [29, 21], [31, 17]],
        [[10, 22], [8, 18], [6, 16]],
        [[22, 21], [24, 18], [26, 17]],
      ];
      for (const line of branches) {
        for (let i = 0; i < line.length - 1; i++) {
          p.line(line[i][0], line[i][1], line[i + 1][0], line[i + 1][1], (x, y) => (x < 14 ? '#ff86a5' : '#f25f8a'), 2);
        }
      }
      // 枝端圆润小鼓包
      for (const [x, y] of [[4, 9], [11, 4], [19, 4], [28, 8], [31, 17], [6, 16], [26, 17], [10, 9], [19, 8], [26, 13]]) {
        p.ellipse(x + 0.5, y + 0.5, 1.8, 1.8, (xx, yy) => (yy < y ? '#ffc0d0' : '#ff7d9f'));
      }
      // 根部
      p.rect(13, 33, 7, 4, '#b94a72');
      p.rect(15, 30, 3, 6, '#d85a82');
      D.fanCoral = p.finish(OUTLINE, (pp) => {
        for (const [x, y] of [[5, 8], [11, 3], [19, 3], [27, 7], [26, 12], [10, 8], [6, 15]]) pp.px(x, y, '#ffd6e2');
        pp.px(16, 22, '#ffb0c6');
        pp.px(12, 17, '#ffb0c6');
        pp.px(21, 18, '#ffb0c6');
      });
    }

    // 气泡石（商店装饰）
    {
      const p = new Painter(26, 16);
      p.poly([[4, 14], [6, 8], [19, 8], [22, 14]], (x, y) => {
        if (y === 8) return '#bfe0ea';
        if (y === 9) return '#8bb8c8';
        if (x < 9) return '#7ba6b6';
        if (x > 17) return '#4f7a8f';
        return '#5f8fa3';
      });
      p.rect(10, 6, 6, 2, '#3a6278');
      p.px(11, 5, '#8bd8e8');
      p.px(14, 5, '#8bd8e8');
      p.rect(7, 11, 3, 1, '#3a6278');
      p.rect(15, 11, 4, 1, '#3a6278');
      p.rect(12, 12, 2, 1, '#3a6278');
      p.rect(8, 9, 4, 2, '#a8dcea');
      D.bubbler = p.finish(OUTLINE, (pp) => {
        pp.rect(17, 9, 3, 1, '#ffd23f');
        pp.px(18, 10, '#ffd23f');
        pp.px(9, 10, '#e6f7fb');
      });
    }

    // 珍珠贝（商店装饰）
    {
      const p = new Painter(44, 26);
      // 下壳
      p.ellipse(22, 20, 15.5, 5.6, (x, y) => {
        if (y >= 22) return '#8f4f9e';
        if (y >= 20) return '#b26ac2';
        if (((x - 22) % 4 + 4) % 4 === 0) return '#d495e0';
        return '#c27fd2';
      });
      // 上壳（半开）
      p.ellipse(22, 13, 15.5, 8.2, (x, y) => {
        if (y > 15) return null; // 只保留上半片
        if (y <= 7) return '#ffc4e8';
        if (y <= 9) return '#f29ad4';
        if (((x - 22) % 4 + 4) % 4 === 0) return '#ffb0df';
        return '#e486c8';
      });
      // 壳缘裙边
      for (let x = 7; x <= 37; x++) {
        const wave = Math.round(Math.sin(x * 0.9) * 1.2);
        p.px(x, 15 + wave, '#8fe3e8');
        if (x % 2 === 0) p.px(x, 14 + wave, '#5fc7d4');
      }
      // 珍珠
      p.ellipse(22, 17, 5.2, 4.8, (x, y, d) => {
        if (d > 0.78) return '#b9dff2';
        if (y <= 14) return '#ffffff';
        if (x >= 24 && y >= 18) return '#d5e9f7';
        return '#eef8ff';
      });
      // 壳面棱纹
      for (const [x0, y0, x1, y1] of [[12, 11, 10, 14], [17, 7, 16, 12], [27, 7, 28, 12], [32, 11, 34, 14]]) {
        p.line(x0, y0, x1, y1, '#c76bb3', 1);
      }
      D.clam = p.finish(OUTLINE, (pp) => {
        pp.rect(19, 14, 2, 1, '#ffffff');
        pp.px(25, 16, '#ffffff');
        pp.px(23, 19, '#b8d9ee');
        // 壳缘青绿海藻
        pp.px(9, 17, '#8fe3a8');
        pp.px(12, 18, '#6fd49a');
        pp.px(33, 17, '#8fe3a8');
      });
    }

    // 岩石（背景 & 前景）
    function rock(w, h, seed, topColor, midColor, darkColor, hiColor, moss) {
      const p = new Painter(w, h);
      const centers = [];
      for (let i = 0; i < 7; i++) {
        const t = (i + 0.5) / 7;
        const cx = 6 + t * (w - 14) + (hash2(i + seed, 3) - 0.5) * 6;
        const peak = Math.sin(t * Math.PI) * (h * 0.55 + hash2(i + seed, 7) * h * 0.28);
        const cy = h - 2 - peak * 0.45;
        const rx = w * (0.12 + hash2(i + seed, 11) * 0.07);
        const ry = Math.max(6, peak * 0.55 + 4);
        centers.push([cx, cy, rx, ry]);
      }
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          let inside = false, bestTop = 999;
          for (const [cx, cy, rx, ry] of centers) {
            const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
            const d = dx * dx + dy * dy;
            if (d <= 1) {
              inside = true;
              bestTop = Math.min(bestTop, (y + 0.5 - cy) / ry);
              break;
            }
          }
          if (!inside) continue;
          let c = midColor;
          if (bestTop < -0.35) c = hiColor;
          else if (bestTop < 0.05) c = topColor;
          if (y > h * 0.72) c = darkColor;
          // 岩石纹理
          if (hash2(x * 3 + seed, y * 7) > 0.84) c = darkColor;
          if (hash2(x * 5 + seed, y * 2) > 0.9) c = topColor;
          // 裂纹
          if ((x + y * 2 + seed * 13) % 23 === 0 && y > h * 0.25 && y < h * 0.8) c = darkColor;
          // 苔藓
          if (moss && y < h * 0.42 && hash2(x + seed, y * 3) > 0.72) c = moss;
          p.px(x, y, c);
        }
      }
      return p.finish(OUTLINE);
    }
    D.rockLeft = rock(84, 52, 11, '#4d7e92', '#335e76', '#1f3e55', '#6b9dae', '#4fa27c');
    D.rockRight = rock(88, 46, 23, '#466f8a', '#2f536f', '#1c374f', '#6b93ac', '#489a7a');
    D.rockSmall = rock(42, 20, 37, '#4d7e92', '#335e76', '#1f3e55', '#6b9dae', null);

    // 珊瑚花园（重新设计）：鹿角珊瑚 + 管状珊瑚 + 海葵 + 礁石底
    {
      const p = new Painter(58, 36);
      // 礁石底座
      p.poly([[2, 34], [6, 28], [20, 26], [38, 26], [52, 28], [56, 34]], (x, y) => {
        if (y <= 28) return '#6f8fa0';
        if (y >= 32) return '#2c4a5c';
        return hash2(x * 3, y * 5) > 0.6 ? '#4a6b7d' : '#587c8e';
      });
      // 橙色鹿角珊瑚（左侧多叉）
      const stag = [
        [[12, 27], [12, 20], [9, 14], [8, 8]],
        [[12, 21], [15, 15], [16, 9], [19, 5]],
        [[9, 14], [5, 12], [4, 8]],
        [[15, 15], [13, 10], [13, 6]],
        [[12, 24], [8, 21], [5, 18]],
      ];
      for (const line of stag) {
        for (let i = 0; i < line.length - 1; i++) {
          p.line(line[i][0], line[i][1], line[i + 1][0], line[i + 1][1], (x) => (x < 11 ? '#ffb45c' : '#f2703a'), 2);
        }
      }
      for (const [x, y] of [[8, 8], [19, 5], [4, 8], [13, 6], [5, 18]]) p.ellipse(x + 0.5, y + 0.5, 1.6, 1.6, '#ffd88a');
      // 紫色管状珊瑚（中间，高低错落）
      for (const [x, top, w] of [[25, 13, 3], [29, 8, 3], [33, 11, 3], [37, 16, 2], [22, 18, 2]]) {
        for (let yy = top; yy < 27; yy++) {
          for (let xx = x; xx < x + w; xx++) {
            p.px(xx, yy, xx === x ? '#d3aeff' : yy < top + 3 ? '#ead6ff' : '#9a5be0');
          }
        }
        p.rect(x, top, w, 1, '#f6eaff');
        p.px(x + 1, top + 1, '#5c2d99');
      }
      // 蓝绿海葵（右侧）
      for (const [x, y] of [[44, 26], [47, 22], [50, 25], [53, 23], [46, 27], [51, 27]]) {
        p.rect(x, y - 4, 2, 5, x % 2 === 0 ? '#4fd6c8' : '#2fb3a8');
        p.px(x, y - 5, '#b8fff4');
      }
      p.ellipse(49, 27, 5, 2, '#2a6f78');
      D.coralGarden = p.finish(OUTLINE, (pp) => {
        for (const [x, y] of [[8, 7], [19, 4], [29, 7], [33, 10], [47, 21]]) pp.px(x, y, '#fff3cf');
      });
    }

    // 矮珍珠草毯（重新设计）：厚实绒毯 + 起伏边缘 + 珍珠气泡
    {
      const p = new Painter(66, 20);
      for (let x = 2; x < 64; x++) {
        const edge = Math.round(Math.sin(x * 0.35) * 1.4);
        const top = 8 + edge;
        for (let y = top; y < 18; y++) {
          const v = hash2(x * 7, y * 11);
          p.px(x, y, y > 15 ? '#155a3d' : y > 12 ? '#1f7a4e' : v > 0.75 ? '#8fe98a' : v > 0.4 ? '#48c76a' : '#2f9a5e');
        }
      }
      p.rect(3, 17, 60, 2, '#124a33');
      for (const [x, y] of [[14, 9], [33, 7], [49, 10]]) {
        p.px(x, y, '#eaffe8');
        p.px(x + 1, y - 1, '#ffffff');
      }
      D.carpet = p.finish(OUTLINE, (pp) => {
        pp.px(9, 12, '#b8f5a8'); pp.px(24, 11, '#b8f5a8'); pp.px(42, 13, '#b8f5a8'); pp.px(57, 12, '#b8f5a8');
      });
    }

    // 石山岩组（Iwagumi，重新设计）：一大两小三主石 + 草皮
    {
      const p = new Painter(66, 50);
      p.ellipse(33, 44, 30, 5, (x, y) => (y >= 46 ? '#1c6b46' : y >= 43 ? '#2f9a5e' : '#4ecb6c'));
      for (let i = 0; i < 70; i++) {
        const x = 4 + Math.floor(hash2(i, 11) * 58);
        const y = 38 + Math.floor(hash2(i, 13) * 10);
        p.px(x, y, hash2(i, 17) > 0.55 ? '#9cf08f' : '#3fb865');
      }
      // 主石（右侧，斜层理青龙石）
      p.poly([[38, 45], [28, 32], [30, 16], [36, 6], [44, 7], [49, 19], [53, 34], [49, 45]], (x, y) => {
        const vein = (x + y * 0.6) % 8;
        if (y <= 10) return '#d6c6a2';
        if (x <= 33) return vein < 2 ? '#c2d0d4' : '#a3b3b8';
        if (x >= 45) return vein < 2 ? '#3d5361' : '#526c7c';
        if (vein < 1.2) return '#4a6372';
        if (vein < 2.6) return '#93a5ac';
        return '#758b95';
      });
      // 左石
      p.poly([[18, 45], [8, 35], [9, 24], [15, 20], [21, 27], [24, 38], [23, 45]], (x, y) => {
        if (y <= 24) return '#b9cbd1';
        if (x <= 12) return '#93a8b1';
        if (x >= 19) return '#445c6b';
        return '#718996';
      });
      // 前方小石
      p.poly([[27, 47], [26, 38], [31, 34], [36, 38], [37, 47]], (x, y) => {
        if (y <= 37) return '#e6d6b3';
        if (x >= 33) return '#a58c66';
        return '#cbb690';
      });
      p.line(37, 15, 41, 24, '#3b5160', 1);
      p.line(41, 24, 43, 35, '#3b5160', 1);
      p.line(12, 28, 16, 37, '#3c5261', 1);
      for (const [x, y, w] of [[33, 10, 6], [36, 7, 5], [11, 24, 5], [14, 21, 4], [28, 36, 5]]) {
        p.rect(x, y, w, 2, '#58c975');
        p.px(x + 1, y, '#a9f29d');
      }
      D.iwagumi = p.finish(OUTLINE, (pp) => {
        pp.px(38, 9, '#f4e9cf'); pp.px(31, 25, '#dbe7ea'); pp.px(11, 27, '#dbe7ea'); pp.px(30, 40, '#f5ead2');
      });
    }

    // 莫斯树桩（新增）：老树桩 + 蓬松莫斯冠 + 气根
    {
      const p = new Painter(60, 58);
      const woodLo = '#2e1c10', woodMain = '#5c3b25', woodHi = '#8a5f3d';
      p.poly([[24, 56], [26, 40], [25, 28], [29, 20], [35, 20], [38, 30], [37, 42], [40, 56]], (x, y) => {
        if (x <= 28) return woodHi;
        if (x >= 35) return woodLo;
        return ((x * 3 + y) % 5 === 0) ? woodLo : woodMain;
      });
      p.poly([[18, 56], [24, 48], [26, 56]], woodMain);
      p.poly([[40, 56], [37, 47], [45, 56]], woodLo);
      p.ellipse(32, 20, 4, 2, '#b08a5e');
      p.px(31, 20, '#e0c090');
      const moss = (cx, cy, rx, ry) => p.ellipse(cx, cy, rx, ry, (x, y) => {
        const h = hash2(x * 3, y * 5);
        if (h > 0.74) return '#a6f49a';
        if (h > 0.42) return '#52c975';
        return '#2f9a5e';
      });
      moss(32, 14, 13, 8);
      moss(20, 18, 8, 5);
      moss(44, 18, 8, 5);
      moss(32, 9, 8, 4);
      for (const [x, y, h] of [[18, 22, 6], [46, 22, 5], [24, 20, 4], [40, 20, 4]]) {
        for (let i = 0; i < h; i++) p.px(x, y + i, i % 2 ? '#52c975' : '#2f9a5e');
      }
      for (const [x, y] of [[28, 36], [37, 34], [33, 44]]) {
        p.ellipse(x, y, 2.4, 1.7, '#3aa864');
        p.px(x - 1, y - 1, '#8fe58a');
      }
      D.mossTree = p.finish(OUTLINE, (pp) => {
        pp.px(30, 8, '#d7ffd0'); pp.px(24, 14, '#c8fbc0'); pp.px(41, 15, '#c8fbc0'); pp.px(30, 24, '#c99a6a');
      });
    }

    // 荷兰花圃（重新设计）：十丛多色有茎草 + 阶梯层次
    {
      const p = new Painter(80, 60);
      p.rect(4, 56, 72, 3, '#2a1b12');
      const stems = [
        { x: 9, h: 36, col: ['#c44a5f', '#ff6f85', '#ffb0c0'], leaf: 3.0 },
        { x: 16, h: 46, col: ['#c96a1f', '#ff9a4a', '#ffd28a'], leaf: 2.6 },
        { x: 23, h: 32, col: ['#2f8a4a', '#57cc6c', '#a9f29d'], leaf: 3.2 },
        { x: 30, h: 50, col: ['#a82f5e', '#f05c8a', '#ffb7cf'], leaf: 2.6 },
        { x: 37, h: 40, col: ['#8a3fb8', '#b07dff', '#e0c8ff'], leaf: 2.8 },
        { x: 44, h: 52, col: ['#1f7a4a', '#35b86a', '#8ceb9a'], leaf: 2.6 },
        { x: 51, h: 34, col: ['#d86a2a', '#ffa04d', '#ffe0a8'], leaf: 3.0 },
        { x: 58, h: 44, col: ['#b83a6e', '#ff6f9f', '#ffc4dc'], leaf: 2.6 },
        { x: 65, h: 38, col: ['#2f8a4a', '#4fbf6a', '#a0eb98'], leaf: 2.8 },
        { x: 72, h: 30, col: ['#c44a5f', '#ff7f95', '#ffc0cf'], leaf: 2.4 },
      ];
      stems.forEach((st, idx) => {
        const bend = (idx % 2 === 0 ? 1 : -1) * (2.2 + (idx % 3));
        for (let s = 0; s <= st.h; s += 1) {
          const k = s / st.h;
          const x = Math.round(st.x + Math.sin(k * 1.9 + idx) * bend * k + bend * k * k * 0.5);
          const y = 55 - s;
          p.px(x, y, k < 0.45 ? st.col[0] : st.col[1]);
          if (s % 3 === 0 && s > 3) {
            const dir = (s / 3) % 2 === 0 ? 1 : -1;
            const lw = Math.round(st.leaf * (1.05 - k * 0.45));
            p.ellipse(x + dir * (lw * 0.7), y, lw, 1.15, (lx, ly) => (ly <= y ? st.col[2] : st.col[1]));
            if (lw > 2) p.px(Math.round(x + dir * lw * 0.7), y, st.col[0]);
          }
        }
      });
      for (const x of [13, 28, 43, 61, 70]) {
        p.ellipse(x, 54, 3.2, 1.6, '#2f9a5e');
        p.px(x, 53, '#8ceb9a');
      }
      D.holland = p.finish(OUTLINE, (pp) => {
        pp.px(15, 22, '#fff0b8'); pp.px(30, 16, '#ffe0ec'); pp.px(44, 12, '#d7ffd0'); pp.px(56, 24, '#fff0c8'); pp.px(70, 30, '#ffe0ec');
      });
    }

    // 沉木拱桥（重新设计）：盘曲沉木 + 莫斯 + 铁皇冠
    {
      const p = new Painter(76, 46);
      const woodMain = '#5c3b25', woodHi = '#8a5f3d', woodLo = '#33200f';
      const limb = (pts, th) => {
        for (let i = 0; i < pts.length - 1; i++) {
          const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
          p.line(x0, y0, x1, y1, woodLo, th + 1);
          p.line(x0, y0 - 1, x1, y1 - 1, woodMain, th);
          p.line(x0, y0 - 1, x1, y1 - 1, woodHi, 1);
        }
      };
      limb([[10, 42], [19, 36], [26, 27], [35, 21], [45, 17], [55, 17], [63, 11]], 4);
      limb([[19, 36], [17, 25], [21, 15], [19, 6]], 3);
      limb([[48, 18], [56, 27], [65, 31], [70, 40]], 3);
      limb([[55, 17], [62, 8], [68, 5]], 2);
      limb([[4, 43], [18, 42], [30, 43], [44, 42], [60, 43], [72, 42]], 3);
      limb([[26, 27], [31, 34], [29, 42]], 2);
      limb([[41, 19], [47, 27], [52, 32]], 2);
      for (const [x, y] of [[22, 32], [37, 23], [51, 18], [16, 20]]) {
        p.px(x, y, '#2a180b');
        p.px(x + 1, y + 1, '#7c5435');
      }
      const moss = (cx, cy, rx, ry) => p.ellipse(cx, cy, rx, ry, (x, y) => {
        const h = hash2(x * 3, y * 5);
        if (h > 0.72) return '#9cf08f';
        if (h > 0.4) return '#52c975';
        return '#2f9a5e';
      });
      moss(19, 22, 4, 2.8);
      moss(31, 18, 4.6, 3);
      moss(45, 13, 5, 3.2);
      moss(60, 16, 3.6, 2.6);
      moss(66, 32, 3.4, 2.4);
      moss(11, 39, 4, 2.4);
      for (const [x, y] of [[27, 33], [51, 27], [62, 6]]) {
        p.ellipse(x, y, 2.4, 1.8, '#3aa864');
        p.px(x - 1, y - 1, '#8fe58a');
        p.px(x + 1, y, '#2b7d4d');
      }
      D.driftwood = p.finish(OUTLINE, (pp) => {
        pp.px(13, 40, '#c99a6a'); pp.px(33, 22, '#c99a6a'); pp.px(50, 16, '#c99a6a'); pp.px(20, 25, '#b8f5a8'); pp.px(45, 12, '#c8fbc0');
      });
    }

    // 巨枝沉木（大型造景）：斜贯缸体的粗壮沉木 + 多级大枝 + 莫斯 + 铁皇冠
    {
      const p = new Painter(176, 124);
      const woodLo = '#2b1a0d', woodMain = '#5a3923', woodHi = '#8b603d', woodDeep = '#1f1209';
      const limb = (pts, th) => {
        for (let i = 0; i < pts.length - 1; i++) {
          const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
          p.line(x0, y0, x1, y1, woodLo, th + 2);
          p.line(x0, y0, x1, y1, woodMain, th);
          p.line(x0, y0 - 1, x1, y1 - 1, woodHi, Math.max(1, Math.floor(th / 3)));
        }
      };
      // 主干：左下 → 右上
      limb([[14, 118], [30, 104], [48, 88], [66, 74], [86, 62], [106, 54], [126, 44], [146, 30], [162, 14]], 9);
      // 次级大枝
      limb([[48, 88], [44, 66], [50, 46], [44, 24], [48, 8]], 6);
      limb([[86, 62], [92, 44], [88, 26], [94, 10]], 5);
      limb([[106, 54], [118, 70], [134, 80], [150, 82], [166, 92]], 5);
      limb([[126, 44], [136, 26], [148, 12], [160, 6]], 4);
      limb([[66, 74], [62, 92], [70, 106], [68, 118]], 5);
      limb([[30, 104], [22, 88], [26, 70], [20, 54]], 4);
      // 根部
      limb([[6, 120], [26, 117], [48, 119], [70, 117], [92, 119], [112, 117]], 5);
      // 木纹结疤
      for (const [x, y] of [[36, 98], [58, 80], [78, 66], [98, 57], [118, 48], [140, 34], [46, 60], [90, 36], [128, 74]]) {
        p.rect(x, y, 2, 2, woodDeep);
        p.px(x + 2, y + 1, '#9c6f48');
      }
      // 莫斯（枝背与顶部）
      const moss = (cx, cy, rx, ry) => p.ellipse(cx, cy, rx, ry, (x, y) => {
        const h = hash2(x * 3, y * 5);
        if (h > 0.74) return '#a6f49a';
        if (h > 0.42) return '#52c975';
        return '#2f9a5e';
      });
      moss(46, 30, 9, 5);
      moss(50, 14, 7, 4);
      moss(90, 20, 8, 5);
      moss(92, 36, 6, 4);
      moss(142, 16, 8, 5);
      moss(156, 8, 6, 4);
      moss(118, 66, 7, 4);
      moss(148, 80, 7, 4);
      moss(64, 96, 6, 4);
      moss(24, 60, 6, 4);
      moss(88, 58, 6, 3.6);
      // 垂挂莫斯丝
      for (const [x, y, h] of [[40, 34, 7], [54, 20, 5], [86, 26, 6], [140, 22, 6], [152, 14, 5], [122, 72, 5], [144, 86, 5], [20, 66, 5]]) {
        for (let i = 0; i < h; i++) p.px(x, y + i, i % 2 ? '#52c975' : '#2f9a5e');
      }
      // 铁皇冠 / 水榕叶片
      for (const [x, y] of [[34, 108], [58, 110], [96, 108], [126, 96], [20, 96], [160, 88]]) {
        p.ellipse(x, y, 3.4, 2.2, '#3aa864');
        p.px(x - 1, y - 1, '#8fe58a');
        p.px(x + 2, y + 1, '#2b7d4d');
      }
      // 压底石
      p.poly([[100, 121], [104, 112], [114, 110], [122, 115], [124, 121]], (x, y) => (y <= 113 ? '#b9cbd1' : x >= 116 ? '#445c6b' : '#718996'));
      D.bigBranch = p.finish(OUTLINE, (pp) => {
        pp.px(30, 100, '#c99a6a'); pp.px(70, 70, '#c99a6a'); pp.px(110, 50, '#c99a6a'); pp.px(150, 24, '#c99a6a');
        pp.px(46, 28, '#d7ffd0'); pp.px(90, 18, '#d7ffd0'); pp.px(142, 14, '#d7ffd0'); pp.px(118, 64, '#c8fbc0');
      });
    }

    // 假山叠石（大型造景）：三层叠石 + 洞穴 + 小瀑布 + 苔藓
    {
      const p = new Painter(140, 108);
      const rockCol = (x, y, seed) => {
        const v = hash2(x * 3 + seed, y * 7);
        if (y < 26) return v > 0.6 ? '#c9d6da' : '#b3c3c9';
        if (x < 46) return v > 0.55 ? '#a3b6bd' : '#8ea3ac';
        if (x > 96) return v > 0.55 ? '#4d6675' : '#3f5563';
        return v > 0.6 ? '#758b95' : '#637a85';
      };
      // 后峰
      p.poly([[22, 106], [30, 70], [38, 44], [50, 22], [62, 8], [74, 12], [84, 30], [92, 54], [100, 80], [104, 106]], (x, y) => rockCol(x, y, 3));
      // 左肩石
      p.poly([[4, 106], [8, 84], [18, 66], [30, 60], [42, 70], [48, 90], [48, 106]], (x, y) => rockCol(x + 8, y, 7));
      // 右肩石
      p.poly([[88, 106], [92, 82], [102, 64], [116, 58], [128, 68], [136, 86], [136, 106]], (x, y) => rockCol(x - 6, y, 11));
      // 前排矮石
      p.poly([[18, 106], [24, 92], [40, 88], [54, 94], [58, 106]], (x, y) => rockCol(x, y, 17));
      p.poly([[78, 106], [82, 94], [96, 90], [108, 96], [112, 106]], (x, y) => rockCol(x + 20, y, 23));
      // 层理裂纹
      for (const [x0, y0, x1, y1] of [[44, 34, 70, 30], [40, 52, 82, 46], [36, 70, 88, 64], [14, 80, 40, 76], [98, 76, 128, 72]]) {
        p.line(x0, y0, x1, y1, '#33485a', 1);
      }
      // 洞穴
      p.ellipse(66, 92, 12, 9, (x, y) => (y < 88 ? '#1b2b3a' : '#0f1b27'));
      p.ellipse(66, 94, 8, 6, '#08111a');
      // 小瀑布
      for (let y = 40; y < 86; y++) {
        const x = 56 + Math.round(Math.sin(y * 0.4) * 1);
        p.px(x, y, y % 5 === 0 ? '#ffffff' : '#9be4f5');
        p.px(x + 1, y, y % 7 === 0 ? '#e8fbff' : '#6fc7e0');
      }
      p.ellipse(57, 87, 5, 2.4, '#bfefff');
      // 苔藓与蕨类
      for (const [x, y, w] of [[56, 10, 12], [48, 24, 10], [66, 28, 8], [26, 62, 12], [104, 60, 12], [36, 88, 10], [88, 90, 10], [70, 12, 8]]) {
        p.rect(x, y, w, 2, '#4fc06f');
        for (let i = 0; i < w; i += 2) p.px(x + i, y - 1, '#9cf08f');
      }
      for (const [x, y] of [[30, 58], [116, 56], [62, 6], [90, 52]]) {
        p.ellipse(x, y, 3, 2, '#3aa864');
        p.px(x - 1, y - 1, '#8fe58a');
      }
      D.rockery = p.finish(OUTLINE, (pp) => {
        pp.px(62, 12, '#eef6f8'); pp.px(52, 28, '#dbe7ea'); pp.px(110, 64, '#dbe7ea'); pp.px(57, 44, '#ffffff'); pp.px(58, 66, '#e8fbff');
      });
    }

    // 破碎高达（大型造景）：半埋在沙里的机体残骸，锈蚀 + 青苔 + 露出的骨架
    {
      const p = new Painter(112, 100);
      const cx = 58, cy = 62, ang = -0.30;
      const rot = (x, y) => {
        const dx = x - cx, dy = y - cy;
        return [cx + dx * Math.cos(ang) - dy * Math.sin(ang), cy + dx * Math.sin(ang) + dy * Math.cos(ang)];
      };
      const box = (x, y, w, h, color) => {
        p.poly([rot(x, y), rot(x + w, y), rot(x + w, y + h), rot(x, y + h)], color);
      };
      const seg = (x0, y0, x1, y1, color, th) => {
        const a = rot(x0, y0), b = rot(x1, y1);
        p.line(a[0], a[1], b[0], b[1], color, th || 1);
      };
      const white = '#e9eef2', whiteLo = '#b7c2cc', blue = '#2f5fb8', blueLo = '#1f3f82', red = '#c8372f', redLo = '#8f2420';
      const yellow = '#f2c531', frame = '#2a303b', frameLo = '#191d25';
      // 腿（大部分被沙埋住）
      box(44, 70, 12, 26, (x, y) => (x < 50 ? white : whiteLo));
      box(62, 70, 12, 20, (x, y) => (x < 68 ? white : whiteLo));
      box(44, 78, 12, 3, frame);
      // 腰
      box(48, 62, 24, 8, (x, y) => (y < 66 ? red : redLo));
      // 胸甲
      box(42, 40, 36, 22, (x, y) => (x < 56 ? blue : blueLo));
      box(46, 46, 8, 6, yellow);
      box(66, 46, 8, 6, yellow);
      box(58, 40, 4, 22, frame);
      // 脖子与头
      box(57, 36, 8, 4, frame);
      box(50, 20, 22, 17, (x, y) => (x < 60 ? white : y < 26 ? white : whiteLo));
      box(53, 27, 16, 4, '#0d1b14');
      box(54, 28, 14, 2, '#3dff8a');
      box(56, 33, 10, 4, red);
      // V 字天线
      seg(61, 21, 50, 8, yellow, 2);
      seg(61, 21, 73, 8, yellow, 2);
      box(59, 18, 4, 4, red);
      // 左肩甲 + 左臂
      box(28, 38, 14, 16, (x, y) => (y < 46 ? white : whiteLo));
      box(28, 50, 14, 3, red);
      box(30, 54, 10, 20, (x, y) => (x < 34 ? white : whiteLo));
      box(30, 74, 10, 6, frame);
      // 右肩（被打碎，露出骨架）
      box(78, 38, 14, 9, (x, y) => (y < 43 ? white : whiteLo));
      box(79, 47, 10, 8, frame);
      box(81, 49, 6, 4, frameLo);
      // 掉落的右前臂
      box(90, 70, 16, 10, (x, y) => (x < 98 ? white : whiteLo));
      box(90, 76, 16, 3, red);
      // 破损缺口与裂纹
      seg(44, 42, 52, 52, frameLo, 1);
      seg(52, 52, 48, 60, frameLo, 1);
      seg(70, 44, 76, 56, frameLo, 1);
      seg(66, 22, 70, 30, frameLo, 1);
      box(64, 54, 8, 6, frameLo);
      // 锈斑（落在机体上）
      for (const [x, y] of [[46, 44], [70, 52], [52, 24], [32, 44], [62, 74], [94, 74], [40, 60]]) {
        const q = rot(x, y);
        p.px(q[0], q[1], '#b5582a');
        p.px(q[0] + 1, q[1], '#8f3f1c');
      }
      // 沙堆（半埋）
      p.poly([[2, 99], [10, 88], [26, 84], [44, 88], [60, 82], [78, 86], [94, 82], [108, 90], [110, 99]], (x, y) => {
        const v = hash2(x * 5, y * 3);
        if (y < 88) return v > 0.6 ? '#f0e2b6' : '#e2d09c';
        return v > 0.6 ? '#d8c48c' : '#c9b277';
      });
      // 青苔
      for (const [x, y, w] of [[26, 84, 14], [58, 82, 12], [88, 82, 10], [14, 90, 10]]) {
        p.rect(x, y, w, 2, '#4fc06f');
        for (let i = 0; i < w; i += 2) p.px(x + i, y - 1, '#9cf08f');
      }
      for (const [x, y] of [[40, 40], [74, 40], [50, 60]]) {
        const q = rot(x, y);
        p.ellipse(q[0], q[1], 2.2, 1.6, '#3aa864');
        p.px(q[0] - 1, q[1] - 1, '#8fe58a');
      }
      D.gundam = p.finish(OUTLINE, (pp) => {
        const e = rot(60, 28);
        pp.px(e[0], e[1], '#d8ffe6');
        const h = rot(54, 23);
        pp.px(h[0], h[1], '#ffffff');
        const s = rot(48, 44);
        pp.px(s[0], s[1], '#6f95e6');
      });
    }

    return D;
  }

  const DECOR_SPRITES = buildDecor();

  // ------------------------------------------------------------------
  // 小图标 & 粒子精灵
  // ------------------------------------------------------------------
  function buildIcons() {
    const I = {};

    // 金币
    {
      const p = new Painter(11, 11);
      p.ellipse(5.5, 5.5, 4.4, 4.4, (x, y, d) => {
        if (d > 0.68) return '#c98618';
        if (y <= 4 && x <= 5) return '#ffe36a';
        if (x >= 7 || y >= 7) return '#f0ab27';
        return '#ffd23f';
      });
      I.coin = p.finish('#5f3a12', (pp) => {
        pp.rect(5, 3, 1, 5, '#c98a1a');
        pp.rect(4, 4, 1, 3, '#fff0a0');
        pp.px(6, 5, '#fff0a0');
        pp.px(5, 5, '#fff0a0');
      });
    }

    // 小鱼币（商店里用的大金币做底）
    {
      const p = new Painter(13, 13);
      p.ellipse(6.5, 6.5, 5.3, 5.3, (x, y, d) => {
        if (d > 0.7) return '#c98618';
        if (y <= 5 && x <= 6) return '#ffe36a';
        if (x >= 8 || y >= 8) return '#f0ab27';
        return '#ffd23f';
      });
      I.coinBig = p.finish('#5f3a12', (pp) => {
        pp.rect(6, 4, 1, 6, '#c98a1a');
        pp.rect(5, 5, 1, 4, '#fff0a0');
        pp.px(7, 6, '#fff0a0');
      });
    }

    // 鱼食（小虾）
    {
      const p = new Painter(14, 13);
      // 尾巴
      p.poly([[2, 9], [0.8, 6.5], [1.2, 11], [3.5, 10.5]], '#e85c3a');
      // 弯弯的身体
      p.ellipse(4.2, 8.6, 2.4, 2.2, '#f26a45');
      p.ellipse(6.2, 6.4, 2.6, 2.4, (x, y) => (y <= 6 ? '#ff9a6e' : '#f27048'));
      p.ellipse(8.6, 5.8, 2.5, 2.2, (x, y) => (y <= 5 ? '#ffb08a' : '#f7845c'));
      // 头
      p.ellipse(10.6, 7.2, 2.3, 2.1, (x, y) => (y <= 7 ? '#ffb894' : '#f7845c'));
      // 分节纹
      p.px(7, 5, '#ffd2b8');
      p.px(5, 7, '#ffd2b8');
      p.px(8, 8, '#ffd2b8');
      // 眼睛
      p.px(11, 7, '#3a1a10');
      p.px(12, 7, '#fff7e6');
      // 长须
      p.px(12, 5, '#e85c3a');
      p.px(12, 4, '#e85c3a');
      I.food = p.finish('#4a1e14', (pp) => {
        pp.px(10, 6, '#ffe0cc');
        pp.px(5, 6, '#ffe0cc');
      });
    }

    // 爱心（前景气泡）
    {
      const p = new Painter(9, 9);
      const shape = [
        '.##.##.',
        '#######',
        '#######',
        '#######',
        '.#####.',
        '..###..',
        '...#...',
      ];
      shape.forEach((row, y) => {
        row.split('').forEach((ch, x) => {
          if (ch === '#') p.px(x + 1, y + 1, y <= 2 ? '#ff8fb0' : '#ff5f8f');
        });
      });
      I.heart = p.finish('#591c3a', (pp) => {
        pp.px(2, 2, '#fff0f5');
        pp.px(3, 2, '#ffd0de');
        pp.px(2, 3, '#ffd0de');
      });
    }

    // 食物颗粒（小 pellet）
    I.pellet = (() => {
      const p = new Painter(7, 7);
      p.ellipse(3.5, 3.5, 2.3, 2.1, (x, y) => (y <= 2 ? '#ffd08a' : y >= 4 ? '#c96a2a' : '#f29745'));
      return p.finish('#4f2512', (pp) => {
        pp.px(2, 2, '#fff0c2');
      });
    })();

    // 气泡（高光）
    I.bubble = (() => {
      const c = newCanvas(10, 10);
      const x = c.getContext('2d');
      x.fillStyle = 'rgba(180,240,250,0.22)';
      x.beginPath(); x.arc(5, 5, 4, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(200,248,255,0.75)';
      x.lineWidth = 1; x.beginPath(); x.arc(5, 5, 4, 0, Math.PI * 2); x.stroke();
      x.fillStyle = 'rgba(255,255,255,0.95)'; x.fillRect(3, 2, 2, 1); x.fillRect(2, 3, 1, 1);
      return c;
    })();

    // 星形小闪光
    I.sparkle = (() => {
      const p = new Painter(7, 7);
      p.rect(3, 0, 1, 7, '#fff6c8');
      p.rect(0, 3, 7, 1, '#fff6c8');
      p.rect(2, 2, 3, 3, '#ffffff');
      p.px(3, 3, '#fff0a0');
      return p.canvas;
    })();

    // 海星（静态沙地装饰）
    {
      const p = new Painter(13, 13);
      const cx = 6.5, cy = 6.5;
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? 5.2 : 2.2;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      p.poly(pts, (x, y) => (y < 6 ? '#ffb05c' : '#ef7d3c'));
      I.starfish = p.finish('#5c2a18', (pp) => {
        pp.px(6, 4, '#ffe0a0'); pp.px(5, 3, '#ffd080'); pp.px(6, 6, '#ffc070');
      });
    }

    // 贝壳
    {
      const p = new Painter(11, 9);
      p.ellipse(5.5, 5.5, 4.4, 3.2, (x, y) => {
        if (y <= 4) return '#fff2d8';
        if ((x + y) % 3 === 0) return '#e9c99a';
        return '#f6dcb6';
      });
      p.rect(3, 2, 5, 1, '#d9b88a');
      I.shell = p.finish('#6a4a34');
    }

    // 小海草簇（不做描边，直接由世界绘制函数动态画）
    return I;
  }

  const ICONS = buildIcons();

  // ------------------------------------------------------------------
  // 对外接口
  // ------------------------------------------------------------------
  window.AQSpritesPixel = {
    OUTLINE,
    Painter,
    newCanvas,
    hash2,
    clamp,
    rgbOf,
    FISH: FISH_SPRITES,
    DECOR: DECOR_SPRITES,
    ICONS,
    // 供世界绘制复用的小图标
    drawIcon(ctx, name, x, y) {
      const c = ICONS[name];
      if (c) ctx.drawImage(c, Math.round(x), Math.round(y));
    },
  };
  // 兼容旧引用（艺术风格切换器会在加载完所有素材后重新指定 window.AQSprites）
  window.AQSprites = window.AQSpritesPixel;
})();
