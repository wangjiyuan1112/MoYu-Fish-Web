'use strict';
// 深度只属于当前鱼缸视图。-1 在礁石后，0 保留原画，+1 贴近玻璃。
const waterDepth = (() => {
  const tau = 2 * Math.PI;
  const smooth = (v) => {
    const u = Math.max(0, Math.min(1, v));
    return u * u * (3 - 2 * u);
  };
  // 在中景略停一停。每条鱼入缸时错开行程，转向与摆尾不重置深度。
  function route(angle) {
    const v = Math.cos(angle);
    return Math.sign(v) * smooth((Math.abs(v) - .23) / .77);
  }
  function start(f, index) {
    f.depthAngle = index * 1.58 + Math.floor(index / 3) * .67 + .12 * Math.sin(f.phase);
    f.depth = f.dead || f.grow < GROW_SECONDS || f.fullness < 25 ? 0 : route(f.depthAngle);
  }
  function advance(f, dt, now, interested, hunted) {
    if (f.dead) { f.depth = 0; return; }
    const pace = 35 + 6 * Math.sin(f.phase);
    f.depthAngle = (f.depthAngle + dt * tau / pace) % tau;
    let goal = route(f.depthAngle);
    let response = .95;
    if (f.coverTime > 0) {
      goal = -1;
      response = 2;
    } else if (f.state === 'hunt' || hunted) {
      // 追逐时双方游到造景前，方便点按猎手。
      goal = .81;
      response = 2.4;
    } else if (f.state !== 'wander' || f.fullness < 25 || f.belly || f.grow < GROW_SECONDS) {
      // 追食、配对时回到同一水层，幼鱼保留正常的成长比例。
      goal = .12;
      response = 1.6;
    } else if (interested || f.curiousUntil > now || f.greetUntil > now || f.happyTimer > 0) {
      goal = .95;
      response = 1.15;
    }
    f.depth += (goal - f.depth) * (1 - Math.exp(-dt * response));
  }
  // 转身兜弯只叠加在显示深度上，不改巡游路线。
  function viewDepth(f) {
    if (!f || f.dead) return 0;
    const v = (f.depth || 0) + (f.arcDepth || 0);
    return v < -1 ? -1 : v > 1 ? 1 : v;
  }
  const z = f => f.dead ? 2 : viewDepth(f);
  const order = (a,b) => z(a) - z(b) || a.y - b.y;
  const scale = f => {
    if (f.dead) return 1;
    const d = viewDepth(f);
    return 1 + d * (d < 0 ? .30 : .19);
  };
  // 让遮挡在一小段深度内渐入，慢游穿越分界时不会整条鱼突然消失。
  const behind = f => f.dead ? 0 : smooth((-viewDepth(f) - .26) / .32);
  const inFront = f => f.dead ? 1 : smooth((viewDepth(f) - .32) / .38);

  function create(ctx, world, layout) {
    const {width, height} = ctx.canvas;
    const ratio = width / 480;
    function layer() {
      const pen = window.AQSprites.newCanvas(width,height).getContext('2d');
      pen.scale(ratio,ratio);
      return pen;
    }
    let back, front, tile;
    const tints = new Map();
    let useBack = false, useFront = false;

    // 两张透明层同时用于显示和遮挡，保留叶片之间的空隙、造景缩放与翻转。
    function backdrop(t, light, state, editing, lowPower) {
      useBack = state.fish.some(f => behind(f) > 0);
      useFront = layout.hasForeground();
      if (useBack) {
        back ??= layer();
        back.clearRect(0,0,480,270);
      }
      world.drawBackdrop(ctx,t,light,false,lowPower);
      if (useFront) {
        front ??= layer();
        front.clearRect(0,0,480,270);
        layout.draw(true,t,editing,front);
      }
    }
    function scenery(t, night, editing) {
      const pen = useBack ? back : ctx;
      world.drawGrass(pen,t,night);
      layout.draw(false,t,editing,pen);
      if (!useBack) return;
      ctx.drawImage(back.canvas,0,0,480,270);
      // 岩石本身已经在背景中。仅在合成完毕的遮挡层补入岩石轮廓。
      back.fillStyle = '#000';
      back.fill(world.rocks);
    }
    function foreground() {
      if (useFront) ctx.drawImage(front.canvas,0,0,480,270);
    }
    function blocked(f,x,y) {
      const at = pen => pen.getImageData(Math.floor(x*ratio),Math.floor(y*ratio),1,1).data[3] > 175;
      return (useFront && inFront(f) < .3 && at(front)) || (useBack && behind(f) > .7 && at(back));
    }

    // 单位为精灵宽高，使用有收锋的平笔形状。所有鱼帧共用这一组轮廓。
    let sunFlecks;
    function flecks() {
      return sunFlecks ??= new Path2D(
        'M-.23 .038 L-.14 -.009 L-.077 -.016 L-.114 .012 Z ' +
        'M-.091 .019 L-.038 -.008 L.11 -.043 L.067 -.012 L.014 -.004 L.027 .003 Z ' +
        'M.087 .003 L.147 -.024 L.201 -.021 L.154 -.003 Z ' +
        'M-.021 .066 L.045 .034 L.088 .033 L.052 .052 Z'
      );
    }

    // 同一分辨率只用一张临时画布。不缩放原图，避免远景的透明鳍缘二次采样。
    function frame(source, f, night, time, effects=1, emitters=[]) {
      const beam = world.sunlightAt(f.x,f.y,time)*(1-night);
      const depth = viewDepth(f);
      if (f.dead) return source;
      const {width:w,height:h} = source;
      const key = w + 'x' + h;
      if (!tints.has(key)) tints.set(key,window.AQSprites.newCanvas(w,h).getContext('2d'));
      const pen = tints.get(key);
      pen.clearRect(0,0,w,h);
      pen.drawImage(source,0,0);
      pen.save();
      pen.globalCompositeOperation = 'source-atop';
      pen.globalAlpha = Math.max(0,-depth);
      const haze = pen.createLinearGradient(0,0,0,h);
      haze.addColorStop(0,'rgba(94,'+Math.round(206-89*night)+','+Math.round(244-77*night)+',.30)');
      haze.addColorStop(1,'rgba(13,'+Math.round(97-44*night)+','+Math.round(165-51*night)+',.38)');
      pen.fillStyle = haze;
      pen.fillRect(0,0,w,h);
      // 只给精灵中已有的像素着色，保留透明鳍缘。
      pen.globalAlpha=.15*(1-night)*(1-beam)+.18*night;
      pen.fillStyle='#052747';
      pen.fillRect(0,0,w,h);
      if (beam > .02) {
        const rim = pen.createLinearGradient(0,0,w*.11,h);
        rim.addColorStop(0,'#ffeda4');
        rim.addColorStop(.48,'#fff6bc18');
        rim.addColorStop(.7,'#07487616');
        rim.addColorStop(1,'#86ffdc77');
        pen.globalAlpha = beam*.72;
        pen.fillStyle = rim;
        pen.fillRect(0,0,w,h);
      }
      // 水面折光落在背部，断开的亮面随波面舒展，避免亮线横穿眼睛和鱼腹。
      if (beam > .04) {
        const strength = (beam-.04) * (1+.58*Math.min(0,depth));
        const phase = time*.93 + f.x*.036 - f.y*.022;
        const drift = Math.sin(phase);
        const swell = Math.cos(phase*.73 + f.y*.035);
        pen.save();
        pen.translate(w*(.48+.074*drift), h*(.337+.044*swell));
        pen.scale(w*(.92+.14*swell),h);
        pen.scale(1,.5);
        const wash = pen.createRadialGradient(0,0,0,0,0,.33);
        wash.addColorStop(0,'#fff2b9');
        wash.addColorStop(1,'#8effef00');
        pen.fillStyle = wash;
        pen.globalAlpha = strength*.23;
        pen.fillRect(-.33,-.33,.66,.66);
        pen.scale(1,2);
        pen.fillStyle = '#fff6c8';
        pen.globalAlpha = strength*(.28+.09*drift);
        pen.fill(flecks());
        pen.restore();
      }
      if(night>.01){
        const moon=pen.createLinearGradient(0,0,0,h*.52);
        moon.addColorStop(0,'#cbfaff');
        moon.addColorStop(1,'#86cbff00');
        pen.globalAlpha=night*.65;
        pen.fillStyle=moon;
        pen.fillRect(0,0,w,h);
        for(const other of emitters){
          const dx=other.x-f.x,dy=other.y-f.y;
          const strength=1-Math.hypot(dx,dy)/85;
          if(other===f || strength<=0)continue;
          const glow=pen.createRadialGradient(w*(.5+Math.sign(f.facing)*dx/100),h*(.5+dy/75),0,
            w*(.5+Math.sign(f.facing)*dx/100),h*(.5+dy/75),w*.84);
          glow.addColorStop(0,'#94ffff');glow.addColorStop(1,'#62ceff00');
          pen.globalAlpha=night*strength*.48;
          pen.fillStyle=glow;pen.fillRect(0,0,w,h);
        }
      }
      if(f.quality==='rare' && effects){
        const progress=(time*.21+f.phase)%1;
        if(progress<.24){
          const x=w*progress/.24;
          const sheen=pen.createLinearGradient(x-w*.16,0,x+w*.16,h*.18);
          sheen.addColorStop(0,'#71caff00');sheen.addColorStop(.5,'#dcfaff');sheen.addColorStop(1,'#71caff00');
          pen.globalAlpha=effects*.77*Math.sin(progress/.24*Math.PI);
          pen.fillStyle=sheen;pen.fillRect(0,0,w,h);
        }
      }
      pen.restore();
      return pen.canvas;
    }

    // 只在可能被遮挡时合成鱼所在的局部区域，发光、皇冠和鳍使用同一张遮罩。
    function paint(f, draw) {
      const rear = useBack && behind(f), fore = useFront && 1 - inFront(f);
      if (!rear && !fore) { draw(ctx); return; }
      tile ??= layer();
      const r = f.quality === 'legendary' ? 144 : 60;
      const x = Math.floor(f.x)-r, y = Math.floor(f.y)-r, d = 2*r;
      tile.clearRect(x,y,d,d);
      tile.save();
      draw(tile);
      tile.restore();
      tile.save();
      tile.globalCompositeOperation = 'destination-out';
      const part = (dest, src) => dest.drawImage(src.canvas,x*ratio,y*ratio,d*ratio,d*ratio,x,y,d,d);
      if (rear) { tile.globalAlpha = rear; part(tile,back); }
      if (fore) { tile.globalAlpha = fore; part(tile,front); }
      tile.restore();
      part(ctx,tile);
    }
    return {backdrop, scenery, foreground, blocked, frame, paint};
  }
  return {start, advance, order, scale, create};
})();
