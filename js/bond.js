'use strict';
const BONDS = [
  [0,'陌生','靠近时会稍稍游开'],
  [10,'熟悉','有时会主动游过来打招呼'],
  [30,'亲近','会跟着你的指尖或鼠标游动'],
  [60,'喜爱','靠近时会蹭玻璃、吐爱心'],
  [100,'挚友','解锁心形徽记和专属八字舞'],
];
const bondStage=f=>BONDS.findLastIndex(([min])=>f.bond>=min);
const bondLabel=f=>BONDS[bondStage(f)][1]+' '+f.bond;
const REUNION_MS=30*60*1000;
let pendingDrop=null, knock=null, pointerAt=-Infinity, companionId=null;
function bondData(raw) {
  const now=Date.now();
  return {
    bond:sanitizeInt(raw.bond,0,100,0),
    lastContact:sanitizeInt(raw.lastContact,0,now,0),
    petAt:sanitizeInt(raw.petAt,0,now,0),
    fedAt:sanitizeInt(raw.fedAt,0,now,0),
  };
}
function interact(f,meal) {
  if(f.dead)return;
  const now=Date.now(), key=meal?'fedAt':'petAt';
  f.lastContact=now; markDirty();
  if(f.bond>=100 || (f[key] && now-f[key]<(meal?60000:10000)))return;
  f[key]=now;
  const before=bondStage(f), points=Math.min(meal?5:3,100-f.bond);
  f.bond+=points;
  addFloat(f.x,f.y-47,'♥ +'+points,'#ffabc8');
  if(before!==bondStage(f)){
    addToast(f.nickname+' · '+BONDS[bondStage(f)][1]+'  '+BONDS[bondStage(f)][2],3.2);
    saveNow();
  }
}
function isSecondTap(p){
  return pendingDrop && performance.now()-pendingDrop.time<=300 && Math.hypot(p.x-pendingDrop.x,p.y-pendingDrop.y)<22;
}
function glassClick(p) {
  const now=performance.now();
  if(isSecondTap(p)) {
    pendingDrop=null;
    knock={x:p.x,y:p.y,at:t};
    for(const f of state.fish){
      if(f.dead || Math.hypot(p.x-f.x,p.y-f.y)>155) continue;
      f.curiousUntil=t+5;
      f.retarget=0;
    }
    AUDIO.sfx('click');
    return;
  }
  flushDrop();
  pendingDrop={x:p.x,y:p.y,time:now};
}
function flushDrop() {
  if(!pendingDrop)return;
  const p=pendingDrop;
  pendingDrop=null;
  putFood(p.x,p.y);
}
function drawKnock() {
  if(!knock || t-knock.at>1)return;
  const age=t-knock.at;
  ctx.save();ctx.strokeStyle='#b7f8ff';ctx.lineWidth=1.3;ctx.globalAlpha=1-age;
  for(const r of [5,14]){
    ctx.beginPath();ctx.arc(knock.x,knock.y,r+age*34,0,Math.PI*2);ctx.stroke();
  }
  ctx.restore();
}
// 仅在闲游时改变目标点。觅食、追猎、躲避、繁殖等仍由原状态机处理。
function companionTarget(f,def) {
  if(ui.modal || ui.menu || editing)return false;
  const stage=bondStage(f);
  const aim=(x,y)=>{
    const edge=fishInset(f)+TANK_VIEW.x+4;
    f.tx=clamp(x,edge,W-edge);f.ty=clamp(y,def.yMin,def.yMax);
    f.retarget=.35;return true;
  };
  const near=mouse.inside && inTankView(mouse.x,mouse.y) && t-pointerAt<6;
  const d=Math.hypot(mouse.x-f.x,mouse.y-f.y);
  if(near && stage>0 && f.lastContact && d<155 && Date.now()-f.lastContact>=REUNION_MS){
    f.lastContact=Date.now();f.greetUntil=t+6;
    addFloat(f.x,f.y-25,'好久不见 ♥','#ffd5eb');spawnHeart(f.x,f.y-9,{size:12});markDirty();
  }
  if(knock && f.curiousUntil>t && t-knock.at<5) {
    if(stage>=4 && t-knock.at>1.2 && f.fullness>0 && !f.belly) {
      const a=(t-knock.at-1.2)*Math.PI*2/3.8;
      const edge=TANK_VIEW.x+fishInset(f)+28;
      const cx=clamp(knock.x,edge,W-edge),cy=clamp(knock.y,def.yMin+13,def.yMax-13);
      return aim(cx+24*Math.sin(a),cy+13*Math.sin(2*a));
    }
    return aim(knock.x+11*Math.cos(f.phase),knock.y+9*Math.sin(f.phase));
  }
  if(!near)return false;
  const side=f.x<mouse.x?-1:1;
  if(stage===0){
    const space=f.genes.temper==='胆小'?58:f.genes.temper==='亲人'?27:39;
    return d<space && aim(mouse.x+side*space*1.3, f.y+(f.y<mouse.y?-16:16));
  }
  if(stage===1 && !(f.greetUntil>t)){
    if(!(f.nextHello>t)){
      f.nextHello=t+rnd(7,14);
      f.helloUntil=t+(f.genes.temper==='亲人'?5:3);
    }
    if(f.helloUntil<t || d>180)return false;
  }
  if(stage>=3 && d<42){
    if(!(f.nextHeart>t)){
      f.nextHeart=t+3;spawnHeart(f.x,f.y-10,{size:10});
    }
    return aim(mouse.x+side*8+Math.sin(t*3)*6,mouse.y+14*Math.sin(t*2.5+f.phase));
  }
  return aim(mouse.x+side*15,mouse.y+10*Math.sin(f.phase));
}
function drawFriend(ctx,f,x,y,w,h){
  if(f.bond<100)return;
  const nose=typeof fishNose==='function'?fishNose(f):f.facing;
  ctx.save();ctx.translate(x-nose*w*.31,y-h*.31+Math.sin(t*3+f.phase)*1.3);
  ctx.scale(.75,.75);ctx.fillStyle='#ff8ebc';ctx.strokeStyle='#fff1b6';ctx.lineWidth=1.4;
  ctx.beginPath();ctx.moveTo(0,5);ctx.bezierCurveTo(-11,-2,-4,-9,0,-4);
  ctx.bezierCurveTo(4,-9,11,-2,0,5);ctx.fill();ctx.stroke();ctx.restore();
}
function daysTogether(born,now=Date.now()){
  const day=d=>Date.UTC(d.getFullYear(),d.getMonth(),d.getDate());
  return Math.max(1,1+(day(new Date(now))-day(new Date(born)))/86400000);
}
function companions(){return [...state.fish,...state.reserve].filter(f=>!f.dead);}
function renameCompanion(f,raw){
  const name=raw.trim().replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim();
  if(!companions().includes(f) || !name || name.length>NICK_MAX)return false;
  f.nickname=name;recordFish(state,f);markDirty();saveNow();return true;
}
function editNickname(f){
  const dlg=document.createElement('dialog');
  dlg.className='fish-name';
  dlg.innerHTML=`<form><label>给小鱼取名（最多 ${NICK_MAX} 个字）<input maxlength="${NICK_MAX}" required autocomplete="off"></label><div><button type="button">取消</button><button type="submit">保存</button></div></form>`;
  const input=dlg.querySelector('input');
  input.value=f.nickname;
  dlg.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    if(!companions().includes(f)){dlg.close();return;}
    if(renameCompanion(f,input.value))dlg.close();
    else {input.setCustomValidity(`请输入 1 至 ${NICK_MAX} 个字`);input.reportValidity();}
  };
  input.oninput=()=>input.setCustomValidity('');
  dlg.querySelector('button').onclick=()=>dlg.close();
  dlg.onclose=()=>dlg.remove();
  dlg.onkeydown=e=>e.stopPropagation();
  (document.fullscreenElement||document.body).appendChild(dlg);
  dlg.showModal();input.focus();input.select();
}
function companionAction(action){
  const list=companions();
  if(!list.length)return;
  const i=Math.max(0,list.findIndex(f=>f.uid===companionId));
  if(action==='rename')return editNickname(list[i]);
  companionId=list[(i+list.length+(action==='back'?-1:1))%list.length].uid;
}
function drawCompanions(text,portrait){
  const list=companions(),i=Math.max(0,list.findIndex(f=>f.uid===companionId));
  const f=list[i],pink='#ffb1cd',gold='#ffe09b',mint='#96e5ce';
  if(!f){text('鱼缸和寄养处暂时没有小鱼',240,126,mint,14,'center');return;}
  companionId=f.uid;
  const level=bondStage(f),date=new Date(f.born);
  const stamp=[date.getFullYear(),date.getMonth()+1,date.getDate()].join('.');
  const now=new Date();
  const anniversary=now.getFullYear()>date.getFullYear() && now.getMonth()===date.getMonth() && now.getDate()===date.getDate();
  craft.card(ctx,55,51,97,75,false,level===4);
  portrait(f,104,88,84,64);
  text(f.nickname,164,53,gold,16);
  drawTab('pal:rename',352,50,69,'改名',false);
  text(SPECIES[f.species].name+' · '+f.genes.temper+' · '+(state.reserve.includes(f)?'寄养':'主缸'),165,78,mint);
  text((anniversary?'♥ 纪念日 ':'相遇于 ')+stamp+'  ·  陪伴第 '+daysTogether(f.born)+' 天',165,101,anniversary?pink:'#d6e9ef');
  text('♥ '+BONDS[level][1]+'   '+f.bond+' / 100',57,135,pink,14);
  text(level===4?'已解锁挚友徽记':'距离'+BONDS[level+1][1]+'还差 '+(BONDS[level+1][0]-f.bond),420,136,gold,12,'right');
  pxRect(56,156,365,7,'#21455b',2);
  if(f.bond)pxRect(56,156,3.65*f.bond,7,'#f688aa',2);
  text(BONDS[level][2],240,173,mint,13,'center');
  text('摸头 +3 / 10 秒 · 手喂 +5 / 分钟 · 双击空白玻璃召唤',240,198,'#c1d5df',12,'center');
  drawTab('pal:back',55,226,90,'‹ 上一条',false);
  text((i+1)+' / '+list.length,240,230,gold,13,'center');
  drawTab('pal:next',330,226,90,'下一条 ›',false);
}
