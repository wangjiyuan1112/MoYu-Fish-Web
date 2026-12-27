'use strict';

// 手机竖屏在独立的可滚动面板展示同一商店。所有交易和确认都走共享游戏逻辑。
window.AQMobileShop = (() => {
  const media = matchMedia('(max-width: 760px) and (orientation: portrait)');
  const box = document.getElementById('mobile-shop');
  const nav = box.querySelector('nav'), tools = box.querySelector('.shop-tools');
  const list = box.querySelector('.shop-list'), status = box.querySelector('.shop-status');
  const wallet = box.querySelector('.shop-balance');
  let signature = '', page = '', scroll = 0, nextFrame = 0;
  const pictures = new Map(), timers = [], costs = [];
  const visible = new Set();
  // 长列表仅播放可视区域附近的立绘，保留开始滚动时所需的一行缓冲。
  const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries=>{
    for (const entry of entries) {
      if (!pictures.has(entry.target)) continue;
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
    }
  },{root:list,rootMargin:'100px 0px'});
  function clearCards() {
    observer?.disconnect();
    visible.clear();
    pictures.clear();
    timers.length=costs.length=0;
    list.replaceChildren();
  }

  function element(parent,tag,text,classes) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (classes) node.className = classes;
    parent.append(node);
    return node;
  }
  function button(parent,id,label,active=false) {
    const b = element(parent,'button',label,active?'chosen':'');
    b.type = 'button';
    b.dataset.action = id;
    return b;
  }
  function artwork(parent,draw) {
    const tile = element(parent,'canvas');
    tile.width = 240; tile.height = 112;
    tile.setAttribute('aria-hidden','true');
    const c = tile.getContext('2d');
    pictures.set(tile,() => { c.clearRect(0,0,240,112); draw(c); });
    if (observer) observer.observe(tile);
    else visible.add(tile);
  }
  function paint(c,img,w,h) {
    if (!img || !w || !h) return;
    const s = Math.min(208/w,98/h);
    c.drawImage(img,120-w*s/2,56-h*s/2,w*s,h*s);
  }
  function fish(parent,key,genes) {
    const sp = SP.FISH[key];
    artwork(parent,c => {
      if (key==='betta') {
        const s = Math.min(215/sp.w,105/sp.h);
        sp.drawPreview(c,t,120-sp.w*s/2,56-sp.h*s/2,sp.w*s,sp.h*s,genes);
      } else {
        const frames = spriteFrames(sp,genes);
        if (frames) paint(c,frames[Math.floor(t*SPECIES[key].rate*.147*frames.length)%frames.length],sp.w,sp.h);
      }
    });
  }
  function card(action,name) {
    const node = button(list,action,'');
    node.className='goods';
    element(node,'strong',name);
    return node;
  }
  function price(node,value) {
    const label=element(node,'b',value.toLocaleString('zh-CN')+' 金币',state.coins<value?'short':'price');
    costs.push({label,value});
  }
  function hint(parent,text,alert=false) {
    return element(parent,'span',text,alert?'short':'');
  }
  function refresh() {
    const key = previewKey || pendingPredator;
    const selected = state.fish.find(f=>f.uid===ui.sellConfirm);
    const prompt = Boolean(key || selected);
    const target = [ui.shopTab,management,category,sorting].join('/');
    const previous = list.scrollTop;
    if (!list.classList.contains('prompt')) scroll = target===page ? previous : 0;
    page = target;
    list.classList.toggle('prompt',prompt);
    nav.hidden = prompt;
    nav.replaceChildren(); tools.replaceChildren(); clearCards();
    if (!prompt) for (const tab of SHOP_TABS) button(nav,'tab:'+tab.id,tab.label,tab.id===ui.shopTab);

    if (prompt) {
      const area = element(list,'div','','shop-detail');
      if (selected) {
        fish(area,selected.species,selected.genes);
        element(area,'strong','确认出售「'+selected.nickname+'」？');
        hint(area,[qualityOf(selected).name,SPECIES[selected.species].name,'Lv.'+selected.level].filter(Boolean).join(' · '));
        if (selected.bredHalf) hint(area,'繁殖子代 · 回收 50%');
        if (saleWarning(selected)) hint(area,saleWarning(selected),true);
        hint(area,'卖出后无法找回',true);
        button(area,'sell-ok','确认出售　+'+sellPrice(selected)+' 金币',true);
        button(area,'sell-no','再想想');
      } else {
        const d=SPECIES[key], risk=riskNames(key);
        fish(area,key);
        element(area,'strong',(pendingPredator?'混养提醒 · ':'')+d.name);
        if (risk.length) hint(area,(d.predator?'可能吞掉':'可能被捕食，注意')+'「'+risk.slice(0,3).join('、')+'」'+(risk.length>3?'等 '+risk.length+' 条鱼':''),true);
        if (pendingPredator) {
          button(area,'pred:no','再想想',true);
          button(area,'pred:yes','确认购买　'+fishBuyPrice(key)+' 金币');
        } else {
          hint(area,d.desc);
          hint(area,'基础 +'+d.coin+' / '+d.interval+' 秒 · 缸内 '+speciesCount(key)+' 条');
          if (d.noBreed) hint(area,'五色随机 · 无品质 · 不参与繁殖');
          else {
            hint(area,'稀有、史诗、传说吐币速度分别 +3%、6%、9%');
            button(area,'breedSwitch',state.pausedSpecies.includes(key)?'自动繁殖 · 关':'自动繁殖 · 开');
          }
          button(area,'takeHome',(d.price>fishBuyPrice(key)?'首购':'购买')+'　'+fishBuyPrice(key).toLocaleString('zh-CN')+' 金币',true);
          button(area,'dismiss','返回');
        }
      }
    } else if (ui.shopTab==='fish') {
      button(tools,'filter',categories[category]+' ▾',category!==0);
      button(tools,'sort',sorts[sorting]+' ▾',sorting!==0);
      button(tools,'mode',previewMode?'详情中':'看详情',previewMode);
      for (const id of shopSpecies()) {
        const d=SPECIES[id], n=speciesCount(id), risk=riskNames(id);
        const node=card((previewMode?'preview:':'buy:')+id,d.name+(n?' ×'+n:''));
        fish(node,id);
        const cost=fishBuyPrice(id);
        price(node,cost);
        const full=n+Number(!!breedingFor(id))>=SPECIES_CAP;
        const danger=risk.length>0;
        hint(node,full?'同种已满':danger?(d.predator?'会捕食':'被捕食'):(cost<d.price?'首购 · ':'')+'+'+d.coin+' / '+d.interval+' 秒',danger);
      }
    } else if (ui.shopTab==='sell') {
      for (const [id,label] of [['sell','出售'],['store','寄养'],['return','接回 '+state.reserve.length]]) {
        button(tools,'manage:'+id,label,management===id);
      }
      const group=management==='return'?state.reserve:state.fish;
      for (const f of group) {
        if (f.dead) continue;
        const node=card(management+':'+f.uid,f.nickname);
        fish(node,f.species,f.genes);
        hint(node,[qualityOf(f).name,SPECIES[f.species].name].filter(Boolean).join(' · '));
        if (breedingParent(f)) hint(node,'孕育中',true);
        else if (management!=='sell') hint(node,management==='return'?'接回主缸':'送去寄养');
        else if (f.relief) hint(node,'救济鱼 · 不可售');
        else if (!isGrown(f)) {
          const info=hint(node,'');
          timers.push(()=>{info.textContent='成长中 '+fmtLeft(GROW_SECONDS-f.grow);});
        } else element(node,'b',(f.bredHalf?'半价 ':'')+'+'+sellPrice(f)+' 金币','price');
      }
    } else if (ui.shopTab==='decor') {
      for (const d of decorByPrice) {
        const node=card('decor:'+d.id,d.name);
        const art=decorPreview(d);
        artwork(node,c=>paint(c,art.sprite,art.w,art.h));
        if (decorOwned(d.id)) hint(node,state.decor[d.id]?'已摆放 · 收起':'已收起 · 摆放');
        else price(node,d.price);
      }
    } else if (ui.shopTab==='tank') {
      for (const id of TANK_IDS) {
        const d=WORLD.TANKS[id], node=card('tank:'+id,d.name);
        artwork(node,c=>WORLD.drawPreview(c,id,24,2,192,108));
        if (state.tanks.includes(id)) hint(node,id===state.tank?'使用中':'换上');
        else price(node,d.price);
      }
    } else if (ui.shopTab==='device') {
      for (const pump of [false,true]) {
        const node=card(pump?'device:aerator':'device:feeder',pump?'打氧机':'自动喂食器');
        node.classList.add('device');
        artwork(node,c=>{
          const sprite=pump?SP.EXTRA.aerator:SP.EXTRA.feeder;
          if(sprite)paint(c,sprite,sprite.width,sprite.height);
        });
        if (pump?state.aerator:state.autoFeeder) hint(node,'运行中');
        else price(node,pump?AERATOR_PRICE:FEEDER_PRICE);
        hint(node,pump?'普通双亲的常规鱼苗史诗率从 15% 提至 18%。美人鱼仍为 1%。':'每 30 分钟投 6 粒，每鱼每轮最多 1 点经验。页面隐藏时暂停。');
        if (!pump && state.autoFeeder) {
          const left=hint(node,'');
          timers.push(()=>{left.textContent='距投喂 '+fmtLeft(state.feederTimer);});
        }
      }
    }
    if (!list.childElementCount) element(list,'p','这里暂时没有小鱼','empty');
    tools.hidden = !tools.childElementCount;
    list.scrollTop=prompt?0:scroll;
    nextFrame=0;
  }
  let pressedButton = null;
  function close() {
    pressedButton = null;
    if (box.open) box.close();
    signature=page='';
    clearCards();
  }
  function render() {
    if (ui.modal!=='shop' || !media.matches) {
      if (box.open) close();
      return false;
    }
    if (!box.open) box.showModal();
    const selected = ui.sellConfirm && state.fish.find(f=>f.uid===ui.sellConfirm);
    if (ui.sellConfirm && (!selected || selected.dead || saleBlock(selected))) {
      ui.sellConfirm=null;
      notify(selected && !selected.dead?saleBlock(selected):'小鱼已离缸','error');
    }
    // 吐币和倒计时不重建滚动区，以免滑动时丢失触摸目标。
    const key=[ui.shopTab,category,sorting,management,previewMode,previewKey,pendingPredator,ui.sellConfirm,
      state.pausedSpecies.join(','),state.clownOffer,state.tank,state.aerator,state.autoFeeder,
      state.fish.map(f=>[f.uid,f.dead,f.level,isGrown(f),!!breedingParent(f)].join(':')).join(','),
      state.reserve.length,decorCount(),decorOwnedCount()].join('|');
    if (signature!==key) {signature=key;refresh();}
    const balance=state.coins.toLocaleString('zh-CN')+' 金币';
    if (wallet.textContent!==balance) {
      wallet.textContent=balance;
      for (const {label,value} of costs) label.className=state.coins<value?'short':'price';
    }
    const note=ui.shopMsg?.text || (ui.shopTab==='decor'?'拥有每件永久 +4% · 摆放再加 2%':
      ui.shopTab==='sell'?'寄养期间暂停成长、饥饿、繁殖和吐币':
      '主缸 '+fishCount()+'/'+FISH_CAP+'　·　寄养 '+state.reserve.length+'/'+RESERVE_CAP);
    if (status.textContent!==note) status.textContent=note;
    status.classList.toggle('short',ui.shopMsg?.kind==='error');
    if (t>=nextFrame) {
      for (const tile of visible) pictures.get(tile)();
      for (const update of timers) update();
      nextFrame=t+(lowPower ? .16 : .08);
    }
    return true;
  }
  box.addEventListener('cancel',e=>{
    e.preventDefault();
    if (previewKey || pendingPredator) shopPromptAction('dismiss');
    else if (ui.sellConfirm) performAction('sell-no');
    else closeModal();
  });
  // 画布在按下时打开商店。触摸结束时浏览器可能把兼容点击派给新出现的按钮。
  box.addEventListener('pointerdown',e=>{
    pressedButton = e.target.closest('button');
  });
  box.addEventListener('pointercancel',()=>{ pressedButton=null; });
  box.addEventListener('click',e=>{
    const target=e.target.closest('button');
    const startedHere=target===pressedButton;
    pressedButton=null;
    if (e.detail && !startedHere) return; // 键盘和辅助功能发出的 click 没有按下事件
    const id=target?.dataset.action;
    if (!id || window.AQTabs.paused || ui.modal!=='shop') return;
    lastInput=performance.now();
    if (id==='modal:close') closeModal();
    else if (previewKey || pendingPredator) shopPromptAction(id);
    else performAction(id);
    render();
  });
  return {render,close,get open(){return box.open;}};
})();
