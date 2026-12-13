import {detectBrightPaper,validCorners} from '@/lib/scanner/image';
describe('document boundary detection',()=>{
 function frame(w:number,h:number,paper:(x:number,y:number)=>boolean,bg=15){const d=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,v=paper(x,y)?(y%17===0&&x>55&&x<130?90:235):bg;d[i]=d[i+1]=d[i+2]=v;d[i+3]=255;}return d;}
 test('detects white paper against black tabletop (previous detector rejected low thresholds)',()=>{const c=detectBrightPaper(frame(180,240,(x,y)=>x>=25&&x<=154&&y>=30&&y<=210),180,240);expect(c).not.toBeNull();expect(validCorners(c!)).toBe(true);expect(c![0].x).toBeCloseTo(25/179,1);expect(c![2].y).toBeCloseTo(210/239,1);});
 test('detects a perspective-skewed document',()=>{const c=detectBrightPaper(frame(200,240,(x,y)=>y>=25&&y<=215&&x>=20+y*.12&&x<=175-y*.06,45),200,240);expect(c).not.toBeNull();expect(validCorners(c!)).toBe(true);});
 test('detects light paper on a light gray background',()=>{expect(detectBrightPaper(frame(180,240,(x,y)=>x>=25&&x<=154&&y>=30&&y<=210,205),180,240)).not.toBeNull();});
 test('rejects a uniform frame',()=>{expect(detectBrightPaper(frame(180,240,()=>false,180),180,240)).toBeNull();});
});
