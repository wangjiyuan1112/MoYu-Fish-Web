'use strict';
// 长鳍锦鲤。原画横向 720×288，鱼身、两侧胸鳍、背鳍和分叉长尾分别受力。
(() => {
  const sprites=window.AQSprites, {newCanvas,clamp}=sprites;
  const atlasVersion=new URL(document.currentScript.src).search;
  const fish=sprites.FISH.koi, {sin,cos,PI}=Math, tau=2*PI;
  const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
  const image=new Image(), width=220, height=138;
  const colors={红金:[209,24,29],蓝金:[20,93,194],黑金:[24,32,49],白金:[238,244,249]};
  const textures=new Map(), previews=new Map(), frames=new Map();
  const live=newCanvas(width,height), pen=live.getContext('2d');
  let raster, lastUse=0;

  // 仅在首次用到该体色时分离金斑与底色，薄鳍保留原画透明度。
  function texture(color){
    if(textures.has(color))return textures.get(color);
    const ctx=newCanvas(720,288).getContext('2d');
    ctx.drawImage(image,0,0,720,288);
    let data;
    try { data=ctx.getImageData(0,0,720,288).data; }
    catch(error){
      if(error.name!=='SecurityError')throw error;
      textures.set(color,null);
      return null;
    }
    const tint=colors[color];
    if(tint)for(let i=0;i<data.length;i+=4){
      const r=data[i],g=data[i+1],b=data[i+2];
      if(!data[i+3]||r+g+b<210)continue;
      const gold=clamp((r-b-12)/100,0,1), light=(r+2*g+b)/4;
      const pearl=clamp((light-229)/30,0,1)**2, value=(light/224)**1.6;
      for(let j=0;j<3;j++){
        const base=tint[j]*value;
        const amber=j===0?r:j===1?g*.67+r*.45:b*.8+18;
        data[i+j]=amber*gold+(1-gold)*(base+(255-base)*pearl);
      }
    }
    const pixels=new Uint32Array(data.buffer);
    textures.set(color,pixels);
    return pixels;
  }

  // 按原画取样的横截面 [横坐标、背、腹、半厚度]。尾柄向尾尖逐渐收成薄膜。
  const sections=[
    [0,134,134,0],[195,134,134,0],[238,127,154,9],[270,124,159,16],
    [310,123,163,18],[350,109,170,22],[400,94,171,26],[452,83,178,34],
    [512,80,184,42],[552,82,186,44],[590,89,181,42],[630,101,175,34],
    [670,120,169,24],[690,133,165,15],[706,145,157,8],[712,150,150,0],[720,150,150,0]
  ];
  const ribs=[];
  for(let i=1;i<sections.length;i++){
    const a=sections[i-1], b=sections[i];
    const steps=Math.ceil((b[0]-a[0])/(a[0]<235?12:8));
    for(let j=0;j<steps;j++)ribs.push(a.map((v,k)=>v+(b[k]-v)*j/steps));
  }
  ribs.push(sections.at(-1));
  const pivot=ribs.findIndex(r=>r[0]>=360);

  const shoulder=ribs.findIndex(r=>r[0]>=580);
  // 胸鳍纹理沿鳍条采样，宽度从鳃后向外展开再收成尖端。左右鳍共用肩部的局部坐标，
  // 不随腹部的纵切面弯折。迎面转弯时可看见两侧鳍掌，后缘比前缘慢半拍。
  const rays=[[582,164,169],[558,160,209],[533,154,240],[508,149,258],
    [483,167,264],[458,185,270],[432,188,280],[407,192,279],[380,207,273],
    [354,231,269],[328,240,267],[301,245,266],[279,266,269]];
  function pectorals(source,p,origin,beat,roll,fold){
    for(const flank of [-1,1]){
      let prev;
      for(let i=0;i<rays.length;i++){
        const [u,lo,hi]=rays[i],row=[];
        const r=i/(rays.length-1),stroke=beat*2-1.9*r;
        const sweep=.48+.19*cos(stroke)+.26*fold;
        const length=220*r;
        for(let j=0;j<=6;j++){
          const f=j/6, edge=(hi-lo)*(f-.5);
          const reach=-length*cos(sweep)+edge*.19;
          const out=flank*(28+length*sin(sweep)-edge*.22);
          const y=22+(lo+(hi-lo)*f-167)*.78+r*17*sin(stroke-.6);
          const radial=y*sin(roll)+out*cos(roll);
          const z=p.z-origin.z+p.dz*reach+p.dx*radial;
          const scale=raster.w/(820*(1-z/1750));
          row.push({x:raster.w*.5+(p.x-origin.x+p.dx*reach-p.dz*radial)*scale,
            y:raster.h*.5+(y*cos(roll)-out*sin(roll)-8)*scale,
            z,u,v:lo+(hi-lo)*f,light:.94+.12*flank*p.dx+.07*cos(stroke-2*f)});
        }
        raster.strip(prev,row,source);
        prev=row;
      }
    }
  }

  function swim(source,beat,turn,cycle,wake,drive,belly){
    const fold=sin(PI*turn), effort=clamp(drive,0,1.5);
    // 头先转，尾随水流稍后扫过。以弧长积分，侧游时不会越摆越短。
    let x=0,z=0;
    const spine=ribs.map(([u],i)=>{
      const aft=clamp((622-u)/610,0,1);
      const theta=PI*smooth((turn-.34*aft)/.66);
      const phase=beat-5.25*aft-.8*wake*aft*aft;
      const swing=(.028+smooth(aft)*(.48+.23*effort+.18*wake))*sin(phase);
      const yaw=theta+cos(theta)*(swing+.35*cos(cycle-.6*aft));
      const dx=cos(yaw), dz=sin(yaw);
      const len=i?u-ribs[i-1][0]:0;
      x+=dx*len;z+=dz*len;
      return {x,z,dx,dz,phase,aft,theta};
    });
    const origin=spine[pivot];
    let near,far,dorsal,ventral;
    for(let i=0;i<ribs.length;i++){
      const [u,top,bottom,radius]=ribs[i];
      const p=spine[i], {dx,dz,phase,aft,theta}=p;
      const side=cos(theta), mid=(top+bottom)*.5;
      const roll=side*(.14*sin(cycle+.55)+.07*sin(phase))+.18*fold;
      const sr=sin(roll),cr=cos(roll);
      const bend=(1.7+20*aft*aft)*sin(phase+.18)+fold*11*aft;
      function point(v,sweep,lift,out,light){
        const y=v-mid+lift;
        const radial=y*sr+out*cr;
        const depth=p.z-origin.z+dz*sweep+dx*radial;
        const scale=raster.w/(820*(1-depth/1750));
        return {x:raster.w*.5+(p.x-origin.x+dx*sweep-dz*radial)*scale,
          y:raster.h*.5+(mid-141+bend+y*cr-out*sr)*scale,z:depth,u,v,light};
      }
      // 鳃盖开合、背侧反光和体侧的珠光沿鳞片滑动。
      const gill=smooth((u-526)/38)*smooth((611-u)/24)*1.7*sin(beat*2);
      const sheen=Math.exp(-(((u-456-135*sin(cycle))/103)**2));
      // 饱食只改变胸鳍后方的下腹横截面，头、鳍根和整条鱼的中心保持原位。
      const bulge=belly*30*Math.max(0,1-((u-485)/105)**2)**2;
      function skin(sign){
        const row=[];
        for(let j=0;j<=12;j++){
          const a=PI*j/12, ca=cos(a), sa=sin(a);
          const h=mid-(bottom-top)*.5*ca;
          const normal=clamp(.54*ca+sign*sa*(.84*dx-.17*dz*side)+sign*sr*.22,0,1);
          const gleam=(.11+.28*sheen)*normal**18;
          const light=.97+.115*ca+gleam-.09*dz*dz+.03*cos(phase*2+u*.037);
          const lower=Math.max(0,-ca);
          row.push(point(h,0,bulge*lower*lower,sign*sa*(radius+gill+bulge*.4*lower),light));
        }
        return row;
      }
      if(i===shoulder)pectorals(source,p,origin,beat,roll,fold);
      // 尾扇上下叶的相位各自滞后，鳍尖保留出弯余摆。
      const tail=smooth((278-u)/235);
      function fin(sign){
        const row=[],base=sign<0?top:bottom;
        // 背鳍收在鳃盖前，避免迎面游来时把半透明的轮廓投到额头上。
        const edge=sign<0 ? (u>=564 ? top : 0) :
          u>=380 && u<580 ? bottom : u>=270 && u<380 ? 226 : 288;
        for(let j=0;j<=12;j++){
          const f=edge===base?0:j/12, v=base+(edge-base)*f;
          const free=f*f;
          const lag=phase-1.65*f-.68*sign-wake*tail;
          const flow=sin(lag), flutter=sin(lag*2+v*.027);
          const wave=f*smooth((620-u)/200);
          const fan=wave*(.38+.62*tail);
          const sweep=fan*(21*flow+6*flutter);
          const lift=fan*(13*flow+7*flutter)-(v-base)*free*(.07+.21*fold+.08*cos(lag));
          const out=side*fan*(35*flow+14*flutter)+sin(theta)*fan*sign*32;
          row.push(point(v,sweep,lift,out,.96+.11*flow*wave+.065*flutter*free-.14*fold*tail));
        }
        return row;
      }
      const a=skin(1), b=skin(-1), upper=fin(-1), lower=fin(1);
      raster.strip(near,a,source);raster.strip(far,b,source);
      raster.strip(dorsal,upper,source);raster.strip(ventral,lower,source);
      near=a;far=b;dorsal=upper;ventral=lower;
    }
  }

  // 缸内直接按当前姿态绘制，不量化转身角度。所有活鱼共用一个瞬时输出缓冲。
  fish.turnFrame=(stroke,turn,color,cycle,wake=0,drive=.6,belly=0)=>{
    lastUse=performance.now();
    const src=texture(Object.hasOwn(colors,color)?color:'橘白');
    pen.clearRect(0,0,width,height);
    if(!src){
      pen.drawImage(image,10,29,200,80);
      return live;
    }
    raster??=sprites.meshBuffer(width,height,720);
    raster.clear();
    swim(src,stroke*tau,turn,cycle,smooth(wake),drive,belly);
    raster.draw(pen);
    return live;
  };

  // 图鉴、商店和奇遇仍可按 96 帧循环取样，缓存限额由五种体色共用。
  fish.variant=color=>{
    if(!image.naturalWidth)return [];
    if(!Object.hasOwn(colors,color))color='橘白';
    if(!previews.has(color)){
      const list=[];
      for(let i=0;i<96;i++)Object.defineProperty(list,i,{get(){
        lastUse=performance.now();
        const key=color+i;
        if(!frames.has(key)){
          const frame=newCanvas(width,height);
          frame.getContext('2d').drawImage(fish.turnFrame(i/96,0,color,PI/2),0,0);
          if(frames.size>=96)frames.delete(frames.keys().next().value);
          frames.set(key,frame);
        }
        return frames.get(key);
      }});
      previews.set(color,list);
    }
    return previews.get(color);
  };
  fish.release=()=>{frames.clear();textures.clear();raster=null;};
  fish.trim=now=>{if((textures.size||frames.size)&&now-lastUse>30000)fish.release();};
  sprites.ready=Promise.all([sprites.ready,sprites.playReady.then(()=>{
    image.src='koi.webp'+atlasVersion;
    return image.decode();
  })]).then(()=>{fish.frames=fish.variant('橘白');});
})();
