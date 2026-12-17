'use strict';
// 六个色系直接采样原画。尾柄之后的鳍条按深度摆动，首帧保持原画姿态。
(() => {
  const {FISH,newCanvas,clamp}=window.AQSprites;
  const count=96, width=200, height=125;
  const fish=FISH.betta={id:'betta',w:40,h:25,displayScale:1.54,head:1,upright:false,frames:[]};
  const files={绯红:'crimson',白金:'platinum',极光:'aurora',
    黑曜:'obsidian',樱花:'sakura',星河:'galaxy'};
  const images={}, textures=new Map();
  fish.ready=Promise.all(Object.entries(files).map(([strain,file])=>{
    const image=images[strain]=new Image();
    image.src='betta/'+file+'.png';
    return image.decode();
  }));

  function texture(strain){
    if(textures.has(strain))return textures.get(strain);
    const ctx=newCanvas(580,362).getContext('2d');
    ctx.drawImage(images[strain],0,0,580,362);
    let pixels;
    try {
      pixels=new Uint32Array(ctx.getImageData(0,0,580,362).data.buffer);
    } catch(error) {
      // 直接双击打开 web-dist 时，部分浏览器禁止读取 file: 图片的像素。
      if(error.name!=='SecurityError')throw error;
      pixels=null;
    }
    textures.set(strain,pixels);
    return pixels;
  }

  // 逆向采样网格。鳃盖前固定；脊柱侧摆产生透视缩短，鳍条向外逐渐滞后。
  // 在网格交点计算位移，再逐行插值。三倍采样保留鳍缘细丝。
  const scale=3, w=width*scale, h=height*scale;
  const surface=newCanvas(w,h), pen=surface.getContext('2d');
  const buffer=pen.createImageData(w,h);
  const pixels=new Uint32Array(buffer.data.buffer);
  const step=12;
  function offset(x,y,phase){
    const u=clamp((.8-x)/.75,0,1),v=y-.5;
    const fin=clamp((Math.abs(v)-.08)*3,0,1)*clamp(5*u,0,1);
    const lag=4.8*u+v*2.4+fin;
    const wave=Math.sin(phase-lag)+Math.sin(lag);
    const yaw=.38*u*Math.sin(phase);
    return [200*u*(1-Math.cos(yaw))+(u*3+fin*4)*wave,(u*5+fin*2)*wave];
  }
  function row(y,phase){
    const line=new Float32Array(2*(w/step+1));
    for(let x=0;x<=w;x+=step){
      const [dx,dy]=offset(x/w,y/h,phase);
      const i=2*x/step;
      line[i]=580*x/w-dx;
      line[i+1]=362*y/h-dy;
    }
    return line;
  }
  function portrait(ctx,phase,strain){
    const source=texture(strain);
    if(!source){
      ctx.drawImage(images[strain],0,0,width,height);
      return;
    }
    let a=row(0,phase);
    for(let top=0;top<h;top+=step){
      const b=row(top+step,phase);
      for(let y=top;y<Math.min(top+step,h);y++){
        const t=(y-top)/step;
        let sx=a[0]+t*(b[0]-a[0]), sy=a[1]+t*(b[1]-a[1]);
        let dest=y*w;
        for(let j=2;j<a.length;j+=2){
          const ex=a[j]+t*(b[j]-a[j]), ey=a[j+1]+t*(b[j+1]-a[j+1]);
          const dx=(ex-sx)/step,dy=(ey-sy)/step;
          for(let k=0;k<step;k++,sx+=dx,sy+=dy){
            pixels[dest++]=sx<0 || sx>=580 ? 0 : source[Math.floor(sy)*580+Math.floor(sx)];
          }
        }
      }
      a=b;
    }
    pen.putImageData(buffer,0,0);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(surface,0,0,width,height);
    if(strain==='星河'){
      // 让原画里的星点闪烁，位置随同一套鳍条坐标移动。
      ctx.save();
      ctx.globalCompositeOperation='source-atop';
      ctx.fillStyle='#fff';
      for(const [x,y] of [[154,131],[218,181],[118,242],[221,228],[259,123],[268,252]]){
        const [dx,dy]=offset(x/580,y/362,phase);
        ctx.globalAlpha=.55*Math.sin(phase)**2*(.5+.5*Math.cos(phase*3+x));
        ctx.beginPath();
        ctx.arc((x+dx)*width/580,(y+dy)*height/362,1,0,2*Math.PI);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  // 按需生成，未打开商店、未饲养斗鱼时不占帧缓存。
  const cache = new Map();
  let used = 0;
  fish.release = () => { cache.clear(); textures.clear(); };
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
      const canvas=newCanvas(width,height);
      const phase=i*2*Math.PI/count;
      canvas.drawStrain=(ctx,strain)=>portrait(ctx,phase,strain);
      canvas.drawStrain(canvas.getContext('2d'),'绯红');
      cache.set(i,canvas);
      return canvas;
    }});
  }
})();