import {coherentPaperBow} from '@/lib/scanner/image';
const curve=(a:number,base=.05)=>Array.from({length:65},(_,i)=>base+a*4*(i/64)*(1-i/64));
test('irregular or one-sided border does not distort text',()=>{
 expect(coherentPaperBow(curve(.03),null)).toBe(0);
 expect(coherentPaperBow(curve(.03),curve(.03))).toBe(0);
 expect(coherentPaperBow(Array.from({length:65},(_,i)=>i%3===0?.06:.005),curve(-.025))).toBe(0);
});
test('consistent physical bend is corrected smoothly and conservatively',()=>{
 const bow=coherentPaperBow(curve(.028),curve(-.028));
 expect(bow).toBeGreaterThan(.02);expect(bow).toBeLessThan(.035);
});
