'use strict';
// 半月斗鱼。96 个相位闭合为一圈，尾根、鳍条和末端流苏有各自的相位延迟。
(() => {
  const {FISH,newCanvas}=window.AQSprites;
  const {sin,cos,PI}=Math;
  const count=96;
  const fish=FISH.betta={id:'betta',w:40,h:25,displayScale:1.54,frames:[]};

  function portrait(c,phase) {
    const fill=(color,path)=>{
      c.fillStyle=color;
      c.fill(typeof path==='string'?new Path2D(path):path);
    };
    const stroke=(color,width,path)=>{
      c.strokeStyle=color;c.lineWidth=width;
      c.stroke(typeof path==='string'?new Path2D(path):path);
    };
    const dot=(x,y,r,color)=>{
      c.beginPath();c.arc(x,y,r,0,2*PI);c.fillStyle=color;c.fill();
    };
    const wash=(x1,y1,x2,y2,...colors)=>{
      const g=c.createLinearGradient(x1,y1,x2,y2);
      colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
      return g;
    };
    c.lineJoin='round';
    c.lineCap='round';
    // 每根丝带沿波动中心线采样，上下两侧共享运动中心线。
    function ribbon(x,y,len,rise,thickness,lag,base,edge){
      const path=new Path2D(), crest=new Path2D();
      function at(u,side) {
        const wave=sin(phase-lag-u*5.6)+.28*sin(2*phase-u*7.8+lag);
        const dx=u*len*(.97+.03*cos(phase-lag-3*u));
        const dy=rise*(u+.25*sin(u*PI))+u*len*.127*wave;
        const half=thickness*sin(PI*(.1+.9*u))*(1-.5*u);
        return [x-dx,y+dy+side*half];
      }
      const points=Array.from({length:17},(_,i)=>at(i/16,-1));
      path.moveTo(...points[0]);crest.moveTo(...points[0]);
      for(let i=1;i<17;i++){
        path.lineTo(...points[i]); crest.lineTo(...points[i]);
      }
      for(let i=16;i>=0;i--)path.lineTo(...at(i/16,1));
      path.closePath();fill(base,path);stroke(edge,.96,crest);
    }

    // 绯红尾扇：每道褶共享边界，波从尾柄传向尾缘，中心的弯曲小于上下游离鳍尖。
    const rootY=58+3*sin(phase+.45);
    function ray(v,u) {
      const angle=v*1.19;
      const flare=.97+.045*cos(phase-2*u+v);
      const fold=sin(12.6*v+1.15*cos(phase-2.5*u));
      const length=91-12*v*v+3.7*fold+2*sin(phase-v*7);
      const lag=phase-3.7*u+1.23*v;
      const x=108-u*length*(.49+.51*cos(angle))+3.4*sin(lag)*u;
      const y=rootY+v*5+u*(44*sin(angle)*flare+6.4*sin(lag)+2.5*fold*u);
      return [x,y];
    }
    const membrane=wash(110,53,12,62,'#162e65','#763772','#bf2854','#f95649','#ff9672');
    const n=24;
    const rays=Array.from({length:n+1},(_,i)=>
      Array.from({length:13},(_,j)=>ray(i*2/n-1,j/12)));
    const fan=new Path2D();
    fan.moveTo(...rays[0][0]);
    rays[0].forEach(p=>fan.lineTo(...p));
    rays.forEach(row=>fan.lineTo(...row[12]));
    for(let j=11;j>=0;j--)fan.lineTo(...rays[n][j]);
    fan.closePath();fill(membrane,fan);
    for(let i=0;i<n;i++){
      const rib=new Path2D(),tip=new Path2D();
      const a=rays[i],b=rays[i+1];
      rib.moveTo(...a[0]);
      for(const p of a)rib.lineTo(...p);
      stroke(i%3===0?'#ffbf95aa':'#52194288',i%3===0?1.1:.66,rib);
      for(let j=12;j>=0;j--)rib.lineTo(...b[j]);
      fill(['#46094366','#81144949','#ff8d6e44','#ffbd8755','#fa455628','#43093933'][i%6],rib);
      tip.moveTo(...a[i%3===0?8:10]);tip.lineTo(...a[12]);tip.lineTo(...b[12]);tip.lineTo(...b[11]);
      fill(i%4===0?'#ffebbf':'#ffaf77ac',tip);
    }
    const silk=wash(126,40,29,84,'#153f70','#c32049','#ff5748','#ffe3a3');
    // 背鳍、臀鳍，末梢的摆幅逐渐加大。
    // 两层半透明的鳍膜连接背部与外侧长鳍，转弯时仍有连续的剪影。
    ribbon(150,46,71,-14,20,.4,'#653161e0','#df5481');
    ribbon(155,66,83,19,18,2.5,'#722657ed','#e83253');
    ribbon(163,45,71,-26,15,.5,silk,'#ffdca3');
    ribbon(157,44,83,-14,10,.9,'#bc274c','#ff8060');
    ribbon(142,45,66,-25,6,.3,'#fa5546','#ffbc76');
    ribbon(164,65,91,37,15,2.7,silk,'#873057');
    ribbon(161,67,98,22,12,2.1,'#df3553','#ff9460');
    ribbon(164,66,78,38,6,2.6,'#f9624e','#ffe1a2');
    ribbon(145,45,56,-10,6,.2,'#1b477b','#69cfc8');
    ribbon(156,66,73,14,8,2,'#2c437b','#c56ea5');
    ribbon(156,66,71,11,3,2.1,'#11809c','#71dec8');
    ribbon(98,rootY-4,86,-20,5,1.3,silk,'#ffbc89');
    ribbon(101,rootY+3,95,11,6,1.75,silk,'#ffd6a2');
    ribbon(100,rootY+6,76,34,4,2.4,'#d72a44','#ff9674');
    // 两条腹鳍从鳃后垂落，尖端呈象牙白。
    ribbon(162,66,42,41,3.1,2,'#ef4637','#ffe1ae');
    ribbon(166,67,30,35,2.1,1.25,'#ff8a48','#ffefcb');

    const body=new Path2D(`M79 ${rootY-6} Q102 ${rootY-2} 135 41 Q165 30 184 43 L197 54 L192 58
      Q187 70 165 72 Q143 77 121 67 Q102 ${rootY+3} 79 ${rootY+7} L86 ${rootY}Z`);
    fill(wash(146,36,153,75,'#98f8de','#26b5bd','#13649a','#242859','#551e4e'),body);
    c.save();c.clip(body);
    fill('#7df0da91','M93 53L145 33 183 40 151 44 135 51Z');
    fill('#12365d80','M91 61L140 56 161 74 129 72Z');
    for(let row=0;row<5;row++)for(let j=0;j<8;j++){
      const x=101+j*7+(row%2)*3;
      const y=53+row*4.5-(x-101)*.22+row*(x-101)*.044;
      const light=.24+.52*(.5+.5*sin(phase+x*.12-row*.92));
      stroke('rgba(142,252,231,'+light+')',1.2,`M${x} ${y}l-2 2 3 1.4`);
    }
    c.restore();
    const fade=wash(117,60,53,64,'#106d88','#2b376e','#983467','#ff646900');
    for(let j=-2;j<=2;j++){
      ribbon(104,rootY+j*1.7,49-3*Math.abs(j),j*6,3.6,1.45+j*.4,fade,'#a2dcde85');
    }
    fill('#173050','M163 40Q180 34 195 53L184 60 163 63 157 49Z');
    fill('#207983','M169 40L182 42 193 51 173 47 162 55Z');
    fill('#ce3a46','M155 50L160 43 163 58 175 67 156 71 151 61Z');
    stroke('#ffc86e',1.5,'M160 44Q154 61 172 66');
    fill('#6ae3d0','M166 55L179 63 168 63Z');
    fill('#ffb380','M187 55L198 53 193 58 186 59Z');
    dot(179,49,5.9,'#facb75');dot(179,49,4.6,'#11192c');dot(181,47,1.5,'white');
    ribbon(159,57,30,11+6*cos(phase*2),7,.72,'#0b638dda','#7be3d7');
    ribbon(158,57,26,9+5*cos(phase*2),2,.7,'#45b3bc','#aeffdb');
  }
  // 按需生成，未打开商店、未饲养斗鱼时不占帧缓存。
  const cache = new Map();
  let used = 0;
  fish.release = () => cache.clear();
  fish.cachedFrames = () => cache.size;
  fish.trim = now => {
    if (!cache.size || now-used<30000) return false;
    fish.release();
    return true;
  };
  for(let i=0;i<count;i++){
    Object.defineProperty(fish.frames,i,{configurable:true,get(){
      used=performance.now();
      if (cache.has(i)) return cache.get(i);
      const canvas=newCanvas(200,125);
      portrait(canvas.getContext('2d'),i*2*PI/count);
      canvas.finPhase=i*2*PI/count;
      cache.set(i,canvas);
      return canvas;
    }});
  }
})();
