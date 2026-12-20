'use strict';
// 奇遇只使用游戏时钟。奖励在触发点结算，图鉴保留发现记录。
const encounters = [
  ['巨鲸过境','巨鲸经过时，鱼群吐币翻倍',36],
  ['海豚拜访','轻点探头的海豚，领取 15 枚金币',28],
  ['水母迁徙','发光水母结队经过，自动记录',32],
  ['珍珠诞生','贝壳张开后，收藏一颗珍珠',20],
  ['海流来袭','水草和鱼群顺流而动，补充 4 份鱼食',24],
  ['蓝眼泪','短暂入夜，游鱼点亮蓝色微光',45],
  ['寄居蟹搬家','小蟹搬着新家，送来 3 至 10 枚金币',30],
];
function oceanLog(raw={}) {
  return { counts:encounters.map((_,i)=>sanitizeInt(raw?.counts?.[i],0,9999999,0)),
    pearls:sanitizeInt(raw?.pearls,0,9999999,0),
    last:sanitizeInt(raw?.last,-1,6,-1), wait:clamp(Number(raw?.wait)||rnd(90,180),1,480) };
}
let visit=null;
function beginVisit(id) {
  const log=state.ocean;
  visit={id,age:0,duration:encounters[id][2],paid:false};
  if(id===5) visit.trails=new Map();
  log.last=id;
  log.counts[id]++;
  log.wait=rnd(240,480);
  if(id===4) {
    const refill=Math.min(4,state.foodMax-state.food);
    state.food+=refill;
    if(refill) addFloat(185,55,'鱼食 +'+refill,'#ffecab');
  }
  markDirty();
}
function tickOcean(dt) {
  if(!visit) {
    if((state.ocean.wait-=dt)<=0 && !ui.modal) {
      const pool=encounters.map((_,i)=>i).filter(i=>i!==state.ocean.last);
      beginVisit(pick(pool));
    }
    return;
  }
  const v=visit;
  v.age+=dt;
  if(v.trails && v.age>=(v.sample||0)){
    v.sample=v.age+.09;
    for(const f of state.fish){
      if(f.dead)continue;
      const line=v.trails.get(f.uid)||[];
      line.unshift([f.x,f.y]);
      if(line.length>36)line.pop();
      v.trails.set(f.uid,line);
    }
  }
  if(!v.paid && v.age>=v.duration*.45) {
    if(v.id===3) {
      state.ocean.pearls++; v.paid=true;
      addFloat(246,173,'珍珠 +1','#fff8cd'); markDirty();
    } else if(v.id===6) {
      spawnCoin(214,206,Math.floor(rnd(3,11))); v.paid=true;
    }
  }
  if(v.age>=v.duration) visit=null;
}
function tideStrength() {
  return visit?.id===4 ? Math.sin(Math.PI*visit.age/visit.duration) : 0;
}
function dolphinPosition() {
  return [572-232*Math.min(1,visit.age/4,(visit.duration-visit.age)/4),126+6*Math.sin(visit.age*.92)];
}
function greetDolphin(p) {
  if(visit?.id!==1 || visit.paid) return false;
  const [x,y]=dolphinPosition();
  if(Math.hypot((p.x-x)/87,(p.y-y)/84)>1) return false;
  visit.paid=true;
  spawnCoin(x,y,15); saveNow(); return true;
}
function wash(x,y,w,h,color){
  ctx.save();ctx.translate(x,y);ctx.scale(w,h);
  const g=ctx.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
  ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
}
// 巨鲸只改变画面层次；36 秒时长、图鉴计数和金币结算仍走原奇遇逻辑。
function whaleEase(a,b,u){
  const v=clamp((u-a)/(b-a),0,1);
  return v*v*(3-2*v);
}
function whaleBeat(age,duration){
  const u=clamp(age/duration,0,1);
  const veil=whaleEase(0,.18,u)*(1-whaleEase(.73,1,u));
  // 使用整段过境时间，避免鲸身在画面中央突然加速。
  const pass=whaleEase(0,1,u);
  return {u,veil,x:-315+1090*pass,y:111-9*Math.sin(Math.PI*pass)+2.5*Math.sin(age*.27),
    water:whaleEase(.04,.36,u)*(1-whaleEase(.74,.97,u)),
    wake:whaleEase(.37,.67,u)*(1-whaleEase(.83,1,u))};
}

