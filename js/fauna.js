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
    const koi=id==='koi', eel=id==='eel', ray=id==='ray';
    const reach=koi ? .85 : eel ? .94 : ray ? .68 : id==='mermaid' ? .77 : .68;
    const sweep=koi ? .59 : eel ? 1.05 : ray ? .4 : id==='puff' ? .28 : .69;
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

  // 海龟以肩关节划水。坐标按图集中海龟原画的二倍像素标记。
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
    function part(outline){
      const c=newCanvas(508,274),p=c.getContext('2d');
      p.clip(new Path2D(outline));
      p.drawImage(atlas,x,y,right-x,bottom-y,0,0,508,274);
      return c;
    }
    const body=part('M0 0H508V122L410 108Q328 154 274 157Q175 169 104 114L0 111Z');
    const foot=part('M0 110L106 113Q128 128 161 139L109 210H0Z');
    const fin=part('M235 268Q229 253 250 229L318 143Q340 102 356 112Q388 125 356 177L309 226Q260 270 235 268Z');
    // 将原画的鳍纹沿长轴展开，后面沿弯曲的鳍骨逐段贴回。
    const blade=newCanvas(198,86),ink=blade.getContext('2d');
    ink.translate(23,43);ink.rotate(-2.245);ink.drawImage(fin,-347,-130);
    const far=newCanvas(198,86),shade=far.getContext('2d');
    shade.drawImage(blade,0,0);shade.globalCompositeOperation='source-atop';
    shade.fillStyle='#06596799';shade.fillRect(0,0,198,86);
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
        p.save();p.translate(back?370:343,back?111:126);p.scale(scale,scale);
        for(let j=-23;j<175;j+=1){
          const s=j/169, k=2*s*(1-s);
          const dx=2*((1-2*s)*cx+s*tipX),dy=2*((1-2*s)*cy+s*tipY);
          const len=Math.hypot(dx,dy)||1;
          const width=roll+(1-roll)*clamp(1-s*2,0,1);
          p.save();
          p.transform(dx/169,dy/169,-dy/len*width,dx/len*width,k*cx+s*s*tipX,k*cy+s*s*tipY);
          p.drawImage(back?far:blade,23+j,0,1,86,-1.4,-43,4,86);
          p.restore();
        }
        p.restore();
      }
      arm(true);
      p.save();p.translate(128,130);p.rotate(.12*sin(u*2*PI-.8));
      p.drawImage(foot,-128,-130);p.restore();
      p.drawImage(body,0,0);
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
    const pad=['sunfish','jelly','mermaid','seahorse'].includes(id) ? .87 : id==='koi' ? .98 : .96;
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
  function crop(name,x,y,w,h,...cuts){
    const c=guests[name]=newCanvas(w,h),p=c.getContext('2d');
    p.drawImage(visitors,x,y,w,h,0,0,w,h);
    for(const cut of cuts)p.clearRect(...cut);
  }
  const built=new Set();
  function buildSpecies(id){
    if(built.has(id))return;
    const frames=cycle(id==='koi'?koi:atlas,id);
    if(id==='puff')FISH.puffer.puff=frames;
    else FISH[id].frames=frames;
    built.add(id);
  }
  const pause=()=>new Promise(resolve=>setTimeout(resolve,0));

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
  // 首屏只等鱼群图集和开局三种小鱼；锦鲤、访客和其余姿态随后补齐。
  const playReady=atlas.decode().then(()=>{
    shrimp.getContext('2d').drawImage(atlas,1113,804,250,88,0,0,250,88);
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
    koi.src='koi.webp';
    visitors.src='visitors.webp';
    return Promise.all([koi.decode(),visitors.decode()]);
  }).then(()=>{
    crop('whale',0,0,1246,310);
    crop('dolphin',45,315,575,564,[0,510,343,55],[517,420,58,145]);
    crop('jelly',575,312,590,613,[0,0,50,435]);
    crop('shell',10,827,464,423,[380,0,84,53]);
    buildSpecies('koi');
  });
  return {FISH,guests,newCanvas,clamp,shrimp,ready,playReady};
})();
