import {cleanResidualMargins} from '@/lib/scanner/image';
const w=400,h=520;
const blank=()=>new Uint8ClampedArray(w*h*4).fill(255);
function mark(d:Uint8ClampedArray,x:number,y:number,v:number){const i=(y*w+x)*4;d[i]=d[i+1]=d[i+2]=v;}
function lum(d:Uint8ClampedArray,x:number,y:number){return d[(y*w+x)*4];}
test('cleans curved top and bottom edge shadows without altering a nearby signature or initials',()=>{
 const d=blank();
 for(let x=0;x<w;x++){
  const bow=Math.round(16*Math.sin(Math.PI*x/(w-1)));
  for(let k=0;k<5;k++){mark(d,x,2+bow+k,90+k*25);mark(d,x,h-3-bow-k,90+k*25);}
 }
 for(let y=0;y<h;y++)for(let k=0;k<4;k++)mark(d,w-1-k,y,100+k*32);
 for(let x=22;x<42;x++)mark(d,x,h-32+Math.round(3*Math.sin(x)),30);
 for(let x=6;x<80;x++)mark(d,x,420+Math.round(2*Math.sin(x)),22);
 const before=d.slice();
 expect(cleanResidualMargins(d,w,h)).toBeGreaterThan(2000);
 expect(lum(d,200,20)).toBe(255);expect(lum(d,399,250)).toBe(255);
 for(let x=22;x<42;x++){const y=h-32+Math.round(3*Math.sin(x));expect(lum(d,x,y)).toBe(lum(before,x,y));}
 for(let x=6;x<80;x++){const y=420+Math.round(2*Math.sin(x));expect(lum(d,x,y)).toBe(lum(before,x,y));}
});
test('preserves a clean page, sharp printed rule, and edge-connected content extending inward',()=>{
 const d=blank();
 for(let x=8;x<w-8;x++)mark(d,x,12,25);
 for(let y=0;y<70;y++)for(let x=170;x<176;x++)mark(d,x,y,120);
 const before=d.slice();expect(cleanResidualMargins(d,w,h)).toBe(0);expect(d).toEqual(before);
});
