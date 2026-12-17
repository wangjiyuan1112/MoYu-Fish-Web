'use strict';
// 晴海绘卷：以鱼体局部坐标制作动画，运动周期可随速度变化。
window.AQSprites = (() => {
  function newCanvas(w,h) {
    const c=document.createElement('canvas');
    c.width=w; c.height=h;
    return c;
  }
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const sizes={
    clown:[30,20], blue:[30,20], yellow:[28,22], butterfly:[24,26], angel:[26,30],
    puffer:[26,24], seahorse:[20,26], jelly:[20,26], mandarin:[26,20], ray:[36,22],
    turtle:[38,26], mermaid:[24,38], lionfish:[34,28], parrot:[32,24], lantern:[28,26],
    eel:[44,18], sunfish:[42,36]
  };
  const FISH={};
  const cycle=Array.from({length:16},(_,i)=>Math.sin(i*Math.PI/8));
  const colors={
    butterfly:['#ffdb62','#c77b28','#fff4c8'], angel:['#69c4e0','#344782','#ffcb63'],
    lionfish:['#d45635','#742d32','#ffebbe'], mandarin:['#31bba9','#234682','#ff932e'],
    parrot:['#44cdae','#216587','#f36e71'], lantern:['#6451a1','#29294f','#79ffec'],
    sunfish:['#91bac6','#405975','#d7e9e1'], puffer:['#efb953','#ac6635','#ffedc5']
  };
  // 各物种独立轮廓。胸鳍相对尾鳍滞后四分之一周期。
  function draw(id,c,b,p,puff) {
    const fill=(color,d)=>{ c.fillStyle=color; c.fill(new Path2D(d)); };
    const line=(color,width,d)=>{c.strokeStyle=color;c.lineWidth=width;c.stroke(new Path2D(d));};
    const dot=(x,y,r,col)=>{c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=col;c.fill();};
    const eye=(x,y,r=4)=>{
      dot(x,y,r+1.5,'#ffd489');dot(x,y,r,'#172337');dot(x+1,y-1,r*.34,'#fff9d5');
    };
    c.lineJoin=c.lineCap='round';
    if(id==='jelly'){
      for(let i=0;i<7;i++){
        const x=23+i*9, tip=79+17*Math.sin(i*1.6)+3*b;
        line(i%2?'#b9a7fb':'#ffbadf',i%2?3:1.6,`M${x} 40 q${12*p} 16 ${6*b} 25 T${x-7*b} ${tip}`);
      }
      c.translate(50,44);c.scale(1-.12*b,1+.12*b);
      fill('#bba0f4cf','M-44 1Q-43 -39 0 -39Q41 -39 44 1Q26 18 0 9Q-31 16 -44 1');
      fill('#f5d9ffbf','M-38 -10Q-25 -42 13 -34L-4 -29 -18 -13Z');
      line('#fddeff',3,'M-42 2Q-32 -8 -20 3Q-10 11 0 2T20 3T42 2');
      return;
    }
    if(id==='eel'){
      const spine=`M4 ${59+b*28} Q20 ${27+p*21} 42 ${54-b*19}T84 47`;
      line('#1b3548',18,spine);line('#448b91',12,spine);line('#c7ef68',3,spine);
      fill('#336776','M64 45L76 27 90 29 99 46 95 62 77 66 64 55Z');
      fill('#8cd6bd','M72 39L78 28 92 32 95 38Z');eye(89,42,3);
      return;
    }
    if(id==='ray'){
      line('#30466a',4,`M49 47Q20 ${55+p*25} 1 ${38+b*27}`);
      fill('#273c68',`M20 46L43 ${15+b*13} 65 ${4+b*4} 79 37 99 50 69 67 53 ${85+b*11}Z`);
      fill('#608fbb',`M20 46L65 ${4+b*4} 61 35 98 50 65 54 53 ${85+b*11}Z`);
      fill('#a7d3ed','M28 47L61 35 50 47 79 53 62 56Z');
      for(let i=0;i<6;i++)dot(44+i*5,38+i%2*9,1.6,'#cee5eb');
      eye(80,44,3);return;
    }
    if(id==='seahorse'){
      line('#e59336',12,`M62 26Q22 32 49 60C${78+b*8} 94 23 103 28 78Q33 68 43 77`);
      fill('#ffe373','M45 32L58 43 57 59 44 67 38 49Z');
      fill('#e87031',`M39 35L${13+p*9} 28 25 50 40 57Z`);
      fill('#ffc453','M34 19L40 4 50 12 65 7 77 21 76 29 96 35 94 41 65 35 44 31Z');
      eye(67,23,5);return;
    }
    if(id==='turtle'){
      fill('#368470',`M55 53L24 ${80+b*12} 11 ${74+b*12} 21 50 38 31 27 ${14+b*9} 47 22Z`);
      fill('#8cbb6f','M62 42L82 31 97 38 99 53 91 61 67 59 53 72 10 58Z');
      fill('#244e4d','M6 53L15 31 39 16 57 21 73 39 78 56 45 66 12 61Z');
      fill('#6d9150','M11 49L19 31 33 25 28 45ZM32 46L37 22 53 24 61 41 47 53ZM52 56L65 42 74 55Z');
      fill('#53a486',`M67 50L83 ${79+p*13} 72 ${84+p*12} 53 61Z`);
      eye(89,43,3);return;
    }
    if(id==='mermaid'){
      fill('#963948','M64 7Q24 -2 20 34L4 47Q20 55 52 45L79 25Z');
      fill('#3cc8b1',`M47 50C65 62 ${45+10*b} 78 26 81L${11+9*p} 98 6 82 9 68 24 77 34 63 31 49Z`);
      fill('#f5bb87','M42 16Q65 4 76 21Q83 34 59 36L57 51 39 51 43 33Z');
      fill('#b14b4b','M33 32Q20 2 62 5L78 19 57 14Z');
      fill('#167c89','M36 38L62 37 61 55 35 58Z');
      fill('#ffde6d','M36 49H62V52H36Z');eye(68,24,2.5);return;
    }
    const [body,dark,bright]=colors[id];
    if(id==='lionfish'){
      for(let i=0;i<9;i++){
        const u=24+i*6;
        fill(i%2?dark:bright,`M${u} 40L${u-18+b*4} ${3+Math.abs(i-5)*3}L${u+6} 38Z`);
      }
    }
    if(id==='angel'||id==='sunfish')
      fill(dark,`M28 48L${33+6*b} 1 56 8 75 48 51 93 ${33+7*b} 99Z`);
    if(id==='lantern'){
      line('#e0ae88',2,'M60 32Q75 -9 90 13');
      dot(91,14,10,'#65ffe74a');dot(91,14,5,bright);
    }
    fill(dark,`M32 48L${5+4*p} ${24+b*11} 9 51 3 ${78+b*10} 32 59Z`);
    fill(bright,`M29 50L6 ${30+b*11} 11 51 5 ${72+b*10}Z`);
    const outline=puff?'M8 52Q10 3 52 3Q96 4 98 53Q96 96 52 97Q8 96 8 52':
      id==='puffer'?'M14 54Q36 0 78 28Q100 42 94 63Q65 96 29 71Z':
      id==='sunfish'?'M24 23L61 14 86 29 99 56 87 74 61 82 23 71Z':
      'M18 50L35 25 56 18 73 22 86 38 98 52 87 66 64 79 39 76 19 57Z';
    fill(body,outline);
    c.save();c.clip(new Path2D(outline));
    fill(dark,'M0 60L48 54 66 62 99 53 98 97 14 99Z');
    fill('#fff2b65e','M13 51L40 12 85 10 94 40 56 30Z');
    if(id==='parrot')fill(bright,'M64 12L85 33 77 47 98 57 94 69 55 38 34 47 53 23Z');
    if(id==='puffer')fill(bright,'M4 55Q56 71 99 53V100H4Z');
    if(['angel','butterfly','lionfish'].includes(id)){
      for(let i=26;i<78;i+=id==='lionfish'?11:22)
        fill(id==='lionfish'?bright:'#203249',`M${i} 5h9l-7 47 9 40h-8l-12 -38Z`);
    }
    if(['sunfish','puffer','mandarin'].includes(id)){
      for(let i=0;i<13;i++){
        const x=26+i*17%44,y=27+i*23%32;
        dot(x,y,id==='mandarin'?5:2,id==='puffer'?dark:bright);
        if(id==='mandarin')dot(x,y,2.5,dark);
      }
    }
    c.restore();
    if(id==='lantern')fill('#fcdfb2','M72 57L79 64 82 57 86 61 97 53 86 71Z');
    if(id==='butterfly')dot(37,33,7,'#183654');
    fill(id==='lionfish'?dark:bright,`M62 49L38 ${51+p*13} 45 ${66+p*11} 59 57Z`);
    fill('#fff4cd8c',`M62 49L38 ${51+p*13} 56 54Z`);
    eye(81,43,4);
  }
  for(const [id,[w,h]] of Object.entries(sizes)){
    const fish=FISH[id]={id,w,h,head:1,upright:id==='seahorse'||id==='jelly'||id==='mermaid'};
    if(['clown','yellow','blue'].includes(id))continue;
    function frames(puff){
      return cycle.map((bend,i)=>{
        const f=newCanvas((puff?32:w)*4,(puff?32:h)*4);
        const ctx=f.getContext('2d');
        ctx.scale(f.width/100,f.height/100);
        draw(id,ctx,bend,cycle[(i+4)%cycle.length],puff);
        return f;
      });
    }
    fish.frames=frames(false);
    if(id==='puffer')fish.puff=frames(true);
  }
  // 统一缩放前先给掠食鱼保留体型差异。这里只影响显示与命中，不改变捕食等级。
  FISH.lionfish.displayScale=1.42;
  FISH.eel.displayScale=1.31;
  FISH.sunfish.displayScale=1.48;
  return {FISH,cycle,newCanvas,clamp};
})();
