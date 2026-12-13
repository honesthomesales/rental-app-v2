export type Point = { x: number; y: number };
export type Corners = [Point, Point, Point, Point];
export type Filter = 'original' | 'color' | 'gray' | 'bw' | 'magic';
export type Adjustments={brightness:number;contrast:number;sharpness:number;denoise:boolean;glare:boolean;straighten:number};
export const defaultAdjustments:Adjustments={brightness:0,contrast:0,sharpness:0,denoise:false,glare:false,straighten:0};
export const fullCorners: Corners = [{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];

// Project a rectangle onto a convex quadrilateral (normalized source coordinates).
export function project(c: Corners, u: number, v: number): Point {
  const [a,b,d,e] = c;
  const dx1=b.x-d.x, dx2=e.x-d.x, dx3=a.x-b.x+d.x-e.x;
  const dy1=b.y-d.y, dy2=e.y-d.y, dy3=a.y-b.y+d.y-e.y;
  const det=dx1*dy2-dx2*dy1;
  const g=Math.abs(det)<1e-9?0:(dx3*dy2-dx2*dy3)/det;
  const h=Math.abs(det)<1e-9?0:(dx1*dy3-dx3*dy1)/det;
  const w=1+g*u+h*v;
  return {x:(a.x+(b.x-a.x+g*b.x)*u+(e.x-a.x+h*e.x)*v)/w,
    y:(a.y+(b.y-a.y+g*b.y)*u+(e.y-a.y+h*e.y)*v)/w};
}
export function validCorners(c: Corners): boolean {
  return c.every((p,i)=> {
    const q=c[(i+1)%4], r=c[(i+2)%4];
    return Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1 &&
      (q.x-p.x)*(r.y-q.y)-(q.y-p.y)*(r.x-q.x)>0.001;
  });
}
export async function loadImage(url: string): Promise<HTMLImageElement> {
  const image=new Image(); image.src=url; await image.decode(); return image;
}
export async function renderScan(url:string,c:Corners,filter:Filter,rotation:number,maxSide=2200,adjustments:Adjustments=defaultAdjustments):Promise<HTMLCanvasElement>{
  if(!validCorners(c)) throw new Error('Adjust corners to form a valid rectangle.');
  const image=await loadImage(url);
  const scale=Math.min(1,maxSide/Math.max(image.naturalWidth,image.naturalHeight));
  const src=document.createElement('canvas');src.width=Math.max(1,Math.round(image.naturalWidth*scale));src.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const sc=src.getContext('2d',{willReadFrequently:true})!;sc.drawImage(image,0,0,src.width,src.height);
  const data=sc.getImageData(0,0,src.width,src.height).data;
  const dist=(a:Point,b:Point)=>Math.hypot((a.x-b.x)*src.width,(a.y-b.y)*src.height);
  const out=document.createElement('canvas');
  out.width=Math.max(1,Math.round(Math.max(dist(c[0],c[1]),dist(c[3],c[2]))));
  out.height=Math.max(1,Math.round(Math.max(dist(c[0],c[3]),dist(c[1],c[2]))));
  const oc=out.getContext('2d')!;const pixels=oc.createImageData(out.width,out.height);
  const clamp=(n:number)=>Math.min(255,Math.max(0,n));
  for(let y=0;y<out.height;y++)for(let x=0;x<out.width;x++){
    const p=project(c,(x+.5)/out.width,(y+.5)/out.height);
    const sx=Math.max(0,Math.min(src.width-1,p.x*(src.width-1))),sy=Math.max(0,Math.min(src.height-1,p.y*(src.height-1)));
    const ix=Math.floor(sx),iy=Math.floor(sy),jx=Math.min(ix+1,src.width-1),jy=Math.min(iy+1,src.height-1),fx=sx-ix,fy=sy-iy;
    const sample=(k:number)=> (data[(iy*src.width+ix)*4+k]*(1-fx)+data[(iy*src.width+jx)*4+k]*fx)*(1-fy)+(data[(jy*src.width+ix)*4+k]*(1-fx)+data[(jy*src.width+jx)*4+k]*fx)*fy;
    let r=sample(0),g=sample(1),b=sample(2);
    const gray=.299*r+.587*g+.114*b;
    if(filter==='gray') r=g=b=gray;
    if(filter==='bw') r=g=b=gray<155?0:255;
    if(filter==='color'){r=clamp((r-128)*1.18+140);g=clamp((g-128)*1.18+140);b=clamp((b-128)*1.18+140);}
    const i=(y*out.width+x)*4;pixels.data[i]=r;pixels.data[i+1]=g;pixels.data[i+2]=b;pixels.data[i+3]=255;
  }
  if(filter==='magic'){
    // Estimate low-frequency illumination from a downsampled, blurred copy.
    const small=document.createElement('canvas');small.width=32;small.height=32;
    oc.putImageData(pixels,0,0);
    const bg=small.getContext('2d')!;bg.drawImage(out,0,0,32,32);
    const raw=bg.getImageData(0,0,32,32).data,light=new Float32Array(1024);
    for(let by=0;by<32;by++)for(let bx=0;bx<32;bx++){
      let white=0;
      for(let j=Math.max(0,by-2);j<=Math.min(31,by+2);j++)for(let k=Math.max(0,bx-2);k<=Math.min(31,bx+2);k++){
        const z=(j*32+k)*4;white=Math.max(white,.299*raw[z]+.587*raw[z+1]+.114*raw[z+2]);
      }
      light[by*32+bx]=Math.min(2.2,245/Math.max(100,white));
    }
    for(let y=0;y<out.height;y++)for(let x=0;x<out.width;x++){
      const xx=x*31/Math.max(1,out.width-1),yy=y*31/Math.max(1,out.height-1),bx=Math.floor(xx),by=Math.floor(yy),fx=xx-bx,fy=yy-by;
      const bx1=Math.min(31,bx+1),by1=Math.min(31,by+1);
      const factor=(light[by*32+bx]*(1-fx)+light[by*32+bx1]*fx)*(1-fy)+(light[by1*32+bx]*(1-fx)+light[by1*32+bx1]*fx)*fy;
      const i=(y*out.width+x)*4;
      for(let k=0;k<3;k++)pixels.data[i+k]=clamp((pixels.data[i+k]*factor-128)*1.1+128);
    }
  }
  const a=adjustments;
  if(a.brightness||a.contrast||a.glare)for(let i=0;i<pixels.data.length;i+=4){
    for(let k=0;k<3;k++){
      let v=(pixels.data[i+k]-128)*(1+a.contrast/100)+128+a.brightness;
      if(a.glare&&v>220)v=220+(v-220)*.75;
      pixels.data[i+k]=clamp(v);
    }
  }
  if(a.denoise||a.sharpness){
    const copy=new Uint8ClampedArray(pixels.data),w=out.width,h=out.height;
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=(y*w+x)*4;
      for(let k=0;k<3;k++){
        const p=i+k,v=copy[p],avg=(copy[p-4]+copy[p+4]+copy[p-4*w]+copy[p+4*w])/4;
        pixels.data[p]=clamp(v+(a.denoise&&Math.abs(v-avg)<25?(avg-v)*.35:0)+(v-avg)*a.sharpness/100);
      }
    }
  }
  oc.putImageData(pixels,0,0);
  const rotated=document.createElement('canvas');const turn=((rotation%360)+360)%360;
  rotated.width=turn%180?out.height:out.width;rotated.height=turn%180?out.width:out.height;
  const rc=rotated.getContext('2d')!;rc.translate(rotated.width/2,rotated.height/2);rc.fillStyle='#fff';rc.fillRect(-rotated.width/2,-rotated.height/2,rotated.width,rotated.height);rc.rotate((turn+adjustments.straighten)*Math.PI/180);rc.drawImage(out,-out.width/2,-out.height/2);
  return rotated;
}

