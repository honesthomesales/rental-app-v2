import {segmentPaper} from '@/lib/scanner/image';
describe('paper-surface segmentation',()=>{
 it('finds a page despite a strong bottom-side shadow and curved margin',()=>{
  const w=180,h=240,d=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const top=20+9*Math.sin(Math.PI*x/w),bottom=212-5*Math.sin(Math.PI*x/w),paper=x>8-y*.02&&x<149&&y>top&&y<bottom;
   const gray=paper?165-Math.max(0,y-130)*.65-(y%19===0&&x>20&&x<125?45:0):42+((x*7+y*3)%15);
   const i=(y*w+x)*4;d[i]=gray;d[i+1]=gray+2;d[i+2]=gray+12;d[i+3]=255;
  }
  const c=segmentPaper(d,w,h);expect(c).not.toBeNull();expect(c![0].x).toBeLessThan(.10);expect(c![2].x).toBeGreaterThan(.76);expect(c![2].y).toBeGreaterThan(.82);
 });
 it('rejects an unbroken background',()=>expect(segmentPaper(new Uint8ClampedArray(180*240*4).fill(150),180,240)).toBeNull());
});