function drawWhaleShadow(age,duration){
  const b=whaleBeat(age,duration);
  ctx.save();
  ctx.globalAlpha*=b.veil;
  const water=ctx.createLinearGradient(0,24,0,246);
  water.addColorStop(0,'#07344b60');water.addColorStop(.57,'#082f4d76');water.addColorStop(1,'#123f4723');
  ctx.fillStyle=water;ctx.fillRect(0,24,480,228);
  // 鲸身挡住天光，低处掠过一条宽而软的影子，不遮玩家的鱼。
  wash(b.x+20,183,245,109,'#061c37a0');
  ctx.globalAlpha*=.74;
  wash(b.x+8,235,195,23,'#14344583');
  ctx.restore();
}

const WHALE_WIDTH=580, WHALE_HEIGHT=144, WHALE_SPINE=66;
const WHALE_STROKE_SECONDS=5.8;
let whaleRigLayer;
function whaleStroke(age){
  return age*2*Math.PI/WHALE_STROKE_SECONDS;
}

function whaleFlex(u, phase){
  // 从胸腹传到尾柄的是上下屈伸，不是像鱼一样左右甩尾。
  const drive=1-whaleEase(.18,.70,u);
  const travel=(1-u)*1.21;
  const backbone=26*drive*Math.sin(phase-travel);
  const fluke=1-whaleEase(.018,.184,u);
  // 尾柄带动尾鳍；末端相位略滞后，抬起时露出鳍面、压下时变薄。
  const fin=phase-1.54;
  return {rise:backbone+fluke*(19*Math.sin(fin)+5*Math.cos(fin*2)),
    thickness:1-fluke*.46*(.5+.5*Math.cos(fin-.43))};
}

function paintWhaleRig(art, phase){
  const w=WHALE_WIDTH,h=WHALE_HEIGHT;
  const resolution=lowPower?1:1.5;
  const targetW=Math.ceil((w+4)*resolution),targetH=Math.ceil((h+110)*resolution);
  if(!whaleRigLayer || whaleRigLayer.width!==targetW){
    whaleRigLayer=SP.newCanvas(targetW,targetH);
  }
  const pen=whaleRigLayer.getContext('2d');
  pen.setTransform(1,0,0,1,0,0);
  pen.clearRect(0,0,targetW,targetH);
  pen.scale(resolution,resolution);
  pen.translate(2,55);
  const strips=lowPower?14:24, shoulder=.70, step=shoulder/strips;
  // 在透明层拼尾部，最终才一次性叠水色；不会让每一条切片都叠一条半透明边。
  for(let i=0;i<strips;i++){
    const u=i*step, v=u+step;
    const a=whaleFlex(u,phase), b=whaleFlex(v,phase);
    const dh=(a.thickness+b.thickness)/2;
    const x=u*w, dw=step*w, shear=(b.rise-a.rise)/dw;
    const overlap=.85;
    pen.save();
    pen.transform(1,shear,0,dh,x,a.rise+WHALE_SPINE*(1-dh));
    pen.drawImage(art,u*art.width,0,(step+overlap/w)*art.width,art.height,0,0,dw+overlap,h);
    pen.restore();
  }
  // 头部保持重量和完整轮廓，胸前无切片缝。
  pen.drawImage(art,shoulder*art.width,0,(1-shoulder)*art.width,art.height,
    shoulder*w,0,(1-shoulder)*w,h);
  return {image:whaleRigLayer,w:targetW/resolution,h:targetH/resolution};
}

function drawWhalePass(whale,age,duration){
  const b=whaleBeat(age,duration);
  if(!whale?.width || b.x<-292 || b.x>774) return;
  const phase=whaleStroke(age);
  const rig=paintWhaleRig(whale,phase);
  // 一拍一滑的轻微速度差；体重主要留在头胸，尾部的动作幅度才大。
  const push=3.2*Math.sin(phase-.69)*Math.sin(Math.PI*b.u)**2;
  ctx.save();
  ctx.translate(b.x+push,b.y+2.5*Math.sin(phase-.46));
  ctx.rotate(-.06+.028*Math.sin(phase-.24));
  ctx.globalAlpha*=.77*(.78+.22*b.water);
  ctx.drawImage(rig.image,-rig.w/2,-rig.h/2,rig.w,rig.h);
  ctx.restore();
}