/** Conservative bright-paper detector. On low contrast or uncertain geometry, keep full image. */
export function detectBrightPaper(data: Uint8ClampedArray,w:number,h:number):Corners|null{
  const hist=new Uint32Array(256);const lum=new Uint8Array(w*h);
  for(let i=0;i<lum.length;i++){lum[i]=Math.round(.299*data[i*4]+.587*data[i*4+1]+.114*data[i*4+2]);hist[lum[i]]++;}
  let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];
  let left=0,ls=0,best=0,threshold=0;
  for(let i=0;i<255;i++){left+=hist[i];ls+=i*hist[i];const right=lum.length-left;if(!left||!right)continue;const score=left*right*(ls/left-(sum-ls)/right)**2;if(score>best){best=score;threshold=i;}}
  if(threshold<35||threshold>225||!best)return null;
  const seen=new Uint8Array(lum.length);const queue=new Int32Array(lum.length);let biggest:number[]=[];
  for(let i=0;i<lum.length;i++){if(seen[i]||lum[i]<=threshold)continue;
    let head=0,tail=1;queue[0]=i;seen[i]=1;
    while(head<tail){const n=queue[head++],x=n%w;for(const k of [x>0?n-1:-1,x<w-1?n+1:-1,n>=w?n-w:-1,n+w<lum.length?n+w:-1])if(k>=0&&!seen[k]&&lum[k]>threshold){seen[k]=1;queue[tail++]=k;}}
    if(tail>biggest.length)biggest=Array.from(queue.subarray(0,tail));
  }
  if(biggest.length<lum.length*.18||biggest.length>lum.length*.94)return null;
  const scores=[Infinity,-Infinity,-Infinity,Infinity];const points:Point[]=Array(4);
  for(const n of biggest){const x=(n%w)/(w-1),y=Math.floor(n/w)/(h-1),s=x+y,d=x-y;
    if(s<scores[0]){scores[0]=s;points[0]={x,y};}if(d>scores[1]){scores[1]=d;points[1]={x,y};}if(s>scores[2]){scores[2]=s;points[2]={x,y};}if(d<scores[3]){scores[3]=d;points[3]={x,y};}}
  const c=points as Corners;if(!validCorners(c))return null;
  const area=Math.abs(c.reduce((s,p,i)=>{const q=c[(i+1)%4];return s+p.x*q.y-q.x*p.y;},0))/2;
  return area>.2&&biggest.length/(w*h*area)>.65?c:null;
}
export async function autoCorners(url:string):Promise<Corners|null>{
  const img=await loadImage(url);const s=Math.min(1,360/Math.max(img.naturalWidth,img.naturalHeight));
  const c=document.createElement('canvas');c.width=Math.max(2,Math.round(img.naturalWidth*s));c.height=Math.max(2,Math.round(img.naturalHeight*s));
  const ctx=c.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(img,0,0,c.width,c.height);
  return detectBrightPaper(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);
}
