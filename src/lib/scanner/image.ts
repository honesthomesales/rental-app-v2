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

// Trace all four paper edges in the rectified image. A smooth quadratic fit
// rejects isolated printed marks or folds in the background.
export function fitPaperEdge(data:Uint8ClampedArray,w:number,h:number,side:0|1|2|3):number[]|null{
 const horizontal=side<2,depth=horizontal?h:w,span=horizontal?w:h,reverse=side===1||side===3;
 const limit=Math.floor(depth*.16);if(limit<8)return null;
 const median=(a:number[])=>{a.sort((x,y)=>x-y);return a[Math.floor(a.length/2)];};
 const color=(s:number,d:number)=>{
  const a=Math.max(0,Math.min(span-1,Math.round(s))),b=Math.max(0,Math.min(depth-1,Math.round(d))),z=reverse?depth-1-b:b;
  return horizontal?(z*w+a)*4:(a*w+z)*4;
 };
 const dist=(a:number[],b:number[])=>Math.sqrt(a.reduce((s,v,k)=>s+(v-b[k])**2,0)/3);
 const points:{u:number;d:number}[]=[];
 for(let i=0;i<25;i++){
  const u=.10+.80*i/24,s=u*(span-1),strip:number[][]=[];
  for(let d=0;d<Math.ceil(depth*.23);d++){
   const indices=[-2,-1,0,1,2].map(k=>color(s+k,d));strip.push([0,1,2].map(k=>median(indices.map(j=>data[j+k]))));
  }
  const average=(from:number,to:number)=>[0,1,2].map(k=>median(strip.slice(from,to).map(v=>v[k])));
  const ref=average(Math.round(depth*.16),Math.round(depth*.22));
  let best=0,offset=0;
  for(let d=2;d<limit;d++){
   const inside=average(d+2,d+5),outside=average(d-2,d+1),di=dist(inside,ref),diff=dist(outside,ref)-di,g=dist(inside,outside);
   if(di<48&&diff>8&&g>10&&g+diff>best){best=g+diff;offset=d;}
  }
  if(best)points.push({u,d:offset});
 }
 if(points.length<15||points[0].u>.28||points[points.length-1].u<.72)return null;
 function fit(p:typeof points){
  const m=Array.from({length:3},()=>[0,0,0,0]);
  for(const {u,d} of p){const v=[1,u,u*u];for(let i=0;i<3;i++){for(let j=0;j<3;j++)m[i][j]+=v[i]*v[j];m[i][3]+=v[i]*d;}}
  for(let i=0;i<3;i++){let row=i;for(let j=i+1;j<3;j++)if(Math.abs(m[j][i])>Math.abs(m[row][i]))row=j;[m[i],m[row]]=[m[row],m[i]];const divisor=m[i][i];if(Math.abs(divisor)<1e-8)return null;for(let k=i;k<4;k++)m[i][k]/=divisor;for(let j=0;j<3;j++)if(j!==i){const q=m[j][i];for(let k=i;k<4;k++)m[j][k]-=q*m[i][k];}}
  return m.map(r=>r[3]);
 }
 let coeff=fit(points);if(!coeff)return null;
 const predict=(u:number)=>coeff![0]+coeff![1]*u+coeff![2]*u*u;
 const inliers=points.filter(p=>Math.abs(p.d-predict(p.u))<Math.max(3,depth*.012));
 if(inliers.length<15)return null;coeff=fit(inliers);if(!coeff)return null;
 if(inliers.reduce((s,p)=>s+Math.abs(p.d-predict(p.u)),0)/inliers.length>Math.max(2.5,depth*.009))return null;
 // Refine the fitted curve locally, including its endpoints. This captures
 // curled corners that a global quadratic approximation misses.
 const fitted=Array.from({length:65},(_,i)=>Math.max(0,Math.min(limit,predict(i/64))));
 const refined=fitted.map((expected,i)=>{
  const s=Math.max(2,Math.min(span-3,Math.round(i/64*(span-1))));
  const strip=Array.from({length:limit+5},(_,d)=>[0,1,2].map(k=>median([-2,-1,0,1,2].map(t=>data[color(s+t,d)+k]))));
  const rgb=(d:number)=>strip[d];
  const window=Math.max(4,Math.round(depth*.045));
  let best=0,offset=expected;
  for(let d=Math.max(2,Math.floor(expected-window));d<=Math.min(limit,Math.ceil(expected+window));d++){
   const inside=[0,1,2].map(k=>median([1,2,3,4].map(t=>rgb(d+t)[k])));
   const outside=[0,1,2].map(k=>median([-2,-1,0].map(t=>rgb(d+t)[k])));
   const g=dist(inside,outside);
   const delta=.299*(inside[0]-outside[0])+.587*(inside[1]-outside[1])+.114*(inside[2]-outside[2]);
   const score=g-Math.abs(d-expected)*.65;
   if(g>14&&delta>3&&score>best){best=score;offset=d;}
  }
  return offset;
 });
 const curve=refined.map((v,i)=>Math.min(.159,Math.max(0,median(refined.slice(Math.max(0,i-1),Math.min(65,i+2)))+1.5)/depth));
 if(Math.max(...curve)>.155)return null;
 return curve;
}
/** Trace residual background locally, even when only part of a bowed edge is exposed. */
export function traceResidualEdge(data:Uint8ClampedArray,w:number,h:number,side:0|1|2|3):number[]|null{
 const horizontal=side<2,depth=horizontal?h:w,span=horizontal?w:h,reverse=side===1||side===3,limit=Math.floor(depth*.10);
 if(limit<6)return null;
 const median=(a:number[])=>{a.sort((x,y)=>x-y);const i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;};
 const dist=(a:number[],b:number[])=>Math.sqrt(((a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2)/3);
 const offsets:number[]=[];
 for(let i=0;i<65;i++){
  const s=Math.round(i/64*(span-1)),strip:number[][]=[];
  for(let d=0;d<Math.ceil(depth*.17)+1;d++){
   const z=reverse?depth-1-d:d;
   const ids:number[]=[];for(let a=Math.max(0,s-2);a<=Math.min(span-1,s+2);a++)ids.push((horizontal?z*w+a:a*w+z)*4);
   strip.push([0,1,2].map(k=>median(ids.map(j=>data[j+k]))));
  }
  const avg=(a:number,b:number)=>[0,1,2].map(k=>median(strip.slice(a,b).map(v=>v[k])));
  const ref=avg(Math.floor(depth*.09),Math.floor(depth*.16));let best=0,offset=0;
  for(let d=2;d<limit;d++){
   const inside=avg(d+1,d+5),outside=avg(d-2,d+1),g=dist(inside,outside),di=dist(inside,ref),df=dist(outside,ref)-di;
   const delta=(inside[0]+inside[1]+inside[2]-outside[0]-outside[1]-outside[2])/3,score=g+df*.5-d*.10;
   if(g>12&&delta>4&&di<38&&df>6&&score>best){best=score;offset=d;}
  }
  offsets.push(offset);
 }
 const filtered=offsets.map((_,i)=>median(offsets.slice(Math.max(0,i-2),Math.min(65,i+3))));
 if(filtered.filter(v=>v>=2).length<5)return null;
 const supported=filtered.map((v,i)=>v&&filtered.slice(Math.max(0,i-3),Math.min(65,i+4)).filter(x=>x>=2).length<3?0:v);
 return supported.map(v=>Math.min(.12,Math.max(0,(v+(v>0?1.4:0))/depth)));
}

/** Only a broad, consistent bow on both horizontal edges justifies moving
 * document content. A local border irregularity is not a geometric warp. */
export function coherentPaperBow(top:number[]|null,bottom:number[]|null):number{
 if(!top||!bottom||top.length!==65||bottom.length!==65)return 0;
 function fit(curve:number[]){
  const first=curve.slice(0,5).reduce((s,v)=>s+v,0)/5,last=curve.slice(60).reduce((s,v)=>s+v,0)/5;
  let sum=0,norm=0;const points:{q:number;d:number}[]=[];
  for(let i=5;i<60;i++){const u=i/64,q=4*u*(1-u),d=curve[i]-(first*(1-u)+last*u);sum+=q*d;norm+=q*q;points.push({q,d});}
  const amplitude=sum/Math.max(.001,norm),error=Math.sqrt(points.reduce((s,p)=>s+(p.d-amplitude*p.q)**2,0)/points.length);
  return {amplitude,error};
 }
 const a=fit(top),b=fit(bottom);
 // The same signed displacement in image coordinates appears with opposite
 // signs in inward offsets. Reject contradictory, noisy or one-sided fits.
 if(a.amplitude*b.amplitude>=0||Math.min(Math.abs(a.amplitude),Math.abs(b.amplitude))<.009||Math.abs(a.amplitude+b.amplitude)>.018||Math.max(a.error,b.error)>.009)return 0;
 return Math.max(-.035,Math.min(.035,(a.amplitude-b.amplitude)/2));
}

// Text-line constrained rectification. Original implementation inspired by
// Kim, Koo & Cho, Pattern Recognition 48 (2015), DOI 10.1016/j.patcog.2015.04.026.
// Fit a bounded smooth displacement to measured text, not to paper edges.
export type TextLine=Point[];
export type TextWarp={coeff:number[];before:number;after:number;lines:number};
function solveSystem(m:number[][]):number[]|null{
 const n=m.length;
 for(let i=0;i<n;i++){
  let r=i;for(let j=i+1;j<n;j++)if(Math.abs(m[j][i])>Math.abs(m[r][i]))r=j;
  [m[i],m[r]]=[m[r],m[i]];const q=m[i][i];if(Math.abs(q)<1e-10)return null;
  for(let j=i;j<=n;j++)m[i][j]/=q;
  for(let k=0;k<n;k++)if(k!==i){const v=m[k][i];for(let j=i;j<=n;j++)m[k][j]-=v*m[i][j];}
 }
 return m.map(r=>r[n]);
}
function textBasis(x:number,y:number){const u=2*x-1,v=y-.5;return[u,u*u,u*u*u,u*v,u*u*v,u*u*u*v];}
export function textDisplacement(c:number[],x:number,y:number){
 const u=2*x-1,v=y-.5;return c[0]*u+c[1]*u*u+c[2]*u*u*u+c[3]*u*v+c[4]*u*u*v+c[5]*u*u*u*v;
}
export function fitTextWarp(lines:TextLine[]):TextWarp|null{
 const usable=lines.filter(l=>l.length>=10&&l[l.length-1].x-l[0].x>=.13);
 if(usable.length<6||usable.filter(l=>l[l.length-1].x-l[0].x>.36).length<2)return null;
 const groups=usable.map(l=>{
  const y=l.reduce((s,p)=>s+p.y,0)/l.length,bs=l.map(p=>textBasis(p.x,y)),mean=bs[0].map((_,i)=>bs.reduce((s,b)=>s+b[i],0)/bs.length),weight=Math.min(1,(l[l.length-1].x-l[0].x)/.35);
  return l.map((p,i)=>({b:bs[i].map((v,j)=>v-mean[j]),d:p.y-y,weight}));
 });
 if(Math.max(...usable.map(l=>l[0].y))-Math.min(...usable.map(l=>l[0].y))<.2)return null;
 type R=typeof groups[number][number];
 function fit(rows:R[]){
  let c=Array(6).fill(0) as number[];
  for(let iteration=0;iteration<5;iteration++){
   const m=Array.from({length:6},(_,i)=>Array.from({length:7},(_,j)=>i===j?[.01,.02,.12,.2,.4,.7][i]:0));
   for(const r of rows){const error=r.d-r.b.reduce((s,v,i)=>s+v*c[i],0),w=r.weight*Math.min(1,.003/Math.max(.0001,Math.abs(error)));for(let i=0;i<6;i++){for(let j=0;j<6;j++)m[i][j]+=w*r.b[i]*r.b[j];m[i][6]+=w*r.b[i]*r.d;}}
   const next=solveSystem(m);if(!next)return null;c=next;
  }return c;
 }
 const error=(r:R[],c:number[])=>Math.sqrt(r.reduce((s,v)=>s+v.weight*Math.min(.025,Math.abs(v.d-v.b.reduce((a,q,i)=>a+q*c[i],0)))**2,0)/r.reduce((s,v)=>s+v.weight,0));
 const zero=Array(6).fill(0) as number[],rows=groups.flat(),before=error(rows,zero);
 if(before<.0028)return null; // already straight at document scale
 // Hold out entire lines rather than random pixels to catch overfitting.
 const train=groups.filter((_,i)=>i%4!==0).flat(),hold=groups.filter((_,i)=>i%4===0).flat(),trial=fit(train);
 if(!trial||error(hold,trial)>error(hold,zero)*.88)return null;
 const coeff=fit(rows);if(!coeff)return null;
 const after=error(rows,coeff);if(after>before*.78||before-after<.0007)return null;
 for(let j=0;j<=10;j++)for(let i=0;i<=20;i++){
  const x=i/20,y=j/10;
  if(Math.abs(textDisplacement(coeff,x,y))>.065||Math.abs(textDisplacement(coeff,x,1)-textDisplacement(coeff,x,0))>.10)return null;
 }
 return {coeff,before,after,lines:usable.length};
}
// Connected-component text extraction, horizontal linking, and robust
// per-strip text-center samples. No OCR or new text is used to render pixels.
export function extractTextLines(data:Uint8ClampedArray,w:number,h:number):TextLine[]{
 if(w<100||h<150)return [];
 const n=w*h,g=new Uint8Array(n),a=new Uint8Array(n),b=new Uint8Array(n);
 for(let i=0;i<n;i++)g[i]=Math.round(.299*data[i*4]+.587*data[i*4+1]+.114*data[i*4+2]);
 const radius=Math.max(4,Math.round(h*.007));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let z=0;for(let j=Math.max(0,x-radius);j<=Math.min(w-1,x+radius);j++)z=Math.max(z,g[y*w+j]);a[y*w+x]=z;}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let z=0;for(let j=Math.max(0,y-radius);j<=Math.min(h-1,y+radius);j++)z=Math.max(z,a[j*w+x]);b[y*w+x]=z;}
 // Smooth the background estimate with a summed-area table.
 const stride=w+1,integral=new Float64Array((h+1)*stride);
 for(let y=0;y<h;y++){let sum=0;for(let x=0;x<w;x++){sum+=b[y*w+x];integral[(y+1)*stride+x+1]=sum+integral[y*stride+x+1];}}
 const mask=new Uint8Array(n),clean=new Uint8Array(n);
 for(let y=Math.ceil(h*.06);y<h*.94;y++)for(let x=Math.ceil(w*.055);x<w*.945;x++){
  const l=Math.max(0,x-radius),r=Math.min(w,x+radius+1),t=Math.max(0,y-radius),d=Math.min(h,y+radius+1);
  const bg=(integral[d*stride+r]-integral[d*stride+l]-integral[t*stride+r]+integral[t*stride+l])/((r-l)*(d-t));
  if(bg-g[y*w+x]>Math.max(19,bg*.095))mask[y*w+x]=1;
 }
 const queue=new Int32Array(n);
 function components(input:Uint8Array,visit:(len:number,x0:number,y0:number,x1:number,y1:number)=>void){
  const seen=new Uint8Array(n);
  for(let seed=0;seed<n;seed++){
   if(!input[seed]||seen[seed])continue;let head=0,tail=1,x0=w,x1=0,y0=h,y1=0;queue[0]=seed;seen[seed]=1;
   while(head<tail){const k=queue[head++],x=k%w,y=(k/w)|0;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
    for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1);yy++)for(let xx=Math.max(0,x-1);xx<=Math.min(w-1,x+1);xx++){const j=yy*w+xx;if(input[j]&&!seen[j]){seen[j]=1;queue[tail++]=j;}}
   }visit(tail,x0,y0,x1,y1);
  }
 }
 components(mask,(len,x0,y0,x1,y1)=>{const ww=x1-x0+1,hh=y1-y0+1;if(hh>=2&&hh<=h*.025&&ww<=w*.12&&len>=3&&len<=1500)for(let j=0;j<len;j++)clean[queue[j]]=1;});
 // Link nearby characters along their lines. Only original ink contributes
 // to the observed center positions, not the dilated pixels.
 const gap=Math.max(3,Math.round(w*.035/2));
 a.fill(0);b.fill(0);
 for(let y=0;y<h;y++){let active=0;for(let x=0;x<w;x++){if(x===0){for(let j=0;j<=Math.min(w-1,gap);j++)active+=clean[y*w+j];}else{if(x+gap<w)active+=clean[y*w+x+gap];if(x-gap-1>=0)active-=clean[y*w+x-gap-1];}a[y*w+x]=active?1:0;}}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)b[y*w+x]=a[y*w+x]||(y>0?a[(y-1)*w+x]:0)||(y+1<h?a[(y+1)*w+x]:0)?1:0;
 const lines:TextLine[]=[];
 components(b,(len,x0,y0,x1,y1)=>{
  const ww=x1-x0+1,hh=y1-y0+1;if(ww<w*.16||hh>h*.08||ww/hh<2.5)return;
  const step=Math.max(6,Math.round(w*.012)),bins=Array.from({length:Math.ceil(ww/step)},()=>({xs:0,ys:[] as number[]}));
  for(let j=0;j<len;j++){const k=queue[j];if(!clean[k])continue;const x=k%w,y=(k/w)|0,bin=bins[Math.floor((x-x0)/step)];bin.xs+=x;bin.ys.push(y);}
  const pts=bins.filter(v=>v.ys.length>=3).map(v=>{v.ys.sort((a,b)=>a-b);return{x:v.xs/v.ys.length/(w-1),y:v.ys[Math.floor(v.ys.length/2)]/(h-1)};});
  if(pts.length<10)return;
  const m=Array.from({length:3},()=>[0,0,0,0]);
  for(const p of pts){const v=[1,p.x,p.x*p.x];for(let i=0;i<3;i++){for(let j=0;j<3;j++)m[i][j]+=v[i]*v[j];m[i][3]+=v[i]*p.y;}}
  const c=solveSystem(m);if(!c)return;
  const residual=(p:Point)=>Math.abs(p.y-(c[0]+c[1]*p.x+c[2]*p.x*p.x));
  const errs=pts.map(residual).sort((a,b)=>a-b);if(errs[Math.floor(errs.length/2)]>.0055)return;
  const filtered=pts.filter(p=>residual(p)<.008);if(filtered.length>=10)lines.push(filtered);
 });
 return lines.sort((a,b)=>a[0].y-b[0].y).slice(0,160);
}

