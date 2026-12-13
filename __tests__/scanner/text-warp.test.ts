import {fitTextWarp,textDisplacement} from '@/lib/scanner/image';
const make=(curved:boolean)=>Array.from({length:16},(_,j)=>Array.from({length:30},(_,i)=>{const x=.08+.84*i/29,y=.14+.042*j;return{x,y:y+(curved?textDisplacement([.008,-.022,.006,.005,.009,0],x,y):0)+.0002*Math.sin(i*3+j)};}));
test('text-driven correction reduces repeated line curvature',()=>{const v=fitTextWarp(make(true));expect(v).not.toBeNull();expect(v!.after).toBeLessThan(v!.before*.5);});
test('does not distort an already flat scan',()=>expect(fitTextWarp(make(false))).toBeNull());
test('does not infer a warp from a single line',()=>expect(fitTextWarp(make(true).slice(0,1))).toBeNull());