function drawWhaleWake(age,duration){
  const b=whaleBeat(age,duration);
  if(!b.water&&!b.wake) return;
  ctx.save();
  // 尾流和悬浮物渐退，镜头不抖，UI 不移位。
  ctx.globalAlpha*=b.water*.70;
  ctx.fillStyle='#d9faff';
  for(let i=0;i<(lowPower?12:28);i++){
    const x=(i*71+age*(8+i%4*1.4))%520-20;
    const y=79+i*53%145+6*Math.sin(age*.72+i*2);
    const fade=.24+.28*(.5+.5*Math.sin(i+age*.81));
    ctx.fillStyle=i%7===0?'#ffe2a086':'#b4e9f36e';
    ctx.globalAlpha=b.water*fade;
    ctx.fillRect(x,y,i%7===0?1.25:.7,.65);
  }
  ctx.globalAlpha=.27*b.wake;
  ctx.lineWidth=.55;
  for(let i=0;i<(lowPower?2:4);i++){
    const x=b.x-225-i*25, y=123+i*20+5*Math.sin(age*.9+i);
    ctx.strokeStyle=i%2?'#79c7d38e':'#c0f0f395';
    ctx.beginPath();
    ctx.moveTo(x-56,y+3);ctx.quadraticCurveTo(x-13,y-13,x+39,y);ctx.stroke();
  }
  ctx.restore();
}
// drawBackdrop 在远景鱼群和光柱之前回调；沿用石拱/洞口的遮挡轮廓。
function drawDeepWhale(){
  if(visit?.id!==0) return;
  const {age,duration}=visit;
  const b=whaleBeat(age,duration);
  ctx.save();
  ctx.clip(WORLD.openWater,'evenodd');
  ctx.globalAlpha=Math.min(1,age/1.5,(duration-age)/1.5);
  drawWhalePass(SP.guests.whale,age,duration);
  drawWhaleWake(age,duration);
  // 雾在鲸身之后合成、所有鱼群之前。两道大范围柔雾取代发白的硬遮罩。
  ctx.globalAlpha*=b.veil*.74;
  const cold=light.night>.5 || WORLD.sceneId==='D';
  wash(b.x+22,117,265,91,cold?'#315b879b':'#4c91a591');
  wash(b.x-32+10*Math.sin(age*.2),151,225,45,cold?'#24526e65':'#6faeac73');
  ctx.restore();
}
function drawVisitWater(){
  const {id,age,duration}=visit;
  if(id===0){drawWhaleShadow(age,duration);return;}
  const tint=[null,'#00465970','#07336577','#00675751',null,'#001332db'][id];
  if(!tint)return;
  ctx.save();ctx.globalAlpha=Math.min(1,age/2,(duration-age)/2);
  ctx.fillStyle=tint;ctx.fillRect(0,0,480,270);
  if(id===5)wash(100,25,176,80,'#3581df68');
  else wash(87,24,144,152,id===2?'#eaffff44':'#ffcf757a');
  ctx.restore();
}
function bubbleRing(age){
  ctx.save();ctx.translate(183,132);ctx.rotate(-.56);
  for(let i=0;i<42;i++){
    const a=i*2.4+age*.13;
    const r=i<22?4+9*(.5+.5*Math.sin(i*2.7)):1+i%3;
    const x=(49+i%5*2)*Math.cos(a),y=(83+i%7)*Math.sin(a);
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    for(const [stop,c] of [[0,'#9acfff03'],[.67,'#77ceff38'],[.93,'#ffe2a485'],[1,'#ffffdded']])g.addColorStop(stop,c);
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=g;ctx.fill();
    wash(x-r*.25,y-r*.75,r*.6,r*.35,'#fffcebff');
    wash(x+r*.21,y+r*.74,r*.49,r*.21,'#ffb35cff');
  }
  ctx.restore();
}
function drawOcean(front) {
  if(!visit) return;
  const {id,age,duration,paid}=visit;
  const u=age/duration, wave=Math.sin(age*2);
  const alpha=Math.min(1,age/1.5,(duration-age)/1.5);
  const path=(d,color)=>{ctx.fillStyle=color;ctx.fill(new Path2D(d));};
  const oval=(x,y,a,b,color)=>{
    ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,a,b,0,0,Math.PI*2);ctx.fill();
  };
  ctx.save();
  ctx.globalAlpha=alpha;
  const art=SP.guests;
  if(!front && id===2){
    for(let i=lowPower?34:70;i>=0;i--){
      const v=(u+i*.391)%1;
      const big=i<5, size=i===0?114:big?33+i*7:5+i%9;
      const x=i===0?825*u-115:640*v-80;
      const y=i===0?187-u*158:118+42*Math.sin(v*5+i%2*2)+i%6*4-v*51;
      const beat=Math.sin(age*2.3+i);
      ctx.save();ctx.translate(x,y);ctx.rotate(.44);
      ctx.globalAlpha*=big?.92:.28+i%4*.085;
      ctx.scale(1+.046*beat,1-.045*beat);
      ctx.drawImage(art.jelly,-size/2,-size/2,size,size*1.04);
      ctx.restore();
    }
  }else if(front && id===1){
    if(!paid)bubbleRing(age);
    ctx.translate(...dolphinPosition());ctx.rotate(.075*Math.sin(age*.82));
    ctx.drawImage(art.dolphin,-85,-83,170,167);
    if(!paid)txt('轻点海豚',0,80,{align:'center',color:'#ffe294'});
  }else if(front && id===3){
    const open=Math.min(1,u*2.5,(1-u)*4);
    wash(244,223,128,31,'#ffb550d9');
    oval(253,224,63,9,'#46291366');
    const s=art.shell;
    ctx.drawImage(s,0,0,464,220,189,181-open*55,116,open*55);
    ctx.drawImage(s,0,220,464,203,189,181,116,51);
    wash(244,198,36,33,'#ffebaa88');
    for(let i=0;i<13;i++){
      const a=(i*.37+age*.24)%1;
      const x=244+30*Math.sin(i*7+a),y=192-a*58;
      ctx.globalAlpha=alpha*open*Math.sin(a*Math.PI);
      wash(x,y,6,6,'#ffdc80cc');
      oval(x,y,.55,2,'#fffad3');oval(x,y,2,.55,'#fffad3');
    }
  } else if(front && id===4) {
    for(let i=0;i<28;i++)oval(((age*56+i*91)%560)-40,44+i*67%182,5+i%10,.6,'#d5ffff75');
  } else if(front && id===5) {
    ctx.fillStyle='#00143c66';ctx.fillRect(0,0,480,270);
    ctx.globalCompositeOperation='lighter';
    function mote(x,y,i){
      const r=.44+.23*Math.sin(age*3+i);
      oval(x,y,r*5,r*4,'#0e8cff19');oval(x,y,r,r,'#6cefff');
    }
    for(let i=0;i<(lowPower?110:330);i++){
      const x=(i*79+age*6)%480;
      mote(x,201+19*Math.sin(x*.017+i%3+age*.25)+5*Math.cos(i*34),i);
    }
    for(const f of state.fish){
      const line=visit.trails.get(f.uid);
      if(!line||f.dead)continue;
      line.forEach(([x,y],j)=>{
        ctx.globalAlpha=alpha*(1-j/36);
        for(let k=0;k<(lowPower?1:3);k++){
          const a=j*18+k*7;
          mote(x+4*Math.sin(a),y+(2+j*.28)*Math.cos(a*4+age*.7),a);
        }
      });
    }
  } else if(front && id===6) {
    ctx.translate(-28+536*u,220+Math.sin(age*9)*1.5);
    for(let i=-1;i<=2;i++)oval(i*7,3+2*Math.sin(age*10+i),3,6,'#d76546');
    oval(-5,-7,15,14,'#efbd74');
    path('M-19 -5 Q-13 -25 1 -14 Q11 -2 -4 0 Q-16 -1 -8 -11 Q-2 -15 1 -6 Q-6 -13 -6 -5 Q4 0 1 -11 Q-9 -21 -19 -5','#935339');
    oval(10,-2,10,7,'#f57b44');oval(22,-4,6,4,'#ff9657');
    for(const x of [9,16]){oval(x,-11,3,4,'#fff5cc');oval(x+1,-11,1.5,2,'#302e41');}
  }
  ctx.restore();
  if(front){
    ctx.save();ctx.globalAlpha=alpha;
    if(id===0){
      drawWhaleCaption(age,duration);
      ctx.restore();return;
    }
    const bar=ctx.createLinearGradient(170,0,310,0);
    bar.addColorStop(0,'#00263300');bar.addColorStop(.5,'#002031bb');bar.addColorStop(1,'#00263300');
    ctx.fillStyle=bar;ctx.fillRect(170,30,140,19);
    ctx.fillStyle='#ffdf9866';
    for(const y of [30,49])ctx.fillRect(188,y,104,.4);
    txt('◇  '+encounters[id][0]+'  ◇',240,33,{align:'center',size:12,color:'#fff0be'});
    ctx.restore();
  }
}

