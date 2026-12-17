'use strict';
// 晴海绘卷。保持游戏逻辑尺寸，预绘独立尾鳍和胸鳍姿态。
(() => {
  const picture = new Image();
  picture.src = 'reef.png';
  const ready=picture.decode();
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
      id: 'classic', shape: 'wood', name: '原木小缸', price: 0,
      desc: '暖色原木与黄铜包角，缸底镶有青釉鱼纹。',
    },
    glass: {
      id: 'glass', shape: 'glass', name: '超白玻璃缸', price: 128,
      desc: '通透的无框超白玻璃，细窄缸沿与淡青水光，干净清亮。',
    },
    modern: {
      id: 'modern', shape: 'modern', name: '现代缸', price: 268,
      desc: '哑光石墨极简缸框，暖白 LED 灯条配浅灰推拉门底柜。',
    },
    electronic: {
      id: 'electronic', shape: 'electronic', name: '电子缸', price: 520,
      desc: '深蓝合金嵌入冰青与珊瑚色灯带，缸底点缀鱼纹。',
    },
  };


  const sprites = window.AQSprites;
  const {x,y,w,h} = TANK_VIEW;
  function shape(c,d,color) {
    const path = new Path2D(d);
    c.fillStyle = color;
    c.fill(path);
  }
  // 参考图 C 中的侧面轮廓。坐标左朝向，缓存时镜像为游戏的右朝向。
  const designs = {
    blue: {
      size:[108,68], eye:[15,24], hinge:[84,30],
      tail:[['#ffcf38','M78 29L108 15 106 28 108 42Z'],['#ffe686','M78 29L108 15 98 27Z'],['#ce9b32','M78 29L106 32 108 42Z']],
      body:[
        ['#232e41','M0 41L10 19 23 7 38 0 55 3 72 10 88 23 80 29 90 36 73 54 57 60 30 59 5 46Z'],
        ['#476aca','M0 41L12 18 28 6 47 2 66 8 82 20 63 17 87 37 64 54 38 61 22 57 5 46Z'],
        ['#394f88','M5 46L29 47 41 38 83 36 67 49 55 55 29 59Z'],
        ['#24334a','M11 21L22 10 39 7 62 13 88 27 79 31 87 37 46 36 34 32 28 21 24 19 20 30 11 36 18 27Z'],
        ['#4c67ba','M36 18L40 16 51 19 61 25 59 29 49 30 40 27Z'],
        ['#8397cf','M0 41L10 19 26 7 39 4 16 18 3 39Z'],
        ['#354674','M20 54L32 49 40 67 31 63Z'],
        ['#c5bc53','M41 34L32 38 35 50Z'],
        ['#bcd6df','M0 41L8 41 3 43Z']
      ]
    },
    yellow: {
      size:[111,85], eye:[25,39], hinge:[87,45],
      tail:[['#d6a330','M83 45L110 26 107 45 110 59Z'],['#ffdc4e','M83 45L110 26 103 43Z']],
      body:[
        ['#af8624','M13 47L24 24 37 10 60 0 76 3 84 16 89 38 95 44 87 52 81 73 68 84 43 78 25 65Z'],
        ['#edc340','M22 32L36 11 61 0 75 4 56 11 80 15 89 40 70 31 44 27Z'],
        ['#ffdf64','M33 15L60 0 70 2 51 10Z'],
        ['#c49522','M16 52L37 30 62 28 92 45 76 52 61 68 36 70Z'],
        ['#f8ce39','M0 53L13 49 24 29 37 17 57 15 74 24 89 42 65 39 44 48 26 59 12 56 0 57Z'],
        ['#ffdf6a','M0 53L13 49 25 28 37 17 60 15 34 25 22 50 12 55Z'],
        ['#ffea9f','M0 53L15 48 8 54Z'],
        ['#bf8c21','M31 33L32 47 26 55 17 56 27 50Z'],
        ['#f7d054','M34 47L49 42 40 51 32 53Z'],
        ['#dca52e','M26 59L35 62 43 77 32 71Z'],
        ['#ffe98a','M39 17L58 16 67 20Z']
      ]
    },
    clown: {
      size:[104,67], eye:[16,24], hinge:[82,40],
      tail:[['#49372c','M76 38L98 30 104 35 101 54 95 56 78 45Z'],['#d97534','M80 38L96 32 94 53 80 45Z'],['#ffad5d','M80 38L96 32 93 40Z']],
      body:[
        ['#46342c','M25 13L42 1 53 4 61 17 75 16 84 26 82 40 74 54 73 61 62 65 52 59 46 52 43 62 36 66 28 62 25 47Z'],
        ['#a1522c','M0 30L9 19 30 10 49 9 74 24 85 35 82 47 68 55 34 52 10 40Z'],
        ['#eb8239','M0 30L13 17 36 10 43 6 54 8 70 21 81 34 56 37 38 32 20 36Z'],
        ['#ffa454','M4 25L16 16 34 12 52 15 28 19Z'],
        ['#563833','M18 16L30 12 38 29 28 48 18 44 23 30Z'],
        ['#fff3d9','M20 15L30 12 36 29 25 47 19 44 25 29Z'],
        ['#c7b899','M25 30L36 29 25 47 19 44Z'],
        ['#f8ead0','M57 14L69 20 64 35 63 54 49 53 51 32Z'],
        ['#c8b89e','M51 34L64 37 63 54 49 53Z'],
        ['#e1cfac','M78 29L86 35 83 48 76 51Z'],
        ['#c2612c','M29 51L42 53 40 62 33 62Z'],
        ['#4f332b','M33 34L43 28 50 32 51 43 45 47Z'],
        ['#b55c34','M30 34L42 29 46 38 42 45 34 42Z'],
        ['#ff994a','M1 30L14 27 18 33 6 32Z']
      ]
    }
  };
  for(const [id,design] of Object.entries(designs)){
    const fish=sprites.FISH[id];
    const [width,height]=design.size;
    fish.displayScale=id==='yellow'?1.58:1.45;
    fish.frames=sprites.cycle.map((bend,i)=>{
      const frame=sprites.newCanvas(fish.w*5,fish.h*5);
      const ctx=frame.getContext('2d');
      ctx.translate(frame.width,0);
      ctx.scale(-frame.width/width,frame.height/height);
      const [u,v]=design.hinge;
      ctx.save();
      ctx.translate(u,v); ctx.rotate(bend*.23);
      ctx.scale(1-Math.abs(bend)*.12,1); ctx.translate(-u,-v);
      for(const [color,d] of design.tail) shape(ctx,d,color);
      ctx.restore();
      for(const [color,d] of design.body) shape(ctx,d,color);
      const flap=sprites.cycle[(i+4)%sprites.cycle.length];
      const finY=id==='blue'?35:id==='clown'?34:46;
      ctx.save();ctx.translate(38,finY);ctx.rotate(.26*flap);
      shape(ctx,'M-4 0L13 1 10 7 2 10Z',id==='blue'?'#bed084':id==='clown'?'#ce642f':'#e3ab28');
      shape(ctx,'M-4 0L13 1 3 4Z','#fff4bb91');
      ctx.restore();
      ctx.translate(...design.eye);
      for(const [r,color] of [[3.9,'#deac65'],[2.85,'#19202a'],[.86,'#fffceb']]){
        ctx.fillStyle=color;
        ctx.beginPath(); ctx.arc(r<1?-1:0,r<1?-1:0,r,0,Math.PI*2); ctx.fill();
      }
      return frame;
    });
  }

  function drawShrimp(ctx,t,nibble,gait){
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
    if(nibble)ctx.rotate(.21+.075*Math.sin(gait));
    shape(ctx,'M-30 -2L-21 -15 -11 -20 2 -18 22 -28 12 -11 0 -7 -13 -12Z','#b04936');
    shape(ctx,'M-21 -15L-11 -20 1 -18 22 -28 9 -16 -4 -14Z','#f39165');
    shape(ctx,'M-25 -10L-21 -15 -18 -10 -22 -7Z M-15 -18L-10 -20 -6 -10 -11 -11Z M-3 -19L2 -18 5 -9 1 -8Z M9 -22L22 -28 15 -20 11 -16Z','#fff0cf');
    shape(ctx,'M-30 -2L-36 0 -28 -8 -23 -8Z','#d45534');
    ctx.fillStyle='#231e20';ctx.beginPath();ctx.arc(14,-21,2,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#ffebcd';
    for(let i=0;i<3;i++){
      ctx.beginPath();ctx.moveTo(15,-21);
      ctx.quadraticCurveTo(36-i*7,-30-i*21,55-i*6,-19-i*20+5*Math.sin(t*2+i));
      ctx.stroke();
    }
  }
  const craft=window.AQCraft;
  const frames=Object.fromEntries(Object.keys(TANKS).map(id=>[id,craft.frame(id,TANK_VIEW)]));

  const scenes=[
    {id:'A',name:'浅海',beds:[[19,179,99,1],[93,191,43,1],[156,221,24,1],[451,183,96,-1],[391,201,39,-1]],sand:'M159 220 H344 L314 250 H165Z'},
    {id:'C',name:'石拱遗迹',beds:[[34,204,24,1],[105,218,17,1],[376,198,22,-1]],sand:'M116 219 L316 206 299 238 401 250 H124 L190 237Z'},
    {id:'D',name:'洞窟',beds:[[28,238,94,1],[148,235,18,1],[451,246,86,-1]],sand:'M91 231 H410 V250 H91Z'}
  ];
  // 沿 reef.png 三行原画勾出近处的实物，拱洞、珊瑚分枝之间保留水域。
  const outcrops = {
    A: 'M0 346L94 336 117 374 156 364 227 383 249 434 319 451 347 496 368 489 387 512H0Z ' +
       'M1024 346L911 374 761 426 722 501 717 480 695 483 676 512H1024Z',
    C: 'M0 654L24 588 54 575 63 553 101 537 130 546 132 552 150 557 165 554 229 580 237 588 ' +
       '244 630 252 626 273 638 282 692 277 694 289 778 306 781 320 827 201 828 198 779 ' +
       '201 777 195 695 190 692 180 651 156 630 128 629 117 650 109 653 96 757 143 768 ' +
       '165 851 205 873 218 887 239 954 272 970 302 1024H0Z ' +
       'M632 1024L712 901 891 879 931 889 918 870 878 848 853 840 845 832 853 818 865 820 ' +
       '872 833 887 836 881 818 893 811 902 824 901 844 938 866 933 844 895 800 868 794 ' +
       '859 786 866 768 877 770 885 783 896 784 893 759 904 752 918 762 915 794 936 812 ' +
       '947 788 939 758 928 745 926 729 938 720 948 726 955 748 968 735 957 709 967 701 ' +
       '975 713 982 697 995 701 996 710 982 725 986 742 966 768 960 794 991 773 998 751 ' +
       '1013 744 1024 754 1020 765 1009 774 1024 776 1024 791 1002 785 964 807 950 831 ' +
       '961 849 980 838 988 808 1005 800 1018 808 1019 817 1004 824 1001 852 962 879 ' +
       '958 898 1024 921V1024Z',
    D: 'M0 1024H277L248 1058 163 1079 144 1101 92 1115 65 1156 0 1237Z ' +
       'M789 1024L812 1061 866 1078 898 1127 930 1138 1024 1271V1024Z ' +
       'M0 1421L85 1436 139 1471 177 1501 181 1536H0Z M1024 1425L935 1442 864 1471 830 1503 818 1536H1024Z'
  };
  for (const [i,s] of scenes.entries()) {
    s.clip = new Path2D(s.sand);
    s.rocks = new Path2D();
    s.rocks.addPath(new Path2D(outcrops[s.id]), new DOMMatrix([w/1024,0,0,h/508,x,y-(512*i+2)*h/508]));
    s.openWater = new Path2D();
    s.openWater.rect(x,y,w,h);
    s.openWater.addPath(s.rocks);
  }

  const key='moyu-reef-scene';
  const url=new URL(location.href);
  let choice=url.searchParams.get('scene');
  try { choice ||= localStorage.getItem(key); } catch {}
  let scene=scenes.find(item=>item.id===choice) || scenes[1];
  function nextScene(){
    scene=scenes[(scenes.indexOf(scene)+1)%scenes.length];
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
    A:{source:92, spread:90, slope:-.56, intensity:1, tint:[255,231,158], reach:188},
    C:{source:185,spread:68, slope:.43, intensity:.53,tint:[211,234,190], reach:152},
    D:{source:138,spread:53, slope:.52, intensity:.42,tint:[141,217,240], reach:140}
  };
  const clamp=sprites.clamp;
  const rand=n=>{const r=Math.sin(n*12.9898+78.233)*43758.5453;return r-Math.floor(r);};
  const glints=Array.from({length:135},(_,i)=>({
    a:rand(i)*488-5, b:Math.pow(rand(i+201),1.8), phase:6.28*rand(i+300),
    length:5+rand(i+555)*23
  }));
  // 远处的剪影不进入生物列表。小群沿不同水流横渡，头鱼先升降，后排依次跟随。
  const minnow = new Path2D('M-.32 0Q-.08 -.24 .22 -.13L.49 0Q.16 .2 -.11 .11Z');
  const fork = new Path2D('M-.24 0L-.54 -.18 -.49 0 -.54 .18Z');
  const formation = [[0,0],[12,-5],[15,5],[24,-9],[28,1],[31,10],[39,-4],[43,7],
    [44,15],[51,-10],[56,1],[62,10],[67,-4],[73,16],[80,5],[87,-8]];
  const shoals = [
    {level:86, speed:7.3, offset:332, size:10.3, count:12, alpha:.31},
    {level:134, speed:-4.1, offset:367, size:7.6, count:16, alpha:.24},
    {level:65, speed:-3.2, offset:18, size:5.8, count:9, alpha:.19}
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
    fog.addColorStop(.66,cave?'#3da6ce20':'#59dbeb19');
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
        ctx.globalAlpha=alpha*(.7+.3*scale)*(1-.22*night);
        ctx.fill(minnow);
        if(!lowPower && i%3===0) {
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
      const px=u+7*sin(phase+t*.43)+4*sin(phase+t*.25);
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
    const strength=intensity*(1+warm*.4-night*.29);
    ctx.save();
    ctx.globalCompositeOperation='screen';
    const halo=ctx.createRadialGradient(sun,y,1,sun,y,spread*1.8);
    halo.addColorStop(0,color(.38));halo.addColorStop(.66,color(.08));halo.addColorStop(1,color(0));
    ctx.globalAlpha=strength;
    ctx.fillStyle=halo;ctx.fillRect(x,y,w,h);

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
      const angle=slope+(seed-.5)*.51+.046*swell(u+8,t*.69);
      const width=(1+rand(i+530)**2*15)*(1+.21*wave);
      const tail=a+angle*reach;
      ctx.globalAlpha=strength*(.055+.19*rand(i+3))*(.86+.29*wave);
      ctx.beginPath();ctx.moveTo(a,y);ctx.lineTo(a+width,y);
      ctx.lineTo(tail+width*1.74,y+reach);ctx.lineTo(tail,y+reach*.95);
      ctx.fill();
    }
    for(const {a,b,phase,length} of glints){
      const u=a+5*swell(a+t,t*.77);
      const falloff=Math.max(0,1-Math.abs(u-sun)/spread);
      if(scene.id==='D'&&(u<130||u>352))continue;
      const shimmer=.5+.5*sin(t*1.66+phase+.02*u);
      const v=y+1+b*41+2.4*sin(phase+t*.8);
      const r=length*(.46+.62*shimmer);
      const rise=(.4+shimmer*1.8)*(1-.64*b);
      const tilt=(scene.id==='A'?.18:-.13)+sin(phase+t*.57)*.15;
      ctx.globalAlpha=strength*(.14+.64*falloff)*(1-b*.92)*(.35+.64*shimmer);
      ctx.fillStyle=color(1);
      ctx.beginPath();ctx.moveTo(u-r,v-r*tilt);
      ctx.lineTo(u-r*.22,v-rise);ctx.lineTo(u+r*.31,v+r*.31*tilt-rise*.72);
      ctx.lineTo(u+r,v+r*tilt);ctx.lineTo(u+r*.09,v+rise*.36);
      ctx.lineTo(u-r*.24,v+rise*.84);ctx.fill();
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
    const bottom=scene.id==='D'?230:scene.id==='C'?207:218;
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
    const colors={green:['#27584a','#b4c55c'],teal:['#115460','#5bc69e'],olive:['#656436','#d7bb54']};
    const [dark,light]=colors[palette];
    ctx.save();ctx.translate(u,v);
    for(let i=-1;i<=1;i++){
      const height=size*(i===0?1:.78);
      const stem=new Path2D(),rim=new Path2D();
      stem.moveTo(0,0);rim.moveTo(0,0);
      for(let j=1;j<=10;j++){
        const a=j/10;
        const px=(height*.32*tideStrength()*a+i*10+sin(t*1.14+phase-a*4)*7+sin(a*8+phase)*4)*a;
        const py=-height*a;
        stem.lineTo(px,py);rim.lineTo(px-width*sin(a*3.1),py);
      }
      ctx.lineWidth=width*1.75;ctx.strokeStyle=dark;ctx.stroke(stem);
      ctx.lineWidth=width*.7;ctx.strokeStyle=light;ctx.stroke(rim);
    }
    ctx.restore();
  }

  // 每条叶片根部固定，叶尖随流弯曲，亮面和背面沿同一叶脉生长。
  function grass(ctx,t,night) {
    ctx.save();
    for(const [u,v,size,dir] of scene.beds){
      const color=ctx.createLinearGradient(0,v,0,v-size*.82);
      color.addColorStop(0,'#264839'); color.addColorStop(.55,'#968832');
      color.addColorStop(1,scene.id==='D'?'#b9a049':'#ffdc6a');
      for(let i=0;i<7;i++){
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
    TANK_VIEW, TANKS, ready, sandTop, lightingAt, drawKelp,
    nextScene, drawShrimp,
    shrimpFloor(u){
      return sandTop(u)+(scene.id==='D'?10:scene.id==='A'?2:0);
    },
    get sceneName(){return scene.name;},
    get sceneId(){return scene.id;},
    get rocks(){return scene.rocks;},
    get openWater(){return scene.openWater;},
    drawGrass:grass,
    drawBackdrop(ctx,t,light,withGrass=true,lowPower=false) {
      const {night,hour}=light;
      const morning=Math.max(0,1-Math.abs(hour-7)/2)*(1-night);
      const evening=hour>12 ? light.dusk : 0;
      ctx.save();
      const row=picture.height/3;
      ctx.drawImage(picture,0,row*scenes.indexOf(scene)+2,picture.width,row-4,x,y,w,h);
      ctx.fillStyle='rgba(224,150,29,'+evening*.35+')';
      ctx.fillRect(x,y,w,h);
      ctx.fillStyle='rgba(0,21,51,'+night*.31+')';
      ctx.fillRect(x,y,w,h);
      ctx.fillStyle='rgba(250,235,166,'+morning*.13+')';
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
      ctx.fillRect(x,y,w,h);
      ctx.restore();
    },
    drawTank(ctx,t,light,style) {
      ctx.drawImage(frames[style.id],0,0,480,270);
    },
    tankLayer(style){return frames[style.id];},
    drawPreview(ctx,id,x,y,w,h){
      const row=picture.height/3;
      ctx.drawImage(picture,0,row*scenes.indexOf(scene)+2,picture.width,row-4,x,y,w,h);
      ctx.drawImage(frames[id],x,y,w,h);
    }
  };
})();
