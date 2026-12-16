'use strict';
// 造景以存档中的原始逻辑宽高为基准；高分辨率图层在启动时生成一次。
(() => {
  const {newCanvas}=window.AQSprites;
  const DECOR={}, ICONS={}, EXTRA={};
  function make(w,h,paint,scale=1){
    const canvas=newCanvas(w*scale,h*scale);
    canvas.logicalW=w;canvas.logicalH=h;
    const c=canvas.getContext('2d');
    c.scale(scale,scale);
    c.lineJoin=c.lineCap='round';
    const fill=(color,path)=>{c.fillStyle=color;c.fill(new Path2D(path));};
    const stroke=(color,width,path)=>{c.strokeStyle=color;c.lineWidth=width;c.stroke(new Path2D(path));};
    const oval=(x,y,a,b,color)=>{c.fillStyle=color;c.beginPath();c.ellipse(x,y,a,b,0,0,Math.PI*2);c.fill();};
    const box=(x,y,a,b,r,color)=>{c.fillStyle=color;c.beginPath();c.roundRect(x,y,a,b,r);c.fill();};
    paint({c,fill,stroke,oval,box},w,h);
    return canvas;
  }
  const decor=(w,h,paint)=>make(w,h,paint,2);
  function stone({c,fill},x,y,w,h){
    c.save();c.translate(x,y);c.scale(w/100,h/100);
    fill('#253c43','M0 93L14 33 41 3 79 16 100 87 68 99Z');
    fill('#4e6261','M0 93L14 33 41 3 79 16 66 47 31 38 18 81Z');
    fill('#344d54','M34 39L65 44 83 89 48 76 16 92Z');
    fill('#a39d75','M13 36L40 2 78 15 55 18 36 31Z');
    fill('#d9be82','M27 23L40 3 66 11 46 13Z');
    fill('#71864a','M14 36L30 22 49 25 37 32 34 44 29 35 17 50Z');
    c.restore();
  }
  function fronds({c,fill},x,y,size,red=false){
    c.save();c.translate(x,y);c.scale(size,size);
    for(let i=-3;i<=3;i++){
      const height=.48+.47*Math.cos(i*2.8)**2;
      c.save();c.rotate(i*.31);
      c.scale(.15,height);
      fill(red?'#a14442':'#237159','M0 0Q-1 -.65 0 -1Q1 -.45 0 0');
      fill(red?'#f48352':'#a5c660','M0 0Q-.94 -.73 0 -1L.12 -.5Z');
      c.restore();
    }
    c.restore();
  }
  function branch({c,stroke,oval},size,level,coral=false){
    const length=size*.34;
    const width=size*(coral ? .11 : .13);
    stroke(coral?'#963f32':'#472e2b',width,`M0 0L${-size*.05} ${-length*.6} 0 ${-length}`);
    stroke(coral?'#f88958':'#ac7143',width*.42,`M${-width*.22} 0L${-size*.085} ${-length*.6} 0 ${-length}`);
    c.translate(0,-length);
    if(!level){oval(0,0,width*.49,width*.52,coral?'#ffc17c':'#d49c66');return;}
    for(const dir of [-1,1]){
      c.save();c.rotate(dir*(dir===1 ? .68 : .39));
      branch({c,stroke,oval},size*(dir===1 ? .68 : .76),level-1,coral);
      c.restore();
    }
  }
  DECOR.coralGarden=decor(58,36,(p)=>{
    for(const [x,s] of [[14,27],[39,32],[25,38]]){
      p.c.save();p.c.translate(x,33);branch(p,s,3,true);p.c.restore();
    }
    stone(p,4,26,47,10);fronds(p,40,34,12);
  });
  DECOR.iwagumi=decor(66,50,p=>{
    stone(p,16,0,34,49);stone(p,0,22,28,28);stone(p,36,30,30,20);fronds(p,30,47,15);
  });
  for(const [id,w,h] of [['carpet',66,20],['holland',80,60],['kelpForest',34,34]]){
    const bed=decor(w,h,p=>{
      for(let j=0;j<3;j++)for(let i=0;i<8;i++){
        const size=h*(1-j*.28)*(.68+.3*Math.cos(i*2)**2);
        fronds(p,5+i*(w-10)/7,h-2,size,id==='holland'&&i%4===j);
      }
    });
    if(id==='kelpForest')EXTRA[id]=bed;else DECOR[id]=bed;
  }
  for(const [id,w,h] of [['mossTree',60,58],['bigBranch',176,124],['driftwood',76,46]]){
    DECOR[id]=decor(w,h,p=>{
      p.c.save();p.c.translate(w*.46,h*.94);p.c.rotate(id==='mossTree'?0:.51);
      branch(p,h,4);p.c.restore();
      stone(p,w*.15,h*.76,w*.55,h*.24);
      fronds(p,w*.71,h*.95,h*.26);
      if(id==='mossTree'){
        for(const [u,v,r] of [[18,24,16],[43,19,16],[27,14,18]]){
          p.oval(u,v,r,10,'#244c43');
          for(let i=0;i<14;i++)p.oval(u+Math.cos(i*2)*r*.61,v-3+Math.sin(i*4)*5,6,4,i%3?'#467952':'#91ae5b');
        }
      }
    });
  }
  DECOR.rockery=decor(140,108,p=>{
    stone(p,9,2,75,106); stone(p,69,24,55,84);
    p.fill('#58bac491','M58 29L73 26 88 92 54 96Z');
    p.fill('#def8ebad','M58 29L65 28 60 73 61 38 55 78Z');
    for(const [u,v,w,h] of [[0,62,53,45],[40,88,45,20],[80,67,57,41]])stone(p,u,v,w,h);
    for(let i=0;i<5;i++)fronds(p,19+24*i,103,18+i%2*10);
  });
  // 沉没的勘探机，保持旧造景标识与摆放尺寸。
  DECOR.gundam=decor(112,100,p=>{
    const {c,fill,box,oval}=p;
    c.save();c.translate(53,53);c.rotate(.27);
    fill('#324958','M-40 28L-36 -6 -18 -14 17 -14 43 -3 49 30 26 39 -25 40Z');
    fill('#b0b5a4','M-43 19L-40 -9 -26 -15 -17 5 -26 23ZM23 14L16 -6 34 -10 47 4 39 27Z');
    fill('#e2d6b8','M-26 -9L-22 -33 -8 -42 15 -39 27 -18 19 6 5 16 -17 8Z');
    fill('#526478','M-26 -9L-15 -23 14 -21 26 -11 16 2 -16 0Z');
    box(-14,-17,28,10,5,'#183945');oval(2,-12,6,4,'#67eed1');
    fill('#ab4836','M-15 16L11 17 3 28 -14 24Z');
    c.restore();stone(p,0,56,42,43);stone(p,53,77,58,23);
    fronds(p,82,93,42);fronds(p,35,94,21,true);
  });
  DECOR.bubbler=decor(26,16,({box,oval})=>{
    box(1,4,24,11,4,'#223843');box(3,5,20,6,2,'#639b9b');
    for(let i=0;i<4;i++)oval(6+4*i,5,1,1.5,'#c8fff1');
  });
  DECOR.clam=decor(44,26,({fill,oval,stroke})=>{
    fill('#b9657c','M3 18Q1 6 14 5Q22 -4 30 5Q44 5 40 18L26 24H13Z');
    for(let i=0;i<7;i++)stroke('#ffbaa1',1.5,`M22 20L${6+i*5} ${5+Math.abs(3-i)*2}`);
    oval(22,19,20,5,'#793855');oval(22,15,6,6,'#ffecda');oval(20,13,2,2,'white');
  });
  EXTRA.chest=make(28,22,({box,fill,stroke,oval})=>{
    box(1,1,26,20,4,'#452d2b');box(2,2,24,17,3,'#a24e2e');
    fill('#d88241','M2 8V6Q2 2 7 2H21Q26 2 26 7L19 5 11 6Z');
    stroke('#763e2d',.8,'M3 15H25M6 5H17');
    fill('#ecaa47','M1 9H27V12H1ZM5 2H8V20H5ZM20 2H23V20H20Z');
    stroke('#ffe39a',.9,'M1 9H27M5 3V18M20 3V18');
    fill('#fff0ad','M14 6L19 11 14 17 9 11Z');
    fill('#236563','M14 8L17 11 14 15 11 11Z');
    oval(13,10.5,1,.8,'#9ff7cb');
  },4);
  EXTRA.feeder=make(24,18,({box,oval,fill,stroke})=>{
    box(9,0,6,18,1,'#443128');box(10,1,4,16,1,'#b88648');
    box(.6,2,22.8,13.8,4,'#523927');box(1,2,22,13,4,'#d49a4b');
    box(2,2.5,20,11,3,'#ffe09b');box(3,4,18,8.5,2,'#153e42');
    fill('#286468','M4 5H19L13 7 4 9Z');
    stroke('#fff3c6',.65,'M4 2.8H19M4 13H20');
    for(let i=0;i<3;i++){
      oval(6+3*i,9,1.28,1.28,'#eb9544');oval(5.7+3*i,8.6,.75,.6,'#ffedac');
    }
    oval(17,7,2,2,'#bf9858');oval(17,7,1.5,1.5,'#68ebc8');oval(16.6,6.5,.7,.55,'#fffce4');
  },4);
  ICONS.pellet=make(7,7,({oval})=>{oval(3,3,3,3,'#ac532a');oval(3,2,2,1.6,'#ffe180');});
  ICONS.heart=make(12,12,({fill,stroke})=>{
    fill('#9e3f41','M6 12Q-4 4 2 1Q5 0 6 3Q8 -1 11 2Q14 5 6 12');
    fill('#ff7770','M6 10.6Q-3 4 2 1Q5 0 6 3Q8 0 11 2Q13 5 6 10.6');
    fill('#e14e53','M1.5 6L8 6 11.3 3.5 8.8 8 6 10.6Z');
    stroke('#ffe3b4',1.1,'M2 4Q2 2.3 3.8 2.4');
  },3);
  ICONS.sparkle=make(9,9,({fill})=>{
    fill('#faae47','M4.5 0L6 3 9 4.5 6 6 4.5 9 3 6 0 4.5 3 3Z');
    fill('#fff9c7','M4.5 0L5.1 4 9 4.5 5.1 5 4.5 9 3.9 5 0 4.5 3.9 4Z');
  },3);
  ICONS.bubble=make(12,12,({oval,stroke})=>{
    oval(6,6,5,5,'#a4f4ff44');stroke('#d9fdffbb',.75,'M1 6a5 5 0 1 0 10 0a5 5 0 1 0 -10 0');
    oval(4,3,1.4,.9,'#fff');
  },2);
  Object.assign(window.AQSprites,{DECOR,ICONS,EXTRA});
})();