function flattenPaper(out:HTMLCanvasElement):HTMLCanvasElement{
 const w=out.width,h=out.height,scale=Math.min(1,420/Math.max(w,h)),small=document.createElement('canvas');small.width=Math.max(16,Math.round(w*scale));small.height=Math.max(16,Math.round(h*scale));
 const sc=small.getContext('2d',{willReadFrequently:true})!;
 const read=()=>{sc.drawImage(out,0,0,small.width,small.height);return sc.getImageData(0,0,small.width,small.height).data;};
 let sample=read();
 // Clean residual outside-paper strips separately. Do not stretch letters
 // or signatures to match irregular edges. Only whiten boundary-connected
 // dark/color-discontinuous pixels, inside a narrow verified margin.
 const sw=small.width,sh=small.height,n=sw*sh;
 const curves=([0,1,2,3] as const).map(s=>traceResidualEdge(sample,sw,sh,s));
 if(!curves.some(Boolean))return out;
 const value=(curve:number[]|null,t:number)=>{if(!curve)return 0;const x=Math.max(0,Math.min(64,t*64)),i=Math.floor(x);return curve[i]*(1-(x-i))+curve[Math.min(64,i+1)]*(x-i);};
 const allowed=new Uint8Array(n),seen=new Uint8Array(n),queue=new Int32Array(n);
 const lum=(i:number)=>.299*sample[i*4]+.587*sample[i*4+1]+.114*sample[i*4+2];
 for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){
  const u=x/Math.max(1,sw-1),v=y/Math.max(1,sh-1),i=y*sw+x;
  const distances=[v,1-v,u,1-u],side=distances.reduce((best,d,k)=>d<distances[best]?k:best,0);
  const horizontal=side<2,t=horizontal?u:v,curve=value(curves[side],t);
  if(curve<=0||distances[side]>Math.min(.065,curve))continue;
  const depth=horizontal?sh:sw,inside=Math.min(depth-1,Math.round((Math.min(.12,curve+.025))*(depth-1)));
  const ix=horizontal?x:side===2?inside:sw-1-inside,iy=horizontal?(side===0?inside:sh-1-inside):y,j=iy*sw+ix;
  const delta=Math.sqrt(((sample[i*4]-sample[j*4])**2+(sample[i*4+1]-sample[j*4+1])**2+(sample[i*4+2]-sample[j*4+2])**2)/3);
  if(delta>14&&lum(j)-lum(i)>9)allowed[i]=1;
 }
 let head=0,tail=0;const push=(i:number)=>{if(allowed[i]&&!seen[i]){seen[i]=1;queue[tail++]=i;}};
 for(let x=0;x<sw;x++){push(x);push((sh-1)*sw+x);}
 for(let y=0;y<sh;y++){push(y*sw);push(y*sw+sw-1);}
 while(head<tail){const i=queue[head++],x=i%sw,y=(i/sw)|0;if(x)push(i-1);if(x<sw-1)push(i+1);if(y)push(i-sw);if(y<sh-1)push(i+sw);}
 if(!tail)return out;
 const ctx=out.getContext('2d',{willReadFrequently:true})!,pixels=ctx.getImageData(0,0,w,h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const a=Math.min(sw-1,Math.round(x*(sw-1)/Math.max(1,w-1))),b=Math.min(sh-1,Math.round(y*(sh-1)/Math.max(1,h-1)));
  if(seen[b*sw+a]){const i=(y*w+x)*4;pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=255;}
 }
 ctx.putImageData(pixels,0,0);return out;
}

