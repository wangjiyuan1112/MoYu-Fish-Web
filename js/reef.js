'use strict';
// 晴海绘卷。保持游戏逻辑尺寸，预绘独立尾鳍和胸鳍姿态。
window.installReef = async function () {
  const picture = new Image();
  picture.src = 'reef.png';
  await picture.decode();
  const world = window.AQWorld;
  const sprites = window.AQSprites;
  const {x,y,w,h} = world.TANK_VIEW;
  function shape(c,d,color,edge) {
    const path = new Path2D(d);
    c.fillStyle = color;
    c.fill(path);
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = .45;
      c.stroke(path);
    }
  }
  const colors = {
    clown: ['#ff851a','#bb421c','#ffd977','#301e2b'],
    blue: ['#466feb','#233d94','#80caff','#111940'],
    yellow: ['#ffcf2c','#d38913','#fff69a','#995913']
  };
  for (const [id,[base,shade,sun,ink]] of Object.entries(colors)) {
    const fish = sprites.FISH[id];
    fish.frames = [0,1,-1].map(bend => {
      const frame = sprites.newCanvas(fish.w*4,fish.h*4);
      const c = frame.getContext('2d');
      c.scale(frame.width/30,frame.height/20);
      c.lineJoin = 'round';
      const paint = (d,col,outline) => shape(c,d,col,outline);
      const tail = id === 'blue' ? '#ffcd26' : base;
      c.save();
      c.translate(8,10);
      c.rotate(bend*.22);
      c.scale(1-.13*Math.abs(bend),1);
      paint(id === 'clown' ? 'M1 -1 Q-8 -10 -7 0 Q-8 10 1 1Z' : 'M1 -1 L-7 -5 Q-5 0 -7 5 L1 1Z',tail,ink);
      paint('M0 0 L-6 3 L-5 1Z','#ae520c88');
      paint('M0 0 L-6 -4 L-5 -2Z','#fff4a7');
      c.restore();
      paint('M8 8 Q11 -1 21 1 Q24 2 24 7 L22 14 Q20 21 12 18 L8 13Z',base,ink);
      paint('M10 6 Q14 1 21 2 L16 3Z',sun);
      paint('M10 13 L21 14 L16 18 L13 17Z',shade);
      const body = 'M6 9 Q14 -1 24 6 L29 10 L28 12 Q18 22 6 11Z';
      paint(body,base,ink);
      c.save();
      c.clip(new Path2D(body));
      if (id === 'clown') {
        for (const u of [8,15,22]) {
          c.save(); c.translate(u,0);
          paint('M-2 2 Q2 9 -2 18 H1 Q5 10 1 2Z','#fff9df',ink);
          c.restore();
        }
      } else if (id === 'blue') {
        paint('M5 10 Q14 1 25 6 L22 8 Q20 13 15 10 L10 10 L16 17Z',ink);
        paint('M13 8 Q19 4 20 7 Q19 10 13 8',base);
      }
      paint('M6 10 Q15 16 29 11 L28 19 H6Z',shade+'a6');
      paint('M8 8 Q16 1 24 6 L17 6Z',sun);
      c.restore();
      paint('M20 10 Q17 '+(9+bend)+' 14 '+(11+2*bend)+' Q16 16 20 11Z',base,ink);
      paint('M20 10 L15 '+(11+2*bend)+' L18 12Z',sun);
      for (const [u,v,r,col] of [[24,9,1.55,'#ffda6a'],[24.2,9,1.22,'#11162c'],[24.5,8.45,.46,'white']]) {
        c.fillStyle=col; c.beginPath(); c.arc(u,v,r,0,Math.PI*2); c.fill();
      }
      paint('M29 11 Q27 12 26 10.7 L27 11.1Z',ink);
      return frame;
    });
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
  const brass = ['#fff3b1','#f9be54','#c67a23','#713910'];
  const sea = ['#09222c','#104854','#042332'];
  bevel(0,0,480,270,['#ac6332','#462519']);
  for (const [b,height] of [[0,26],[250,20]]) {
    bevel(0,b,480,height,['#ffce79','#ac5b2c','#884221','#603019','#321c16']);
    for(let i=0;i<250;i++){
      const u=(i*139)%480, v=b+2+((i*71)%197)/197*(height-5);
      c.fillStyle=i%3?'#40110b42':'#ffbf6b55';
      c.beginPath(); c.ellipse(u,v,3+i%19,.14+i%4*.09,.023*Math.sin(i),0,Math.PI*2); c.fill();
    }
    bevel(0,b+height-2,480,2,brass);
    for(const a of [0,466]) {
      bevel(a,b,14,height,brass);
      bevel(a+5,b+height/2-2,4,4,brass);
    }
  }
  for(const a of [3,474]) {
    for(const b of [65,136,207]) bevel(a,b,3,3,brass);
  }
  c.clearRect(x,y,w,h);
  c.strokeStyle='#ffdd8d'; c.strokeRect(x-.5,y-.5,w+1,h+1);
  for(const b of [6,254]) {
    bevel(216,b,48,13,brass); bevel(218,b+2,44,9,sea);
    c.save(); c.translate(240,b+6.5);
    shape(c,'M-8 0 Q-3 -6 5 -1 L9 -3 L9 3 L5 1 Q-3 6 -8 0','#ffcf63');
    c.fillStyle='#132f36'; c.fillRect(-5,-1,1.4,1.4); c.restore();
  }
  // 波面、折射光和海草共用游戏时间，暂停或降低帧率时不另开计时器。
  const {sin, cos} = Math;
  function swell(u,t) {
    return sin(u*.047-t*1.17) + .54*sin(u*.102+t*.86);
  }
  function water(ctx,t,night,warm) {
    ctx.save();
    ctx.globalCompositeOperation='screen';
    const sun = ctx.createRadialGradient(37,24,2,37,24,224);
    sun.addColorStop(0,'#ffdd80');
    sun.addColorStop(1,'#ffb64400');
    ctx.globalAlpha=(.6+.28*warm)*(1-night);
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
      const start=11+i*9+wave*4;
      const breadth=3+5*(1+cos(i*3.7+t*.76));
      const end=start+53+i*12+12*swell(i*21,t*.66);
      ctx.beginPath();
      ctx.moveTo(start,y); ctx.lineTo(start+breadth,y);
      ctx.lineTo(end+breadth*2.4,169); ctx.lineTo(end,169); ctx.closePath();
      const strength=(.23+.09*wave)*(1-i*.054);
      ctx.fillStyle=beam; ctx.globalAlpha=strength*(1-night); ctx.fill();
      ctx.fillStyle=moon; ctx.globalAlpha=strength*night; ctx.fill();
    }
    // 交错水面，每片反光的宽度、位置和亮度都随波相改变。
    const localGlint='rgb('+Math.round(255-126*night)+',244,'+Math.round(167+67*night)+')';
    for(let row=0;row<5;row++){
      for(let i=-1;i<19;i++){
        const u=i*28+row*13;
        const a=swell(u+row*36,t);
        const px=u+6*a, py=y+row*5.4+2*sin(i*4+row+t);
        const r=13+5*cos(i*7+row*9+t*.87);
        ctx.globalAlpha=(.26+.13*a)*(1-row*.17)*(1-.38*night);
        ctx.fillStyle=px<122 ? localGlint : '#85e4de';
        ctx.beginPath(); ctx.moveTo(px-r,py); ctx.lineTo(px+3,py-4);
        ctx.lineTo(px+r,py-2); ctx.lineTo(px-4,py+3+a); ctx.fill();
      }
    }
    ctx.restore();
  }

  // 沿沙岸裁切焦散，避免照到前景石头。两组斜波线向近处展开。
  const sand = new Path2D('M42 217 H425 L409 231 L397 250 H69 L58 229Z');
  function caustics(ctx,t,night) {
    ctx.save();
    ctx.clip(sand);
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
        ctx.globalAlpha=weight*opacity*(.9+.1*sin(t*1.8));
        ctx.stroke(net);
      }
    }
    ctx.restore();
  }

  // 每条叶片根部固定，叶尖随流弯曲，亮面和背面沿同一叶脉生长。
  const beds=[[18,208,93,1],[57,230,20,1],[141,218,14,1],
              [452,205,64,-1],[408,231,27,-1]];
  function grass(ctx,t,night) {
    ctx.save();
    for(const [u,v,size,dir] of beds){
      const color=ctx.createLinearGradient(0,v,0,v-size*.82);
      color.addColorStop(0,'#264839'); color.addColorStop(.55,'#82a03e');
      color.addColorStop(1,'#ffdc6a');
      for(let i=0;i<7;i++){
        const s=size*(.57+.42*cos(i*2.14)**2);
        const lean=(i-2)*size*.125*dir;
        const root=u+lean*.16;
        const current=swell(u+i*6,t*.83);
        const tip=root+lean+size*.112*current;
        const top=v-s+Math.abs(lean)*.51+size*.035*sin(i+t);
        const mid=root+lean*.22+size*.06*swell(u+i*6,t*.83+.8);
        const width=Math.sqrt(size)*.86;
        ctx.beginPath(); ctx.moveTo(root,v);
        ctx.quadraticCurveTo(mid-width,v-s*.74,tip,top);
        ctx.quadraticCurveTo(mid+width,v-s*.68,root,v);
        ctx.fillStyle=color; ctx.fill();
        if(night){
          ctx.fillStyle='rgba(11,115,133,'+night*.7+')'; ctx.fill();
        }
        ctx.beginPath(); ctx.moveTo(root,v);
        ctx.quadraticCurveTo(mid-width,v-s*.74,tip,top);
        ctx.quadraticCurveTo(mid,v-s*.7,root,v);
        ctx.fillStyle='rgba(210,255,180,.39)'; ctx.fill();
      }
    }
    ctx.restore();
  }
  window.AQWorld = {
    ...world,
    drawBackdrop(ctx,t,light) {
      const {night,hour}=light;
      const morning=Math.max(0,1-Math.abs(hour-7)/2)*(1-night);
      const evening=hour>12 ? light.dusk : 0;
      ctx.save();
      ctx.drawImage(picture,x,y,w,h);
      ctx.fillStyle='rgba(224,150,29,'+evening*.35+')';
      ctx.fillRect(x,y,w,h);
      ctx.fillStyle='rgba(0,21,51,'+night*.63+')';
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
      ctx.strokeStyle='#f8c463'; ctx.lineWidth=.8;
      for(const [a,width] of [[5,114],[384,42],[429,21],[453,22]]) {
        ctx.beginPath(); ctx.roundRect(a-.5,3.5,width+1,22,3); ctx.stroke();
      }
    }
  };
};
