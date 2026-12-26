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

  // 初始缸仍单独绘制，首屏和未加载图集时也可以立即显示。
  function classicFrame(){
    const canvas=window.AQSprites.newCanvas(1440,810);
    const c=canvas.getContext('2d');c.scale(3,3);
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
  const frames={classic:classicFrame()};
  // 透明缸框图集，双列四行。实机、商店和手机竖屏共用同一套切片。
  const frameIds=['glass','modern','electronic','jade','sakura','star','brass','royal'];
  const frameVersion=new URL(document.currentScript.src).search;
  async function loadFrames(){
    const atlas=new Image();
    atlas.src='tanks.webp'+frameVersion;
    try{
      await atlas.decode();
      const w=atlas.naturalWidth/2, h=atlas.naturalHeight/4;
      frameIds.forEach((id,i)=>{
        const layer=window.AQSprites.newCanvas(w,h);
        layer.getContext('2d').drawImage(atlas,(i%2)*w,Math.floor(i/2)*h,w,h,0,0,w,h);
        frames[id]=layer;
      });
    }catch{
      console.warn('缸框图集加载失败，暂用细金边');
    }
  }
  function frame(id){return frames[id] || frames.classic;}
  // 只在点击时采样缸框，不读取游戏主画布。
  const hit=window.AQSprites.newCanvas(1,1).getContext('2d',{willReadFrequently:true});
  function frameCovers(id,x,y){
    if(id==='classic')return false;
    hit.clearRect(0,0,1,1);
    hit.drawImage(frame(id),-Math.floor(x),-Math.floor(y),480,270);
    return hit.getImageData(0,0,1,1).data[3]>=128;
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
  const hudReady=Promise.all(['shop','book','sound','settings','close'].map(async key=>{
    const img=new Image();
    img.src='hud/'+key+'.png';
    try {
      await img.decode();
      icons[key]=img;
    } catch {
      console.warn('无法载入图标',key);
    }
  }));
  const ready=Promise.all([loadFrames(),hudReady]);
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
  return {brass,paper,deep,gold,gradient,box,stroke,gem,button,panel,card,fishSeal,frame,frameCovers,glass,icon,ready,coin:coinImage(),food:foodImage()};
})();