/** Local directional paper-level estimate. Unlike global whitening, this
 * follows broad edge shadows without treating individual dark letters as paper.
 * The operation changes intensity only: no cropping, resampling or erasure. */
export function edgeShadowLevels(data:Uint8ClampedArray,w:number,h:number):Float32Array{
 const gray=new Uint8Array(w*h),levels=new Float32Array(w*h).fill(255);
 for(let i=0;i<gray.length;i++)gray[i]=Math.round(.299*data[i*4]+.587*data[i*4+1]+.114*data[i*4+2]);
 const clamp=(v:number,m:number)=>Math.max(0,Math.min(m-1,v));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=x/Math.max(1,w-1),v=y/Math.max(1,h-1),d=Math.min(u,1-u,v,1-v);if(d>=.14)continue;
  const horizontal=Math.min(v,1-v)<=Math.min(u,1-u),radius=Math.max(6,Math.round((horizontal?w:h)*.033)),values:number[]=[];
  for(let cross=-1;cross<=1;cross++)for(let k=-radius;k<=radius;k+=2){const sx=clamp(x+(horizontal?k:cross),w),sy=clamp(y+(horizontal?cross:k),h);values.push(gray[sy*w+sx]);}
  values.sort((a,b)=>a-b);levels[y*w+x]=values[Math.floor((values.length-1)*.75)];
 }
 return levels;
}
function finishEdgeShadows(pixels:ImageData,w:number,h:number){
 const sample=document.createElement('canvas'),scale=Math.min(1,700/Math.max(w,h));sample.width=Math.max(1,Math.round(w*scale));sample.height=Math.max(1,Math.round(h*scale));
 // Sample the enhanced raster without another full-resolution interpolation.
 const sw=sample.width,sh=sample.height,ctx=sample.getContext('2d')!,small=ctx.createImageData(sw,sh);
 for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const sx=Math.min(w-1,Math.round(x*(w-1)/Math.max(1,sw-1))),sy=Math.min(h-1,Math.round(y*(h-1)/Math.max(1,sh-1))),i=(y*sw+x)*4,j=(sy*w+sx)*4;for(let k=0;k<4;k++)small.data[i+k]=pixels.data[j+k];}
 const levels=edgeShadowLevels(small.data,sw,sh);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=x/Math.max(1,w-1),v=y/Math.max(1,h-1),d=Math.min(u,1-u,v,1-v);if(d>=.14)continue;
  const ax=u*(sw-1),ay=v*(sh-1),ix=Math.floor(ax),iy=Math.floor(ay),jx=Math.min(sw-1,ix+1),jy=Math.min(sh-1,iy+1),fx=ax-ix,fy=ay-iy;
  const bg=(levels[iy*sw+ix]*(1-fx)+levels[iy*sw+jx]*fx)*(1-fy)+(levels[jy*sw+ix]*(1-fx)+levels[jy*sw+jx]*fx)*fy;
  const weight=Math.max(0,Math.min(1,(.14-d)/.055)),gain=Math.min(2.4,1+weight*(255/Math.max(85,bg)-1));
  if(gain<=1.012)continue;
  const i=(y*w+x)*4;
  for(let k=0;k<3;k++)pixels.data[i+k]=Math.min(255,pixels.data[i+k]*gain);
 }
}

/**
 * Final Auto Magic margin cleanup. Detect connected edge-shadow artifacts,
 * not a fixed border crop. Work at native output resolution to preserve ink.
 * If a component connects to the interior, or resembles isolated handwriting
 * or a sharp printed rule rather than a broad shadow, leave it untouched.
 */
