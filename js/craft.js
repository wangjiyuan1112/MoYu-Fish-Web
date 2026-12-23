'use strict';
// 晴海绘卷的公共材质：铜线、水纹、釉面与鱼纹金币。按逻辑坐标作画。
window.AQCraft=(()=>{
  const brass=['#fff1bc','#e6ba6a','#ac6a34','#6a3f25'];
  const paper=['#e6be80','#fff1cc','#f5dfb2','#dbb77e'];
  const deep=['#245956','#133f42','#103339'];
  const gold=['#fff2b6','#f5cf83','#e4b15d','#c68a46'];

  function gradient(ctx,y,height,tones){
    const g=ctx.createLinearGradient(0,y,0,y+height);
    tones.forEach((color,i)=>g.addColorStop(i/(tones.length-1),color));
    return g;
  }
  function box(ctx,x,y,w,h,r,color){
    ctx.fillStyle=Array.isArray(color)?gradient(ctx,y,h,color):color;
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
  }
  function stroke(ctx,d,color,width=.7){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke(new Path2D(d));
  }
  function fill(ctx,d,color){
    ctx.fillStyle=color;ctx.fill(new Path2D(d));
  }
  function gem(ctx,x,y,r,light='#ffdf89',dark='#96572d'){
    ctx.fillStyle=dark;
    ctx.beginPath();ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);ctx.fill();
    ctx.fillStyle=light;ctx.beginPath();ctx.moveTo(x,y-r);ctx.lineTo(x+r,y);ctx.lineTo(x-r,y);ctx.fill();
  }
  function fishSeal(ctx,x,y,k,color){
    ctx.save();ctx.translate(x,y);ctx.scale(k,k);
    // 长鳍鱼纹，印在缸沿和商店标题上。
    fill(ctx,'M-10 0Q-7 -4 -3 -3Q-1 -6 4 -5L1 -3Q5 -2 6 -4Q9 -6 11 -5Q9 -2 7 -1Q10 0 11 4Q7 5 4 2Q3 5 -2 5L0 3Q-6 4 -10 0Z',color);
    stroke(ctx,'M-4 -2Q-2 0 -4 2M3 -1Q6 -1 8 -3M3 0L8 2','#ffe6a8a8',.56);
    ctx.fillStyle='#f4bc69';ctx.beginPath();ctx.arc(-6,-.55,.85,0,Math.PI*2);ctx.fill();
    ctx.restore();
  }
  function button(ctx,x,y,w,h,active,hover){
    box(ctx,x,y,w,h,3.5,'#35261c');
    box(ctx,x+.65,y+.65,w-1.3,h-1.3,3,active||hover?brass:'#a88856');
    box(ctx,x+1.45,y+1.45,w-2.9,h-2.9,2.3,active?(hover?paper:gold):(hover?['#35716c','#195c5d']:deep));
    ctx.fillStyle=active?'#ffefb3':'#d8fff12d';ctx.fillRect(x+4,y+1.6,w-8,.65);
  }
  function panel(ctx,x,y,w,h,{shadow=true,fill:base}={}){
    ctx.save();
    if(shadow){
      ctx.shadowColor='rgba(1,12,17,.58)';ctx.shadowBlur=13;ctx.shadowOffsetY=4;
    }
    box(ctx,x,y,w,h,6,'#1e201b');
    ctx.shadowColor='transparent';
    box(ctx,x+1,y+1,w-2,h-2,5,brass);
    box(ctx,x+2.15,y+2.15,w-4.3,h-4.3,4,base==='#2b1418'?['#552b2a','#321c1f']:['#1a484a','#103236','#0c272e']);
    if(w>135 && h>50){
      ctx.save();ctx.beginPath();ctx.roundRect(x+4,y+4,w-8,h-8,3);ctx.clip();
      ctx.strokeStyle='#b3e6d50d';ctx.lineWidth=.6;
      ctx.beginPath();
      for(let v=y+9;v<y+h+4;v+=9){
        ctx.moveTo(x,v);
        for(let u=x;u<x+w;u+=48)ctx.bezierCurveTo(u+16,v-8,u+32,v+8,u+48,v);
      }
      ctx.stroke();ctx.restore();
    }
    ctx.strokeStyle='#b9b5826e';ctx.lineWidth=.55;
    ctx.beginPath();ctx.roundRect(x+3.6,y+3.6,w-7.2,h-7.2,3);ctx.stroke();
    for(const u of [x+4,x+w-4])for(const v of [y+4,y+h-4]) gem(ctx,u,v,1.85);
    ctx.restore();
  }
  function card(ctx,x,y,w,h,hover,special=false){
    box(ctx,x,y,w,h,3.6,hover?'#ffdf99':special?'#c29c62':'#3b6260');
    box(ctx,x+.8,y+.8,w-1.6,h-1.6,3,hover?['#366e68','#215253']:special?['#2c5157','#1c353f']:['#174346','#103239']);
    ctx.fillStyle='#fff1ba14';ctx.fillRect(x+3,y+1,w-6,1);
    if(special)gem(ctx,x+5,y+5,2.1);
  }
  function coinImage(){
    const c=window.AQSprites.newCanvas(80,80),p=c.getContext('2d');
    const disc=(y,r,tones)=>{
      p.fillStyle=gradient(p,y-r,r*2,tones);
      p.beginPath();p.arc(40,y,r,0,Math.PI*2);p.fill();
    };
    disc(41,38,['#a4632a','#693d1c']);
    disc(38,36,['#fffbca','#f2b34a','#ffd069','#bc6b24']);
    disc(38,30,['#a9611b','#eea63b','#fff398']);
    disc(38,27,['#ffcf52','#ffbc37','#cd7623']);
    fill(p,'M16 29Q26 9 48 12L31 38 18 47Z','#fff7a655');
    // 鱼鳞形冲压与月牙高光，缩小后仍有清晰的明暗轮廓。
    fishSeal(p,40,40,2.23,'#a45616');fishSeal(p,40,36.5,2.23,'#fff198');
    stroke(p,'M11 24Q20 6 42 5','#fffed7',4);
    gem(p,60,13,5,'white','#fff1a8');
    return c;
  }
  function foodImage(){
    const c=window.AQSprites.newCanvas(72,60),p=c.getContext('2d');
    p.lineCap='round';
    fill(p,'M27 35L7 32 3 49 19 44 25 55 31 43Z','#c35339');
    stroke(p,'M21 39Q23 6 46 14L59 22','#833d32',19);
    stroke(p,'M21 37Q24 8 46 13L58 22','#f98650',16);
    stroke(p,'M21 31Q29 6 46 11L57 16','#ffd698',5);
    stroke(p,'M29 14L38 24M16 25L28 31','#ffebbb',5);
    fill(p,'M43 17L70 30 52 31Z','#f99960');
    p.fillStyle='#301e21';p.beginPath();p.arc(54,19,4,0,Math.PI*2);p.fill();
    return c;
  }

  // 四个购买项使用同一套镶嵌工艺，保留各自木材、玻璃、金属和夜光质感。
  const finishes={
    jade:{"edge":"#123d42","side":"#318f86","light":"#acf4d1","trim":"#ffedab","inlay":"#15565b"},
    sakura:{"edge":"#632f4e","side":"#bc6384","light":"#ffd1cd","trim":"#fff2d5","inlay":"#803a61"},
    star:{"edge":"#18163d","side":"#3c407e","light":"#938bc9","trim":"#b8faff","inlay":"#272654"},
    brass:{"edge":"#281e1c","side":"#784128","light":"#ebb46c","trim":"#ffdb90","inlay":"#144453"},
    royal:{"edge":"#794008","side":"#dfa018","light":"#fff5a2","trim":"#fff8c8","inlay":"#8d2718"},
    glass:{edge:'#376964',side:'#83bdb4',light:'#d9fff5',trim:'#f2ffdc',inlay:'#397f83'},
    modern:{edge:'#1f3033',side:'#435153',light:'#8d9b8c',trim:'#ffdfa0',inlay:'#243e41'},
    electronic:{edge:'#142438',side:'#253847',light:'#3d6874',trim:'#64ebd4',inlay:'#143d46'}
  };
  function frame(id,view){
    const canvas=window.AQSprites.newCanvas(1440,810);
    const c=canvas.getContext('2d');c.scale(3,3);

    if(id==='classic'){
      // 480 × 270 画布上很窄的双层缸沿，底部鱼纹只占中间的 16%。
      for(const [inset,width,color] of [[1.1,2.2,'#112e38'],[2.75,1.1,'#f9d79a'],[3.85,1.1,'#1c505b']]){
        c.lineWidth=width;c.strokeStyle=color;
        c.strokeRect(inset,inset,480-2*inset,270-2*inset);
      }
      c.translate(240,264);
      const crest='M-38 3.3C-18 3.3 -18 -5.2 0 -5.2S18 3.3 38 3.3';
      fill(c,crest+'V5H-38Z','#123946');
      stroke(c,crest+' M-17 1.4h5.6l1.8-1 M9.6 .4l1.8 1H17','#ffe0a1',.8);
      fishSeal(c,0,.2,.61,'#ffe3a9');
      return canvas;
    }
    const {edge,side,light,trim,inlay}=finishes[id];
    const {x,y,w,h}=view;
    const isGlass=id==='glass';
    const material=[edge,light,side,side,edge];
    box(c,0,0,480,270,6,edge);
    for(const a of [0,470]){
      c.save();c.translate(a+10,0);c.rotate(Math.PI/2);
      box(c,0,0,270,10,2,material);c.restore();
    }
    box(c,0,0,480,27,5,material);
    box(c,0,249,480,21,4,material);
    c.clearRect(x,y,w,h);
    c.lineWidth=.7;c.strokeStyle=trim;c.strokeRect(x-.45,y-.45,w+.9,h+.9);
    c.strokeStyle='#142c324d';c.lineWidth=1.4;c.strokeRect(x-1.55,y-1.55,w+3.1,h+3.1);
    if(isGlass){
      c.save();c.globalCompositeOperation='destination-out';
      c.fillStyle='#00000094';c.fillRect(0,26,480,244);c.restore();
    }
    for(const a of [0,480]){
      c.save();c.translate(a,0);if(a)c.scale(-1,1);
      for(const v of [38,138,238])gem(c,5,v,2.1,trim,edge);
      fill(c,'M0 243H8V251H26L17 258H10V269H2L0 267Z',gradient(c,241,29,[light,trim,side]));
      stroke(c,'M2 245V256H16L21 252',edge,.7);
      gem(c,5,262,2.9,trim,edge);
      stroke(c,'M24 260H201',edge,.95);
      stroke(c,'M24 259H201',trim,.45);
      for(const u of [27,197])gem(c,u,259.5,1.8,trim,side);
      if(id==='jade'){
        for(let u=26;u<190;u+=16){
          c.save();c.translate(u,260);
          stroke(c,'M-8 2Q0 -9 8 2 M-6 3Q0 -5 6 3 M-4 4Q0 -1 4 4',trim,.8);
          c.restore();
        }
        for(let v=52;v<235;v+=16)stroke(c,'M2 '+v+'q6 5 0 10',trim,.8);
      }
      if(id==='sakura'){
        for(const [u,v] of [[36,260],[98,260],[162,260],[5,66],[5,177],[5,226]]){
          c.save();c.translate(u,v);
          for(let i=0;i<5;i++){
            c.rotate(2*Math.PI/5);fill(c,'M0 0Q-5 -6 0 -6Q5 -6 0 0',trim);
          }
          gem(c,0,0,2,'#ffce55',edge);c.restore();
        }
      }
      if(id==='star'){
        stroke(c,'M31 262L54 255L86 263L114 256L144 261L172 255L192 260',trim,.6);
        for(const [u,v] of [[31,262],[54,255],[86,263],[114,256],[144,261],[172,255],[5,82],[5,196]]){
          c.save();c.translate(u,v);fill(c,'M0 -5L1 -1L4 0L1 1L0 5L-1 1L-4 0L-1 -1Z',trim);c.restore();
        }
      }
      if(id==='brass'){
        box(c,26,253,167,13,5,inlay);
        for(let u=35;u<192;u+=21){
          box(c,u-6,254,12,11,5,brass);box(c,u-4,256,8,7,4,['#79e8eb','#163646']);
        }
        for(let v=50;v<237;v+=24)box(c,2,v,6,6,3,brass);
      }
      if(id==='royal'){
        box(c,20,252,179,15,3,[trim,side,edge,side,trim]);
        for(let u=32;u<198;u+=23){
          c.save();c.translate(u,259.5);
          fill(c,'M-12 0Q-4 -11 0 -4Q4 -11 12 0Q4 11 0 4Q-4 11 -12 0',gold[1]);
          gem(c,0,0,4,trim,edge);gem(c,0,0,2.4,'#ff7060',inlay);c.restore();
        }
        for(let v=48;v<236;v+=22){gem(c,5,v,4,trim,edge);gem(c,5,v,2,'#ff7060',inlay);}
      }
      if(id==='modern')box(c,45,254,130,10,1,['#5c7068','#9baaa0','#526263']);
      if(id==='electronic'){
        c.fillStyle=trim;c.fillRect(28,258,165,1.4);
        c.fillStyle='#e79bb3';c.fillRect(28,261,66,.9);
      }
      c.restore();
    }
    const plate='M206 253L212 251H268L274 253 279 260 274 266 268 268H212L206 266 201 260Z';
    fill(c,plate,inlay);stroke(c,plate,trim,.95);
    for(let i=0;i<2;i++){
      c.save();c.translate(240,260);if(i)c.scale(-1,1);
      stroke(c,'M-31 1Q-28 -2 -25 0T-18 0L-15 -2',trim,.8);
      gem(c,-33,0,1.45,trim,side);c.restore();
    }
    fishSeal(c,240,id==='royal'?262:260,1.12,trim);
    if(id==='royal'){
      // 成对羽饰托住中央王冠，金属与宝石只绘制一次。
      const gild=gradient(c,232,34,['#fffed0','#ffd04b','#ab5107','#ffe479','#f5a920','#8d390c']);
      for(const sign of [1,-1]){
        c.save();c.translate(240,0);c.scale(sign,1);
        for(let i=0;i<3;i++){
          c.save();c.translate(-i*4,i*5);
          const feather='M15 248Q39 250 65 239Q57 253 23 254Z';
          fill(c,feather,gild);stroke(c,feather,edge,.9);
          stroke(c,'M24 250Q43 249 59 243',trim,.85);c.restore();
        }
        c.restore();
        c.save();c.translate(sign===1?0:480,0);c.scale(sign,1);
        for(const flip of [false,true]){
          c.save();if(flip){c.translate(0,276);c.scale(1,-1);}
          const corner='M1 26H47Q29 29 23 37L27 31Q14 35 11 51L7 67L1 53Z';
          fill(c,corner,gradient(c,26,30,[trim,side,edge,light]));stroke(c,corner,edge,.7);
          stroke(c,'M6 53Q5 26 34 28',trim,1.4);
          gem(c,10,33,7,trim,edge);gem(c,10,33,4.7,'#ff8278','#9d082e');c.restore();
        }
        c.restore();
      }
      const crown='M220 230L231 241L234 235L240 225L246 235L249 241L260 230L255 254Q240 251 225 254Z';
      fill(c,crown,gild);stroke(c,crown,edge,1.4);
      fill(c,'M224 236L232 244L240 231L248 244L256 236L253 249Q240 246 227 249Z',inlay);
      stroke(c,'M222 232L231 242L240 227L249 242L258 232',trim,1.1);
      box(c,224,249,32,6,2,[trim,side,edge]);
      for(const [u,v] of [[220,230],[240,225],[260,230]])gem(c,u,v,2.8,trim,edge);
      gem(c,240,243,8,trim,edge);gem(c,240,243,5.8,'#ff8570','#b00026');
      for(const u of [230,235,240,245,250])gem(c,u,252,1.3,trim,edge);
    }
    return canvas;
  }

  // 只采样按钮下方的一小块水景，缩小再放大产生柔和的玻璃折射。
  const sample=window.AQSprites.newCanvas(80,12).getContext('2d');
  function glass(ctx,x,y,w,h,hover=false){
    const r=h/2, scale=ctx.canvas.width/480;
    const sw=Math.ceil(w/2),sh=Math.ceil(h/2);
    sample.clearRect(0,0,sw,sh);
    sample.drawImage(ctx.canvas,x*scale,y*scale,w*scale,h*scale,0,0,sw,sh);
    ctx.save();
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);
    ctx.shadowColor='rgba(0,34,40,.56)';ctx.shadowBlur=2.6*scale;ctx.shadowOffsetY=1.3*scale;
    ctx.fillStyle='#0c3439';ctx.fill();
    ctx.shadowColor='transparent';
    ctx.save();ctx.clip();
    ctx.drawImage(sample.canvas,0,0,sw,sh,x,y,w,h);
    const tint=ctx.createLinearGradient(x+.24*w,y,x+.76*w,y+h);
    tint.addColorStop(0,'rgba(255,252,235,.78)');
    tint.addColorStop(.46,'rgba(255,233,184,.34)');
    tint.addColorStop(1,'rgba(213,163,94,.38)');
    ctx.fillStyle=tint;ctx.fill();
    const shine=gradient(ctx,y,h,['#ffffff99','#ffffff08','#ffffff00','#0c4c5138']);
    ctx.fillStyle=shine;ctx.fill();
    if(hover){ctx.fillStyle='#fffde835';ctx.fill();}
    ctx.restore();
    ctx.lineWidth=.55;ctx.strokeStyle='#ffffffe0';ctx.stroke();
    box(ctx,x+w*.1,y+.8,w*.8,h*.46,r,['#ffffff9c','#ffffff00']);
    ctx.restore();
  }
  const icons={};
  const ready=Promise.all(['shop','book','sound','settings','close'].map(async key=>{
    const img=new Image();
    img.src='hud/'+key+'.png';
    try {
      await img.decode();
      icons[key]=img;
    } catch {
      console.warn('无法载入图标',key);
    }
  }));
  function icon(ctx,key,cx,cy,width){
    const img=icons[key];
    ctx.save();
    if(img){
      const height=width*img.naturalHeight/img.naturalWidth;
      ctx.imageSmoothingQuality='high';
      ctx.shadowColor='#3f291b55';ctx.shadowOffsetY=.5*ctx.canvas.width/480;ctx.shadowBlur=1;
      ctx.drawImage(img,cx-width/2,cy-height/2,width,height);
    }else if(key!=='book'){
      ctx.fillStyle='#574333';ctx.font='bold 9px sans-serif';
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText({shop:'商店',settings:'设置',sound:'声音'}[key],cx,cy);
    }
    ctx.restore();
  }
  return {brass,paper,deep,gold,gradient,box,stroke,gem,button,panel,card,fishSeal,frame,glass,icon,ready,coin:coinImage(),food:foodImage()};
})();
