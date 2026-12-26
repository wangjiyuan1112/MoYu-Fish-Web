'use strict';
// 晴海绘卷。保持游戏逻辑尺寸，预绘独立尾鳍和胸鳍姿态。
(() => {
  const TANK_VIEW={x:10,y:26,w:460,h:224};
  function sandTop(x) {
    return (
      217 +
      Math.sin(x * 0.019 + 0.7) * 3.0 +
      Math.sin(x * 0.043 + 2.1) * 2.1 +
      Math.sin(x * 0.011 + 4.0) * 1.2
    );
  }

  function lightingAt(hour) {
    let night, dusk;
    if (hour >= 20 || hour < 5) night = 1;
    else if (hour >= 18.5) night = (hour - 18.5) / 1.5;
    else if (hour < 6.5) night = 1 - (hour - 5) / 1.5;
    else night = 0;
    night = clamp(night, 0, 1);
    const bell = (h, center, half) => {
      let d = Math.abs(h - center);
      d = Math.min(d, 24 - d);
      return clamp(1 - d / half, 0, 1);
    };
    dusk = Math.max(bell(hour, 18.35, 1.7), bell(hour, 6.1, 1.15) * 0.8);
    dusk *= 1 - night * 0.72;
    dusk = clamp(dusk, 0, 1);
    const day = clamp(1 - night - dusk * 0.55, 0, 1);
    let label = '白天';
    if (night > 0.55) label = '夜晚';
    else if (dusk > 0.45) label = '黄昏';
    else if (hour >= 5 && hour < 8.5) label = '清晨';
    return { night, dusk, day, label, hour };
  }

  const TANKS = {
    classic: {
      id: 'classic', shape: 'goldline', name: '细金边小缸', price: 0,
      desc: '水景铺到细金边，缸底嵌着一尾金色小鱼。',
    },
    glass: {
      id: 'glass', shape: 'glass', name: '超白玻璃缸', price: 1280,
      desc: '通透的无框超白玻璃，细窄缸沿与淡青水光，干净清亮。',
    },
    modern: {
      id: 'modern', shape: 'modern', name: '现代缸', price: 2680,
      desc: '哑光石墨极简缸框，暖白 LED 灯条配浅灰推拉门底柜。',
    },
    electronic: {
      id: 'electronic', shape: 'electronic', name: '电子缸', price: 5200,
      desc: '深蓝合金嵌入冰青与珊瑚色灯带，缸底点缀鱼纹。',
    },
    jade: {id:'jade',shape:'jade',name:'青瓷缸',price:50000,desc:'青釉配金线，底座刻有层叠海浪。'},
    sakura: {id:'sakura',shape:'sakura',name:'樱花缸',price:50000,desc:'粉釉边框点缀樱花与金色花蕊。'},
    star: {id:'star',shape:'star',name:'星夜缸',price:80000,desc:'靛青缸沿镶着银星与星座连线。'},
    brass: {id:'brass',shape:'brass',name:'潜航缸',price:100000,desc:'旧铜铆钉、舷窗和深海蓝钢板。'},
    royal: {id:'royal',shape:'royal',name:'黄金鱼缸',price:150000,desc:'红宝石王冠与金翼，缸沿流光闪烁，金粉随水升起。'},
  };


  const sprites = window.AQSprites;
  const {x,y,w,h} = TANK_VIEW;
  // 试稿把旧玻璃口上下的反光边裁掉，再等比铺满画布。只变换水景和它的遮挡层，
  // 保持鱼、设备、玩家造景和点击坐标不变，避免两侧的物件被裁出画面。
  const zoom = 270 / (h - 3);
  const cover = new DOMMatrix([zoom,0,0,zoom,240*(1-zoom),-(y+2)*zoom]);
  function fillView(ctx) {
    ctx.transform(cover.a,cover.b,cover.c,cover.d,cover.e,cover.f);
  }
  sprites.FISH.betta.displayScale=2.32;

  function drawShrimp(ctx,t,nibble,gait){
    ctx.fillStyle='#0d59724a';
    ctx.beginPath();ctx.ellipse(4,19,20,3,.07,0,Math.PI*2);ctx.fill();
    ctx.translate(0,20);
    ctx.scale(.72,.72);
    ctx.lineCap='round';
    ctx.lineWidth=.94;
    for(let i=0;i<7;i++){
      const u=i*4-11;
      const bend=3*Math.sin(gait+i*1.7);
      ctx.beginPath(); ctx.moveTo(u,-10);
      ctx.lineTo(u+u*.32+bend,-7); ctx.lineTo(u*1.6+bend,1);
      ctx.strokeStyle=i%2?'#d79e6c':'#f4dcac'; ctx.stroke();
    }
    ctx.translate(0,Math.sin(gait)*.75);
    ctx.rotate(.033*Math.sin(t*2.8)+(nibble?.15+.075*Math.sin(gait):0));
    ctx.scale(1+.018*Math.sin(t*3),1-.023*Math.sin(t*3));
    // 触须和步足分开运动，虾身跟着啄食角度转动。
    ctx.drawImage(sprites.shrimp,-39,-27,61,22);
    ctx.strokeStyle='#ffebcd';
    for(let i=0;i<3;i++){
      ctx.beginPath();ctx.moveTo(17,-23);
      ctx.quadraticCurveTo(36-i*7,-30-i*21,55-i*6,-19-i*20+5*Math.sin(t*2+i));
      ctx.stroke();
    }
  }
  const craft=window.AQCraft;
  // 边缘水域的小景，中央留给鱼群。用固定种子避免逐帧闪烁。
  function tankAccents(ctx,t,id){
    if(!['jade','sakura','star','brass'].includes(id))return;
    ctx.save();
    for(let i=0;i<14;i++){
      const age=(rand(i+70)+t*(.028+.013*rand(i)))%1;
      const edge=rand(i+26)*77;
      const x=(i%2?466-edge:14+edge)+7*sin(t*.54+i);
      const y=34+age*202;
      ctx.save();ctx.translate(x,id==='brass'?268-y:y);
      ctx.globalAlpha=.62*sin(Math.PI*age);
      if(id==='star'){
        ctx.globalAlpha*=Math.max(0,cos(i+t*1.36))**3;
        ctx.fillStyle='#e0f3ff';ctx.fillRect(-2,-.3,4,.6);ctx.fillRect(-.3,-3,.6,6);
      }else if(id==='brass'){
        ctx.strokeStyle='#fff0b4';ctx.lineWidth=.55;ctx.beginPath();
        ctx.arc(0,0,1+2*rand(i+17),0,Math.PI*2);ctx.stroke();
        ctx.fillStyle='#fffbd2';ctx.fillRect(-1,-1,.9,.9);
      }else if(id==='sakura'){
        ctx.rotate(i+t*.53);ctx.scale(.5+.5*Math.abs(cos(i+t)),1);
        ctx.fillStyle='#ffcbc5';ctx.beginPath();ctx.moveTo(0,3);
        ctx.bezierCurveTo(-4,-2,-1,-4,0,-2);ctx.bezierCurveTo(2,-4,3,-1,0,3);ctx.fill();
      }else{
        ctx.strokeStyle='#b3ffe5';ctx.lineWidth=.7;ctx.beginPath();
        ctx.ellipse(0,0,3+age*8,1+age*2,0,.2,2.7);ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }
  function royalLight(ctx,t){
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    for(const side of [0,1]){
      ctx.save();ctx.translate(side?480:0,0);if(side)ctx.scale(-1,1);
      const x=240-(t*64)%320;
      const shine=ctx.createLinearGradient(x-20,250,x+18,268);
      shine.addColorStop(0,'#ffcc4400');shine.addColorStop(.5,'#fff6a67d');shine.addColorStop(1,'#ffcc4400');
      ctx.fillStyle=shine;ctx.fillRect(1,251,222,16);
      for(let i=0;i<14;i++){
        const age=(t*.22+i*.618+side*.3)%1;
        ctx.globalAlpha=.76*sin(Math.PI*age);
        ctx.fillStyle='#ffdf68';
        ctx.beginPath();ctx.arc(12+i*15+4*sin(t+i),251-age*(12+19*rand(i)),.55+rand(i+42),0,Math.PI*2);ctx.fill();
      }
      for(let i=0;i<9;i++){
        const a=Math.max(0,sin(t*2.1+side*2+i*4.18))**8;
        if(a<.03)continue;
        const u=i===0?220:i<5?32+46*(i-1):6;
        const v=i===0?230:i<5?260:49+(i-5)*55;
        ctx.save();ctx.translate(u,v);ctx.globalAlpha=a;
        ctx.scale(.5+a*.65,.5+a*.65);
        ctx.fillStyle='#fffcca';
        ctx.beginPath();ctx.moveTo(0,-9);ctx.lineTo(1,-1);ctx.lineTo(7,0);ctx.lineTo(1,1);ctx.lineTo(0,9);ctx.lineTo(-1,1);ctx.lineTo(-7,0);ctx.lineTo(-1,-1);ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    const halo=ctx.createRadialGradient(240,235,0,240,235,28);
    halo.addColorStop(0,'#ffd55766');halo.addColorStop(1,'#ffad1200');
    ctx.globalAlpha=.68+.26*sin(t*2);ctx.fillStyle=halo;ctx.fillRect(212,207,56,56);
    ctx.restore();
  }
  const frames=Object.fromEntries(Object.keys(TANKS).map(id=>[id,craft.frame(id,TANK_VIEW)]));

  // 岩石轮廓用每张底图的原始像素坐标，草根和沙面使用鱼缸逻辑坐标。
  // 拱门的内外轮廓连成一条路径，鱼可以从中间的水域穿过。
  const scenes=[
    {
      id:'A', name:'浅海', file:'shallow.webp', width:1796,
      beds:[[20,184,25,1],[91,203,19,-1],[349,205,14,1],[411,199,24,-1]],
      floor:201, sand:'M142 200H328L372 228H469V250H10V227H78Z',
      rocksPath:'M0 620L55 606 174 585 226 603 296 687 382 705 425 750 257 756 275 776 0 780Z '+
        'M1796 615L1777 582 1710 574 1626 598 1565 672 1461 692 1406 755 1511 768 1593 764 1565 786 1758 790 1730 757 1796 760Z'
    },
    {
      id:'C', name:'石拱遗迹', file:'arch.webp', width:1795,
      beds:[[19,175,32,1],[61,217,35,1],[101,178,14,1],[301,166,11,1],[377,194,28,-1]],
      floor:206, sand:'M150 186L227 209 338 207 321 226 414 236 466 243V250H188L162 237 187 231 137 217Z',
      rocksPath:'M0 373L39 286 51 282 92 150 143 124 220 90 316 129 339 123 388 148 490 183 500 249 '+
        '561 272 570 352 563 362 591 470 602 503 638 586 505 594 461 607 388 591 398 479 400 416 '+
        '395 365 388 360 379 322 361 289 310 254 262 249 234 278 225 285 208 408 203 476 '+
        '225 483 249 553 292 565 316 611 401 645 450 748 486 720 644 779 681 802 520 816 470 802 '+
        '494 832 350 844 212 866 0 876Z M470 876L551 834 624 821 710 836 759 876Z '+
        'M1795 328L1760 308 1736 322 1748 367 1721 388 1705 362 1688 340 1672 351 1679 381 '+
        '1708 415 1695 462 1700 494 1681 513 1640 463 1648 405 1629 385 1606 400 1616 433 1608 451 '+
        '1586 441 1571 417 1553 414 1542 439 1554 452 1605 465 1622 496 1670 521 1690 569 1674 612 '+
        '1651 581 1659 543 1641 534 1624 554 1597 530 1582 540 1593 561 1637 580 1656 612 '+
        '1595 608 1476 633 1434 655 1372 655 1317 665 1216 788 1350 799 1486 812 1570 813 '+
        '1536 831 1795 857V490L1767 501 1742 556 1725 558 1712 518 1730 486 1795 458V411 '+
        'L1769 443 1733 458 1747 413 1771 388 1773 366 1795 355Z'
    },
    {
      id:'D', name:'洞窟', file:'cave.webp', width:1795,
      beds:[[27,188,38,1],[60,212,27,1],[420,211,30,-1]],
      floor:197, sand:'M137 205L236 194 367 203 337 232 399 244V250H182L131 232Z',
      rocksPath:'M0 0H550L508 37 488 20 452 26 421 59 390 68 345 143 334 141 320 116 278 134 '+
        '210 225 155 255 108 334 70 372 0 463Z M1210 0L1253 16 1281 41 1316 24 1351 38 '+
        '1389 99 1398 99 1429 54 1451 56 1481 87 1513 105 1534 158 1582 242 1595 240 '+
        '1622 199 1675 231 1711 317 1795 441V0Z M0 591L80 635 153 655 195 728 282 710 347 727 '+
        '393 774 429 757 466 768 514 813 626 833 695 876H0Z M1795 633L1739 673 1669 695 1630 741 '+
        '1566 704 1432 728 1396 774 1363 765 1296 811 1527 822 1519 844 1795 876Z'
    }
  ];
  for (const s of scenes) {
    s.picture=new Image();
    s.clip=new Path2D(s.sand);
    s.rocks=new Path2D();
    s.rocks.addPath(new Path2D(s.rocksPath),new DOMMatrix([w/s.width,0,0,h/876,x,y]));
    s.openWater=new Path2D();
    s.openWater.rect(x,y,w,h);
    s.openWater.addPath(s.rocks);
    s.wideRocks=new Path2D();
    s.wideRocks.addPath(s.rocks,cover);
    s.wideWater=new Path2D();
    s.wideWater.addPath(s.openWater,cover);
  }
  function loadScene(s){
    if(!s.picture.getAttribute('src')) s.picture.src=s.file;
    if(!s.loading) s.loading=s.picture.decode().catch(()=>{});
    return s.loading;
  }

  const key='moyu-reef-scene';
  const url=new URL(location.href);
  let choice=url.searchParams.get('scene');
  try { choice ||= localStorage.getItem(key); } catch {}
  let scene=scenes.find(item=>item.id===choice) || scenes[1];
  // 首屏只等当前场景底图；另外两处在空闲时再取，切换场景时立即补载。
  const sceneReady=loadScene(scene);
  const ready=Promise.all([sprites.ready, sceneReady]).then(()=>{
    const later=()=>{ for(const item of scenes) loadScene(item); };
    if(typeof requestIdleCallback==='function') requestIdleCallback(later,{timeout:1500});
    else setTimeout(later,500);
  });
  // 场景独立于主存档保存。切换到另一个窗口时，沿用同一浏览器的选景。
  if (!url.searchParams.has('scene')) window.addEventListener('storage',e=>{
    if (e.key!==key) return;
    const next=scenes.find(item=>item.id===e.newValue);
    if (next && next!==scene) {
      scene=next;
      loadScene(scene);
    }
  });
  function nextScene(){
    scene=scenes[(scenes.indexOf(scene)+1)%scenes.length];
    loadScene(scene);
    try { localStorage.setItem(key,scene.id); } catch {}
    const current=new URL(location.href);
    if(current.searchParams.has('scene')){
      current.searchParams.set('scene',scene.id);
      history.replaceState(null,'',current);
    }
  }
  // 波面、折射光和海草共用游戏时间，暂停或降低帧率时不另开计时器。
  const {sin, cos} = Math;
  function swell(u,t) {
    return sin(u*.047-t*1.17) + .54*sin(u*.102+t*.86);
  }
  // 各场景的光源、入射角和透光率与岩壁开口相配。
  const optics={
    A:{source:86, spread:123, slope:.69, intensity:.56, tint:[255,236,164], reach:183, height:92, brightness:106},
    C:{source:216,spread:100, slope:.54, intensity:.52, tint:[255,239,192], reach:169, height:76, brightness:101},
    D:{source:202,spread:95, slope:.59, intensity:.49, tint:[255,237,179], reach:180, height:76, brightness:86}
  };
  // 鱼背、浮游物和远处鱼群沿同一光轴受光，游到礁石旁逐渐变冷。
  function sunlightAt(u,v,t) {
    const {source,spread,slope}=optics[scene.id];
    const axis=source+5*swell(41,t*.5)+(v-y)*slope;
    const exposure=Math.max(0,1-Math.abs(u-axis)/(spread*1.35));
    return exposure*(.76+.24*sin(.13*u-.06*v+t*1.3));
  }
  // 在世界坐标沿光轴的法线取样。造景移动、翻转后仍与鱼背、水面的光束同向。
  let decorBeam, beamTime, beamScene;
  function decorSunlight(p,t) {
    if(beamTime===t && beamScene===scene) return decorBeam;
    const {slope,source,spread,tint}=optics[scene.id];
    const middle=135, center=source+(middle-y)*slope;
    const radius=spread*1.35+9, dx=radius/(1+slope*slope);
    const beam=p.createLinearGradient(center-dx,middle+slope*dx,center+dx,middle-slope*dx);
    const shade=[4,54,83];
    for(let i=0;i<=48;i++) {
      const sun=sunlightAt(center+radius*(i/24-1),middle,t);
      const cool=.20*(1-sun);
      const warm=.17*sun;
      const a=cool+warm;
      const rgb=tint.map((c,k)=>Math.round((warm*c+cool*shade[k])/a));
      beam.addColorStop(i/48,'rgba('+rgb.join(',')+','+a+')');
    }
    beamScene=scene;
    beamTime=t;
    decorBeam=beam;
    return beam;
  }
  function lightDecor(p,t,light) {
    const {night,dusk,hour}=light;
    p.save();
    // 只在摆件自身的不透明区域混色，保持拱洞、枝叶和鱼的点击遮罩不变。
    p.globalCompositeOperation='source-atop';
    p.globalAlpha=1-night*.86;
    p.fillStyle=decorSunlight(p,t);
    p.fillRect(0,0,480,270);
    const morning=Math.max(0,1-Math.abs(hour-7)/2)*(1-night);
    const evening=hour>12 ? dusk : 0;
    if(evening||morning) {
      p.globalAlpha=evening*.24+morning*.10;
      p.fillStyle=evening?'#f57f31':'#faeba6';
      p.fillRect(0,0,480,270);
    }
    if(night) {
      p.globalAlpha=night*.54;
      p.fillStyle='#041d45';
      p.fillRect(0,0,480,270);
    }
    p.restore();
  }
  const clamp=sprites.clamp;
  const rand=n=>{const r=Math.sin(n*12.9898+78.233)*43758.5453;return r-Math.floor(r);};
  // 双线性取样，首尾相接。波纹图与各层噪声的边长都是 2 的幂。
  function waveAt(field,size,u,v){
    const x0=Math.floor(u), y0=Math.floor(v), mask=size-1;
    const a=(y0&mask)*size, b=((y0+1)&mask)*size;
    const l=x0&mask, r=(x0+1)&mask, dx=u-x0;
    const near=field[a+l]*(1-dx)+field[a+r]*dx;
    const far=field[b+l]*(1-dx)+field[b+r]*dx;
    return near+(far-near)*(v-y0);
  }
  // 把大浪和细纹烘进同一张可平铺的波纹图，只在首次绘制时生成。
  const waveSize=512;
  function waveMap(){
    const field=new Float32Array(waveSize*waveSize);
    for(let n=8;n<=256;n*=2){
      const grid=Float32Array.from({length:n*n},(_,i)=>rand(i+n*79)*2-1);
      const step=n/waveSize, strength=8/n;
      for(let row=0;row<waveSize;row++){
        for(let col=0;col<waveSize;col++){
          field[row*waveSize+col]+=waveAt(grid,n,col*step,row*step)*strength;
        }
      }
    }
    for(let i=0;i<field.length;i++){
      const phase=(8*Math.floor(i/waveSize)+2*(i%waveSize))*2*Math.PI/waveSize;
      field[i]=sin(phase+3.2*field[i])*.72+.56*field[i];
    }
    return field;
  }
  // 近处用整片蓝绿反光，亮面收成窄而不规则的金白色折线。
  function reflectionPalette() {
    const stops=[
      [0,7,88,119],[69,10,122,145],[84,18,137,151],[115,22,145,157],
      [117,50,168,166],[143,64,173,172],[146,122,198,187],
      [164,164,211,184],[165,255,226,155],[171,255,239,187],[173,255,254,236],[255,255,255,249]
    ];
    const table=new Uint8ClampedArray(256*3);
    for(let i=1;i<stops.length;i++){
      const a=stops[i-1],b=stops[i];
      for(let j=a[0];j<=b[0];j++){
        const f=(j-a[0])/(b[0]-a[0]);
        for(let k=0;k<3;k++)table[3*j+k]=a[k+1]+(b[k+1]-a[k+1])*f;
      }
    }
    return table;
  }
  const reflectionColors=reflectionPalette();
  // 入夜后，波峰从金色过渡到冷蓝月光。时刻变化时只需更新色表。
  const moonlitColors=new Uint8ClampedArray(reflectionColors.length);
  // 对水面颜色做双向递推模糊。保留原有透明度，让远端逐渐透出底图。
  function softenSurface(frame,height){
    const {width,height:rows,data}=frame, stride=width*4;
    const start=Math.floor(rows*.22);
    function blend(i,neighbor,k){
      data[i]+=(data[neighbor]-data[i])*k;
      data[i+1]+=(data[neighbor+1]-data[i+1])*k;
      data[i+2]+=(data[neighbor+2]-data[i+2])*k;
    }
    // 半径按水面实际尺寸换算，普通和省电模式下保持相同的虚实过渡。
    for(const dir of [1,-1]){
      for(let j=dir>0?start:rows-1;j>=start && j<rows;j+=dir){
        const radius=2.8*((j-start)/(rows-start))**2.5;
        const kx=radius/(radius+w/width), ky=radius/(radius+height/rows);
        const left=j*stride, right=left+stride;
        if(dir>0){
          for(let i=left+4;i<right;i+=4)blend(i,i-4,kx);
          for(let i=right-8;i>=left;i-=4)blend(i,i+4,kx);
        }
        if(dir<0 && j===rows-1)continue;
        for(let i=left;i<right;i+=4)blend(i,i-dir*stride,ky);
      }
    }
  }
  let waves,surface;
  function updateSurface(t,night,lowPower){
    const {source,spread,height,brightness}=optics[scene.id];
    const cols=w*(lowPower?1:1.25), rows=height*(lowPower?1.25:2);
    if(surface?.scene===scene && surface.time===t && surface.night===night && surface.frame.width===cols)return;
    waves??=waveMap();
    if(!surface || surface.frame.width!==cols || surface.frame.height!==rows){
      const pen=sprites.newCanvas(cols,rows).getContext('2d');
      surface={pen,frame:pen.createImageData(cols,rows),light:new Float32Array(cols)};
    }
    const {pen,frame,light}=surface;
    const pixels=frame.data, colors=night?moonlitColors:reflectionColors;
    if(night && night!==surface.night){
      for(let i=0;i<colors.length;i+=3){
        colors[i]=reflectionColors[i]*(1-.48*night);
        colors[i+1]=reflectionColors[i+1]*(1-.13*night);
        colors[i+2]=reflectionColors[i+2]+night*24;
      }
    }
    const sun=source+5*swell(41,t*.5), step=w/cols;
    for(let i=0;i<cols;i++){
      const offset=(x+i*step-sun)/spread;
      light[i]=59/(1+offset*offset);
    }
    // 从水下仰视，画面顶端最近。越接近远端，同样的像素跨度覆盖越大一片水面。
    for(let j=0;j<rows;j++){
      const d=j/rows, scale=1/(1-.84*d);
      const v=d*height*3.65*scale;
      const fade=clamp((1-d)*1.65,0,1);
      const alpha=255*fade*fade*(3-2*fade);
      // 越远的细波越容易挤在同一像素内，先淡去短波，再让长波融入水色。
      const detail=37*(1-d*d);
      const base=brightness-34*d;
      for(let i=0;i<cols;i++){
        const u=(i-cols*.5)*step*scale;
        // 斜向交错的两股波随游戏时间漂移，长波带动细波一起起伏。
        const crest=waveAt(waves,waveSize,u*.86-t*10,v*.82+t*12+.36*u);
        const cross=waveAt(waves,waveSize,1.24*u+t*8+103,v*1.67-t*7-.96*u+crest*12);
        const value=base+light[i]+crest*41+cross*detail;
        const k=3*clamp(value|0,0,255),p=(j*cols+i)*4;
        pixels[p]=colors[k];pixels[p+1]=colors[k+1];pixels[p+2]=colors[k+2];pixels[p+3]=alpha;
      }
    }
    softenSurface(frame,height);
    pen.putImageData(frame,0,0);
    surface.time=t;
    surface.scene=scene;
    surface.night=night;
  }
  function drawSeascape(ctx){
    if(scene.picture.naturalWidth) ctx.drawImage(scene.picture,x,y,w,h);
    if(surface?.scene!==scene)return;
    ctx.save();
    ctx.clip(scene.openWater,'evenodd');
    ctx.drawImage(surface.pen.canvas,x,y,w,optics[scene.id].height);
    ctx.restore();
  }
  // 远处的剪影不进入生物列表。小群沿不同水流横渡，头鱼先升降，后排依次跟随。
  const minnow = new Path2D('M-.32 0Q-.08 -.24 .22 -.13L.49 0Q.16 .2 -.11 .11Z');
  const fork = new Path2D('M-.24 0L-.54 -.18 -.49 0 -.54 .18Z');
  const formation = [[0,0],[12,-5],[15,5],[24,-9],[28,1],[31,10],[39,-4],[43,7],
    [44,15],[51,-10],[56,1],[62,10],[67,-4],[73,16],[80,5],[87,-8]];
  const shoals = [
    {level:86, speed:7.3, offset:332, size:10.3, count:12, alpha:.31},
    {level:134, speed:-4.1, offset:367, size:7.6, count:16, alpha:.24},
    {level:65, speed:-3.2, offset:18, size:5.8, count:9, alpha:.19},
    {level:114, speed:5.6, offset:192, size:6.6, count:15, alpha:.85, lit:true},
    {level:62, speed:-7.1, offset:94, size:9.3, count:12, alpha:.85, lit:true},
    {level:160, speed:-5.1, offset:144, size:5.9, count:13, alpha:.75, lit:true}
  ].map((group,k) => ({
    ...group,
    members:Array.from({length:group.count},(_,i) => ({
      lag: formation[i][0] * group.size / 9 + rand(i+k*61)*3,
      lift: formation[i][1] * (k===1 ? -1 : .93) + (rand(i+89*k)-.5)*4,
      scale:.68+rand(i+k*73)*.52,
      beat:rand(i+26*k)*6.28
    }))
  }));
  function openSea(ctx,t,night,lowPower) {
    ctx.save();
    ctx.clip(scene.openWater,'evenodd');
    const cave=scene.id==='D';
    const fog=ctx.createLinearGradient(0,56,0,221);
    fog.addColorStop(0,'#57cfe000');
    fog.addColorStop(.43,cave?'#20376020':'#29557139');
    fog.addColorStop(.77,'#397e9a21');
    fog.addColorStop(1,'#02355300');
    ctx.globalAlpha=1-night*.56;
    ctx.fillStyle=fog;
    ctx.fillRect(x,y,w,h);
    ctx.fillStyle=cave?'#021f38':'#052f49';
    for (const group of shoals) {
      const {speed,level,size,offset,alpha,members}=group;
      const dir=Math.sign(speed);
      const lead=(offset+t*Math.abs(speed))%600;
      for(let i=0;i<members.length;i++){
        if(lowPower && i%3===2) continue;
        const {lag,lift,scale,beat}=members[i];
        const drift=t-lag*.058;
        const a=drift*.35+level;
        const u=(dir>0?lead:480-lead)-dir*lag+3*sin(beat+t*.53);
        if(u<x-size || u>x+w+size) continue;
        const v=level+9*sin(a)+5*cos(.19*drift)+lift*(.97+.14*cos(a))+1.4*sin(beat+t*.73);
        const length=size*scale;
        ctx.save();
        ctx.translate(u,v);
        ctx.scale(dir*length,length);
        ctx.rotate(.21*cos(a)+.07*sin(beat+t*1.1));
        const light=sunlightAt(u,v,t);
        if(group.lit) {
          ctx.fillStyle=night>.7 ? '#9cd6d8' : ['#ffdf8a','#fff3ba','#ffbe78'][i%3];
          ctx.globalAlpha=alpha*(.62+.38*light)*(1-.67*night);
        } else ctx.globalAlpha=alpha*(.7+.3*scale)*(1-.22*night);
        ctx.fill(minnow);
        if(!lowPower && !group.lit && i%3===0) {
          ctx.fillStyle='#9de5e5';
          ctx.globalAlpha*=.42+.38*sin(t*1.2+beat);
          ctx.fillRect(-.1,-.12,.29,.043);
          ctx.fillStyle=cave?'#021f38':'#052f49';
          ctx.globalAlpha=alpha*(1-.22*night);
        }
        ctx.translate(-.25,0);
        ctx.scale(.84+.16*cos(beat+t*4),1);
        ctx.translate(.25,0);
        ctx.fill(fork);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // 光柱里的悬浮微粒大小不一，越近漂移越快，进入光柱时更亮。
  const plankton=Array.from({length:64},(_,i)=>({
    u:rand(i+707)*480, v:rand(i+112)*210, phase:rand(i+37)*6.28,
    r:.36+.65*rand(i+845)**2
  }));
  function suspended(ctx,t,night) {
    const {source,slope,spread}=optics[scene.id];
    ctx.save();
    ctx.clip(scene.openWater,'evenodd');
    ctx.fillStyle='#c0faff';
    for(const {u,v,phase,r} of plankton){
      const py=235-(v+t*(.6+1.8*r))%210;
      const px=u+7*sin(phase+t*.43)+4*sin(phase+t*.25)+9*waterFlow(py,t);
      const ray=Math.max(0,1-Math.abs(px-source-(py-y)*slope)/(spread+44));
      const shimmer=.5+.5*cos(t*(.58+r*.4)+phase);
      ctx.globalAlpha=(.08+ray*.38)*shimmer*(1-night*.7)*Math.min(1,(235-py)/20,(py-25)/20);
      ctx.beginPath();ctx.arc(px,py,r,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
  }
  function water(ctx,t,night,warm) {
    const {source,spread,slope,intensity,tint,reach}=optics[scene.id];
    const sun=source+5*swell(41,t*.5);
    const rgb=tint.map((v,i)=>Math.round(v*(1-night)+[96,195,228][i]*night));
    const color=alpha=>'rgba('+rgb.join(',')+','+alpha+')';
    const strength=intensity*(1+warm*.4-night*.58);
    ctx.save();
    ctx.clip(scene.openWater,'evenodd');
    ctx.globalCompositeOperation='screen';
    const ambient=ctx.createLinearGradient(0,y,0,y+reach);
    ambient.addColorStop(0,color(.2));ambient.addColorStop(.42,color(.045));ambient.addColorStop(1,color(0));
    ctx.globalAlpha=strength;
    ctx.fillStyle=ambient;ctx.fillRect(x,y,w,reach);
    // 相邻水面碎光折射出不同长度的光束，越深越淡。
    const ray=ctx.createLinearGradient(0,y,0,y+reach);
    ray.addColorStop(0,color(.92));ray.addColorStop(.27,color(.51));
    ray.addColorStop(.69,color(.13));ray.addColorStop(1,color(0));
    ctx.fillStyle=ray;
    for(let i=0;i<17;i++){
      const seed=rand(i+42);
      const u=sun+(seed-.5)*spread*1.52;
      const wave=swell(u,t);
      const a=u+wave*3;
      const angle=slope+(seed-.5)*.72+.046*swell(u+8,t*.69);
      const width=(1+rand(i+530)**2*15)*(1+.21*wave);
      const tail=a+angle*reach;
      ctx.globalAlpha=strength*(.055+.19*rand(i+3))*(.86+.29*wave);
      ctx.beginPath();ctx.moveTo(a,y);ctx.lineTo(a+width,y);
      ctx.lineTo(tail+width*1.74,y+reach);ctx.lineTo(tail,y+reach*.95);
      ctx.fill();
    }
    ctx.restore();
  }

  // 沙面透视下的焦散：相位与波面一致，短而不连续的亮脊代替整片交叉网格。
  const flecks=Array.from({length:154},(_,i)=>({
    x:94+rand(i+48)*324, depth:rand(i+211), phase:rand(i+789)*6.28,
    r:3+rand(i+415)*18, turn:rand(i+982)>.46?1:-1
  }));
  function caustics(ctx,t,night) {
    const opt=optics[scene.id];
    ctx.save();ctx.clip(scene.clip);ctx.globalCompositeOperation='screen';
    const bottom=scene.floor;
    const pool=ctx.createLinearGradient(0,bottom,0,250);
    const cold=scene.id==='D'?1:night;
    const rgb=[255-95*cold,227+10*cold,151+89*cold].map(Math.round).join(',');
    pool.addColorStop(0,'rgba('+rgb+',0)');
    pool.addColorStop(.32,'rgba('+rgb+',.95)');
    pool.addColorStop(1,'rgba('+rgb+',.68)');
    ctx.fillStyle=pool;
    for(const f of flecks){
      const k=.55+.7*f.depth;
      const wave=swell(f.x+f.depth*55,t);
      const u=f.x+wave*5.1;
      const v=bottom+(250-bottom)*f.depth+1.7*sin(f.phase+t*.8)+.74*wave;
      const focus=.5+.5*cos(f.phase+wave+t*.72);
      const r=f.r*k*(.66+focus*.47);
      const slope=f.turn*(.14+.12*sin(f.phase+t*.34));
      const height=k*(.42+2.13*focus);
      ctx.globalAlpha=(.1+.65*focus)*opt.intensity*(1-night*.29);
      ctx.beginPath();ctx.moveTo(u-r,v-r*slope);
      ctx.lineTo(u-r*.29,v-height-r*.24*slope);
      ctx.lineTo(u+r*.17,v-height*.7);
      ctx.lineTo(u+r,v+r*slope);
      ctx.lineTo(u+r*.18,v+.49*height);
      ctx.lineTo(u-r*.34,v+height*.29-r*.3*slope);ctx.fill();
    }
    ctx.restore();
  }

  // 与自由造景共用的长叶海带。
  function drawKelp(ctx,t,u,v,size,phase,palette,width){
    const colors={green:['#15575d','#95c465'],teal:['#084965','#5ac5a4'],olive:['#3b6c58','#edc156']};
    const [dark,light]=colors[palette];
    ctx.save();ctx.translate(u,v);
    for(let i=-1;i<=1;i++){
      const height=size*(i===0?1:.78);
      const stem=new Path2D(),rim=new Path2D();
      stem.moveTo(0,0);rim.moveTo(0,0);
      for(let j=1;j<=10;j++){
        const a=j/10;
        const px=(height*(.32*tideStrength()+.067*waterFlow(v,t))*a+i*10+sin(t*1.14+phase-a*4)*7+sin(a*8+phase)*4)*a;
        const py=-height*a;
        stem.lineTo(px,py);rim.lineTo(px-width*sin(a*3.1),py);
      }
      ctx.lineWidth=width*1.75;ctx.strokeStyle=dark;ctx.stroke(stem);
      ctx.lineWidth=width*.7;ctx.strokeStyle=light;ctx.stroke(rim);
      const blade=ctx.createLinearGradient(0,-height,0,0);
      blade.addColorStop(0,'#fff19bda');blade.addColorStop(.42,'#ffd16133');blade.addColorStop(1,'#052f588c');
      ctx.strokeStyle=blade;ctx.lineWidth=width*1.6;ctx.stroke(stem);
    }
    ctx.restore();
  }

  // 每条叶片根部固定，叶尖随流弯曲，亮面和背面沿同一叶脉生长。
  function grass(ctx,t,night,wide=false) {
    ctx.save();
    if(wide) fillView(ctx);
    for(const [u,v,size,dir] of scene.beds){
      const color=ctx.createLinearGradient(0,v,0,v-size*.82);
      color.addColorStop(0,'#225c54'); color.addColorStop(.55,'#c69638');
      color.addColorStop(1,scene.id==='D'?'#ffcf51':'#ffec88');
      for(let i=0;i<5;i++){
        const s=size*(.52+.49*cos(i*2.14)**2);
        const lean=(i-2)*size*.125*dir;
        const root=u+lean*.38+size*.046*sin(i*4);
        const current=swell(u+i*6,t*.83);
        const tip=root+lean+s*.38*tideStrength()+size*.112*current;
        const top=v-s+Math.abs(lean)*.51+size*.035*sin(i+t);
        const mid=root+lean*.22+s*.11*tideStrength()+size*.06*swell(u+i*6,t*.83+.8);
        const width=Math.sqrt(size)*(.43+.28*cos(i*7)**2);
        ctx.beginPath(); ctx.moveTo(root,v);
        ctx.lineTo(mid-width*.6,v-s*.47); ctx.lineTo((mid+tip)/2-width*.52,v-s*.68); ctx.lineTo(tip,top);
        ctx.lineTo(mid+width*.52,v-s*.48); ctx.lineTo(root,v);
        ctx.fillStyle=color; ctx.fill();
        if(night){
          ctx.fillStyle='rgba(11,115,133,'+night*.7+')'; ctx.fill();
        }
        ctx.beginPath(); ctx.moveTo(root,v);
        ctx.lineTo(mid-width*.6,v-s*.47); ctx.lineTo((mid+tip)/2-width*.52,v-s*.68); ctx.lineTo(tip,top);
        ctx.lineTo(mid,v-s*.46); ctx.lineTo(root,v);
        ctx.fillStyle='rgba(255,230,133,.39)'; ctx.fill();
      }
    }
    ctx.restore();
  }
  window.AQWorld = {
    TANK_VIEW, TANKS, ready, sceneReady, sandTop, lightingAt, drawKelp,
    nextScene, drawShrimp, sunlightAt, lightDecor,
    shrimpFloor(u){
      return sandTop(u)+(scene.id==='D'?10:scene.id==='A'?2:0);
    },
    get sceneName(){return scene.name;},
    get sceneId(){return scene.id;},
    rocks(wide){return wide ? scene.wideRocks : scene.rocks;},
    openWater(wide){return wide ? scene.wideWater : scene.openWater;},
    drawGrass:grass, tankAccents,
    drawBackdrop(ctx,t,light,withGrass=true,lowPower=false,wide=false) {
      const {night,hour}=light;
      const morning=Math.max(0,1-Math.abs(hour-7)/2)*(1-night);
      const evening=hour>12 ? light.dusk : 0;
      ctx.save();
      if(wide) fillView(ctx);
      updateSurface(t,night,lowPower);
      drawSeascape(ctx);
      ctx.fillStyle='rgba(245,127,49,'+evening*.24+')';
      ctx.fillRect(x,y,w,h);
      ctx.fillStyle='rgba(3,19,59,'+night*.59+')';
      ctx.fillRect(x,y,w,h);
      ctx.fillStyle='rgba(250,235,166,'+morning*.10+')';
      ctx.fillRect(x,y,w,h);
      openSea(ctx,t,night,lowPower);
      water(ctx,t,night,evening+morning*.7);
      if(!lowPower) suspended(ctx,t,night);
      caustics(ctx,t,night);
      if(withGrass) grass(ctx,t,night);
      ctx.restore();
    },
    drawLighting(ctx,light){
      ctx.save();
      ctx.fillStyle='rgba(2,30,53,'+light.night*.12+')';
      ctx.fillRect(0,0,480,270);
      ctx.restore();
    },
    drawTank(ctx,t,light,style) {
      if(style.id==='classic'){
        ctx.drawImage(frames.classic,0,0,480,270);
        return;
      }
      ctx.save();
      const ratio=ctx.canvas.width/480;
      for(const side of [0,1]){
        const edge=side?466:10;
        ctx.globalAlpha=.56;
        ctx.drawImage(ctx.canvas,(edge+(side?-2:2))*ratio,26*ratio,3*ratio,224*ratio,edge,26,4,224);
      }
      ctx.globalAlpha=1-light.night*.65;
      const reflection=ctx.createLinearGradient(26,26,56,143);
      reflection.addColorStop(0,'#e2ffff26');reflection.addColorStop(1,'#deffff00');
      ctx.fillStyle=reflection;
      ctx.fill(new Path2D('M59 26H91L15 148H10V106Z M100 26H107L35 141H28Z'));
      ctx.fillStyle='#c4ffff91';
      ctx.fillRect(10,26,460,.8);
      ctx.fillRect(11,27,.7,217);ctx.fillRect(468,27,.7,217);
      ctx.restore();
      ctx.drawImage(frames[style.id],0,0,480,270);
      if(style.id==='royal') royalLight(ctx,t);
      for(const side of [0,1]){
        ctx.save();ctx.translate(side?480:0,0);if(side)ctx.scale(-1,1);
        const gleam=ctx.createLinearGradient(0,244,18,263);
        const center=.45+.22*sin(t*.75+side);
        gleam.addColorStop(0,'#50301800');
        gleam.addColorStop(center,light.night>.5?'#91ceff70':'#fff1aeaa');
        gleam.addColorStop(1,'#84532800');
        ctx.fillStyle=gleam;
        ctx.fill(new Path2D('M0 243H8V251H26L17 258H10V269H2L0 267Z'));
        ctx.restore();
      }
    },
    tankLayer(style){return frames[style.id];},
    drawPreview(ctx,id,x,y,w,h){
      ctx.save();
      ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
      ctx.translate(x,y);ctx.scale(w/480,h/270);
      if(id==='classic') fillView(ctx);
      drawSeascape(ctx);
      ctx.restore();
      ctx.drawImage(frames[id],x,y,w,h);
    }
  };
})();