export function cleanResidualMargins(data:Uint8ClampedArray,w:number,h:number):number{
 if(w<100||h<100||data.length!==w*h*4)return 0;
 const n=w*h,gray=new Uint8Array(n),seen=new Uint8Array(n),band=.075;
 const wx=w-1,hy=h-1,limitX=Math.floor(wx*band),limitY=Math.floor(hy*band);
 const within=(x:number,y:number)=>x<=limitX||x>=wx-limitX||y<=limitY||y>=hy-limitY;
 const dark=(i:number)=>gray[i]<247;
 for(let i=0;i<n;i++)gray[i]=Math.round(.299*data[i*4]+.587*data[i*4+1]+.114*data[i*4+2]);
 let removed=0;
 // A queue is reused for each component, avoiding a full-resolution label map.
 const queue:number[]=[];
 function visit(seed:number){
  if(seen[seed]||!dark(seed))return;
  queue.length=0;queue.push(seed);seen[seed]=1;
  let x0=w,x1=0,y0=h,y1=0,grayCount=0,extendsInside=false;
  const sideCount=[0,0,0,0],minT=[1,1,1,1],maxT=[0,0,0,0],minD=[1,1,1,1],maxD=[0,0,0,0];
  for(let head=0;head<queue.length;head++){
   const i=queue[head],x=i%w,y=(i/w)|0,u=x/wx,v=y/hy;
   x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
   if(gray[i]>65&&gray[i]<238)grayCount++;
   let side=0,d=v;if(1-v<d){side=1;d=1-v;}if(u<d){side=2;d=u;}if(1-u<d){side=3;d=1-u;}
   const t=side<2?u:v;sideCount[side]++;minT[side]=Math.min(minT[side],t);maxT[side]=Math.max(maxT[side],t);minD[side]=Math.min(minD[side],d);maxD[side]=Math.max(maxD[side],d);
   for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1);yy++)for(let xx=Math.max(0,x-1);xx<=Math.min(w-1,x+1);xx++){
    const j=yy*w+xx;if(!dark(j))continue;
    if(!within(xx,yy)){extendsInside=true;continue;}
    if(!seen[j]){seen[j]=1;queue.push(j);}
   }
  }
  if(extendsInside||queue.length<3)return;
  const grayFraction=grayCount/queue.length;
  let evidence=false;
  for(let side=0;side<4;side++){
   if(sideCount[side]<5)continue;
   const span=maxT[side]-minT[side],depth=maxD[side]-minD[side];
   // Shadow must have substantial parallel extent and a soft gray transition.
   // Short marks and sharp isolated rules do not qualify.
   if(grayFraction>.28&&span>=.07&&minD[side]<.042&&(minD[side]<.009||(span>Math.max(.09,depth*3.5)&&depth>.004)))evidence=true;
  }
  // Small clipped corner shadows: require contact with two actual crop edges,
  // not simply a mark near a corner.
  const corner=grayFraction>.28&&(x0/wx<.006||1-x1/wx<.006)&&(y0/hy<.006||1-y1/hy<.006)&&(x1-x0+1)<w*.065&&(y1-y0+1)<h*.065;
  if(!evidence&&!corner)return;
  for(const i of queue){const p=i*4;data[p]=data[p+1]=data[p+2]=255;removed++;}
 }
 // Only seed the margin; flood fill checks all connected neighboring pixels
 // and refuses to clean anything that runs into document content.
 for(let y=0;y<h;y++){
  if(y<=limitY||y>=hy-limitY){for(let x=0;x<w;x++)visit(y*w+x);}
  else{for(let x=0;x<=limitX;x++)visit(y*w+x);for(let x=wx-limitX;x<w;x++)visit(y*w+x);}
 }
 return removed;
}

export async function renderScan(url:string,c:Corners,filter:Filter,rotation:number,maxSide=2200,adjustments:Adjustments=defaultAdjustments):Promise<HTMLCanvasElement>{
  if(!validCorners(c)) throw new Error('Adjust corners to form a valid rectangle.');
  const image=await loadImage(url);
  const extent=Math.max(.35,Math.min(1,Math.max(...c.map(p=>p.x))-Math.min(...c.map(p=>p.x)),Math.max(...c.map(p=>p.y))-Math.min(...c.map(p=>p.y))));
  const scale=Math.min(1,Math.min(4200,maxSide/extent)/Math.max(image.naturalWidth,image.naturalHeight));
  const src=document.createElement('canvas');src.width=Math.max(1,Math.round(image.naturalWidth*scale));src.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const sc=src.getContext('2d',{willReadFrequently:true})!;sc.drawImage(image,0,0,src.width,src.height);
  const data=sc.getImageData(0,0,src.width,src.height).data;
  const dist=(a:Point,b:Point)=>Math.hypot((a.x-b.x)*src.width,(a.y-b.y)*src.height);
  let out=document.createElement('canvas');
  out.width=Math.max(1,Math.round(Math.max(dist(c[0],c[1]),dist(c[3],c[2]))));
  out.height=Math.max(1,Math.round(Math.max(dist(c[0],c[3]),dist(c[1],c[2]))));
  const outputScale=Math.min(1,maxSide/Math.max(out.width,out.height));out.width=Math.max(1,Math.round(out.width*outputScale));out.height=Math.max(1,Math.round(out.height*outputScale));
  let oc=out.getContext('2d',{willReadFrequently:true})!;let pixels=oc.createImageData(out.width,out.height);
  const clamp=(n:number)=>Math.min(255,Math.max(0,n));
  const map=projector(c);
  function raster(coeff:number[]|null){
  for(let y=0;y<out.height;y++)for(let x=0;x<out.width;x++){
    const u=(x+.5)/out.width,v=(y+.5)/out.height;
    const offset=coeff?textDisplacement(coeff,u,v)*Math.min(1,v/.075,(1-v)/.075):0;
    const p=map(u,Math.max(0,Math.min(1,v+offset)));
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
  }
  raster(null);
  // Curved-edge correction is limited to confirmed document crops, not entire unrecognized photos.
  if(filter==='magic'&&c.some((p,i)=>Math.abs(p.x-fullCorners[i].x)>.005||Math.abs(p.y-fullCorners[i].y)>.005)){
    oc.putImageData(pixels,0,0);
    const analysis=document.createElement('canvas'),scale=Math.min(1,1200/Math.max(out.width,out.height));analysis.width=Math.max(1,Math.round(out.width*scale));analysis.height=Math.max(1,Math.round(out.height*scale));
    const ac=analysis.getContext('2d',{willReadFrequently:true})!;ac.drawImage(out,0,0,analysis.width,analysis.height);
    const model=fitTextWarp(extractTextLines(ac.getImageData(0,0,analysis.width,analysis.height).data,analysis.width,analysis.height));
    if(model){raster(model.coeff);oc.putImageData(pixels,0,0);}
    out=flattenPaper(out);oc=out.getContext('2d',{willReadFrequently:true})!;pixels=oc.getImageData(0,0,out.width,out.height);
  }
  if(filter==='magic'){
    // Estimate low-frequency illumination from a downsampled, blurred copy.
    const grid=40,background=new Float32Array(grid*grid*3),light=new Float32Array(grid*grid*3);
    for(let by=0;by<grid;by++)for(let bx=0;bx<grid;bx++){
      const samples:{r:number;g:number;b:number;l:number}[]=[];
      for(let j=0;j<8;j++)for(let k=0;k<8;k++){
        const x=Math.min(out.width-1,Math.floor((bx+(k+.5)/8)*out.width/grid)),y=Math.min(out.height-1,Math.floor((by+(j+.5)/8)*out.height/grid)),i=(y*out.width+x)*4;
        const r=pixels.data[i],g=pixels.data[i+1],b=pixels.data[i+2];samples.push({r,g,b,l:.299*r+.587*g+.114*b});
      }
      samples.sort((a,b)=>a.l-b.l);const upper=samples.slice(45,60),i=(by*grid+bx)*3;
      for(const [k,ch] of (['r','g','b'] as const).entries()){const v=upper.map(p=>p[ch]).sort((a,b)=>a-b);background[i+k]=v[Math.floor(v.length/2)];}
    }
    for(let by=0;by<grid;by++)for(let bx=0;bx<grid;bx++)for(let k=0;k<3;k++){
      const neighbors:number[]=[];for(let j=Math.max(0,by-1);j<=Math.min(grid-1,by+1);j++)for(let i=Math.max(0,bx-1);i<=Math.min(grid-1,bx+1);i++)neighbors.push(background[(j*grid+i)*3+k]);
      neighbors.sort((a,b)=>a-b);
      const white=neighbors[Math.floor(neighbors.length/2)];
      light[(by*grid+bx)*3+k]=Math.min(3.8,255/Math.max(65,white));
    }
    for(let y=0;y<out.height;y++)for(let x=0;x<out.width;x++){
      const xx=x*(grid-1)/Math.max(1,out.width-1),yy=y*(grid-1)/Math.max(1,out.height-1),bx=Math.floor(xx),by=Math.floor(yy),fx=xx-bx,fy=yy-by;
      const bx1=Math.min(grid-1,bx+1),by1=Math.min(grid-1,by+1);
      const i=(y*out.width+x)*4;
      const a=(by*grid+bx)*3,b=(by*grid+bx1)*3,c=(by1*grid+bx)*3,d=(by1*grid+bx1)*3;
      const f0=(light[a]*(1-fx)+light[b]*fx)*(1-fy)+(light[c]*(1-fx)+light[d]*fx)*fy;
      const f1=(light[a+1]*(1-fx)+light[b+1]*fx)*(1-fy)+(light[c+1]*(1-fx)+light[d+1]*fx)*fy;
      const f2=(light[a+2]*(1-fx)+light[b+2]*fx)*(1-fy)+(light[c+2]*(1-fx)+light[d+2]*fx)*fy;
      const r=pixels.data[i]*f0,g=pixels.data[i+1]*f1,bl=pixels.data[i+2]*f2,brightness=.299*r+.587*g+.114*bl,saturation=Math.max(r,g,bl)-Math.min(r,g,bl);
      const target=brightness>=230?255:brightness>=205?185+(brightness-205)*70/25:brightness>=160?112+(brightness-160)*73/45:brightness>=110?55+(brightness-110)*57/50:brightness>=65?20+(brightness-65)*35/45:brightness*20/65,color=saturation>28?1:.35;
      pixels.data[i]=clamp(target+(r-brightness)*color);pixels.data[i+1]=clamp(target+(g-brightness)*color);pixels.data[i+2]=clamp(target+(bl-brightness)*color);
    }
  }
  if(filter==='magic'&&c.some((p,i)=>Math.abs(p.x-fullCorners[i].x)>.005||Math.abs(p.y-fullCorners[i].y)>.005))finishEdgeShadows(pixels,out.width,out.height);
  const a={...adjustments,sharpness:adjustments.sharpness+(filter==='magic'?18:0)};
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
        pixels.data[p]=clamp(v+(a.denoise&&Math.abs(v-avg)<25?(avg-v)*.35:0)+(filter==='magic'?Math.max(-12,Math.min(12,(v-avg)*a.sharpness/100)):(v-avg)*a.sharpness/100));
      }
    }
  }
  // Final touch: remove only classified margin artifacts, after all enhancement.
  if(filter==='magic'&&c.some((p,i)=>Math.abs(p.x-fullCorners[i].x)>.005||Math.abs(p.y-fullCorners[i].y)>.005))cleanResidualMargins(pixels.data,out.width,out.height);
  oc.putImageData(pixels,0,0);
  const turn=((rotation%360)+360)%360;if(!turn&&!adjustments.straighten)return out;
  const rotated=document.createElement('canvas');
  rotated.width=turn%180?out.height:out.width;rotated.height=turn%180?out.width:out.height;
  const rc=rotated.getContext('2d')!;rc.translate(rotated.width/2,rotated.height/2);rc.fillStyle='#fff';rc.fillRect(-rotated.width/2,-rotated.height/2,rotated.width,rotated.height);rc.rotate((turn+adjustments.straighten)*Math.PI/180);rc.drawImage(out,-out.width/2,-out.height/2);
  return rotated;
}

