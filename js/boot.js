'use strict';
// 画布在游戏脚本到达前保持透明。先铺上水面和加载提示，避免首屏长时间空白。
(() => {
  const canvas = document.getElementById('tank');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = 480, H = 270, scale = 2;
  canvas.width = W * scale;
  canvas.height = H * scale;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = '#0e4a56';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffe7a8';
  ctx.font = '15px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('鱼缸正在注水…', W / 2, H / 2);
})();
