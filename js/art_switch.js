/*
 * 美术风格切换器
 * ------------------------------------------------------------------
 * 默认使用「晴海绘卷」；低多边形（缸好有鱼风格）素材暂存保留，
 * 可通过右键菜单「美术：…」、?art=pixel / ?art=lowpoly 或 localStorage 切换。
 * 只加载所选风格，精灵和背景就绪后启动游戏。
 */
(function () {
  'use strict';
  var KEY = 'moyu-aquarium-art-style-v2';
  var style = 'reef';

  function readSaved() {
    try {
      var s = localStorage.getItem(KEY);
      if (s === 'reef' || s === 'pixel' || s === 'lowpoly') return s;
    } catch (e) { /* ignore */ }
    return null;
  }
  function readQuery() {
    try {
      var q = new URLSearchParams(location.search);
      var a = q.get('art');
      if (a === 'reef' || a === 'pixel' || a === 'lowpoly') return a;
    } catch (e) { /* ignore */ }
    return null;
  }

  var fromQuery = readQuery();
  if (fromQuery) {
    style = fromQuery;
    try { localStorage.setItem(KEY, style); } catch (e) { /* ignore */ }
  } else {
    var saved = readSaved();
    if (saved) style = saved;
  }

  window.AQArtStyle = style;
  function script(file) {
    return new Promise((resolve,reject) => {
      const el = document.createElement('script');
      el.onload = resolve;
      el.onerror = () => reject(new Error(file));
      el.src = 'js/' + file;
      document.body.appendChild(el);
    });
  }
  async function start() {
    const suffix = style === 'pixel' ? '.js' : '_lowpoly.js';
    await script('sprites' + suffix);
    window.AQSprites = style === 'pixel' ? window.AQSpritesPixel : window.AQSpritesLowPoly;
    await script('world' + suffix);
    window.AQWorld = style === 'pixel' ? window.AQWorldPixel : window.AQWorldLowPoly;
    if (style === 'reef') {
      await script('reef.js');
      await window.installReef();
    }
    await script('game.js');
  }
  start().catch(err => {
    console.error(err);
    const ctx = document.getElementById('tank').getContext('2d');
    ctx.fillStyle = '#173344';
    ctx.fillRect(0,0,480,270);
    ctx.fillStyle = '#fff'; ctx.font = '15px sans-serif';
    ctx.fillText('加载失败，请重新打开小缸。',130,140);
  });

  window.setAQArtStyle = function (next) {
    var v = ['pixel','lowpoly','reef'].includes(next) ? next : 'reef';
    try { localStorage.setItem(KEY, v); } catch (e) { /* ignore */ }
    window.AQArtStyle = v;
    const url = new URL(location.href);
    url.searchParams.delete('art');
    url.searchParams.delete('fresh');
    if (url.href !== location.href) history.replaceState(null,'',url.href);
    location.reload();
  };

  function markBody() {
    if (!document.body) return;
    document.body.classList.remove('art-pixel', 'art-lowpoly');
    document.body.classList.add('art-' + style);
    document.documentElement.setAttribute('data-art', style);
  }
  markBody();
  if (!document.body) document.addEventListener('DOMContentLoaded', markBody);
})();
