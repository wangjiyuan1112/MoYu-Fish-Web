'use strict';
// 晴海绘卷。图集均朝右，斗鱼和锦鲤使用各自的立体网格。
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
    koi:      [0,0,720,288,40,25,2.1],
    clown:    [1536,324,1856,516,30,20,1.35],
    blue:     [0,556,409,766,30,20,1.73],
    yellow:   [732,324,1040,546,28,22,1.84],
    butterfly:[440,324,726,528,24,26],
    puffer:   [1524,556,1824,674,26,24],
    puff:     [148,324,435,540,32,32],
    angel:    [916,0,1217,292,26,30],
    seahorse: [0,324,141,550,20,26,1.22],
    jelly:    [1608,0,1837,288,20,26,1.26],
    mandarin: [416,556,794,752,26,20,1.24],
    parrot:   [1136,556,1517,746,32,24],
    lantern:  [800,556,1131,758,28,26],
    ray:      [0,772,547,962,36,22,2.08],
    lionfish: [1224,0,1602,313,34,28,1.42],
    eel:      [552,772,1038,886,44,18,1.31],
    sunfish:  [644,0,909,313,42,36,1.48],
    mermaid:  [1044,324,1530,551,40,29],
    turtle:   [0,0,640,320,38,26,3]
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
    const eel=id==='eel', ray=id==='ray';
    const reach=eel ? .94 : ray ? .68 : id==='mermaid' ? .77 : .68;
    const sweep=eel ? 1.05 : ray ? .4 : id==='puff' ? .28 : .69;
    let source=w-1;
    for(let x=w-1;x>=0&&source>=0;x--){
      const u=source/w;
      const tail=clamp(1-u/reach,0,1);
      const wave=sin(phase-(eel?6.5:3.65)*tail);
      const angle=sweep*tail*wave;
      let dy=angle*h*(eel ? .17 : ray ? .13 : .098);
      let spread=0;
      if(ray){
        // 胸鳍从翼根抬起，尾丝随身体滞后。
        spread=.22*sin(phase-2*u)*Math.max(0,1-Math.abs(u-.55)*3.6);
        dy-=h*spread*.21;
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

  // 海龟以肩关节划水。坐标沿用 508×274 的肩关节局部空间。
  // 对照野生绿海龟的下压、内扫、回收、上举与前伸 (PMC9622894)。
  // 局部坐标为前、下、向体外。肘先转向，鳍尖随后越过腹侧；末列控制鳍掌翻转。
  const strokeKeys=[
    [36,-35,44,  12,-163,98,.72],
    [42, -7,55,  17, -72,165,.94],
    [40, 28,48,  16,  41,176,1],
    [26, 50,37, -6, 124,131,1],
    [ 2, 50,40, -52, 154, 62,.99],
    [-22,35,42,-106, 130, 14,.93],
    [-35,15,40,-151,  90,-18,.85],
    [-28, 4,51,-157,  58, 17,.65],
    [-10, 1,64,-124,  43, 91,.46],
    [  9, 3,67, -70,  30,155,.52],
    [ 20,-4,64, -30,   5,180,.47],
    [ 28,-19,57, -9, -32,174,.48],
    [ 31,-33,50, -6, -81,154,.48],
    [ 30,-43,42, -12,-137,122,.57],
    [ 28,-48,38, -8,-173, 90,.61],
    [ 30,-46,39,  3,-179, 82,.62]
  ];
  function flipperAt(phase){
    const n=strokeKeys.length,k=(phase+1)%1*n,i=Math.floor(k),f=k-i;
    return strokeKeys[i].map((b,j)=>{
      const a=strokeKeys[(i+n-1)%n][j],c=strokeKeys[(i+1)%n][j],d=strokeKeys[(i+2)%n][j];
      return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*(b-c)+d-a)));
    });
  }
  function turtleCycle(atlas){
    const [x,y,right,bottom]=art.turtle;
    // 甲壳、前鳍和后鳍是独立原画，抬鳍时腹面完整，远侧鳍由甲壳遮挡。
    const tile=newCanvas(right-x,bottom-y);
    tile.getContext('2d').drawImage(atlas,x,y,tile.width,tile.height,0,0,tile.width,tile.height);
    const blade=newCanvas(198,60);
    blade.getContext('2d').drawImage(tile,13,210,390,98,0,0,198,60);
    const far=newCanvas(198,60),shade=far.getContext('2d');
    shade.drawImage(blade,0,0);shade.globalCompositeOperation='source-atop';
    shade.fillStyle='#06596799';shade.fillRect(0,0,198,60);
    const hind=newCanvas(106,44),dark=hind.getContext('2d');
    dark.drawImage(tile,414,210,210,100,0,0,106,44);
    dark.globalCompositeOperation='source-atop';
    dark.fillStyle='#06596777';dark.fillRect(0,0,106,44);
    return Array.from({length:144},(_,i)=>{
      const frame=newCanvas(190,150),p=frame.getContext('2d'),u=i/144;
      p.translate(95,75);p.scale(.317,.317);p.translate(-254,-137);
      const [ex,ey,ez,tx,ty,tz,roll]=flipperAt(u);
      function arm(back){
        const side=back?-1:1,scale=back?.9:1;
        // 同一个三维划程在两侧镜像，远侧根部藏在胸甲后。
        const elbowX=ex-.59*side*ez,elbowY=ey+.26*side*ez;
        const tipX=tx-.59*side*tz,tipY=ty+.26*side*tz;
        // 保留肘部向外的弧度，限制侧视缩短时的折返。
        const length=Math.max(1,Math.hypot(tipX,tipY));
        const bend=clamp((tipX*elbowY-tipY*elbowX)/(length*length),-.29,.29);
        const cx=.46*tipX-bend*tipY,cy=.46*tipY+bend*tipX;
        p.save();p.translate(back?365:319,back?111:114);p.scale(scale,scale);
        for(let j=-23;j<175;j++){
          const s=j/169, k=2*s*(1-s);
          const dx=2*((1-2*s)*cx+s*tipX),dy=2*((1-2*s)*cy+s*tipY);
          const len=Math.hypot(dx,dy)||1;
          const width=roll+(1-roll)*clamp(1-s*2,0,1);
          p.save();
          p.transform(dx/169,dy/169,-dy/len*width,dx/len*width,k*cx+s*s*tipX,k*cy+s*s*tipY);
          p.drawImage(back?far:blade,23+j,0,1,60,-1.4,-24,4,60);
          p.restore();
        }
        p.restore();
      }
      arm(true);
      p.save();p.translate(155,120);p.rotate(-.40+.08*sin(u*2*PI));
      p.drawImage(hind,-83,-16);p.restore();
      p.save();p.translate(117,121);p.rotate(.01+.12*sin(u*2*PI-.8));
      p.drawImage(tile,414,210,210,100,-110,-21,138,53);p.restore();
      p.drawImage(tile,20,5,600,192,63,14,430,139);
      arm(false);
      return frame;
    });
  }

  function cycle(atlas,id){
    if(id==='turtle')return turtleCycle(atlas);
    const [x,y,right,bottom,lw,lh]=art[id];
    const res=['blue','yellow','clown','ray'].includes(id)?5:4;
    const w=lw*res,h=lh*res,sw=right-x,sh=bottom-y;
    const base=newCanvas(w,h),p=base.getContext('2d');
    const scale=Math.min((w-5)/sw,(h-6)/sh);
    // 狮子鱼的背棘和胸鳍向两侧伸展，给鳍尖留出摆幅。
    const pad=['sunfish','jelly','mermaid','seahorse'].includes(id) ? .87 : id==='lionfish' ? .92 : .96;
    const dw=sw*scale*pad,dh=sh*scale*pad;
    p.imageSmoothingQuality='high';
    p.drawImage(atlas,x,y,sw,sh,(w-dw)/2,(h-dh)/2,dw,dh);
    const pose=FISH[id]?.upright?drift:swim;
    const length=40;
    return Array.from({length},(_,i)=>{
      const frame=newCanvas(w,h);
      pose(frame.getContext('2d'),base,id,i*2*PI/length);
      return frame;
    });
  }

  const shrimp=newCanvas(340,150);
  const atlas=new Image();
  atlas.src='shoal.webp'+new URL(document.currentScript.src).search;
  const visitors=new Image(),guests={};
  function crop(name,x,y,w,h,...cuts){
    const c=guests[name]=newCanvas(w,h),p=c.getContext('2d');
    p.drawImage(visitors,x,y,w,h,0,0,w,h);
    for(const cut of cuts)p.clearRect(...cut);
  }
  const built=new Set();
  function buildSpecies(id){
    if(built.has(id))return;
    const frames=cycle(atlas,id);
    if(id==='puff')FISH.puffer.puff=frames;
    else FISH[id].frames=frames;
    built.add(id);
  }
  const pause=()=>new Promise(resolve=>setTimeout(resolve,0));

  // 首屏只等鱼群图集和开局三种小鱼；访客和其余姿态随后补齐。
  const playReady=atlas.decode().then(()=>{
    shrimp.getContext('2d').drawImage(atlas,1044,772,340,150,0,0,340,150);
    for(const id of ['clown','blue','yellow']) buildSpecies(id);
  });
  const shoalReady=playReady.then(async()=>{
    await pause();
    for(const id of Object.keys(art)){
      if(id==='koi')continue;
      buildSpecies(id);
      if(id==='turtle'||id==='puff') await pause();
    }
  });
  const ready=shoalReady.then(()=>{
    visitors.src='visitors.webp';
    return visitors.decode();
  }).then(()=>{
    crop('whale',0,0,1246,310);
    crop('dolphin',45,315,575,564,[0,510,343,55],[517,420,58,145]);
    crop('jelly',575,312,590,613,[0,0,50,435]);
    crop('shell',10,827,464,423,[380,0,84,53]);
  });
  return {FISH,guests,newCanvas,clamp,shrimp,ready,playReady};
})();