/** Multi-threshold document detector. Finds convex paper contours and scores actual boundary evidence. */
function detectContour(data:Uint8ClampedArray,w:number,h:number):Corners|null{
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

type BoundaryLine={s:number;t:number;score:number};
/** Independent line-based rectangle finder. Textured surroundings are not treated as paper. */
export function detectDocumentLines(data:Uint8ClampedArray,w:number,h:number):{corners:Corners;score:number}|null{
  if(w<30||h<30)return null;
  const cx=(w-1)/2,cy=(h-1)/2,n=w*h,channels=[new Float32Array(n),new Float32Array(n),new Float32Array(n)];
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;for(let k=0;k<3;k++){let s=0;for(let yy=-1;yy<=1;yy++)for(let xx=-1;xx<=1;xx++)s+=data[((y+yy)*w+x+xx)*4+k];channels[k][i]=s/9;}}
  const pixel=(x:number,y:number)=>Math.max(1,Math.min(h-2,Math.round(y)))*w+Math.max(1,Math.min(w-2,Math.round(x)));
  const contrast=(x:number,y:number,nx:number,ny:number)=>{
    const a=pixel(x+nx*3,y+ny*3),b=pixel(x-nx*3,y-ny*3),c=pixel(x+nx*1.3,y+ny*1.3),d=pixel(x-nx*1.3,y-ny*1.3);
    let sum=0,near=0;for(let k=0;k<3;k++){sum+=(channels[k][a]-channels[k][b])**2;near+=(channels[k][c]-channels[k][d])**2;}
    return Math.sqrt(sum/3)*.45+Math.sqrt(near/3)*.55;
  };
  function candidates(horizontal:boolean,positive:boolean):BoundaryLine[]{
    const out:BoundaryLine[]=[],extent=horizontal?h:w,across=horizontal?w:h,center=horizontal?cy:cx,mid=(across-1)/2;
    for(let s=-.65;s<=.651;s+=.065){
      const inv=1/Math.hypot(1,s),nx=horizontal?-s*inv:inv,ny=horizontal?inv:-s*inv;
      for(let t=8;t<extent-8;t+=2){
        if(positive?t<center+extent*.07:t>center-extent*.07)continue;
        let sum=0,hits=0,valid=0;
        for(let a=across*.23;a<across*.78;a+=4){const b=t+s*(a-mid),x=horizontal?a:b,y=horizontal?b:a;if(x<5||x>w-6||y<5||y>h-6)continue;const d=contrast(x,y,nx,ny);valid++;sum+=Math.min(65,d);if(d>9)hits++;}
        if(valid<8||hits/valid<.32)continue;
        out.push({s,t,score:(sum/valid)*(.5+.5*hits/valid)});
      }
    }
    out.sort((a,b)=>b.score-a.score);
    const chosen:BoundaryLine[]=[];for(const l of out){if(chosen.some(q=>Math.abs(q.t-l.t)<4&&Math.abs(q.s-l.s)<.16))continue;chosen.push(l);if(chosen.length===10)break;}return chosen;
  }
  const top=candidates(true,false),bottom=candidates(true,true),left=candidates(false,false),right=candidates(false,true);
  function intersect(a:BoundaryLine,b:BoundaryLine):Point{const x=(b.t+b.s*(a.t-a.s*cx-cy))/(1-b.s*a.s);return{x,y:a.t+a.s*(x-cx)};}
  function evidence(a:Point,b:Point){
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),nx=-dy/len,ny=dx/len;let hits=0,score=0;
    for(let j=1;j<=15;j++){const x=a.x+dx*j/16,y=a.y+dy*j/16,d=contrast(x,y,nx,ny);if(d>8)hits++;score+=Math.min(55,d);}
    return{coverage:hits/15,strength:score/15};
  }
  const cross=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x);
  function texture(c:Point[]){
    const values:number[][]=[];
    for(let y=1;y<=6;y++)for(let x=1;x<=5;x++){const u=x/6,v=y/7,a=c[0],b=c[1],d=c[2],e=c[3];const i=pixel((a.x*(1-u)+b.x*u)*(1-v)+(e.x*(1-u)+d.x*u)*v,(a.y*(1-u)+b.y*u)*(1-v)+(e.y*(1-u)+d.y*u)*v);values.push(channels.map(ch=>ch[i]));}
    const med=[0,1,2].map(k=>values.map(v=>v[k]).sort((a,b)=>a-b)[15]);let sum=0,count=0;
    for(const v of values){const d=Math.sqrt(v.reduce((s,x,k)=>s+(x-med[k])**2,0)/3);sum+=Math.min(50,d);if(d<25)count++;}
    return {uniform:count/values.length,deviation:sum/values.length};
  }
  let best:Point[]|null=null,score=-Infinity;
  for(const t of top)for(const b of bottom)for(const l of left)for(const r of right){
    const c=[intersect(t,l),intersect(t,r),intersect(b,r),intersect(b,l)];
    if(c.some(p=>p.x<4||p.y<4||p.x>w-5||p.y>h-5))continue;
    if(c.some((p,i)=>cross(p,c[(i+1)%4],c[(i+2)%4])<w*h*.035))continue;
    const lengths=c.map((p,i)=>Math.hypot(p.x-c[(i+1)%4].x,p.y-c[(i+1)%4].y));
    const a=Math.abs(c.reduce((s,p,i)=>s+p.x*c[(i+1)%4].y-p.y*c[(i+1)%4].x,0))/2/(w*h);
    if(a<.12||a>.86)continue;
    const ratio=(lengths[0]+lengths[2])/(lengths[1]+lengths[3]);
    if(ratio<.43||ratio>2.1||Math.min(lengths[0],lengths[2])/Math.max(lengths[0],lengths[2])<.58||Math.min(lengths[1],lengths[3])/Math.max(lengths[1],lengths[3])<.58)continue;
    const e=c.map((p,i)=>evidence(p,c[(i+1)%4]));if(e.some(v=>v.coverage<.4))continue;
    const tex=texture(c);if(tex.uniform<.66)continue;
    const sc=(t.score+b.score+l.score+r.score)/260*.28+e.reduce((s,v)=>s+v.strength/55,0)/4*.32+Math.min(...e.map(v=>v.coverage))*.20+tex.uniform*.32+Math.sqrt(a)*.10-Math.abs(t.s-b.s)*.08-Math.abs(l.s-r.s)*.08-tex.deviation*.003;
    if(sc>score){score=sc;best=c;}
  }
  if(!best||score<.86)return null;
  const corners=best.map(p=>({x:p.x/(w-1),y:p.y/(h-1)})) as Corners;
  return validCorners(corners)?{corners,score}:null;
}
function cornerGap(a:Corners,b:Corners){return Math.max(...a.map((p,i)=>Math.hypot(p.x-b[i].x,p.y-b[i].y)));}
function plausiblePaper(c:Corners,w:number,h:number){
  const v=c.map((p,i)=>({x:(c[(i+1)%4].x-p.x)*w,y:(c[(i+1)%4].y-p.y)*h}));
  const lens=v.map(p=>Math.hypot(p.x,p.y));
  if(Math.min(lens[0],lens[2])/Math.max(lens[0],lens[2])<.62||Math.min(lens[1],lens[3])/Math.max(lens[1],lens[3])<.62)return false;
  for(let i=0;i<2;i++){const d=(v[i].x*v[i+2].x+v[i].y*v[i+2].y)/(lens[i]*lens[i+2]);if(d>-.86)return false;}
  return c.every((p,i)=>{const q=c[(i+1)%4];return (q.x-p.x)*(.5-p.y)-(q.y-p.y)*(.5-p.x)>0;});
}
/** Prefer independent agreement. Otherwise use a strong line fit or reject implausible contours. */

