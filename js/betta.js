'use strict';
// 六个色系直接采样原画。脊柱、鱼身和鳍膜共用三维坐标。
(() => {
  const {FISH,newCanvas,clamp}=window.AQSprites;
  const count=96, width=200, height=125;
  const fish=FISH.betta={id:'betta',w:40,h:25,displayScale:1.54,head:1,upright:false,frames:[]};
  const files={绯红:'crimson',白金:'platinum',极光:'aurora',
    黑曜:'obsidian',樱花:'sakura',星河:'galaxy'};
  const images={}, turns={}, textures=new Map();
  const turnCount=48, turnCols=8;
  fish.ready=Promise.all(Object.entries(files).map(async ([strain,file])=>{
    const image=images[strain]=new Image();
    const atlas=turns[strain]=new Image();
    image.src='betta/'+file+'.png';
    atlas.src='betta/'+file+'-turn.png';
    await Promise.all([image.decode(),atlas.decode()]);
    if(atlas.naturalWidth!==width*turnCols || atlas.naturalHeight!==height*turnCount/turnCols)
      throw new Error('斗鱼转身图集尺寸不符 '+file);
  }));

  // 界面只缓存每个色系的一张底图，整幅画完再缩放，避免切片间的透明缝隙。
  const portraits = new Map();
  const preview = newCanvas(width, height + 16);
  const brush = preview.getContext('2d');
  fish.drawPreview = (ctx, time, x, y, dw, dh, genes) => {
    const strain = genes?.strain || '绯红';
    if (!portraits.has(strain)) {
      const base = newCanvas(width, height);
      const p = base.getContext('2d');
      p.imageSmoothingQuality = 'high';
      p.drawImage(images[strain], 0, 0, width, height);
      portraits.set(strain, base);
    }
    const base = portraits.get(strain);
    const image = genes ? window.AQHabitat.paint(base, genes) : base;
    const phase = time * PI * .65;
    brush.clearRect(0, 0, preview.width, preview.height);
    for (let i = 0; i < width; i += 4) {
      const tail = smooth(1 - i / 145);
      const dy = 5 * tail * sin(phase - 3 * tail);
      const spread = 3 * tail * cos(phase - 4 * tail);
      brush.drawImage(image, i, 0, 4, height, i, 8 + dy - spread, 4, height + 2 * spread);
    }
    ctx.drawImage(preview, x, y - 8 * dh / height, dw, dh * preview.height / height);
  };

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

  // 用原画坐标定义脊柱和椭圆截面，单位为贴图像素：[横坐标，背线，腹线，半厚度]。
  // 两侧共用一张皮肤。背鳍和臀鳍从截面两端延伸，尾柄往后逐渐过渡为尾扇。
  const sections=[
    [0,181,181,0],[245,181,181,0],[300,171,192,6],[330,161,196,11],
    [375,146,203,18],[410,136,210,23],[445,132,211,26],[476,136,204,25],
    [500,145,195,21],[516,155,185,15],[531,164,176,6],[540,168,169,0],[580,168,169,0]
  ];
  const {sin,cos,PI}=Math;
  const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
  const columns=[];
  for(let i=1;i<sections.length;i++){
    const a=sections[i-1],b=sections[i];
    const n=Math.ceil((b[0]-a[0])/(a[0]<300?12:8));
    for(let j=0;j<n;j++)columns.push(a.map((v,k)=>v+(b[k]-v)*j/n));
  }
  columns.push(sections.at(-1));
  const pivotIndex=columns.findIndex(c=>c[0]>=300);

  // 逐段积分侧摆角，保持脊柱弧长。转身时头先朝镜头旋转，尾扇最后扫过。
  const yawMax=28*PI/180,rollMax=11*PI/180,gloss=.78;
  function backbone(phase,turn,cycle,wake){
    let x=0,z=0;
    const center=columns.map(([u],i)=>{
      const tail=clamp((458-u)/400,0,1);
      const delay=.34*clamp((470-u)/400,0,1);
      const angle=PI*smooth((turn-delay)/.66);
      const swing=(.045+.93*smooth(tail))*sin(phase-tail*5.5-wake*tail*tail*.85);
      // 鱼头先朝向玻璃，尾扇稍后跟随。逐段反转偏角，掉头结束时匹配镜像侧游。
      const lead=yawMax*cos(cycle-.7*tail);
      const theta=angle+(swing+lead)*cos(angle);
      const dx=cos(theta),dz=sin(theta);
      const length=i?u-columns[i-1][0]:0;
      x+=length*dx; z+=length*dz;
      return {x,z,dx,dz,tail,angle};
    });
    const pivot=center[pivotIndex];
    const shift=pivot.x,depth=pivot.z;
    for(const p of center){p.x-=shift;p.z-=depth;}
    return center;
  }

  // 共享二倍采样缓冲和深度缓冲，只在生成新帧时光栅化。转向时近侧鳃盖遮住远侧和尾巴。
  const w=width*2,h=height*2;
  const surface=newCanvas(w,h),pen=surface.getContext('2d');
  const buffer=pen.createImageData(w,h),pixels=new Uint32Array(buffer.data.buffer);
  const depth=new Float32Array(w*h);
  function vertex(x,y,z,u,v,light){
    const focus=1/(1-z/940);
    return {x:w*.5+x*focus*w/650,y:h*.5+(y-181)*focus*h/406,z,u,v,light};
  }
  function triangle(a,b,c,source){
    const x1=b.x-a.x,x2=c.x-a.x,y1=b.y-a.y,y2=c.y-a.y;
    const det=x1*y2-x2*y1;
    if(Math.abs(det)<.001)return;
    const left=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)-.5));
    const right=Math.min(w-1,Math.floor(Math.max(a.x,b.x,c.x)-.5));
    const top=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)-.5));
    const bottom=Math.min(h-1,Math.floor(Math.max(a.y,b.y,c.y)-.5));
    const ds=y2/det,dt=-y1/det;
    for(let y=top;y<=bottom;y++){
      let s=(left+.5-a.x)*ds-(y+.5-a.y)*x2/det;
      let t=(left+.5-a.x)*dt+(y+.5-a.y)*x1/det;
      let i=y*w+left;
      for(let x=left;x<=right;x++,s+=ds,t+=dt,i++){
        if(s<-.00001 || t<-.00001 || s+t>1.00001)continue;
        const r=1-s-t,z=r*a.z+s*b.z+t*c.z;
        if(z<=depth[i])continue;
        const u=(r*a.u+s*b.u+t*c.u)|0,v=(r*a.v+s*b.v+t*c.v)|0;
        const color=source[v*580+u],alpha=color>>>24;
        if(alpha<8)continue;
        depth[i]=z;
        const light=r*a.light+s*b.light+t*c.light;
        pixels[i]=(alpha<<24) | (Math.min(255,light*((color>>16)&255))<<16) |
          (Math.min(255,light*((color>>8)&255))<<8) | Math.min(255,light*(color&255));
      }
    }
  }
  function strip(a,b,source){
    if(!a)return;
    for(let j=1;j<a.length;j++){
      triangle(a[j-1],b[j-1],b[j],source);
      triangle(a[j-1],b[j],a[j],source);
    }
  }
  function mesh(source,phase,turn,galaxy,cycle,wake){
    const spine=backbone(phase,turn,cycle,wake);
    const bank=rollMax*sin(cycle+.6);
    let near,far,upper,lower;
    const fold=sin(turn*PI);
    for(let i=0;i<columns.length;i++){
      const [u,top,bottom,radius]=columns[i];
      const {x,z,dx,dz,tail,angle}=spine[i];
      const bend=(3+19*tail)*sin(phase-5*tail)*smooth((510-u)/260);
      const mid=(top+bottom)/2;
      const direction=cos(angle);
      const roll=bank*(.8+.2*sin(phase-.8*tail))*direction;
      const sr=sin(roll),cr=cos(roll);
      const band=Math.exp(-(((u-392-70*sin(cycle+tail*1.1))/79)**2));
      const diffuse=.08*sin(2*phase+u*.045)-.12*dz*dz;
      const finLight=.15*Math.tanh(z/60)-.24*dz*dz;
      // 胸鳍从鳃后向外划水，然后收回体侧。鳃盖的开合小于胸鳍根部的转动。
      const stroke=phase*2-(468-u)*.024;
      function skin(side){
        const line=[];
        for(let j=0;j<=10;j++){
          const angle=PI*j/10;
          const v=mid-(bottom-top)*.5*cos(angle);
          const wing=smooth((u-393)/35)*smooth((474-u)/18)*smooth((v-174)/20)*smooth((211-v)/10);
          const lift=wing*(.5+.5*cos(stroke));
          const thick=side*(radius*1.24*sin(angle)+lift*15);
          const sweep=lift*13;
          const dy=v-mid+wing*8*sin(stroke);
          const radial=dy*sr+thick*cr;
          // 椭圆截面的朝光面随侧倾滚动，背部高光沿着脊柱移动。
          const ny=-cos(angle+side*roll),nz=side*sin(angle+side*roll);
          const highlight=clamp(-.47*ny+.853*nz*dx-.21*nz*dz*direction,0,1);
          const spec=(.29+.47*band)*highlight**19;
          const shade=gloss*(spec-.23*Math.max(0,ny)+diffuse);
          line.push(vertex(x+dx*sweep-dz*radial,mid+dy*cr-thick*sr+bend,
            z+dx*radial+dz*sweep,u,v,1+wing*.12*sin(stroke)+.05*sin(angle)*sin(phase+tail*8)+shade));
        }
        return line;
      }
      // 鳍根、鳍尖和相邻鳍条的水阻不同。外缘收放、沿鳍脉传递的波和横向褶皱分开计算。
      function fin(sign){
        const line=[],base=sign<0?top:bottom;
        for(let j=0;j<=13;j++){
          const t=j/13,v=base+((sign<0?0:362)-base)*t;
          const free=smooth((493-u)/185)*t;
          const lag=tail*5.8+t*1.85+sign*.74+wake*tail*tail*(.85+.35*t);
          const flow=sin(phase-lag),ripple=sin(2*phase-1.7*lag+sign*.6);
          const wave=free*(20*flow+9*ripple);
          const gather=.12+.10*cos(phase-lag+.9)+.24*fold;
          const rippleY=free*(9*flow+6*ripple);
          const y=v+bend-(v-base)*free*gather+rippleY;
          const pleat=free*(cos(angle)*(31*flow+12*sin(phase*2+u*.03+v*.046))
            +sin(angle)*(47*sign*flow+25*ripple));
          const sheen=galaxy ? .18*sin(phase*2+v*.14+u*.06) : 0;
          const tilt=roll*(1-.55*t);
          const radial=pleat*cos(tilt)+(y-mid-bend)*sin(tilt);
          const light=gloss*(.15*flow*sign+.085*ripple+finLight);
          line.push(vertex(x+wave*dx-radial*dz,mid+bend+(y-mid-bend)*cos(tilt)-pleat*sin(tilt),
            z+wave*dz+radial*dx,u,v,1+free*(.14*cos(phase-lag)+.07*ripple+sheen)-.16*fold*tail+light));
        }
        return line;
      }
      const a=skin(1),b=skin(-1),dorsal=fin(-1),anal=fin(1);
      strip(near,a,source);strip(far,b,source);
      strip(upper,dorsal,source);strip(lower,anal,source);
      near=a;far=b;upper=dorsal;lower=anal;
    }
  }
  function portrait(ctx,phase,strain,turn=0,cycle=PI/2,wake=0){
    const source=texture(strain);
    if(!source){
      ctx.drawImage(images[strain],0,0,width,height);
      return;
    }
    pixels.fill(0);
    depth.fill(-Infinity);
    mesh(source,phase,turn,strain==='星河',cycle,wake);
    pen.putImageData(buffer,0,0);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(surface,0,0,width,height);
  }
  // 实时斜游与转身图集共享输出画布，变异体色只写到输出，不污染原图。
  const live=newCanvas(width,height);
  const ctx=live.getContext('2d');
  fish.turnFrame=(stroke,turn,strain,cycle,wake=0)=>{
    used=performance.now();
    ctx.clearRect(0,0,width,height);
    if(!files[strain])strain='绯红';
    // 首尾各用四帧衔接此鱼当前的摆尾和斜游相位。镜像末帧衔接反向巡游。
    const weight=smooth(Math.min(turn,1-turn)*turnCount/4);
    if(weight<1){
      ctx.save();
      if(turn>.5){ctx.translate(width,0);ctx.scale(-1,1);}
      ctx.globalAlpha=1-weight;
      portrait(ctx,stroke*2*PI,strain,0,cycle,smooth(wake));
      ctx.restore();
    }
    if(weight>0){
      const index=Math.min(turnCount-1,Math.floor(turn*turnCount));
      ctx.save();
      ctx.globalAlpha=weight;
      if(weight<1)ctx.globalCompositeOperation='lighter';
      ctx.drawImage(turns[strain],index%turnCols*width,Math.floor(index/turnCols)*height,
        width,height,0,0,width,height);
      ctx.restore();
    }
    return live;
  };
  // 按需生成，未打开商店、未饲养斗鱼时不占帧缓存。
  const cache = new Map();
  let used = 0;
  fish.release = () => { cache.clear(); textures.clear(); };
  fish.cachedFrames = () => cache.size;
  fish.trim = now => {
    if ((!cache.size && !textures.size) || now-used<30000) return false;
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