function drawWhaleCaption(age,duration){
  const u=age/duration;
  const opening=1-whaleEase(.14,.22,u), closing=whaleEase(.76,.86,u);
  const line=opening>.5?'水面暗了下来':closing>.5?'鲸影远去':'鱼群吐币 ×2';
  const bar=ctx.createLinearGradient(138,0,342,0);
  bar.addColorStop(0,'#09253500');bar.addColorStop(.5,'#091f31e0');bar.addColorStop(1,'#09253500');
  ctx.fillStyle=bar;ctx.fillRect(138,30,204,29);
  ctx.fillStyle='#ffe1a599';
  ctx.fillRect(167,30,146,.5);ctx.fillRect(182,58,116,.5);
  txt('◇  巨鲸过境  ◇',240,32,{align:'center',size:13,color:'#ffe6a6'});
  txt(line,240,47,{align:'center',size:9,color:'#c6e9e8'});
}

function recordFish(s,f) {
  const entry={uid:f.uid,species:f.species,nickname:String(f.nickname??'').slice(0,NICK_MAX),quality:f.quality,
    parents:(f.parents||[]).slice(),genes:{...f.genes}};
  const index=s.family.findIndex(o=>o.uid===f.uid);
  if(index<0) s.family.push(entry); else s.family[index]=entry;
  if(f.species==='betta' && f.genes && !s.strains.includes(f.genes.strain)) s.strains.push(f.genes.strain);
  // 长期挂机时把家谱裁回上限。优先留下在养、寄养和它们的双亲；
  // 若这些记录本身已经超过 600，仍从最旧的开始整批删到上限内。
  if(s.family.length>600) {
    const keep=new Set([...s.fish,...s.reserve].flatMap(o=>[o.uid,...(o.parents||[])]));
    const budget=s.family.length;
    let guard=0;
    while(s.family.length>600 && guard++<budget) {
      let old=s.family.findIndex(o=>!keep.has(o.uid));
      if(old<0) old=0;
      s.family.splice(old,1);
    }
  }
}
function restoreBook(s,d) {
  s.ocean=oceanLog(d.ocean);
  s.family=[];
  s.strains=habitat.strains.filter(k=>Array.isArray(d.strains)&&d.strains.includes(k));
  if(!Array.isArray(d.family)) return;
  for(const f of d.family.slice(-600)) {
    if(!f || typeof f.uid!=='string' || !Object.hasOwn(SPECIES,f.species))continue;
    recordFish(s,{uid:f.uid,species:f.species,nickname:String(f.nickname||SPECIES[f.species].name).slice(0,NICK_MAX),
      quality:normalizeQuality(f.quality,f.species),genes:habitat.genes(f.genes),
      parents:Array.isArray(f.parents)?f.parents.filter(p=>typeof p==='string').slice(0,2):[]});
  }
}
let bookTab=0, familyIndex=0, childPage=0;
function bookAction(action) {
  const n=state.family.length;
  if(!Number.isFinite(familyIndex)) familyIndex=0;
  if(action==='open'){
    ui.modal='book';ui.tappedFish=null;ui.menu=null;bookTab=0;
    familyIndex=n?n-1:0;
    acknowledgeBook(0);
  } else if(action.startsWith('tab')) {
    const tab=Number(action.slice(3));
    bookTab=Number.isFinite(tab)?tab:0;
    acknowledgeBook(bookTab);
  }
  else if(action==='children'){childPage++;return;}
  else if(n&&action==='prev') familyIndex=(familyIndex%n+n-1)%n;
  else if(n&&action==='next') familyIndex=(familyIndex%n+1)%n;
  else if(n&&action.startsWith('fish')) {
    const i=Number(action.slice(4));
    if(Number.isFinite(i)) familyIndex=((i%n)+n)%n;
  }
  else familyIndex=n?Math.min(familyIndex,n-1):0;
  childPage=0;
}
function drawBook() {
  ctx.fillStyle='#021322a8';ctx.fillRect(0,0,W,H);
  panel(40,8,400,254,{fill:'#082536',border:'#04111c',cut:5});
  const text=(s,x,y,color='#d5e9e8',size=12,align='left')=>txt(s,x,y,{color,size,align,shadow:false});
  const gold='#ffda88', mint='#8fe3cd';
  text('海洋图鉴',55,22,gold,16);
  ['奇遇','斗鱼','家谱','陪伴'].forEach((label,i)=>{
    drawTab('book:tab'+i,141+i*62,18,58,label,bookTab===i);
    if(bookTabUnread(i)){
      ctx.fillStyle='#ff5d6c';
      ctx.beginPath();ctx.arc(141+i*62+52,16,2.5,0,Math.PI*2);ctx.fill();
    }
  });
  drawTab('modal:close',392,18,32,'×',false);
  function portrait(f,x,y,maxW,maxH){
    const sp=SP.FISH[f.species],scale=Math.min(maxW/sp.w,maxH/sp.h);
    if (f.species==='betta') {
      const w=sp.w*scale, h=sp.h*scale;
      sp.drawPreview(ctx,t,x-w/2,y-h/2,w,h,f.genes);
      return;
    }
    const frame=(sp.variant?.(f.genes.koi)||sp.frames)[Math.floor(t*.6*sp.frames.length)%sp.frames.length];
    ctx.drawImage(habitat.paint(frame,f.genes),x-sp.w*scale/2,y-sp.h*scale/2,sp.w*scale,sp.h*scale);
  }
  if(bookTab===3) return drawCompanions(text,portrait);
  if(bookTab===0) {
    const o=state.ocean;
    text('已遇见 '+o.counts.filter(Boolean).length+' / 7',57,49,mint);
    text('珍珠  × '+o.pearls,421,49,gold,13,'right');
    encounters.forEach(([name,desc],i)=>{
      const y=70+i*25;
      if(i%2===0 || visit?.id===i) pxRect(51,y,377,23,visit?.id===i?'#286562':'#123447',3);
      text(name,58,y+5,o.counts[i]?gold:'#97acba',13);
      text(desc,134,y+6,'#d6e5ee',11);
      text('×'+o.counts[i],418,y+5,mint,12,'right');
    });
  } else if(bookTab===1) {
    text('已收藏 '+state.strains.length+' / 6',56,47,mint);
    text('购买或繁殖斗鱼解锁 · 品质独立',420,47,gold,12,'right');
    habitat.strains.forEach((strain,i)=>{
      const x=55+i%3*125,y=66+Math.floor(i/3)*78, found=state.strains.includes(strain);
      craft.card(ctx,x,y,119,73,false,found);
      portrait({species:'betta',genes:habitat.genes({strain})},x+60,y+27,92,49);
      text(strain+' · '+(found?'已收藏':'未发现'),x+60,y+53,found?gold:'#a3bdce',12,'center');
    });
    text('双亲各传一个色系，隐藏色可隔代显现，也可能出现新变异。',240,230,mint,12,'center');
  } else {
    const list=state.family,f=list[familyIndex];
    if(!f){text('暂无记录',240,120,mint,14,'center');return;}
    const location=state.reserve.some(o=>o.uid===f.uid)?'寄养':state.fish.some(o=>o.uid===f.uid&&!o.dead)?'主缸':'历史';
    portrait(f,99,81,82,53);
    text(f.nickname+' · '+SPECIES[f.species].name+' · '+location,154,51,gold,14);
    text((qualityOf(f).name?qualityOf(f).name+'品质 · ':'')+(habitat.describe(f)||'原色')+' · '+f.genes.temper,154,74,mint);
    text(f.species==='koi'?'锦鲤 · 不参与繁殖':'携带 '+(f.species==='betta'?f.genes.hidden+' / ':'')+f.genes.hiddenColor+' · 体型 '+Math.round(f.genes.size*100)+'%',154,95);
    function relative(uid,x,y,w) {
      const i=list.findIndex(o=>o.uid===uid),o=list[i];
      if(!o){text('记录缺失',x,y+3);return;}
      drawTab('book:fish'+i,x,y,w,o.nickname.slice(0,5)+' #'+(i+1),false);
    }
    text('双亲',56,125,gold);
    if(!f.parents.length)text('初始或购入，暂无双亲记录',111,125);
    f.parents.forEach((uid,i)=>relative(uid,110+i*155,120,146));
    const kids=list.filter(o=>o.parents.includes(f.uid));
    text('子代 '+kids.length,56,156,gold);
    if(kids.length>4)drawTab('book:children',315,151,101,'换一组 ›',false);
    const start=4*(childPage%Math.max(1,Math.ceil(kids.length/4)));
    kids.slice(start,start+4).forEach((o,i)=>relative(o.uid,55+i%2*185,175+23*Math.floor(i/2),178));
    drawTab('book:prev',55,229,92,'‹ 上一条',false);
    text('#'+(familyIndex+1)+' / '+list.length,240,232,gold,13,'center');
    drawTab('book:next',328,229,92,'下一条 ›',false);
  }
}