/** Trace a centered sheet using local color transitions, including shadowed paper.
 * Each ray compares the paper-facing and background-facing sides of an edge.
 * Robust fits reject text, clothing folds and isolated screen highlights.
 */
export function traceCenteredPaper(data:Uint8ClampedArray,w:number,h:number):Corners|null{
 if(w<40||h<40)return null;
 const median=(a:number[])=>{a.sort((x,y)=>x-y);return a[Math.floor(a.length/2)];};
 const luminance=(a:number[])=>.299*a[0]+.587*a[1]+.114*a[2];
 const distance=(a:number[],b:number[])=>Math.sqrt(((a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2)/3);
 type Sample={u:number;d:number;score:number};
 function trace(side:number,from=.23,to=.77):Sample[]{
  const horizontal=side<2,reverse=side===1||side===3,depth=horizontal?h:w,span=horizontal?w:h,points:Sample[]=[];
  for(let i=0;i<25;i++){
   const u=from+(to-from)*i/24,s=Math.round(u*(span-1)),strip:number[][]=[];
   for(let d=0;d<Math.ceil(depth*.49);d++){
    const z=reverse?depth-1-d:d,indices=[-2,-1,0,1,2].map(k=>{const a=Math.max(0,Math.min(span-1,s+k));return (horizontal?z*w+a:a*w+z)*4;});
    strip.push([0,1,2].map(k=>median(indices.map(j=>data[j+k]))));
   }
   const avg=(a:number,b:number)=>[0,1,2].map(k=>median(strip.slice(a,b).map(v=>v[k])));
   const ref=avg(Math.floor(depth*.32),Math.floor(depth*.48));
   let best=0,offset=0;
   for(let d=3;d<Math.floor(depth*.38);d++){
    const inside=avg(d+1,d+5),outside=avg(d-3,d),g=distance(inside,outside),di=distance(inside,ref);
    if(g<10||di>75||luminance(inside)<luminance(outside)+3)continue;
    const score=g-Math.min(20,di*.18);if(score>best){best=score;offset=d;}
   }
   if(best>7)points.push({u,d:offset,score:best});
  }return points;
 }
 function fit(points:Sample[],degree:number):number[]|null{
  const n=degree+1,m=Array.from({length:n},()=>Array(n+1).fill(0) as number[]);
  for(const p of points){const v=[1,p.u,p.u*p.u];for(let i=0;i<n;i++){for(let j=0;j<n;j++)m[i][j]+=v[i]*v[j];m[i][n]+=v[i]*p.d;}}
  for(let i=0;i<n;i++){let r=i;for(let j=i+1;j<n;j++)if(Math.abs(m[j][i])>Math.abs(m[r][i]))r=j;[m[i],m[r]]=[m[r],m[i]];const q=m[i][i];if(Math.abs(q)<1e-8)return null;for(let j=i;j<=n;j++)m[i][j]/=q;for(let k=0;k<n;k++)if(k!==i){const s=m[k][i];for(let j=i;j<=n;j++)m[k][j]-=s*m[i][j];}}
  return m.map(r=>r[n]);
 }
 const evaluate=(c:number[],u:number)=>c[0]+c[1]*u+(c[2]||0)*u*u;
 function robust(points:Sample[],degree:number,depth:number){
  if(points.length<16)return null;let best:Sample[]=[];let score=0;
  const tolerance=Math.max(2.5,depth*.018);
  for(let i=0;i<points.length;i+=3)for(let j=i+5;j<points.length;j+=3)for(let k=degree===2?j+5:j;k<points.length;k+=degree===2?3:points.length){
   const coeff=fit(degree===2?[points[i],points[j],points[k]]:[points[i],points[j]],degree);if(!coeff)continue;
   const inliers=points.filter(p=>Math.abs(p.d-evaluate(coeff,p.u))<=tolerance);
   const s=inliers.reduce((sum,p)=>sum+Math.min(55,p.score),0);
   if(s>score){best=inliers;score=s;}
  }
  if(best.length<16||best[best.length-1].u-best[0].u<.35||best.reduce((s,p)=>s+p.score,0)/best.length<13)return null;
  const c=fit(best,degree);if(!c)return null;return c;
 }
 const left=robust(trace(2),1,w),right=robust(trace(3),1,w);
 if(!left||!right)return null;
 const xl=evaluate(left,.5)/(w-1),xr=1-evaluate(right,.5)/(w-1);
 if(xr-xl<.34)return null;
 const from=Math.max(.05,xl+(xr-xl)*.08),to=Math.min(.95,xr-(xr-xl)*.08);
 const top=robust(trace(0,from,to),2,h),bottom=robust(trace(1,from,to),2,h);if(!top||!bottom)return null;
 const xy=(rightSide:boolean,bottomSide:boolean)=>{
  const vertical=rightSide?right:left,horizontal=bottomSide?bottom:top;
  let x=rightSide?xr:xl,y=bottomSide?.85:.15;
  for(let i=0;i<5;i++){
   const d=evaluate(horizontal,x)/(h-1);y=bottomSide?1-d:d;
   const s=evaluate(vertical,y)/(w-1);x=rightSide?1-s:s;
  }
  // Keep a small external margin; curved-edge refinement removes remaining surroundings.
  return {x:Math.max(0,Math.min(1,x+(rightSide?.004:-.004))),y:Math.max(0,Math.min(1,y+(bottomSide?.004:-.004)))};
 };
 const c=[xy(false,false),xy(true,false),xy(true,true),xy(false,true)] as Corners;
 if(!validCorners(c)||!plausiblePaper(c,w,h))return null;
 const area=Math.abs(c.reduce((s,p,i)=>s+p.x*c[(i+1)%4].y-p.y*c[(i+1)%4].x,0))/2;
 return area>.16&&area<.96?c:null;
}

export function detectBrightPaper(data:Uint8ClampedArray,w:number,h:number):Corners|null{
  const contour=detectContour(data,w,h);
  // Bound the line search resolution, even when detecting a full-resolution capture.
  const scale=Math.min(1,192/Math.max(w,h)),sw=Math.max(1,Math.round(w*scale)),sh=Math.max(1,Math.round(h*scale));
  let reduced=data;
  if(sw!==w||sh!==h){reduced=new Uint8ClampedArray(sw*sh*4);for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const j=(Math.min(h-1,Math.round(y*(h-1)/Math.max(1,sh-1)))*w+Math.min(w-1,Math.round(x*(w-1)/Math.max(1,sw-1))))*4,i=(y*sw+x)*4;for(let k=0;k<4;k++)reduced[i+k]=data[j+k];}}
  const line=detectDocumentLines(reduced,sw,sh);
  if(line){
    if(contour&&plausiblePaper(contour,w,h)&&cornerGap(contour,line.corners)<.045)return contour;
    // A small safety margin preserves text near paper edges.
    const center={x:line.corners.reduce((s,p)=>s+p.x,0)/4,y:line.corners.reduce((s,p)=>s+p.y,0)/4};
    return line.corners.map(p=>({x:Math.max(0,Math.min(1,center.x+(p.x-center.x)*1.025)),y:Math.max(0,Math.min(1,center.y+(p.y-center.y)*1.025))})) as Corners;
  }
  return contour&&plausiblePaper(contour,w,h)?contour:traceCenteredPaper(data,w,h);
}

