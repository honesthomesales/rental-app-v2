export type Point = { x: number; y: number };
export type Corners = [Point, Point, Point, Point];
export type Filter = 'original' | 'color' | 'gray' | 'bw' | 'magic';
export type Adjustments={brightness:number;contrast:number;sharpness:number;denoise:boolean;glare:boolean;straighten:number};
export const defaultAdjustments:Adjustments={brightness:0,contrast:0,sharpness:0,denoise:false,glare:false,straighten:0};
export const fullCorners: Corners = [{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];

// Project a rectangle onto a convex quadrilateral (normalized source coordinates).
export function project(c: Corners, u: number, v: number): Point {return projector(c)(u,v);}
function projector(c:Corners):(u:number,v:number)=>Point{
  const [a,b,d,e] = c;
  const dx1=b.x-d.x, dx2=e.x-d.x, dx3=a.x-b.x+d.x-e.x;
  const dy1=b.y-d.y, dy2=e.y-d.y, dy3=a.y-b.y+d.y-e.y;
  const det=dx1*dy2-dx2*dy1;
  const g=Math.abs(det)<1e-9?0:(dx3*dy2-dx2*dy3)/det;
  const h=Math.abs(det)<1e-9?0:(dx1*dy3-dx3*dy1)/det;
  return (u,v)=>{const w=1+g*u+h*v;
  return {x:(a.x+(b.x-a.x+g*b.x)*u+(e.x-a.x+h*e.x)*v)/w,
    y:(a.y+(b.y-a.y+g*b.y)*u+(e.y-a.y+h*e.y)*v)/w};};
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
  const map=projector(c);
  for(let y=0;y<out.height;y++)for(let x=0;x<out.width;x++){
    const p=map((x+.5)/out.width,(y+.5)/out.height);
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
      for(let k=0;k<3;k++){const v=pixels.data[i+k]*factor;pixels.data[i+k]=clamp(v>205?205+(v-205)*1.25:(v-128)*1.16+128);}
    }
  }
  const a={...adjustments,sharpness:adjustments.sharpness+(filter==='magic'?22:0)};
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

/** Multi-threshold document detector. Finds convex paper contours and scores actual boundary evidence. */
export function detectBrightPaper(data:Uint8ClampedArray,w:number,h:number):Corners|null{
  if(w<16||h<16)return null;
  const n=w*h,lum=new Uint8Array(n),chroma=new Uint8Array(n),hist=new Uint32Array(256);
  for(let i=0;i<n;i++){const r=data[i*4],g=data[i*4+1],b=data[i*4+2];lum[i]=Math.round(.299*r+.587*g+.114*b);chroma[i]=Math.max(r,g,b)-Math.min(r,g,b);hist[lum[i]]++;}
  let total=0;for(let i=0;i<256;i++)total+=hist[i]*i;
  let left=0,sum=0,bestVariance=0,otsu=0;
  for(let i=0;i<255;i++){left+=hist[i];sum+=hist[i]*i;const right=n-left;if(!left||!right)continue;const s=left*right*(sum/left-(total-sum)/right)**2;if(s>bestVariance){bestVariance=s;otsu=i;}}
  const cross=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  const area=(p:Point[])=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a.x*b.y-a.y*b.x;},0))/2;
  function hull(points:Point[]):Point[]{
    points.sort((a,b)=>a.x-b.x||a.y-b.y);const lower:Point[]=[],upper:Point[]=[];
    for(const p of points){while(lower.length>1&&cross(lower[lower.length-2],lower[lower.length-1],p)<=0)lower.pop();lower.push(p);}
    for(let i=points.length-1;i>=0;i--){const p=points[i];while(upper.length>1&&cross(upper[upper.length-2],upper[upper.length-1],p)<=0)upper.pop();upper.push(p);}
    return lower.slice(0,-1).concat(upper.slice(0,-1));
  }
  function quad(points:Point[]):Corners|null{
    const p=hull(points);if(p.length<4)return null;const initial=area(p);
    while(p.length>4){let index=0,least=Infinity;for(let i=0;i<p.length;i++){const d=Math.abs(cross(p[(i+p.length-1)%p.length],p[i],p[(i+1)%p.length]));if(d<least){least=d;index=i;}}p.splice(index,1);}
    if(area(p)<initial*.82)return null;
    const start=p.reduce((idx,v,i)=>v.x/w+v.y/h<p[idx].x/w+p[idx].y/h?i:idx,0);
    return Array.from({length:4},(_,i)=>({x:p[(start+i)%4].x/(w-1),y:p[(start+i)%4].y/(h-1)})) as Corners;
  }
  function sample(x:number,y:number){return lum[Math.max(0,Math.min(h-1,Math.round(y)))*w+Math.max(0,Math.min(w-1,Math.round(x)))];}
  function sideEvidence(c:Corners){
    const sideScores:number[]=[];
    for(let i=0;i<4;i++){
      const a={x:c[i].x*(w-1),y:c[i].y*(h-1)},b={x:c[(i+1)%4].x*(w-1),y:c[(i+1)%4].y*(h-1)};
      const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(len<Math.min(w,h)*.12)return 0;
      const nx=-dy/len,ny=dx/len;let hits=0,valid=0;
      for(let j=1;j<=15;j++){
        const t=j/16,x=a.x+dx*t,y=a.y+dy*t;
        if(x<5||x>w-6||y<5||y>h-6)continue;
        valid++;let difference=0;
        for(let shift=-2;shift<=2;shift++)difference=Math.max(difference,Math.abs(sample(x+nx*(shift+3),y+ny*(shift+3))-sample(x+nx*(shift-3),y+ny*(shift-3))));
        if(difference>=13)hits++;
      }
      if(valid<5)return 0;sideScores.push(hits/valid);
    }
    return Math.min(...sideScores)*.55+sideScores.reduce((s,v)=>s+v,0)/4*.45;
  }
  let best:Corners|null=null,bestScore=0;
  const queue=new Int32Array(n),seen=new Uint8Array(n);
  const percentile=(p:number)=>{let sum=0;for(let i=0;i<256;i++){sum+=hist[i];if(sum>=n*p)return i;}return 255;};
  const thresholds=[...new Set([Math.max(8,otsu),Math.min(245,otsu+22),Math.max(8,otsu-22),150,195,215,Math.max(8,percentile(.75)-6)])];
  let colorful=0;for(let i=0;i<n;i++)if(chroma[i]>55)colorful++;
  const modes=colorful>n*.08?[0,1]:[0];
  const minX=new Int32Array(h),maxX=new Int32Array(h);
  for(const threshold of thresholds){
    for(const mode of modes){
      seen.fill(0);const qualifies=(i:number)=>lum[i]>threshold&&(mode===0||chroma[i]<55);
      for(let seed=0;seed<n;seed++){
        if(seen[seed]||!qualifies(seed))continue;
        let head=0,tail=1;queue[0]=seed;seen[seed]=1;
        while(head<tail){
          const i=queue[head++],x=i%w,y=(i/w)|0;
          if(x>0){const j=i-1;if(!seen[j]&&qualifies(j)){seen[j]=1;queue[tail++]=j;}}
          if(x<w-1){const j=i+1;if(!seen[j]&&qualifies(j)){seen[j]=1;queue[tail++]=j;}}
          if(y>0){const j=i-w;if(!seen[j]&&qualifies(j)){seen[j]=1;queue[tail++]=j;}}
          if(y<h-1){const j=i+w;if(!seen[j]&&qualifies(j)){seen[j]=1;queue[tail++]=j;}}
        }
        if(tail<n*.065||tail>n*.93)continue;
        minX.fill(w);maxX.fill(-1);for(let j=0;j<tail;j++){const i=queue[j],x=i%w,y=(i/w)|0;minX[y]=Math.min(minX[y],x);maxX[y]=Math.max(maxX[y],x);}
        const points:Point[]=[];for(let y=0;y<h;y++)if(maxX[y]>=0){points.push({x:minX[y],y},{x:maxX[y],y});}
        const c=quad(points);if(!c||!validCorners(c))continue;
        const a=area(c);if(a<.10||a>.92||tail/(n*a)<.5||tail/(n*a)>1.22)continue;
        const evidence=sideEvidence(c);if(evidence<.40)continue;
        const score=evidence*.72+Math.sqrt(a)*.28;
        if(score>bestScore){bestScore=score;best=c;}
      }
    }
  }
  return best;
}
export function detectFrame(source:CanvasImageSource,width:number,height:number,canvas:HTMLCanvasElement,maxSide=280):Corners|null{
  if(!width||!height)return null;
  const scale=Math.min(1,maxSide/Math.max(width,height)),w=Math.max(16,Math.round(width*scale)),h=Math.max(16,Math.round(height*scale));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(source,0,0,w,h);
  return detectBrightPaper(ctx.getImageData(0,0,w,h).data,w,h);
}
export async function autoCorners(url:string):Promise<Corners|null>{
  const img=await loadImage(url);return detectFrame(img,img.naturalWidth,img.naturalHeight,document.createElement('canvas'),420);
}
