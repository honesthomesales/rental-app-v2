import {fitPaperEdge} from '@/lib/scanner/image';
describe('curved paper boundary correction',()=>{
 it('traces a bowed paper edge rather than retaining the background',()=>{
  const w=278,h=360,d=new Uint8ClampedArray(w*h*4);
  for(let x=0;x<w;x++){const u=x/(w-1),top=Math.round(7+19*4*u*(1-u));for(let y=0;y<h;y++){const i=(y*w+x)*4,ink=y>70&&y<260&&y%19===0&&x>20&&x<w-30,v=y<top?95:ink?30:205;d[i]=v;d[i+1]=v;d[i+2]=v;d[i+3]=255;}}
  const curve=fitPaperEdge(d,w,h,0);
  expect(curve).not.toBeNull();
  expect(curve![32]*h).toBeGreaterThan(20);
  expect(curve![32]).toBeGreaterThan(curve![0]);
 });
 it('does not crop a solid paper field',()=>{const d=new Uint8ClampedArray(278*360*4).fill(220);expect(fitPaperEdge(d,278,360,0)).toBeNull();});
});
