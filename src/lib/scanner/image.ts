export type Point = { x: number; y: number };
export type Corners = [Point, Point, Point, Point];
export type Filter = 'original' | 'color' | 'gray' | 'bw';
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
export async function renderScan(url:string,c:Corners,filter:Filter,rotation:number):Promise<HTMLCanvasElement>{
  if(!validCorners(c)) throw new Error('Adjust corners to form a valid rectangle.');
  const image=await loadImage(url);
  const scale=Math.min(1,2200/Math.max(image.naturalWidth,image.naturalHeight));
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
  oc.putImageData(pixels,0,0);
  const rotated=document.createElement('canvas');const turn=((rotation%360)+360)%360;
  rotated.width=turn%180?out.height:out.width;rotated.height=turn%180?out.width:out.height;
  const rc=rotated.getContext('2d')!;rc.translate(rotated.width/2,rotated.height/2);rc.rotate(turn*Math.PI/180);rc.drawImage(out,-out.width/2,-out.height/2);
  return rotated;
}
