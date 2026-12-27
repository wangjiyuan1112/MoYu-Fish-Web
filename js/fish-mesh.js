'use strict';
// 斗鱼和锦鲤共用三角带光栅化。每套骨架独立定义投影、蒙皮和光照。
// 每次作画复用二倍采样的颜色与深度缓冲，转向时由近侧鳃盖遮住远侧和尾鳍。
window.AQSprites.meshBuffer = (width,height,textureWidth) => {
  const w=width*2,h=height*2;
  const surface=window.AQSprites.newCanvas(w,h),pen=surface.getContext('2d');
  const buffer=pen.createImageData(w,h),pixels=new Uint32Array(buffer.data.buffer);
  const depth=new Float32Array(w*h);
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
        const color=source[v*textureWidth+u],alpha=color>>>24;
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
  function clear(){
    pixels.fill(0);
    depth.fill(-Infinity);
  }
  function draw(ctx){
    pen.putImageData(buffer,0,0);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(surface,0,0,width,height);
  }
  return {w,h,strip,clear,draw};
};
