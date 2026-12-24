'use strict';
// 更新简报：按公告 ID 记入 localStorage，展示当下立即记为已读，刷新后不再弹出。
(function () {
  const NOTICE_ID = '2026-12-breed-balance';
  const NOTICE_KEY = 'moyu-aquarium-notice';

  const COPY = {
    title: '小缸更新简报',
    sections: [
      {
        heading: '锦鲤上新',
        body: '商店迎来长鳍锦鲤。售价 20000 金币，大约每 48 秒吐出 10 枚金币。锦鲤没有品质，也不参加繁殖。它会随机换上橘白、红金、蓝金、黑金、白金五种颜色：一轮里五种都会出现，新一轮的第一条也不会和上一条同色，这份进度会跟着存档保存。把它请回家，愿好运也一起住进小缸。',
      },
      {
        heading: '繁殖系统调整',
        body: '同一对同种成鱼仍然只能配对一次。亲子，以及同父或同母的鱼，现在也不能配对。亲鱼休息二十分钟，鱼苗十分钟长大。这次更新后出生的宝宝，包括美人鱼，按原来回收价的一半出售；已经在缸里的鱼不会因此降价。旧存档里已经长大的鱼会保持成年，配对记录和亲鱼身份也会保留。打氧机仍是一次安装，装上后鱼苗更容易获得更好的品质。',
      },
    ],
    close: '知道了',
  };

  function alreadySeen() {
    try { return localStorage.getItem(NOTICE_KEY) === NOTICE_ID; } catch { return true; }
  }

  function markSeen() {
    try { localStorage.setItem(NOTICE_KEY, NOTICE_ID); } catch { /* 无法写入时不再反复打扰 */ }
  }

  function closeNotice() {
    const root = document.getElementById('moyu-notice');
    if (root) root.remove();
    document.removeEventListener('keydown', onKey, true);
    document.body.classList.remove('notice-open');
  }

  function onKey(e) {
    if (e.key !== 'Escape') return;
    if (!document.getElementById('moyu-notice')) return;
    e.preventDefault();
    e.stopPropagation();
    closeNotice();
  }

  function showNotice() {
    if (alreadySeen() || document.getElementById('moyu-notice')) return;
    markSeen();

    const root = document.createElement('div');
    root.id = 'moyu-notice';
    root.className = 'moyu-notice';
    if (window.aquarium && window.aquarium.isDesktop) root.classList.add('moyu-notice-desktop');
    root.setAttribute('role', 'presentation');

    const card = document.createElement('div');
    card.className = 'moyu-notice-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'moyu-notice-title');

    const title = document.createElement('h2');
    title.id = 'moyu-notice-title';
    title.textContent = COPY.title;
    card.appendChild(title);

    for (const section of COPY.sections) {
      const block = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = section.heading;
      const body = document.createElement('p');
      body.textContent = section.body;
      block.appendChild(heading);
      block.appendChild(body);
      card.appendChild(block);
    }

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'moyu-notice-ok';
    button.textContent = COPY.close;
    button.addEventListener('click', closeNotice);
    card.appendChild(button);

    root.appendChild(card);
    root.addEventListener('click', (e) => {
      if (e.target === root) closeNotice();
    });
    card.addEventListener('click', (e) => e.stopPropagation());

    document.body.appendChild(root);
    document.body.classList.add('notice-open');
    document.addEventListener('keydown', onKey, true);
    const resetNoticeScroll = () => {
      card.scrollTop = 0;
      root.scrollTop = 0;
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
      window.scrollTo(0, 0);
    };
    button.focus({ preventScroll: true });
    resetNoticeScroll();
    requestAnimationFrame(resetNoticeScroll);
  }

  function start() {
    if (window.aquarium && typeof window.aquarium.info === 'function') {
      window.aquarium.info().then((info) => {
        if (info && info.isTest) return;
        showNotice();
      }).catch(() => showNotice());
      return;
    }
    showNotice();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
