'use strict';
// 奇遇只使用游戏时钟。奖励在触发点结算，图鉴保留发现记录。
const encounters = [
  ['巨鲸过境','巨鲸经过时，鱼群吐币翻倍',36],
  ['海豚拜访','轻点探头的海豚，领取 15 枚金币',28],
  ['水母迁徙','发光水母结队经过，自动记录',32],
  ['珍珠诞生','贝壳张开后，收藏一颗珍珠',20],
  ['海流来袭','水草和鱼群顺流而动，补充 4 份鱼食',24],
  ['蓝眼泪','夜间限定，白天模式暂停出现',45],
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
      const pool=encounters.map((_,i)=>i).filter(i=>i!==state.ocean.last && (i!==5 || isNightTime()));
      beginVisit(pick(pool));
    }
    return;
  }
  const v=visit;
  v.age+=dt;
  if(!v.paid && v.age>=v.duration*.45) {
    if(v.id===3) {
      state.ocean.pearls++; v.paid=true;
      addFloat(330,188,'珍珠 +1','#fff8cd'); markDirty();
    } else if(v.id===6) {
      spawnCoin(214,206,Math.floor(rnd(3,11))); v.paid=true;
    }
  }
  if(v.age>=v.duration || (v.id===5 && !isNightTime())) visit=null;
}
function tideStrength() {
  return visit?.id===4 ? Math.sin(Math.PI*visit.age/visit.duration) : 0;
}
function dolphinPosition() {
  return [506-76*Math.min(1,visit.age/3,(visit.duration-visit.age)/3),102+7*Math.sin(visit.age*1.6)];
}
function greetDolphin(p) {
  if(visit?.id!==1 || visit.paid) return false;
  const [x,y]=dolphinPosition();
  if(Math.hypot(p.x-x,p.y-y)>35) return false;
  visit.paid=true;
  spawnCoin(x,y,15); saveNow(); return true;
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
  if(!front && id===0) {
    ctx.translate(-110+800*u,99+11*Math.sin(6*u));
    ctx.rotate(-.06+.04*wave);
    ctx.globalAlpha*=.56;
    const ink='#103957';
    ctx.save();ctx.translate(-107,0);ctx.rotate(.22*Math.sin(age*1.2));
    path('M8 2 Q-12 -20 -53 -20 Q-42 -4 -22 4 Q-35 10 -40 24 Q-12 22 8 2',ink);
    ctx.restore();
    path('M-120 0 Q-65 -9 -43 -19 L-54 -29 Q-39 -29 -27 -23 C42 -47 122 -28 117 3 Q115 39 39 36 Q-14 37 -78 10 L-120 5Z',ink);
    path('M116 7 Q71 20 15 19 Q64 49 108 22Z','#4b8195');
    path('M29 14 Q-4 22 -39 60 Q4 56 48 19Z','#123652');
    oval(79,0,2,1.6,'#9fc6ce');
    for(let i=0;i<10;i++)oval(-60-i*11,18*Math.sin(i+age),1.6,1.6,'#a9ecf7');
  } else if(!front && id===2) {
    const jelly=SP.FISH.jelly;
    ctx.shadowColor='#84edff';ctx.shadowBlur=10;
    for(let i=0;i<11;i++){
      const size=16+(i*13)%22;
      ctx.globalAlpha=alpha*(.45+.17*(i%3));
      ctx.drawImage(jelly.frames[Math.floor(age*5+i)%16],-224+u*740+i*18,
        56+(i*47)%126+8*Math.sin(age+i),size,size*1.3);
    }
  } else if(front && id===1) {
    ctx.translate(...dolphinPosition());ctx.rotate(.13*wave);
    path('M-33 -3 Q-26 -24 8 -17 Q23 -33 33 -29 L28 -15 Q48 -12 69 17 L61 31 Q26 10 1 13 Q-19 13 -31 4 Q-51 4 -49 -2Z','#539cc1');
    path('M-46 1 Q-23 4 -13 1 Q7 11 39 8 Q-6 24 -29 5Z','#d2f6f3');
    path('M5 6 Q7 21 34 24 L21 7Z','#336f99');
    path('M-28 -8 Q-17 -20 6 -13 Q-12 -14 -28 -8','#aae1ef');
    oval(-15,-5,3.4,3.4,'#12273e');oval(-16,-6,1,1,'white');
    if(!paid)txt('点我',0,-42,{align:'center',color:'#ffe294'});
  } else if(front && id===3) {
    ctx.translate(330,218);
    const open=Math.min(1,u*2.5,(1-u)*4);
    oval(0,5,30,6,'#21374988');
    ctx.save();ctx.scale(1,open);
    path('M-22 0 Q-33 -18 -18 -20 Q-12 -31 0 -26 Q13 -31 18 -20 Q33 -18 22 0Z','#ea979c');
    for(let i=-2;i<=2;i++)path('M0 0L'+(i*10)+' -19L'+(i*9+3)+' -20Z','#ffdbbd');
    ctx.restore();
    ctx.shadowColor='#fff1d0';ctx.shadowBlur=10;
    oval(0,-10*open,8*open,8*open,'#fdf3d8');oval(-2,-13*open,3*open,3*open,'white');
    ctx.shadowBlur=0;path('M-26 -3 Q0 22 26 -3Z','#c87581');oval(0,-3,26,3,'#f9b7a8');
  } else if(front && id===4) {
    for(let i=0;i<28;i++)oval(((age*56+i*91)%560)-40,44+i*67%182,5+i%10,.6,'#d5ffff75');
  } else if(front && id===5) {
    ctx.globalCompositeOperation='lighter';
    for(let i=0;i<(lowPower?80:175);i++){
      const x=(i*79+age*(3+i%6))%480,y=42+i*113%190+10*Math.sin(age+i);
      const r=1.1+.9*Math.sin(i*7+age*1.7);
      oval(x,y,r*4,r*3,'#087bd322');oval(x,y,r*1.8,r*1.8,'#068fff55');oval(x,y,r,r,'#53eeff');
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
    const frame=sp.frames[Math.floor(t*6)%sp.frames.length];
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
    text(qualityOf(f).name+'品质 · '+(habitat.describe(f)||'原色')+' · '+f.genes.temper,154,74,mint);
    text('携带 '+(f.species==='betta'?f.genes.hidden+' / ':'')+f.genes.hiddenColor+' · 体型 '+Math.round(f.genes.size*100)+'%',154,95);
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
