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
  // 以确认过的两张 ImageGen 造景原画分件打包，每格保留透明边距。
  // 取样矩形与存档逻辑尺寸分离，商店和造景共用同一份画布。
  const regions = [
    // 名称、逻辑宽高、图集 x/y/宽/高
    ['coralGarden',58,36,0,0,378,331],
    ['kelp',72,118,380,0,404,335],
    ['bubbler',26,16,784,0,373,202],
    ['clam',44,26,1160,0,351,290],
    ['carpet',66,20,0,336,339,216],
    ['iwagumi',66,50,340,336,324,301],
    ['mossTree',60,58,664,336,434,308],
    ['holland',80,60,1100,336,371,302],
    ['driftwood',76,46,0,644,427,300],
    ['bigBranch',176,124,428,644,342,355],
    ['rockery',140,108,772,644,392,341],
    ['gundam',112,100,1164,644,370,354],
  ];
  const voyage = [
    ['conch',38,29,0,0,432,379], ['fan',67,62,432,0,514,403],
    ['amphora',43,43,948,0,455,386], ['anchor',49,55,1404,0,398,396],
    ['quartz',48,45,0,404,397,426], ['temple',84,74,400,404,480,437],
    ['beacon',49,58,880,404,356,446], ['wreck',92,77,1236,404,486,443],
  ];
  // 网页端沿用 garden.js 的构建版本，防止新坐标裁到缓存的旧图集。
  const atlasVersion = new URL(document.currentScript.src).search;
  async function loadDecor(file, cells) {
    const atlas = new Image();
    atlas.src = file + atlasVersion;
    await atlas.decode();
    for (const [id,w,h,x,y,sw,sh] of cells) {
      const img = newCanvas(sw,sh);
      img.logicalW=w;
      img.logicalH=h;
      // 保留海草的避险高度和草毯铺地宽度，其余造景在原有占位内等比放置。
      const fit=Math.min(w/sw,h/sh);
      const stretch=id==='kelp'||id==='carpet';
      img.drawW=stretch?w:sw*fit;
      img.drawH=stretch?h:sh*fit;
      const pen = img.getContext('2d');
      pen.drawImage(atlas,x,y,sw,sh,0,0,sw,sh);
      // 上缘接暖光，底部混入海水的蓝绿色，保持轮廓透明。
      pen.globalCompositeOperation='source-atop';
      const water=pen.createLinearGradient(0,0,sw*.24,sh);
      water.addColorStop(0,'#fff4b50f');
      water.addColorStop(.4,'#008b9806');
      water.addColorStop(1,'#003b6233');
      pen.fillStyle=water;
      pen.fillRect(0,0,sw,sh);
      DECOR[id]=img;
    }
  }
  // 造景图集较大，等开局鱼群就绪后再下载，避免挡住首屏。
  const decorReady = (window.AQSprites.playReady || Promise.resolve()).then(() =>
    Promise.all([loadDecor('decor.webp',regions),loadDecor('voyage.webp',voyage)])
  );
  EXTRA.aerator=make(30,20,({box,oval,stroke})=>{
    box(0,2,30,17,5,'#123748');box(1,2,28,14,4,'#489598');
    box(2,1,26,12,4,'#bce7dc');box(4,3,15,8,3,'#174e62');
    for(const x of [7,11,15])stroke('#6cc8bf',1.2,'M'+x+' 5v4');
    oval(23,7,3.5,3.5,'#256074');oval(23,7,2,2,'#ffcf66');
    box(11,15,8,5,1,'#d6994a');box(11,15,8,2,1,'#ffe3a0');
  },4);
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
  // 打氧机的微泡需要在亮水面上也能看清。留出透水的中心，只画明暗两段弧光。
  ICONS.air=make(12,12,({oval,stroke})=>{
    oval(6,6,5,5,'#96efff40');
    stroke('#116d8cad',1.1,'M10 3A5 5 0 0 1 2 9');
    stroke('#d9ffffed',1.2,'M1.5 8A5 5 0 0 1 9 2');
    stroke('#9ffbff',1,'M6 9.5Q8.6 9.5 9.5 7');
    oval(4,3.4,1.55,1.15,'#ffffef');
  },2);
  Object.assign(window.AQSprites,{DECOR,ICONS,EXTRA,decorReady});
})();
