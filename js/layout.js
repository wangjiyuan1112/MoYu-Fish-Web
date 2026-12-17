// 布景使用 480×270 逻辑坐标。渲染、点击、粒子、避险都通过同一份变换定位。
'use strict';
window.AQLayout = (() => {
  const pieces = [
    ['bigBranch',14,118], ['rockery',304,132], ['gundam',188,144], ['kelp',44,119],
    ['holland',120,186], ['mossTree',290,188], ['driftwood',20,200], ['iwagumi',396,194],
    ['coral',86,212,true], ['coral2',352,212,true], ['carpet',78,228,true], ['carpet2',268,230,true],
    ['clam',312,245,true], ['bubbler',144,229,true],
  ];
  const clamp = (v, a, b) => Math.max(a, Math.min(v,b));
  const base = key => key.replace(/2$/, '');
  const names = new Map(pieces.map(p => [p[0], p]));
  function sanitize(input) {
    return [0,1,2].map(i => {
      const layout = {};
      for (const [key] of pieces) {
        const r = input?.[i]?.[key];
        if (!r || !Number.isFinite(r.x) || !Number.isFinite(r.y)) continue;
        layout[key] = {x: clamp(r.x,10,462), y: clamp(r.y,26,244),
          scale: clamp(Number(r.scale) || 1, 0.55, 1.6), flip: !!r.flip, front: !!r.front};
      }
      return layout;
    });
  }
  function create({state, ctx, world, sprites, text, rect, defs}) {
    const positions = () => state().layouts[state().layoutIndex];
    function piece(key) {
      const [, x, y, front] = names.get(key);
      const id = base(key);
      const img = sprites[id === 'coral' ? 'coralGarden' : id];
      const w = key === 'kelp' ? 72 : img.logicalW, h = key === 'kelp' ? 118 : img.logicalH;
      const r = positions()[key] || {x, y, scale:1, flip:false, front:!!front};
      return { ...r, key, id, img, w, h, ox:x, oy:y };
    }
    function place(r) {
      const { key, scale, flip, front } = r;
      positions()[key] = {scale, flip, front,
        x:clamp(Math.round(r.x),10,Math.max(10,470 - Math.ceil(r.w * scale))),
        y:clamp(Math.round(r.y),29,Math.max(29,250 - Math.ceil(r.h * scale)))};
    }
    function point(key, x, y) {
      const r = piece(key);
      return [r.x + (r.flip ? r.w - (x-r.ox) : x-r.ox) * r.scale, r.y + (y-r.oy) * r.scale];
    }
    function refuge(f) {
      if (!state().decor.kelp) return null;
      const r = piece('kelp');
      const x = clamp(r.x + 36*r.scale, 44, 436);
      const y = clamp(r.y + 68*r.scale, 86, Math.min(188,world.sandTop(x)-17));
      // 海草移出可游动的水层时，避险点不能留在空水域。
      if (y < r.y + 12 || y > r.y + 110*r.scale || x < r.x || x > r.x + 72*r.scale) return null;
      return { x, y, distance:Math.hypot(f.x-x, f.y-y), radius:23*r.scale };
    }
    // 按海草的绘制顺序拆分静态层。布局编辑期间直接画，避免拖动时不断重建缓存。
    let cachedState, cachedLayout, mask = -1, cachedW = 0;
    const layers = new Map();
    function invalidate() { layers.clear(); }
    function paintPiece(p,r,t) {
      p.save();
      p.translate(r.x + (r.flip ? r.w*r.scale : 0),r.y);
      p.scale(r.flip ? -r.scale : r.scale,r.scale);
      if (r.id==='kelp') {
        if (r.flip) p.transform(1,0,.6*tideStrength(),1,-118*.6*tideStrength(),0);
        for(const [x,h,color] of [[8,72,'olive'],[19,98,'teal'],[32,115,'green'],[50,96,'olive'],[62,79,'teal']])
          world.drawKelp(p,t,x,118,h,x/7,color,4);
      } else p.drawImage(r.img,0,0,r.w,r.h);
      p.restore();
    }
    const ids=pieces.map(([k])=>base(k));
    function draw(front,t,editing=false, target=ctx) {
      const current=state(), pos=positions();
      let next=0;
      for(let i=0;i<ids.length;i++) if(current.decor[ids[i]]) next |= 1<<i;
      if(!next) return;
      if(editing || cachedState!==current || cachedLayout!==pos || mask!==next || cachedW!==ctx.canvas.width) {
        invalidate();cachedState=current;cachedLayout=pos;mask=next;cachedW=ctx.canvas.width;
      }
      if(!layers.has(front)){
        const stack=[];
        let pen=null;
        for (const [key] of pieces) {
          if (!current.decor[base(key)]) continue;
          const r=piece(key);
          if(r.front!==front) continue;
          if(editing || r.id==='kelp'){stack.push({r});pen=null;continue;}
          if(!pen){
            const image=document.createElement('canvas');
            image.width=ctx.canvas.width; image.height=ctx.canvas.height;
            pen=image.getContext('2d');pen.setTransform(ctx.getTransform());
            stack.push({image});
          }
          paintPiece(pen,r,t);
        }
        if(editing) {
          for(const item of stack) paintPiece(target,item.r,t);
          return;
        }
        layers.set(front,stack);
      }
      for(const item of layers.get(front)){
        if(item.image) target.drawImage(item.image,0,0,480,270);
        else paintPiece(target,item.r,t);
      }
    }
    function open() {
      const keys = pieces.map(a=>a[0]).filter(k=>state().decor[base(k)]);
      if (!keys.length) return null;
      const before = JSON.stringify(state().layouts), index = state().layoutIndex;
      let selected = keys[0], snap = false, drag = null, buttons = [];
      function button(label,x,y,w,action,active=false) {
        window.AQCraft.button(ctx,x,y,w,23,active,false);
        text(label,x+w/2,y+5,{align:'center',color:active?'#432a19':'#fff2d7',shadow:false});
        buttons.push({x,y,w,action});
      }
      function render() {
        buttons = [];
        const r = piece(selected);
        ctx.save();
        ctx.strokeStyle = '#ffdf78'; ctx.lineWidth=1.5;
        ctx.setLineDash([4,2]);ctx.strokeRect(r.x,r.y,r.w*r.scale,r.h*r.scale);
        ctx.restore();
        if (drag) return;
        rect(10,28,460,29,'#09282e',3);rect(10,243,460,27,'#09282e',3);
        const cycle = step => {selected = keys[(keys.indexOf(selected)+keys.length+step)%keys.length];};
        const resize = by => {
          const scale = clamp(Math.round((r.scale+by)*100)/100,0.55,1.6);
          place({...r,scale,x:r.x+(r.scale-scale)*r.w/2,y:r.y+(r.scale-scale)*r.h});
        };
        button('‹',13,31,25,()=>cycle(-1));
        button(defs[r.id].name + (r.key.endsWith('2')?' 2':''),40,31,89,()=>cycle(1),true);
        button('›',131,31,25,()=>cycle(1));
        button('－',159,31,28,()=>resize(-0.15));
        text(Math.round(r.scale*100)+'%',211,36,{align:'center',color:'#ffe299'});
        button('＋',235,31,28,()=>resize(0.15));
        button('翻转',266,31,55,()=>place({...r,flip:!r.flip}),r.flip);
        button(r.front?'前景':'后景',324,31,61,()=>place({...r,front:!r.front}),r.front);
        button('网格吸附',388,31,78,()=>{snap=!snap;},snap);
        for (let i=0;i<3;i++) button('布局'+(i+1),14+55*i,245,52,()=>{state().layoutIndex=i;},i===state().layoutIndex);
        button('随机',182,245,54,()=>{
          for (const key of keys) {const a=piece(key);place({...a,x:12+Math.random()*(450-a.w*a.scale),y:239-a.h*a.scale-Math.random()*32});}
        });
        button('还原',239,245,54,()=>{state().layouts[state().layoutIndex]={};});
        button('取消',316,245,68,()=>close(false));
        button('保存',387,245,78,()=>close(true),true);
      }
      let close = () => {};
      function press(p, done) {
        close = done;
        const button = buttons.find(b=>p.x>=b.x && p.x<=b.x+b.w && p.y>=b.y && p.y<=b.y+23);
        if (button) {button.action();return;}
        const stack = keys.map(piece).sort((a,b)=>Number(b.front)-Number(a.front) || keys.indexOf(b.key)-keys.indexOf(a.key));
        const hit = stack.find(a=>p.x>=a.x&&p.x<=a.x+a.w*a.scale&&p.y>=a.y&&p.y<=a.y+a.h*a.scale);
        const r = hit || piece(selected);
        selected = r.key;
        drag = {x:hit?p.x-r.x:r.w*r.scale/2, y:hit?p.y-r.y:r.h*r.scale/2};
        move(p);
      }
      function move(p) {
        if (!drag) return;
        const grid = v => snap ? Math.round(v/8)*8 : v;
        place({...piece(selected),x:grid(p.x-drag.x),y:grid(p.y-drag.y)});
      }
      return {render,press,move,release(){drag=null;},cancel(){state().layouts=JSON.parse(before);state().layoutIndex=index;}};
    }
    function hasForeground() {
      const pos=positions();
      return pieces.some(([key,,,front])=>state().decor[base(key)] && (pos[key]?.front ?? front));
    }
    return { point, refuge, draw, open, hasForeground };
  }
  return { create, sanitize };
})();
