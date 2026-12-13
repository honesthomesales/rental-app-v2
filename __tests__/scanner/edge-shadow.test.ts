import {edgeShadowLevels,preferCompletePaper,type Corners} from '@/lib/scanner/image';
test('directional edge background follows a broad gray strip, not a thin ink stroke',()=>{
 const w=300,h=400,d=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const ink=x>=145&&x<=149&&y>=10&&y<35,v=ink?25:y<24?155:255,i=(y*w+x)*4;d[i]=d[i+1]=d[i+2]=v;d[i+3]=255;}
 const levels=edgeShadowLevels(d,w,h);expect(levels[12*w+120]).toBeCloseTo(155,0);expect(levels[12*w+147]).toBeCloseTo(155,0);expect(levels[200*w+150]).toBe(255);
 expect(Math.min(255,155*255/levels[12*w+120])).toBeGreaterThan(250);expect(25*255/levels[12*w+147]).toBeLessThan(50);
});
test('accepts a longer page only with matching geometry and a real bottom boundary',()=>{
 const w=300,h=400,full:Corners=[{x:.1,y:.10},{x:.9,y:.10},{x:.9,y:.88},{x:.1,y:.88}],short:Corners=[{x:.1,y:.10},{x:.9,y:.10},{x:.9,y:.69},{x:.1,y:.69}];
 const d=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,v=y>40&&y<352&&x>30&&x<270?180:55;d[i]=d[i+1]=d[i+2]=v;d[i+3]=255;}
 expect(preferCompletePaper(short,full,d,w,h)).toEqual(full);
 expect(preferCompletePaper(short,full,new Uint8ClampedArray(w*h*4).fill(180),w,h)).toEqual(short);
});
