'use strict';
// 晴海绘卷。保持游戏逻辑尺寸，预绘独立尾鳍和胸鳍姿态。
window.installReef = async function () {
  const picture = new Image();
  picture.src = 'reef.png';
  await picture.decode();
  const world = window.AQWorld;
  const sprites = window.AQSprites;
  const {x,y,w,h} = world.TANK_VIEW;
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
    fish.frames=[0,1,-1].map(bend=>{
      const frame=sprites.newCanvas(fish.w*5,fish.h*5);
      const ctx=frame.getContext('2d');
      ctx.translate(frame.width,0);
      ctx.scale(-frame.width/width,frame.height/height);
      const [u,v]=design.hinge;
      ctx.save();
      ctx.translate(u,v); ctx.rotate(bend*.16);
      ctx.scale(1-Math.abs(bend)*.12,1); ctx.translate(-u,-v);
      for(const [color,d] of design.tail) shape(ctx,d,color);
      ctx.restore();
      for(const [color,d] of design.body) shape(ctx,d,color);
      ctx.translate(...design.eye);
      for(const [r,color] of [[3.9,'#deac65'],[2.85,'#19202a'],[.86,'#fffceb']]){
        ctx.fillStyle=color;
        ctx.beginPath(); ctx.arc(r<1?-1:0,r<1?-1:0,r,0,Math.PI*2); ctx.fill();
      }
      return frame;
    });
  }

  function drawShrimp(ctx,t,nibble){
    ctx.translate(0,20);
    ctx.scale(.72,.72);
    ctx.lineCap='round';
    ctx.lineWidth=.94;
    for(let i=0;i<7;i++){
      const u=i*4-11;
      const bend=3*Math.sin(t*(nibble?18:9)+i*1.7);
      ctx.beginPath(); ctx.moveTo(u,-10);
      ctx.lineTo(u+u*.32+bend,-7); ctx.lineTo(u*1.6+bend,1);
      ctx.strokeStyle=i%2?'#d79e6c':'#f4dcac'; ctx.stroke();
    }
    ctx.translate(0,Math.sin(t*3)*.8);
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
  // 固定木纹只绘制一次。透明内窗保留标注和气泡。
  const rim = sprites.newCanvas(1440,810);
  const c = rim.getContext('2d');
  c.scale(3,3);
  function bevel(a,b,width,height,stops) {
    const g = c.createLinearGradient(0,b,0,b+height);
    stops.forEach((col,i)=>g.addColorStop(i/(stops.length-1),col));
    c.fillStyle=g; c.beginPath(); c.roundRect(a,b,width,height,3); c.fill();
  }
  const walnut=['#452e22','#e6c38b','#98633f','#503322'];
  bevel(0,0,480,270,walnut);
  for(const a of [0,470]){
    c.save(); c.translate(a+10,0); c.rotate(Math.PI/2);
    bevel(0,0,270,10,walnut); c.restore();
  }
  bevel(0,0,480,28,walnut);
  bevel(0,249,480,21,walnut);
  for(let i=0;i<180;i++){
    const u=(i*139)%480, v=251+((i*71)%167)/10;
    c.fillStyle=i%3?'#40110b34':'#ffbf6b55';
    c.beginPath(); c.ellipse(u,v,3+i%19,.15+i%4*.09,.023*Math.sin(i),0,Math.PI*2); c.fill();
  }
  c.clearRect(x,y,w,h);
  c.strokeStyle='#f0d29e';c.strokeRect(x-.5,y-.5,w+1,h+1);

  const scenes=[
    {id:'A',name:'浅海',beds:[[19,179,99,1],[93,191,43,1],[156,221,24,1],[451,183,96,-1],[391,201,39,-1]],sand:'M159 220 H344 L314 250 H165Z'},
    {id:'C',name:'石拱遗迹',beds:[[34,204,24,1],[105,218,17,1],[376,198,22,-1]],sand:'M116 219 L316 206 299 238 401 250 H124 L190 237Z'},
    {id:'D',name:'洞窟',beds:[[28,229,94,1],[148,231,18,1],[451,246,86,-1]],sand:'M91 231 H410 V250 H91Z'}
  ];
  for(const scene of scenes) scene.clip=new Path2D(scene.sand);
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
  function water(ctx,t,night,warm) {
    ctx.save();
    ctx.globalCompositeOperation='screen';
    const shallow=scene.id==='A';
    const source=shallow?95:177;
    const sun = ctx.createRadialGradient(source,24,2,source,24,200);
    sun.addColorStop(0,'#ffdd80');
    sun.addColorStop(1,'#ffb64400');
    ctx.globalAlpha=(.19+.28*warm)*(1-night)*(shallow?1:.35);
    ctx.fillStyle=sun;
    ctx.fillRect(x,y,w,h);

    // 随波峰移动的扇形光柱，远端逐渐消散。
    const beam=ctx.createLinearGradient(0,y,0,168);
    beam.addColorStop(0,'#ffdf91');
    beam.addColorStop(.52,'#ffe79977');
    beam.addColorStop(1,'#ffe79900');
    const moon=ctx.createLinearGradient(0,y,0,150);
    moon.addColorStop(0,'#68ebff');
    moon.addColorStop(1,'#41cde000');
    for(let i=0;i<11;i++){
      const wave=swell(i*19,t);
      const start=source-46+i*9+wave*4;
      const breadth=3+5*(1+cos(i*3.7+t*.76));
      const end=start+(shallow?-112:4)+i*6+12*swell(i*21,t*.66);
      ctx.beginPath();
      ctx.moveTo(start,y); ctx.lineTo(start+breadth,y);
      ctx.lineTo(end+breadth*2.4,169); ctx.lineTo(end,169); ctx.closePath();
      const strength=(.145+.075*wave)*(shallow?1:.56)*(1-i*.054);
      ctx.fillStyle=beam; ctx.globalAlpha=strength*(1-night); ctx.fill();
      ctx.fillStyle=moon; ctx.globalAlpha=strength*night; ctx.fill();
    }
    // 交错水面，每片反光的宽度、位置和亮度都随波相改变。
    const localGlint='rgb('+Math.round(255-126*night)+',244,'+Math.round(167+67*night)+')';
    for(let row=0;row<5;row++){
      for(let i=-1;i<19;i++){
        if(scene.id==='D' && (i<4 || i>11)) continue;
        const u=i*28+row*13;
        const a=swell(u+row*36,t);
        const px=u+6*a, py=y+row*5.4+2*sin(i*4+row+t);
        const r=13+5*cos(i*7+row*9+t*.87);
        ctx.globalAlpha=(.14+.07*a)*(shallow?1:.35)*(1-row*.17)*(1-.38*night);
        ctx.fillStyle=px<122 ? localGlint : '#85e4de';
        ctx.beginPath(); ctx.moveTo(px-r,py); ctx.lineTo(px+3,py-4);
        ctx.lineTo(px+r,py-2); ctx.lineTo(px-4,py+3+a); ctx.fill();
      }
    }
    ctx.restore();
  }

  // 沿沙岸裁切焦散，避免照到前景石头。两组斜波线向近处展开。

  function caustics(ctx,t,night) {
    ctx.save();
    ctx.clip(scene.clip);
    ctx.globalCompositeOperation='screen';
    const net=new Path2D();
    for(const side of [-1,1]){
      for(let i=-4;i<15;i++){
        const u=i*39+side*11+8*sin(i*4.35+side+t*.62);
        for(let j=-1;j<=10;j++){
          const depth=j*3.8;
          const phase=u+side*depth*2.24;
          const px=phase+(u-240)*depth*.004+7*swell(phase+side*15,t)+3*cos(depth*.21+t+u);
          const py=217+depth+2.2*sin(u*.13+t+depth*.29)+swell(phase,t);
          if(j===-1) net.moveTo(px,py);
          else net.lineTo(px,py);
        }
      }
    }
    ctx.lineJoin='round';
    for(const [color,weight] of [['#ffc452',1-night],['#70ffef',night]]){
      if(!weight) continue;
      const g=ctx.createLinearGradient(0,217,0,250);
      g.addColorStop(0,color+'00'); g.addColorStop(.38,color);
      g.addColorStop(1,color+'94');
      ctx.strokeStyle=g;
      for(const [width,opacity] of [[7,.11],[3.5,.25],[1.55,.73]]){
        ctx.lineWidth=width;
        ctx.globalAlpha=weight*opacity*.54*(.9+.1*sin(t*1.8));
        ctx.stroke(net);
      }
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
        const tip=root+lean+size*.112*current;
        const top=v-s+Math.abs(lean)*.51+size*.035*sin(i+t);
        const mid=root+lean*.22+size*.06*swell(u+i*6,t*.83+.8);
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
    ...world,
    nextScene, drawShrimp,
    get sceneName(){return scene.name;},
    get sceneId(){return scene.id;},
    drawBackdrop(ctx,t,light) {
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
      water(ctx,t,night,evening+morning*.7);
      caustics(ctx,t,night);
      grass(ctx,t,night);
      ctx.restore();
    },
    drawDuskTint(){},
    drawLighting(ctx,light){
      ctx.save();
      ctx.fillStyle='rgba(2,30,53,'+light.night*.12+')';
      ctx.fillRect(x,y,w,h);
      ctx.restore();
    },
    drawBackPlants(){},
    drawForeground(){},
    drawGlass(){},
    drawTank(ctx,t,light,style) {
      if(style.id==='classic') ctx.drawImage(rim,0,0,480,270);
      else world.drawTank(ctx,t,light,style);
    },
    drawTrim(ctx) {
      const paper=ctx.createLinearGradient(0,2,0,25);
      paper.addColorStop(0,'#d4b58c'); paper.addColorStop(.26,'#f8e7c9');
      paper.addColorStop(1,'#e3caa1');
      ctx.fillStyle=paper;
      ctx.fillRect(5,3,470,21);
      ctx.strokeStyle='#69452c';ctx.lineWidth=.8;
      ctx.strokeRect(5,3,470,21);
      ctx.font='bold 14px "Microsoft YaHei", sans-serif';
      ctx.textBaseline='middle'; ctx.fillStyle='#442f21';
      ctx.fillText('摸鱼小缸',15,14);
      ctx.fillRect(219,8,.7,11);
    }
  };
};