// Seeded color segmentation; central paper is locally homogeneous even in shadow.
export function segmentPaper(data:Uint8ClampedArray,w:number,h:number):Corners|null{
 if(w<32||h<32)return null;
 const n=w*h,med=(a:number[])=>{a.sort((x,y)=>x-y);return a[Math.floor(a.length/2)];};
 const refs:number[][]=[[],[],[]];
 for(let y=Math.floor(h*.40);y<h*.65;y++)for(let x=Math.floor(w*.40);x<w*.60;x++)for(let k=0;k<3;k++)refs[k].push(data[(y*w+x)*4+k]);
 const ref=refs.map(med),diff=new Float32Array(n);
 for(let i=0;i<n;i++)diff[i]=Math.sqrt(((data[i*4]-ref[0])**2+(data[i*4+1]-ref[1])**2+(data[i*4+2]-ref[2])**2)/3);
 type S={u:number;v:number};
 function fit(points:S[],degree:number){
  if(points.length<6)return null;const size=degree+1;
  function solve(p:S[]){const m=Array.from({length:size},()=>Array(size+1).fill(0) as number[]);for(const {u,v} of p){const a=[1,u,u*u];for(let i=0;i<size;i++){for(let j=0;j<size;j++)m[i][j]+=a[i]*a[j];m[i][size]+=a[i]*v;}}
   for(let i=0;i<size;i++){let r=i;for(let j=i+1;j<size;j++)if(Math.abs(m[j][i])>Math.abs(m[r][i]))r=j;[m[i],m[r]]=[m[r],m[i]];const q=m[i][i];if(Math.abs(q)<1e-9)return null;for(let j=i;j<=size;j++)m[i][j]/=q;for(let k=0;k<size;k++)if(k!==i){const f=m[k][i];for(let j=i;j<=size;j++)m[k][j]-=f*m[i][j];}}return m.map(r=>r[size]);}
  let c=solve(points);if(!c)return null;
  const ev=(u:number)=>c![0]+c![1]*u+(c![2]||0)*u*u;
  const err=points.map(p=>Math.abs(p.v-ev(p.u))),tol=Math.max(.012,med(err)*2.8);
  const inliers=points.filter(p=>Math.abs(p.v-ev(p.u))<=tol);if(inliers.length<points.length*.68)return null;
  c=solve(inliers);if(!c)return null;
  if(inliers.reduce((s,p)=>s+Math.abs(p.v-ev(p.u)),0)/inliers.length>.023)return null;
  return c;
 }
 const ev=(c:number[],u:number)=>c[0]+c[1]*u+(c[2]||0)*u*u;
 let best:Corners|null=null,bestScore=-Infinity;
 for(const threshold of [20,30,40,50]){
  const mask=new Uint8Array(n),dilated=new Uint8Array(n),closed=new Uint8Array(n),seen=new Uint8Array(n),queue=new Int32Array(n);
  for(let i=0;i<n;i++)mask[i]=diff[i]<threshold?1:0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let yes=0;for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1)&&!yes;yy++)for(let xx=Math.max(0,x-1);xx<=Math.min(w-1,x+1);xx++)if(mask[yy*w+xx]){yes=1;break;}dilated[y*w+x]=yes;}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let yes=1;for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1)&&yes;yy++)for(let xx=Math.max(0,x-1);xx<=Math.min(w-1,x+1);xx++)if(!dilated[yy*w+xx]){yes=0;break;}closed[y*w+x]=yes;}
  for(let seed=0;seed<n;seed++){
   if(seen[seed]||!closed[seed])continue;let head=0,tail=1,central=0,x0=w,x1=0,y0=h,y1=0;queue[0]=seed;seen[seed]=1;
   while(head<tail){const i=queue[head++],x=i%w,y=(i/w)|0;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);if(x>w*.40&&x<w*.60&&y>h*.42&&y<h*.63)central++;
    for(const j of [x?i-1:-1,x<w-1?i+1:-1,y?i-w:-1,y<h-1?i+w:-1])if(j>=0&&!seen[j]&&closed[j]){seen[j]=1;queue[tail++]=j;}}
   if(tail<n*.13||tail>n*.94||central<n*.025||x1-x0<w*.30||y1-y0<h*.30||tail/((x1-x0+1)*(y1-y0+1))<.64)continue;
   const l=new Int32Array(h).fill(w),r=new Int32Array(h).fill(-1),t=new Int32Array(w).fill(h),b=new Int32Array(w).fill(-1);
   for(let i=0;i<tail;i++){const q=queue[i],x=q%w,y=(q/w)|0;l[y]=Math.min(l[y],x);r[y]=Math.max(r[y],x);t[x]=Math.min(t[x],y);b[x]=Math.max(b[x],y);}
   const L:S[]=[],R:S[]=[],T:S[]=[],B:S[]=[];
   for(let y=Math.ceil(y0+(y1-y0)*.20);y<=y1-(y1-y0)*.20;y++){if(r[y]-l[y]<(x1-x0)*.52)continue;L.push({u:y/(h-1),v:l[y]/(w-1)});R.push({u:y/(h-1),v:r[y]/(w-1)});}
   for(let x=Math.ceil(x0+(x1-x0)*.20);x<=x1-(x1-x0)*.20;x++){if(b[x]-t[x]<(y1-y0)*.52)continue;T.push({u:x/(w-1),v:t[x]/(h-1)});B.push({u:x/(w-1),v:b[x]/(h-1)});}
   const lc=fit(L,1),rc=fit(R,1);if(!lc||!rc)continue;
   // Refine horizontal boundaries by contrast rather than absolute paper color.
   function horizontal(bottom:boolean,fallback:S[]){
    const edge=bottom?y1:y0,yr=edge/(h-1),xl=ev(lc!,yr),xr=ev(rc!,yr),rays:S[]=[];
    for(let j=0;j<25;j++){
     const u=xl+(xr-xl)*(.06+.88*j/24),x=Math.round(u*(w-1));if(x<2||x>w-3)continue;
     let score=0,best=0;
     for(let y=Math.max(4,edge-Math.round(h*.10));y<=Math.min(h-5,edge+Math.round(h*.10));y++){
      let delta=0,d2=0;for(let k=0;k<3;k++){let a=0,b=0;for(let dx=-1;dx<=1;dx++)for(let dy=1;dy<=3;dy++){a+=data[((y+(bottom?-dy:dy))*w+x+dx)*4+k];b+=data[((y+(bottom?dy:-dy))*w+x+dx)*4+k];}const d=(a-b)/9;delta+=d;d2+=d*d;}
      const strength=Math.sqrt(d2/3)-Math.abs(y-edge)*.33;
      if(delta>9&&strength>score){score=strength;best=y;}
     }
     if(score>9)rays.push({u,v:best/(h-1)});
    }
    if(rays.length>=16){const ends=rays.filter((_,i)=>i<Math.ceil(rays.length*.25)||i>=Math.floor(rays.length*.75));const line=fit(ends,1);if(line)return line;}
    return fit(fallback,2);
   }
   const tc=horizontal(false,T),bc=horizontal(true,B);if(!tc||!bc)continue;
   function corner(right:boolean,bottom:boolean){let x=(right?x1:x0)/(w-1),y=(bottom?y1:y0)/(h-1);for(let k=0;k<5;k++){y=ev(bottom?bc!:tc!,x);x=ev(right?rc!:lc!,y);}return{x:Math.max(0,Math.min(1,x)),y:Math.max(0,Math.min(1,y))};}
   const c=[corner(false,false),corner(true,false),corner(true,true),corner(false,true)] as Corners;
   const area=Math.abs(c.reduce((s,p,i)=>s+p.x*c[(i+1)%4].y-p.y*c[(i+1)%4].x,0))/2;
   if(area<.14||area>.96||tail/(n*area)<.64||tail/(n*area)>1.15)continue;
   const lengths=c.map((p,i)=>Math.hypot((p.x-c[(i+1)%4].x)*w,(p.y-c[(i+1)%4].y)*h));
   if(Math.min(lengths[0],lengths[2])/Math.max(lengths[0],lengths[2])<.55||Math.min(lengths[1],lengths[3])/Math.max(lengths[1],lengths[3])<.55)continue;
   if(c.some((p,i)=>{const q=c[(i+1)%4],s=c[(i+2)%4];return (q.x-p.x)*(s.y-q.y)-(q.y-p.y)*(s.x-q.x)<.015;}))continue;
   const sample=(x:number,y:number)=>{const ix=Math.max(0,Math.min(w-1,Math.round(x))),iy=Math.max(0,Math.min(h-1,Math.round(y)));return (iy*w+ix)*4;};
   const sideScores:number[]=[];
   for(let side=0;side<4;side++){let hits=0,valid=0;for(let j=1;j<=19;j++){const u=j/20,a=c[side],b=c[(side+1)%4],px=a.x+(b.x-a.x)*u,py=a.y+(b.y-a.y)*u;const horizontal=side===0||side===2;const x=horizontal?px:ev(side===1?rc:lc,py),y=horizontal?ev(side===0?tc:bc,px):py;const xx=x*(w-1),yy=y*(h-1);if(xx<3||yy<3||xx>w-4||yy>h-4)continue;valid++;const dx=horizontal?0:side===1?-3:3,dy=horizontal?(side===0?3:-3):0,inside=sample(xx+dx,yy+dy),outside=sample(xx-dx,yy-dy);let d=0;for(let k=0;k<3;k++)d+=(data[inside+k]-data[outside+k])**2;if(Math.sqrt(d/3)>11)hits++;else if(horizontal){for(let q=-Math.round(h*.035);q<=Math.round(h*.035);q+=2){const a=sample(xx,yy+q+dy),b=sample(xx,yy+q-dy);let v=0;for(let k=0;k<3;k++)v+=(data[a+k]-data[b+k])**2;if(Math.sqrt(v/3)>16){hits++;break;}}}}sideScores.push(valid<5?.65:hits/valid);}
   if(Math.min(...sideScores)<.26||sideScores.reduce((s,v)=>s+v,0)/4<.50)continue;
   const score=sideScores.reduce((s,v)=>s+v,0)/4+Math.min(...sideScores)*.35+Math.min(1,tail/(n*area))*.25+Math.sqrt(area)*.08-threshold*.0015;
   if(score>bestScore){best=c;bestScore=score;}
  }
 }
 return best;
}

