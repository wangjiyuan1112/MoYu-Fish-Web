(() => {
  'use strict';

  // 公开网页和正式桌面版默认不挂载。Electron 开发态，或地址显式带 ?cheat=1 时才启用。

  const DOUBLE_D_MS = 500;
  let localDD = false;
  const BACKUP_KEY = 'moyu-cheat-backup-v1';
  const VISIT_BTNS = [
    [0, '0 巨鲸 ×2'],
    [1, '1 海豚 +15'],
    [2, '2 水母'],
    [3, '3 珍珠 +1'],
    [4, '4 海流 +4'],
    [6, '6 寄居蟹'],
    [5, '5 蓝眼泪', false],
  ];

  let mounted = false;
  let openState = false;
  let activeTab = 'visit';
  let draggingHour = false;
  let rootEl = null;
  let dockEl = null;
  let miniBarEl = null;
  let miniLabelEl = null;
  let panelEl = null;
  let summaryEl = null;
  let statusEl = null;
  let visitNameEl = null;
  let visitMetaEl = null;
  let visitProgEl = null;
  let hourSliderEl = null;
  let hourValEl = null;
  let lowPowerBtnEl = null;
  let autoCollapseEl = null;
  let autoNightEl = null;
  let formRowEl = null;
  let selSpeciesEl = null;
  let selQualityEl = null;
  let selStrainEl = null;
  let btnRestoreEl = null;

  const tabBtns = {};
  const panes = {};
  const visitBtns = {};
  const visitCnts = {};

  function hasBackup() {
    try {
      return Boolean(localStorage.getItem(BACKUP_KEY));
    } catch {
      return false;
    }
  }

  function ensureAutoBackup() {
    if (hasBackup() || typeof snapshot !== 'function') return false;
    try {
      localStorage.setItem(BACKUP_KEY, JSON.stringify(snapshot()));
      return true;
    } catch {
      return false;
    }
  }

  function setStatus(text, isErr = false) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.className = isErr ? 'cheat-status err' : 'cheat-status';
  }

  function stopCanvasLeak(el) {
    for (const ev of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel']) {
      el.addEventListener(ev, (e) => e.stopPropagation());
    }
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function makeBtn(text, cls, onClick) {
    const b = el('button', `cheat-btn${cls ? ' ' + cls : ''}`, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function setOpen(next) {
    openState = Boolean(next);
    if (!panelEl || !dockEl) return;
    panelEl.classList.toggle('cheat-hidden', !openState);
    dockEl.classList.toggle('cheat-hidden', localDD || openState);
    refresh();
  }

  function switchTab(tab) {
    activeTab = tab;
    for (const [k, b] of Object.entries(tabBtns)) {
      b.classList.toggle('active', k === tab);
    }
    for (const [k, p] of Object.entries(panes)) {
      p.classList.toggle('cheat-hidden', k !== tab);
    }
  }

  function runMutate(fn, autoSave = true) {
    const backed = ensureAutoBackup();
    try {
      const msg = fn();
      if (autoSave && typeof saveNow === 'function') saveNow();
      setStatus(backed ? `${msg}（已自动备份原档）` : msg, false);
    } catch (err) {
      setStatus(err && err.message ? err.message : String(err), true);
    }
    refresh();
  }

  function triggerVisit(id) {
    runMutate(() => {
      if (id === 5 && autoNightEl.checked) {
        hourOverride = 22;
        light = WORLD.lightingAt(22);
      }
      beginVisit(id);
      return `已触发：${encounters[id][0]}`;
    });
    if (autoCollapseEl.checked) setOpen(false);
  }

  function jumpRatio(ratio) {
    if (!visit) return setStatus('当前没有进行中的奇遇', true);
    visit.age = clamp(visit.duration * ratio, 0, Math.max(0.05, visit.duration - 0.1));
    setStatus(`${encounters[visit.id][0]} 已跳至 ${Math.round(ratio * 100)}%`);
    refresh();
  }

  function advanceVisitSec(sec) {
    if (!visit) return setStatus('当前没有进行中的奇遇', true);
    visit.age = clamp(visit.age + sec, 0, Math.max(0.05, visit.duration - 0.1));
    setStatus(`${encounters[visit.id][0]}：${visit.age.toFixed(1)}s / ${visit.duration}s`);
    refresh();
  }

  function syncFishForm() {
    const isBetta = selSpeciesEl.value === 'betta';
    selStrainEl.classList.toggle('cheat-hidden', !isBetta);
    formRowEl.classList.toggle('three', isBetta);
    if (selSpeciesEl.value === 'mermaid') selQualityEl.value = 'legendary';
  }

  function buildUI() {
    rootEl = el('div');
    rootEl.id = 'cheat-root';

    // 收起态：左下角小按钮 + 奇遇进行中 1 行迷你控制条
    dockEl = el('div', 'cheat-dock');
    miniBarEl = el('div', 'cheat-mini-bar cheat-hidden');
    miniLabelEl = el('span', 'cheat-mini-label', '');
    const miniPlus = el('button', 'cheat-mini-btn', '+5s');
    miniPlus.type = 'button';
    miniPlus.addEventListener('click', () => advanceVisitSec(5));
    const mini44 = el('button', 'cheat-mini-btn', '44%');
    mini44.type = 'button';
    mini44.addEventListener('click', () => jumpRatio(0.44));
    const miniStop = el('button', 'cheat-mini-btn danger', '×');
    miniStop.type = 'button';
    miniStop.title = '结束当前奇遇';
    miniStop.addEventListener('click', () => {
      visit = null;
      setStatus('已结束当前奇遇');
      refresh();
    });
    miniBarEl.append(miniLabelEl, miniPlus, mini44, miniStop);

    const toggleBtn = el('button', 'cheat-btn-toggle', '作弊');
    toggleBtn.type = 'button';
    toggleBtn.title = localDD ? '连按两次 D 打开' : '打开临时作弊器（快捷键 F9 或 `）';
    toggleBtn.addEventListener('click', () => setOpen(true));
    dockEl.append(miniBarEl, toggleBtn);
    stopCanvasLeak(dockEl);

    // 展开态面板
    panelEl = el('section', 'cheat-panel cheat-hidden');
    panelEl.setAttribute('aria-label', '摸鱼小缸临时作弊器');

    const head = el('div', 'cheat-head');
    head.append(el('span', 'cheat-title', '临时作弊器'));
    summaryEl = el('span', 'cheat-summary', '--');
    const closeBtn = el('button', 'cheat-close', '×');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => setOpen(false));
    head.append(summaryEl, closeBtn);

    const tabs = el('div', 'cheat-tabs');
    for (const [id, label] of [['visit', '奇遇事件'], ['env', DAY_ONLY ? '场景' : '昼夜 / 场景'], ['fish', '资源 / 鱼 / 存档']]) {
      const tb = el('button', `cheat-tab${id === 'visit' ? ' active' : ''}`, label);
      tb.type = 'button';
      tb.addEventListener('click', () => switchTab(id));
      tabBtns[id] = tb;
      tabs.append(tb);
    }

    const body = el('div', 'cheat-body');

    // -------- Tab 1: 奇遇 --------
    const paneVisit = el('div', 'cheat-pane');
    const progBox = el('div', 'cheat-progress-box');
    const progRow = el('div', 'cheat-prog-row');
    visitNameEl = el('span', 'cheat-prog-name', '当前奇遇：暂无');
    visitMetaEl = el('span', 'cheat-prog-meta', '--');
    progRow.append(visitNameEl, visitMetaEl);
    visitProgEl = el('progress', 'cheat-prog');
    visitProgEl.max = 100;
    visitProgEl.value = 0;
    progBox.append(progRow, visitProgEl);

    const vGrid = el('div', 'cheat-visit-grid');
    for (const [id, label, wide] of VISIT_BTNS) {
      if (DAY_ONLY && id === 5) continue;
      const vb = el('button', `cheat-btn cheat-visit-btn${wide ? ' wide' : ''}`);
      vb.type = 'button';
      vb.dataset.cheatVisit = String(id);
      const cnt = el('span', 'cheat-cnt', '×0');
      vb.append(el('span', '', label), cnt);
      vb.addEventListener('click', () => triggerVisit(id));
      visitBtns[id] = vb;
      visitCnts[id] = cnt;
      vGrid.append(vb);
    }

    const checks = el('div', 'cheat-checks');
    autoCollapseEl = el('input');
    autoCollapseEl.type = 'checkbox';
    autoCollapseEl.checked = true;
    const lblCollapse = el('label');
    lblCollapse.append(autoCollapseEl, document.createTextNode('触发后自动收起看动画'));

    autoNightEl = el('input');
    autoNightEl.type = 'checkbox';
    autoNightEl.checked = true;
    const lblNight = el('label');
    lblNight.append(autoNightEl, document.createTextNode('宝箱自动切22点'));
    checks.append(lblCollapse);
    if (!DAY_ONLY) checks.append(lblNight);

    const vRow1 = el('div', 'cheat-row');
    vRow1.append(
      makeBtn('+5s', 'blue', () => advanceVisitSec(5)),
      makeBtn('跳44%(看结算)', 'blue', () => jumpRatio(0.44)),
      makeBtn('跳50%', 'blue', () => jumpRatio(0.5)),
      makeBtn('结束奇遇', 'red', () => {
        visit = null;
        setStatus('已结束当前奇遇');
        refresh();
      }),
    );

    const vRow2 = el('div', 'cheat-row');
    vRow2.append(
      makeBtn('1s随机抽', 'gold', () => {
        if (ui.modal) closeModal();
        visit = null;
        state.ocean.wait = 1;
        setStatus('已设 1s 后自然随机抽取奇遇');
        if (autoCollapseEl.checked) setOpen(false);
        refresh();
      }),
      makeBtn('奇遇图鉴', '', () => {
        bookAction('open');
        bookAction('tab0');
        setOpen(false);
      }),
      makeBtn('清奇遇档', 'red', () => runMutate(() => {
        visit = null;
        state.ocean = oceanLog();
        return '已清空奇遇计数与珍珠';
      })),
    );

    const vRow3 = el('div', 'cheat-row');
    vRow3.append(
      makeBtn('成鱼吐币(验×2)', 'green', () => {
        const f = state.fish.find((o) => !o.dead && isGrown(o));
        if (!f) return setStatus('当前没有存活成鱼', true);
        f.sinceFed = 0;
        f.fullness = 100;
        f.coinTimer = 0.05;
        setStatus(`${f.nickname} 将立刻吐币`);
        if (autoCollapseEl.checked) setOpen(false);
      }),
      makeBtn('鱼食→4(验海流)', '', () => runMutate(() => {
        state.food = Math.min(4, state.foodMax);
        return `鱼食已压到 ${state.food}`;
      })),
      ... (DAY_ONLY ? [] : [makeBtn('夜光宝箱', 'gold', () => {
        if (autoNightEl.checked) {
          hourOverride = 22;
          light = WORLD.lightingAt(22);
        }
        window.__aq.spawnNightChest();
        setStatus('已召唤夜光宝箱');
        if (autoCollapseEl.checked) setOpen(false);
      })]),
      makeBtn('海龟爷爷', '', () => {
        window.__aq.spawnTurtle();
        setStatus('已召唤海龟爷爷');
        if (autoCollapseEl.checked) setOpen(false);
      }),
    );

    paneVisit.append(progBox, vGrid, checks, vRow1, vRow2, vRow3);
    panes.visit = paneVisit;

    // -------- Tab 2: 昼夜 / 场景 --------
    const paneEnv = el('div', 'cheat-pane cheat-hidden');
    const eRow1 = el('div', 'cheat-row');
    for (const [label, h, cls] of [
      ['清晨 6:30', 6.5, ''],
      ['正午 14:00', 14, ''],
      ['黄昏 18:35', 18.58, ''],
      ['夜晚 22:00', 22, 'blue'],
      ['恢复系统时钟', null, 'green'],
    ]) {
      eRow1.append(makeBtn(label, cls, () => {
        hourOverride = h;
        light = WORLD.lightingAt(currentHour());
        setStatus(h == null ? `已恢复系统时间（${light.label}）` : `已锁定 ${h}h（${light.label}）`);
        refresh();
      }));
    }

    const rangeRow = el('div', 'cheat-range-row');
    hourSliderEl = el('input');
    hourSliderEl.type = 'range';
    hourSliderEl.min = '0';
    hourSliderEl.max = '23.9';
    hourSliderEl.step = '0.1';
    hourSliderEl.value = '14';
    hourValEl = el('span', 'cheat-range-val', '14.0h 白天');
    hourSliderEl.addEventListener('pointerdown', () => { draggingHour = true; });
    hourSliderEl.addEventListener('input', () => {
      const h = Number(hourSliderEl.value);
      hourOverride = h;
      light = WORLD.lightingAt(h);
      hourValEl.textContent = `${h.toFixed(1)}h ${light.label}`;
    });
    const endHourDrag = () => {
      if (!draggingHour) return;
      draggingHour = false;
      setStatus(`已设时间 ${Number(hourSliderEl.value).toFixed(1)}h（${light.label}）`);
      refresh();
    };
    hourSliderEl.addEventListener('change', endHourDrag);
    hourSliderEl.addEventListener('pointerup', endHourDrag);
    rangeRow.append(el('span', '', '任意时刻'), hourSliderEl, hourValEl);

    const eRow2 = el('div', 'cheat-row');
    lowPowerBtnEl = makeBtn('节能 15 帧：关', '', () => runMutate(() => {
      lowPower = !lowPower;
      return lowPower ? '已开启节能 15 帧' : '已恢复自动帧率';
    }));
    eRow2.append(
      makeBtn('切换场景', 'gold', () => {
        WORLD.nextScene();
        setStatus(`当前场景：${WORLD.sceneName}`);
        refresh();
      }),
      lowPowerBtnEl,
    );
    if (!DAY_ONLY) paneEnv.append(eRow1, rangeRow);
    paneEnv.append(eRow2);
    panes.env = paneEnv;

    // -------- Tab 3: 资源 / 鱼 / 繁殖 / 存档 --------
    const paneFish = el('div', 'cheat-pane cheat-hidden');
    const fRow1 = el('div', 'cheat-row');
    fRow1.append(
      makeBtn('金币+1000', 'gold', () => runMutate(() => {
        state.coins = clamp(state.coins + 1000, 0, 9999999);
        return `当前金币：${state.coins}`;
      })),
      makeBtn('金币+10000', 'gold', () => runMutate(() => {
        state.coins = clamp(state.coins + 10000, 0, 9999999);
        return `当前金币：${state.coins}`;
      })),
      makeBtn('鱼食补满', 'green', () => runMutate(() => {
        state.food = state.foodMax;
        return `鱼食已满：${state.food}/${state.foodMax}`;
      })),
      makeBtn('全造景与鱼缸', 'blue', () => runMutate(() => {
        for (const d of DECOR_DEFS) {
          state.decorOwned[d.id] = true;
          state.decor[d.id] = true;
        }
        for (const tid of Object.keys(WORLD.TANKS)) {
          if (!state.tanks.includes(tid)) state.tanks.push(tid);
        }
        state.autoFeeder = true;
        state.aerator = true;
        return '已解锁全部 20 件装饰、9 款鱼缸与两种设备';
      })),
    );

    const fRow2 = el('div', 'cheat-row');
    fRow2.append(
      makeBtn('豪华鱼缸预设', 'green', () => runMutate(() => {
        window.__aq.rich();
        return '已套用 12 条豪华预设';
      })),
      makeBtn('空白新开档', 'red', () => runMutate(() => {
        const bak = localStorage.getItem(BACKUP_KEY);
        localStorage.removeItem(SAVE_KEY);
        localStorage.removeItem(SAVE_KEY + ':backups');
        localStorage.removeItem(SAVE_KEY + ':events');
        if (bak) localStorage.setItem(BACKUP_KEY, bak);
        window.__aq.resetFresh();
        return '已重置为空白新开档';
      })),
    );

    formRowEl = el('div', 'cheat-form-row');
    selSpeciesEl = el('select', 'cheat-select');
    for (const id of [...SPECIES_ORDER, 'mermaid']) {
      const opt = el('option', '', SPECIES[id].name + (SPECIES[id].predator ? '(掠)' : ''));
      opt.value = id;
      selSpeciesEl.append(opt);
    }
    selQualityEl = el('select', 'cheat-select');
    for (const q of QUALITY_ORDER) {
      const opt = el('option', '', QUALITIES[q].name);
      opt.value = q;
      selQualityEl.append(opt);
    }
    selStrainEl = el('select', 'cheat-select cheat-hidden');
    for (const s of window.AQHabitat.strains) {
      const opt = el('option', '', s);
      opt.value = s;
      selStrainEl.append(opt);
    }
    selSpeciesEl.addEventListener('change', syncFishForm);
    formRowEl.append(selSpeciesEl, selQualityEl, selStrainEl);

    const fRow3 = el('div', 'cheat-row');
    fRow3.append(
      makeBtn('加成鱼', 'blue', () => runMutate(() => {
        const sp = selSpeciesEl.value;
        const opt = { quality: selQualityEl.value, fullness: 100, grow: GROW_SECONDS };
        if (sp === 'betta') opt.genes = { strain: selStrainEl.value, hidden: selStrainEl.value };
        const fish = addFishTo(state, sp, opt);
        return `已加 ${qualityOf(fish).name}${SPECIES[sp].name}（${fish.nickname}）`;
      })),
      makeBtn('强行配对', '', () => runMutate(() => forcePair(false))),
      makeBtn('必出美人鱼', 'gold', () => runMutate(() => forcePair(true))),
    );

    const fRow4 = el('div', 'cheat-row');
    fRow4.append(
      makeBtn('立刻孵化', 'green', () => runMutate(() => {
        const kids = window.__aq.finishBreedingsNow();
        return kids.length ? `已孵化 ${kids.length} 条鱼苗` : '没有孕育中的窝';
      })),
      makeBtn('鱼苗瞬长', '', () => runMutate(() => {
        window.__aq.ageGrowth(GROW_SECONDS);
        return '全部鱼苗已成长为成鱼';
      })),
      makeBtn('全员饱食', '', () => runMutate(() => {
        for (const f of state.fish) {
          if (f.dead) continue;
          f.sinceFed = 0;
          f.fullness = 100;
          f.meals = [];
          f.belly = 0;
          f.warnedLast = false;
        }
        return '全员已饱食并清空过饱胃袋';
      })),
      makeBtn('亲密+20', '', () => runMutate(() => {
        for (const f of state.fish) {
          if (!f.dead) f.bond = clamp((f.bond || 0) + 20, 0, 100);
        }
        return '全部存活小鱼亲密度 +20';
      })),
      makeBtn('清死鱼', 'red', () => runMutate(() => {
        const n = state.fish.length;
        state.fish = state.fish.filter((f) => !f.dead);
        return `已清理 ${n - state.fish.length} 条死鱼`;
      })),
      makeBtn('清空所有鱼', 'red', () => {
        const mainCount = state.fish.length;
        const reserveCount = Array.isArray(state.reserve) ? state.reserve.length : 0;
        if (!mainCount && !reserveCount) return setStatus('当前已无小鱼可清空');
        runMutate(() => clearAllFish());
      }),
    );

    const fRow5 = el('div', 'cheat-row');
    btnRestoreEl = makeBtn('还原测试前档', 'green', () => {
      try {
        const raw = localStorage.getItem(BACKUP_KEY);
        if (!raw) return setStatus('当前没有备份可还原', true);
        const data = JSON.parse(raw);
        storage.write(data, true);
        state = loadState();
        resetRuntime();
        resumeNests();
        hourOverride = null;
        light = WORLD.lightingAt(currentHour());
        setStatus('已完整还原测试前存档');
      } catch (err) {
        setStatus('还原失败：' + (err && err.message ? err.message : String(err)), true);
      }
      refresh();
    });
    fRow5.append(
      makeBtn('备份当前档', 'blue', () => {
        try {
          localStorage.setItem(BACKUP_KEY, JSON.stringify(snapshot()));
          setStatus('已手动保存当前存档到作弊备份');
        } catch (err) {
          setStatus('备份失败：' + (err && err.message ? err.message : String(err)), true);
        }
        refresh();
      }),
      btnRestoreEl,
      makeBtn('清备份', '', () => {
        localStorage.removeItem(BACKUP_KEY);
        setStatus('已清除作弊备份');
        refresh();
      }),
    );

    paneFish.append(fRow1, fRow2, formRowEl, fRow3, fRow4, fRow5);
    panes.fish = paneFish;

    body.append(paneVisit, paneEnv, paneFish);

    const foot = el('div', 'cheat-foot');
    statusEl = el('span', 'cheat-status', '首次作弊操作前会自动备份原档');
    const hotkeyEl = el('span', 'cheat-hotkey', localDD ? '连按 DD 开关' : 'F9 / ` 开关');
    foot.append(statusEl, hotkeyEl);

    panelEl.append(head, tabs, body, foot);
    stopCanvasLeak(panelEl);

    rootEl.append(dockEl, panelEl);
    (document.fullscreenElement || document.body).appendChild(rootEl);
    syncFishForm();
  }

  function clearAllFish() {
    const mainCount = state.fish.length;
    const reserveCount = Array.isArray(state.reserve) ? state.reserve.length : 0;
    state.fish = [];
    if (Array.isArray(state.reserve)) state.reserve = [];
    breedings.length = 0;
    heartSwims.length = 0;
    fishOrder.length = 0;
    scoopTargets.length = 0;
    lastAutoFeed.clear();
    ui.hoverFish = null;
    ui.tappedFish = null;
    ui.sellConfirm = null;
    ui.hoverLock = null;
    companionId = null;
    pendingPredator = null;
    if (typeof markDirty === 'function') markDirty();
    return reserveCount > 0
      ? `已清空全部鱼（主缸 ${mainCount} 条、寄养 ${reserveCount} 条）`
      : `已清空主缸全部 ${mainCount} 条鱼`;
  }

  function forcePair(mermaid) {
    const sp = selSpeciesEl.value;
    if (SPECIES[sp].noBreed) throw new Error('锦鲤不能繁殖');
    if (SPECIES[sp].secret) throw new Error('美人鱼不能主动配对，请选择其他鱼种');
    if (deadFishCount() > 0) throw new Error('缸内有死鱼，请先点「清死鱼」');
    if (breedingFor(sp)) throw new Error(`${SPECIES[sp].name} 正在孕育中，可直接点「立刻孵化」`);
    let pair = state.fish.filter((f) => f.species === sp && !f.dead);
    while (pair.length < 2) {
      const added = addFishTo(state, sp, { fullness: 100, grow: GROW_SECONDS });
      if (!added) break;
      pair.push(added);
    }
    if (pair.length < 2) throw new Error('无法凑齐两条亲鱼');
    const first=pair.find(a=>pair.some(b=>a!==b && !a.mates.has(b)));
    if (!first) throw new Error('这些鱼已经两两配对过了，请换一条同种鱼');
    pair=[first,pair.find(b=>b!==first && !first.mates.has(b))];
    for (const f of pair) {
      f.grow = GROW_SECONDS;
      f.breedCooldown = 0;
      f.sinceFed = 0;
      f.fullness = 100;
      f.coverTime = 0;
      f.state = 'wander';
      f.pellet = null;
      f.huntTarget = null;
      f.huntTimer = 0;
      f.joy = null;
      f.heartEv = null;
    }
    const ev = startBreeding(sp, { force: true, a: pair[0], b: pair[1], mermaid });
    if (!ev) throw new Error('配对失败（可能已达鱼缸容量上限）');
    return `已强行配对：${SPECIES[sp].name}${mermaid ? '（必出美人鱼）' : ''}`;
  }

  function refresh() {
    if (!mounted || typeof state === 'undefined' || !state) return;

    // 自由造景中自动隐去浮标，避免遮挡底部工具按钮
    const isEditing = typeof editing !== 'undefined' && Boolean(editing);
    rootEl.classList.toggle('cheat-hidden', isEditing);
    if (isEditing) return;

    const hr = currentHour();
    const alive = state.fish.filter((f) => !f.dead).length;
    const found = state.ocean.counts.filter(Boolean).length;
    summaryEl.textContent = `${state.coins}金 · 食${state.food}/${state.foodMax} · 珠${state.ocean.pearls} · ${found}/7 · 鱼${alive}/${FISH_CAP} · ${hr.toFixed(1)}h`;

    if (visit) {
      const pct = Math.min(100, Math.round((visit.age / Math.max(1, visit.duration)) * 100));
      const vName = encounters[visit.id] ? encounters[visit.id][0] : `#${visit.id}`;
      visitNameEl.textContent = `当前：${vName}${visit.paid ? '（已领奖）' : ''}`;
      visitMetaEl.textContent = `${visit.age.toFixed(1)}/${visit.duration}s (${pct}%)`;
      visitProgEl.value = pct;
      miniLabelEl.textContent = `${vName} ${Math.floor(visit.age)}/${visit.duration}s`;
      miniBarEl.classList.remove('cheat-hidden');
    } else {
      visitNameEl.textContent = '当前奇遇：暂无';
      visitMetaEl.textContent = `下轮约 ${Math.ceil(state.ocean.wait)}s`;
      visitProgEl.value = 0;
      miniBarEl.classList.add('cheat-hidden');
    }

    for (let i = 0; i < encounters.length; i++) {
      if (visitCnts[i]) visitCnts[i].textContent = `×${state.ocean.counts[i] || 0}`;
      if (visitBtns[i]) visitBtns[i].classList.toggle('active', Boolean(visit && visit.id === i));
    }

    if (!draggingHour && hourSliderEl) {
      hourSliderEl.value = String(hr.toFixed(1));
      hourValEl.textContent = `${hr.toFixed(1)}h ${light ? light.label : ''}`;
    }
    if (lowPowerBtnEl) {
      lowPowerBtnEl.textContent = lowPower ? '节能 15 帧：开' : '节能 15 帧：关';
    }
    if (btnRestoreEl) {
      btnRestoreEl.disabled = !hasBackup();
    }
  }

  function bindGlobalKeys() {
    let firstD = null;
    const reset = () => { firstD = null; };
    if (localDD) {
      window.addEventListener('blur', reset);
      window.addEventListener('pointerdown', reset, true);
      document.addEventListener('visibilitychange', reset);
    }
    window.addEventListener('keydown', (e) => {
      const target = document.activeElement;
      const previous = firstD;
      reset();
      if (target?.isContentEditable || target?.matches('input,textarea,select') &&
          !(localDD && panelEl.contains(target))) return;

      let toggle = e.key === 'F9' || e.code === 'Backquote';
      if (localDD) {
        if (editing || e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
        toggle = e.code === 'KeyD' || e.key === 'd' || e.key === 'D';
        if (toggle && (previous === null || e.timeStamp - previous > DOUBLE_D_MS)) {
          firstD = e.timeStamp;
          return;
        }
      }
      if (toggle) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(!openState);
      } else if (e.key === 'Escape' && openState) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    }, true);

    document.addEventListener('fullscreenchange', () => {
      if (!rootEl) return;
      const host = document.fullscreenElement || document.body;
      if (rootEl.parentElement !== host) host.appendChild(rootEl);
    });
  }

  function cheatAllowed() {
    try {
      if (new URLSearchParams(location.search).get('cheat') === '1') return true;
    } catch { /* 无地址栏时视为关闭 */ }
    return typeof desktopDev !== 'undefined' && desktopDev === true;
  }

  function initWhenReady() {
    if (typeof state === 'undefined' || !state || typeof encounters === 'undefined' || !document.body) {
      setTimeout(initWhenReady, 120);
      return;
    }
    if ((typeof isTest !== 'undefined' && isTest) || !cheatAllowed()) return;
    localDD = desktopDev && location.hash === '#local-dd';
    mounted = true;
    buildUI();
    if (localDD) setOpen(false);
    bindGlobalKeys();
    refresh();
    setInterval(refresh, 300);
  }

  window.__aqCheat = {
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!openState),
  };

  initWhenReady();
})();
