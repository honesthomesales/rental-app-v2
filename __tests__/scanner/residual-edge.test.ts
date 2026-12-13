import {traceResidualEdge} from '@/lib/scanner/image';
test('removes a curved partial background without treating the whole edge as missing',()=>{
 const w=278,h=360,d=new Uint8ClampedArray(w*h*4);
 for(let x=0;x<w;x++){const top=Math.round(18*Math.sin(Math.PI*x/w));for(let y=0;y<h;y++){const i=(y*w+x)*4,v=y<top?45:165-Math.max(0,y-180)*.20;d[i]=v;d[i+1]=v;d[i+2]=v+5;d[i+3]=255;}}
 const c=traceResidualEdge(d,w,h,0);expect(c).not.toBeNull();expect(c![32]*h).toBeGreaterThan(13);expect(c![0]*h).toBeLessThan(5);
});
test('does not trim a solid page',()=>expect(traceResidualEdge(new Uint8ClampedArray(278*360*4).fill(180),278,360,0)).toBeNull());