/** A verified longer candidate can rescue a shadow-truncated business sheet.
 * Do not enlarge a crop simply because it is square: require matching top,
 * matching side lines and a continuous physical lower boundary. */
export function preferCompletePaper(base:Corners,alternative:Corners|null,data:Uint8ClampedArray,w:number,h:number):Corners{
 if(!alternative||!validCorners(alternative))return base;
 const dist=(a:Point,b:Point)=>Math.hypot((a.x-b.x)*w,(a.y-b.y)*h);
 const ratio=(c:Corners)=>(dist(c[0],c[1])+dist(c[3],c[2]))/Math.max(1,dist(c[0],c[3])+dist(c[1],c[2]));
 const r=ratio(base),ar=ratio(alternative);
 if(r<.85||ar<.55||ar>.95||Math.abs(ar-8.5/11)>=Math.abs(r-8.5/11)-.04)return base;
 if(Math.hypot(base[0].x-alternative[0].x,base[0].y-alternative[0].y)>.055||Math.hypot(base[1].x-alternative[1].x,base[1].y-alternative[1].y)>.055)return base;
 for(const [top,bottom] of [[0,3],[1,2]]){
  const dy=alternative[bottom].y-base[bottom].y;if(dy<.045||dy>.28)return base;
  const a=alternative[top],b=alternative[bottom],t=(base[bottom].y-a.y)/Math.max(.001,b.y-a.y);
  if(Math.abs(base[bottom].x-(a.x+(b.x-a.x)*t))>.045)return base;
 }
 const sample=(x:number,y:number)=>{const i=(Math.max(0,Math.min(h-1,Math.round(y)))*w+Math.max(0,Math.min(w-1,Math.round(x))))*4;return .299*data[i]+.587*data[i+1]+.114*data[i+2];};
 let hits=0,valid=0;
 for(let j=1;j<=19;j++){
  const t=j/20,a=alternative[3],b=alternative[2],x=(a.x+(b.x-a.x)*t)*(w-1),y=(a.y+(b.y-a.y)*t)*(h-1);
  if(y<8||y>h-9)continue;valid++;
  let evidence=false;for(let offset=-Math.round(h*.025);offset<=Math.round(h*.025);offset+=2){if(sample(x,y+offset-3)-sample(x,y+offset+3)>12){evidence=true;break;}}
  if(evidence)hits++;
 }
 return valid>=12&&hits/valid>=.60?alternative:base;
}

export function detectFrame(source:CanvasImageSource,width:number,height:number,canvas:HTMLCanvasElement,maxSide=280):Corners|null{
  if(!width||!height)return null;
  const scale=Math.min(1,maxSide/Math.max(width,height)),w=Math.max(16,Math.round(width*scale)),h=Math.max(16,Math.round(height*scale));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(source,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h).data;
  // Run at a bounded resolution for consistent live and still-photo detection.
  const limit=maxSide>=280?240:192,ss=Math.min(1,limit/Math.max(w,h));
  let maskPixels=pixels,mw=w,mh=h;
  if(ss<1){mw=Math.max(32,Math.round(w*ss));mh=Math.max(32,Math.round(h*ss));const c=document.createElement('canvas');c.width=mw;c.height=mh;const cx=c.getContext('2d',{willReadFrequently:true})!;cx.drawImage(canvas,0,0,mw,mh);maskPixels=cx.getImageData(0,0,mw,mh).data;}
  let page=segmentPaper(maskPixels,mw,mh);
  if(page&&validCorners(page)){
   if(maxSide>=280){const width=(Math.hypot((page[0].x-page[1].x)*w,(page[0].y-page[1].y)*h)+Math.hypot((page[2].x-page[3].x)*w,(page[2].y-page[3].y)*h))/2,height=(Math.hypot((page[0].x-page[3].x)*w,(page[0].y-page[3].y)*h)+Math.hypot((page[1].x-page[2].x)*w,(page[1].y-page[2].y)*h))/2;
    if(width/Math.max(1,height)>.85){page=preferCompletePaper(page,traceCenteredPaper(pixels,w,h),pixels,w,h);page=preferCompletePaper(page,detectBrightPaper(pixels,w,h),pixels,w,h);}
   }
   // Preserve edge ink with a narrow outward margin; the curved-edge pass trims it.
   const center={x:page.reduce((s,p)=>s+p.x,0)/4,y:page.reduce((s,p)=>s+p.y,0)/4};
   return page.map(p=>({x:Math.max(0,Math.min(1,center.x+(p.x-center.x)*1.025)),y:Math.max(0,Math.min(1,center.y+(p.y-center.y)*1.025))})) as Corners;
  }
  if(maxSide>=280){const traced=traceCenteredPaper(pixels,w,h);if(traced)return traced;}
  return detectBrightPaper(pixels,w,h);
}
export async function autoCorners(url:string):Promise<Corners|null>{
  const img=await loadImage(url);return detectFrame(img,img.naturalWidth,img.naturalHeight,document.createElement('canvas'),420);
}
