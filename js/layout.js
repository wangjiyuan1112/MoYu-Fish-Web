// 布景使用 480×270 逻辑坐标。渲染、点击、粒子、避险都通过同一份变换定位。
'use strict';
window.AQLayout = (() => {
  // 默认造景留出中央水道。自定义布局使用玩家保存的坐标与比例。
  const pieces = [
    ['temple',104,120,false,.85], ['beacon',393,134,false,.88],
    ['fan',17,124,false,.85], ['wreck',282,146,false,.87],
    ['anchor',75,157,false,.9], ['amphora',365,177,false,.88],
    ['quartz',215,195,true,.78], ['conch',183,222,true,.82],
    ['bigBranch',350,84,false,.66], ['rockery',290,140,false,.69],
    ['kelp',12,76,false,.83], ['holland',358,167,false,.8],
    ['mossTree',38,135], ['driftwood',92,165,false,.9], ['iwagumi',18,189,false,.91],
    ['coral',404,146,true,1.08], ['coral2',266,204,true,.72],
    ['carpet',72,209,true,.86], ['carpet2',322,218,true,.84],
    ['gundam',379,176,true,.72], ['clam',157,216,true], ['bubbler',130,229,true,.83],
  ];
  const clamp = (v, a, b) => Math.max(a, Math.min(v,b));
  const base = key => key.replace(/2$/, '');
  const names = new Map(pieces.map(p => [p[0], p]));
  // 特效锚点按画面宽高归一化，珍珠和探机镜头的夜光、粒子共用同一位置。
  const emitters = {
    bubbler:[.56,.32], clam:[.34,.70], carpet:[.35,.21], beacon:[.50,.13],
    mossTree:[.45,.16], driftwood:[.31,.38], rockery:[.60,.90], gundam:[.38,.53],
  };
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
      const [, x, y, front, scale=1] = names.get(key);
      const id = base(key);
      const img = sprites[id === 'coral' ? 'coralGarden' : id];
      const w = img ? img.logicalW : 40, h = img ? img.logicalH : 30;
      const r = positions()[key] || {x, y, scale, flip:false, front:!!front};
      return { ...r, key, id, img, w, h, dw:img?.drawW ?? w, dh:img?.drawH ?? h };
    }
    function place(r) {
      const { key, scale, flip, front } = r;
      positions()[key] = {scale, flip, front,
        x:clamp(Math.round(r.x),10,Math.max(10,470 - Math.ceil(r.w * scale))),
        y:clamp(Math.round(r.y),29,Math.max(29,250 - Math.ceil(r.h * scale)))};
    }
    function point(key, [u,v] = emitters[base(key)] || [.5,.5]) {
      const r = piece(key);
      const x = (r.w-r.dw)/2 + (r.flip ? 1-u : u)*r.dw;
      return [r.x + x*r.scale, r.y + (r.h-r.dh + v*r.dh)*r.scale];
    }
    function refuge(f) {
      if (!state().decor.kelp) return null;
      const r = piece('kelp');
      if (!r.img) return null;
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
      // 保持原布局的底边中点，阴影与画面一起居中。
      p.translate((r.w-r.dw)/2,r.h-r.dh);
      // 贴地阴影随摆件一起缩放，拱桥中间留空。
      const feet = r.id==='driftwood' ? [.22,.75] : r.id==='kelp' ? [.22] : [.5];
      for(const foot of feet){
        p.save();
        p.translate(r.dw*foot,r.dh*.951);
        p.scale(r.dw*(r.id==='kelp' ? .29 : .59)/feet.length,Math.min(7,r.dh*.14));
        const shade=p.createRadialGradient(0,0,0,0,0,1);
        shade.addColorStop(0,'#042e42a8');shade.addColorStop(.42,'#08344868');
        shade.addColorStop(1,'#06344400');
        p.fillStyle=shade;p.fillRect(-1,-1,2,2);p.restore();
      }
      if (r.id==='kelp') {
        // 以根部为支点，随潮流倾斜。
        const lean = (r.flip ? -1 : 1) * (.25*tideStrength() + .037*Math.sin(t*1.14)+.055*waterFlow(r.y,t));
        p.transform(1,0,lean,1,-r.dh*lean,0);
      }
      p.imageSmoothingEnabled=true;
      p.imageSmoothingQuality="high";
      // 调整色彩而不改变 alpha，点击遮挡继续沿用原图轮廓。
      if(!r.front && r.id!=='kelp')p.filter='saturate(.84) brightness(.96)';
      if (r.img) p.drawImage(r.img,0,0,r.dw,r.dh);
      p.restore();
    }
    const ids=pieces.map(([k])=>base(k));
    let illuminated;
    function draw(front,t,editing,target,light) {
      const current=state(), pos=positions();
      let next=0;
      for(let i=0;i<ids.length;i++) if(current.decor[ids[i]]) next |= 1<<i;
      if(!next) return;
      if(editing || cachedState!==current || cachedLayout!==pos || mask!==next || cachedW!==ctx.canvas.width) {
        invalidate();cachedState=current;cachedLayout=pos;mask=next;cachedW=ctx.canvas.width;
      }
      let stack=layers.get(front);
      if(!stack){
        stack=[];
        let pen=null;
        for (const [key] of pieces) {
          if (!current.decor[base(key)]) continue;
          const r=piece(key);
          if(!r.img || r.front!==front) continue;
          if(editing || r.id==='kelp'){stack.push({r});pen=null;continue;}
          if(!pen){
            const image=document.createElement('canvas');
            image.width=ctx.canvas.width; image.height=ctx.canvas.height;
            pen=image.getContext('2d');pen.setTransform(ctx.getTransform());
            stack.push({image});
          }
          paintPiece(pen,r,t);
        }
        if(!editing) layers.set(front,stack);
      }
      if(!stack.length) return;
      // 前后景复用一个临时层。光照只影响本帧，避免反复染色静态缓存或后面的水景。
      if(!illuminated || illuminated.canvas.width!==ctx.canvas.width) {
        illuminated=window.AQSprites.newCanvas(ctx.canvas.width,ctx.canvas.height).getContext('2d');
        illuminated.setTransform(ctx.getTransform());
      }
      illuminated.clearRect(0,0,480,270);
      for(const item of stack){
        if(item.image) illuminated.drawImage(item.image,0,0,480,270);
        else paintPiece(illuminated,item.r,t);
      }
      world.lightDecor(illuminated,t,light);
      target.drawImage(illuminated.canvas,0,0,480,270);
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
    return { point, refuge, draw, open, hasForeground, invalidate };
  }
  return { create, sanitize };
})();
