'use strict';
// 晴海绘卷。图集均朝右，斗鱼使用独立的六色立体网格。
window.AQSprites = (() => {
  function newCanvas(w,h) {
    const c=document.createElement('canvas');
    c.width=w; c.height=h;
    return c;
  }
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const {sin,cos,PI}=Math;
  // 图集边界 x0,y0,x1,y1，逻辑宽高，显示倍率。
  const art={
    koi:      [0,0,720,288,40,25,1.54],
    clown:    [100,101,259,184,30,20,1.35],
    blue:     [369,94,575,202,30,20,1.73],
    yellow:   [685,84,859,201,28,22,1.84],
    butterfly:[997,95,1146,202,24,26],
    puffer:   [1258,104,1432,187,26,24],
    puff:     [90,277,272,407,32,32],
    angel:    [358,244,569,456,26,30],
    seahorse: [709,268,820,438,20,26,1.22],
    jelly:    [971,250,1124,452,20,26,1.26],
    mandarin: [1249,284,1453,392,26,20,1.24],
    parrot:   [44,488,285,607,32,24],
    lantern:  [352,475,566,617,28,26],
    ray:      [581,475,882,603,36,22,2.08],
    lionfish: [955,464,1165,639,34,28,1.42],
    eel:      [1209,504,1495,583,44,18,1.31],
    sunfish:  [79,637,270,895,42,36,1.48],
    mermaid:  [551,664,841,865,40,29],
    turtle:   [893,712,1147,849,38,26,3]
  };
  const FISH={};
  for(const [id,[,,,,w,h,displayScale=1]] of Object.entries(art)){
    if(id==='puff')continue;
    FISH[id]={id,w,h,displayScale,head:1,upright:id==='seahorse'||id==='jelly',frames:[]};
  }

  // 沿头尾方向积分摆角。尾柄后段的侧摆带来投影缩短，头部保持稳定。
  // 按列逆采样，整列只落笔一次，避免透明尾鳍在切片交界处变深。
  function swim(ctx,base,id,phase){
    const {width:w,height:h}=base;
    const koi=id==='koi', eel=id==='eel', ray=id==='ray', turtle=id==='turtle';
    const reach=koi ? .85 : eel ? .94 : ray ? .68 : id==='mermaid' ? .77 : .68;
    const sweep=koi ? .59 : eel ? 1.05 : ray ? .4 : id==='puff' ? .28 : turtle ? .16 : .69;
    let source=w-1;
    for(let x=w-1;x>=0&&source>=0;x--){
      const u=source/w;
      const tail=clamp(1-u/reach,0,1);
      const wave=sin(phase-(eel?6.5:koi?4.8:3.65)*tail);
      const angle=sweep*tail*wave;
      let dy=angle*h*(eel ? .17 : ray ? .13 : .098);
      let spread=0;
      if(koi){
        // 背线先行，尾鳍末端慢半拍，胸鳍单独划水。
        const tip=tail**2, fin=Math.exp(-95*(u-.65)**2)*sin(phase+.5);
        dy=h*(angle*.14+.039*tip*sin(phase-6*tail)+.018*fin);
        spread=.085*tip*cos(phase-5.8*tail)+.045*fin;
      }else if(ray){
        // 胸鳍从翼根抬起，尾丝随身体滞后。
        spread=.22*sin(phase-2*u)*Math.max(0,1-Math.abs(u-.55)*3.6);
        dy-=h*spread*.21;
      }else if(turtle){
        // 下缘两只鳍足反相划水，壳背保持稳定。
        spread=.12*sin(phase)*(Math.exp(-110*(u-.64)**2)-.7*Math.exp(-110*(u-.17)**2));
        dy+=h*spread*.38;
      }else if(id==='angel'||id==='sunfish'||id==='lionfish'){
        spread=.09*cos(phase-4*u)*sin(PI*u);
      }else if(id==='puff'){
        spread=.025*cos(phase);
      }else{
        spread=.035*sin(phase-4*u)*sin(PI*u);
        dy+=h*spread*.33;
      }
      const step=1/cos(angle);
      ctx.drawImage(base,source,0,1,h,x,dy-h*spread/2,1,h*(1+spread));
      source-=step;
    }
  }

  function drift(ctx,base,id,phase){
    const {width:w,height:h}=base;
    for(let y=0;y<h;y++){
      const v=y/h,free=clamp((v-.34)/.66,0,1);
      let dx,spread;
      if(id==='jelly'){
        spread=.12*cos(phase-2.6*v)*(1-free);
        dx=.12*w*free*sin(phase-5.7*free);
      }else{
        spread=.035*sin(phase-v*5);
        dx=.095*w*free*sin(phase-free*3.6);
      }
      ctx.drawImage(base,0,y,w,1,dx-w*spread/2,y,w*(1+spread),1);
    }
  }

  // 三条常驻礁鱼用独立剪影，不再从原图集裁取。头朝右，尾柄和胸鳍各用自己的支点。
  const reefFishArt={
    clown:{
      body:'M15 23Q16 14 25 12Q34 8 44 12Q50 14 54 19L56 24Q52 32 44 33Q29 36 18 29Z',
      fins:'M23 14Q24 8 30 7Q34 6 38 10L42 13ZM28 32Q34 38 40 36L44 31Z',
      tail:'M4 20Q2 16 6 16Q10 16 16 22L19 25L15 28Q8 34 4 31Q2 28 4 20Z',
      tailLight:'M6 17Q10 18 16 23L6 21ZM6 31L15 26L8 30Z',
      top:'M15 23Q21 13 34 11Q43 10 50 16L54 21L46 18L36 16L24 18Z',
      shade:'M16 25Q31 31 45 27L55 22L54 26Q48 34 41 34Q25 35 18 29Z',
      marks:[
        ['#553444','M14 19L23 18Q20 24 24 30L17 31Z M31 8L41 9Q41 24 45 34L34 36Q30 28 29 23Z M48 10L55 15Q49 20 52 29L49 34Q43 24 48 10Z'],
        ['#fff0c3','M17 19L22 18Q18 24 22 30L19 30Z M33 9L39 9Q37 20 43 33L36 35Q31 29 31 22Z M50 11L53 14Q48 21 51 29L49 32Q45 24 50 11Z'],
        ['#adc6aa','M18 25L21 25L22 30L19 30Z M32 26Q37 28 40 27L43 33L36 35Z M48 25L51 26L51 29L49 32Z']
      ],
      fin:'M38 24Q34 24 31 31Q35 32 40 27Z', eye:[50,20,1.95], mouth:'M53 24Q54 24 55 24',
      colors:['#e8792f','#ffc06a','#984742','#aa5142','#f6a350','#ffd78b'], pivot:[17,24], beat:[.26,1.2,.15]
    },
    blue:{
      body:'M15 23Q21 13 32 11Q44 9 51 15L57 20L58 22L55 26Q48 30 40 33Q25 34 18 28Z',
      fins:'M17 21Q23 11 29 9L37 8L44 11L38 13ZM19 28L27 34Q35 38 44 32L39 30Z',
      tail:'M2 14L7 15L15 21L19 23L18 27L13 29L5 33L2 32L6 23Z',
      tailLight:'M3 15L7 16L15 22L6 21Z M5 31L14 26L7 30Z',
      top:'M15 23Q20 15 31 12Q43 10 49 14L54 18L43 15L31 16L25 18Z',
      shade:'M16 25Q26 29 43 27Q53 25 58 22L55 27Q49 31 40 33Q25 34 18 28Z',
      marks:[
        ['#183956','M17 25Q22 14 32 14Q42 13 51 18L52 22Q39 16 30 20L28 24Q34 26 42 23L45 24Q38 29 30 29Q24 28 20 27Z'],
        ['#61c0c9','M29 21Q37 17 45 20L48 22Q38 20 32 24L29 24Z'],
        ['#92e1d7','M48 16Q53 17 56 20L52 19Z']
      ],
      fin:'M43 22Q38 23 33 28Q39 30 45 24Z',eye:[51,19.5,1.65],mouth:'M54.5 23Q56 23 57 22.5',
      colors:['#388cbd','#71cbe0','#245274','#264d76','#f7c950','#fff07d'],pivot:[17,24],beat:[.18,.9,.12]
    },
    yellow:{
      body:'M14 23L19 17Q25 9 35 9Q45 9 50 18L53 20L58 22L59 24L55 26L51 26Q45 34 38 36Q24 35 17 29Z',
      fins:'M18 20L22 13L27 6L37 4L42 6L47 12L50 18L43 16L35 15L25 18Z M20 30L26 35L34 40L40 40Q46 36 48 31L42 31L34 34Z',
      tail:'M3 15L13 19L19 23L18 28L12 30L3 34L4 28L6 23L3 19Z',
      tailLight:'M4 16L14 21L8 22Z M4 32L14 27L8 29Z',
      top:'M16 23Q26 12 35 11Q43 11 48 16L51 20L44 18L36 16L25 18Z',
      shade:'M16 26Q29 31 43 27L51 24L54 25Q48 32 39 36Q24 35 17 29Z',
      marks:[
        ['#ffd249','M21 17L27 7L35 5L32 13Z M40 5L44 10L47 16L42 13Z M24 32L36 36L39 39L34 39Z'],
        ['#9a7546','M16 23L20 20L20 28L16 28Z'],
        ['#ffec94','M44 14L50 19L51 22L47 20Z M20 21Q27 15 33 16L29 18Z']
      ],
      fin:'M44 24Q39 20 31 28Q36 31 44 26Z',eye:[49,20,1.6],mouth:'M55 24L58.2 24',
      colors:['#f4c541','#ffe782','#c18a38','#e2a339','#edb53b','#fff190'],pivot:[18,24],beat:[.14,.7,.17]
    }
  };
  // 路径预编译、循环端点不重复。保留既有逻辑画布尺度与画质处理。
  const pathCache=new Map();
  function reefPath(ctx,d,color) {
    if(!pathCache.has(d)) pathCache.set(d,new Path2D(d));
    ctx.fillStyle=color;
    ctx.fill(pathCache.get(d));
  }
  function reefCycle(id,w,h){
    const a=reefFishArt[id], frames=64, [main,high,shadow,fin,tail,tailHigh]=a.colors;
    const scale=Math.min((w-8)/60,(h-8)/44);
    return Array.from({length:frames},(_,i)=>{
      const c=newCanvas(w,h),p=c.getContext('2d'), phase=i*2*PI/frames;
      p.translate((w-60*scale)/2,(h-44*scale)/2);
      p.scale(scale,scale);
      const [x,y]=a.pivot;
      p.save();
      p.translate(x,y);
      p.rotate(a.beat[0]*sin(phase-.82));
      p.scale(.88+.12*cos(2*phase-.5),1);
      p.translate(-x,-y+sin(phase-.82)*a.beat[1]);
      reefPath(p,a.tail,tail);
      reefPath(p,a.tailLight,tailHigh);
      p.restore();
      reefPath(p,a.fins,fin);
      reefPath(p,a.body,main);
      reefPath(p,a.top,high);
      reefPath(p,a.shade,shadow);
      for(const [color,d] of a.marks) reefPath(p,d,color);
      p.save();
      p.translate(41,24);p.rotate(a.beat[2]*sin(phase+.65));p.scale(1,.89+.11*cos(phase+.7));p.translate(-41,-24);
      reefPath(p,a.fin,fin);p.restore();
      const [ex,ey,er]=a.eye;
      p.fillStyle='#213b42';p.beginPath();p.arc(ex,ey,er,0,2*PI);p.fill();
      p.fillStyle='#fff4c8';p.beginPath();p.arc(ex+.36,ey-.51,.56,0,2*PI);p.fill();
      p.lineWidth=.64;p.lineCap='round';p.strokeStyle=shadow;
      if(!pathCache.has(a.mouth))pathCache.set(a.mouth,new Path2D(a.mouth));
      p.stroke(pathCache.get(a.mouth));
      return c;
    });
  }

  function cycle(atlas,id){
    const [x,y,right,bottom,lw,lh]=art[id];
    const res=['blue','yellow','clown','ray','turtle'].includes(id)?5:4;
    const w=lw*res,h=lh*res,sw=right-x,sh=bottom-y;
    if (Object.hasOwn(reefFishArt,id)) return reefCycle(id,w,h);
    const base=newCanvas(w,h),p=base.getContext('2d');
    const scale=Math.min((w-5)/sw,(h-6)/sh);
    const pad=['sunfish','turtle','jelly','mermaid','seahorse'].includes(id) ? .87 : id==='koi' ? .98 : .96;
    const dw=sw*scale*pad,dh=sh*scale*pad;
    p.imageSmoothingQuality='high';
    p.drawImage(atlas,x,y,sw,sh,(w-dw)/2,(h-dh)/2,dw,dh);
    const pose=FISH[id]?.upright?drift:swim;
    const length=id==='koi'?96:40;
    return Array.from({length},(_,i)=>{
      const frame=newCanvas(w,h);
      pose(frame.getContext('2d'),base,id,i*2*PI/length);
      return frame;
    });
  }

  const shrimp=newCanvas(250,88);
  const atlas=new Image();
  atlas.src='shoal.webp';
  const koi=new Image(),visitors=new Image(),guests={};
  koi.src='koi.webp';
  visitors.src='visitors.webp';
  function crop(name,x,y,w,h,...cuts){
    const c=guests[name]=newCanvas(w,h),p=c.getContext('2d');
    p.drawImage(visitors,x,y,w,h,0,0,w,h);
    for(const cut of cuts)p.clearRect(...cut);
  }

  // 根据原画暖色斑纹与明暗分离金鳞和底色，保留薄鳍透明度。
  const palettes={红金:[209,24,29],蓝金:[20,93,194],黑金:[24,32,49],白金:[238,244,249]};
  const variants=new Map();
  FISH.koi.variant=color=>{
    if(!Object.hasOwn(palettes,color))return FISH.koi.frames;
    if(!variants.has(color)){
      const c=newCanvas(720,288),p=c.getContext('2d');
      p.drawImage(koi,0,0,720,288);
      const pic=p.getImageData(0,0,720,288),data=pic.data;
      for(let i=0;i<data.length;i+=4){
        const [red,g,b]=[data[i],data[i+1],data[i+2]];
        if(!data[i+3]||red+g+b<210)continue;
        const gold=clamp((red-b-12)/100,0,1), light=(red+2*g+b)/4;
        const sheen=clamp((light-229)/30,0,1)**2;
        const amber=[red,g*.67+red*.45,b*.8+18];
        for(let j=0;j<3;j++){
          const base=palettes[color][j]*(light/224)**1.6;
          data[i+j]=amber[j]*gold+(1-gold)*(base+(255-base)*sheen);
        }
      }
      p.putImageData(pic,0,0);
      variants.set(color,cycle(c,'koi'));
    }
    return variants.get(color);
  };
  const ready=Promise.all([atlas.decode(),koi.decode(),visitors.decode()]).then(()=>{
    crop('whale',0,0,1246,310);
    crop('dolphin',45,315,575,564,[0,510,343,55],[517,420,58,145]);
    crop('jelly',575,312,590,613,[0,0,50,435]);
    crop('shell',10,827,464,423,[380,0,84,53]);
    for(const id of Object.keys(art)){
      const frames=cycle(id==='koi'?koi:atlas,id);
      if(id==='puff')FISH.puffer.puff=frames;
      else FISH[id].frames=frames;
    }
    shrimp.getContext('2d').drawImage(atlas,1113,804,250,88,0,0,250,88);
  });
  return {FISH,guests,newCanvas,clamp,shrimp,ready};
})();
