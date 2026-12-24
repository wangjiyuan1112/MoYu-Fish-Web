'use strict';

// 只让当前持有写权限的页面推进鱼缸。隐藏时交回锁，接管时先校验主档。
window.AQTabs = (() => {
  let key, owner, handoff, revision, unlock, timer;
  let active = false, waiting = false, generation = 0;
  const id = crypto.randomUUID?.() || Date.now() + '-' + Math.random();
  const dialog = document.getElementById('tab-conflict');
  const button = dialog.querySelector('button');
  const message = dialog.querySelector('p');

  function show(text) {
    if (document.hidden) return;
    message.textContent = text;
    if (!dialog.open) dialog.showModal();
  }

  function release() {
    ++generation;
    clearTimeout(timer);
    waiting = false;
    button.disabled = false;
    if (!active) return;
    active = false;
    try {
      if (localStorage.getItem(owner) === id) localStorage.removeItem(owner);
    } catch { /* 禁用本地存储时仍允许单页临时游玩 */ }
    unlock?.();
    unlock = null;
    AUDIO.setEnabled(false);
  }

  // 全量比对上次读写的原文，兼容没有修订号的旧档、还原和导入。
  function check(raw) {
    if (!active) return false;
    if (localStorage.getItem(owner) === id && revision === raw) return true;
    release();
    show('其他页面更新了进度。继续前将重新读取最新存档。');
    return false;
  }

  function activate() {
    localStorage.setItem(owner,id);
    const raw = localStorage.getItem(key);
    if (raw !== revision) {
      editing?.cancel();
      storageBlocked = false;
      storageNotice = '';
      state = loadState();
      resetRuntime();
      resumeNests();
      window.AQMobileShop?.close();
      addToast(storageNotice || '已同步最新存档');
    }
    revision = raw;
    active = true;
    waiting = false;
    lastTs = 0;
    if (dialog.open) dialog.close();
    AUDIO.setEnabled(!state.muted);
  }

  function acquire(takeover = false) {
    if (active || waiting || document.hidden) return;
    waiting = true;
    button.disabled = true;
    const token = ++generation;
    const attempt = async retries => {
      if (token !== generation || document.hidden) return;
      try {
        if (navigator.locks) {
          // 不强抢锁，先让旧窗口完成最后一次保存。
          await navigator.locks.request(key,{ifAvailable:true},lock => {
            if (!lock || token !== generation || document.hidden) return;
            activate();
            return new Promise(done => { unlock = done; });
          });
        } else if (!localStorage.getItem(owner) || (takeover && !retries)) {
          // 旧浏览器依靠写入令牌、storage 事件和主档比对。
          activate();
        }
      } catch {
        if (token !== generation) return;
        // 浏览器禁止持久化时让游戏沿用原来的导出提示。
        storageBlocked = true;
        storageNotice = '浏览器无法保存进度，请手动导出存档';
        active = true;
        waiting = false;
        dialog.close();
        addToast(storageNotice,5);
      }
      if (token !== generation || active || document.hidden) return;
      if (retries > 0) {
        timer = setTimeout(() => attempt(retries-1),120);
        return;
      }
      waiting = false;
      button.disabled = false;
      show('另一页正在养鱼。接管后，另一页会暂停，这里将读取最新进度。');
    };
    if (takeover) {
      try { localStorage.setItem(handoff, id + ':' + token); } catch {}
    }
    attempt(takeover ? 20 : 2);
  }

  function start(saveKey) {
    key = saveKey;
    owner = key + ':writer';
    handoff = key + ':handoff';
    try { revision = localStorage.getItem(key); } catch { revision = null; }
    dialog.oncancel = e => e.preventDefault();
    button.onclick = () => acquire(true);
    window.addEventListener('storage',e => {
      if (!active) return;
      if (e.key === handoff && e.newValue === localStorage.getItem(handoff)) {
        if (editing) finishLayout(false);
        saveNow();
        release();
        show('鱼缸已在另一页继续，本页已暂停。');
      } else if (e.key === owner || e.key === key || e.key === null) {
        check(localStorage.getItem(key));
      }
    });
    window.addEventListener('pagehide',() => {
      if (active && !editing) saveNow();
      release();
    });
    window.addEventListener('pageshow',() => acquire());
  }

  return {start, acquire, release, check, committed:raw=>{ revision=raw; }, get paused(){return !active;}};
})();
