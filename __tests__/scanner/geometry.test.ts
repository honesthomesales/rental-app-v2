import { fullCorners, project, validCorners, type Corners } from '@/lib/scanner/image';
describe('scanner perspective geometry',()=>{
  it('maps an uncropped rectangle exactly',()=>{expect(project(fullCorners,.2,.7)).toEqual({x:.2,y:.7});});
  it('maps all four corners of a skewed document',()=>{
    const c:Corners=[{x:.1,y:.1},{x:.8,y:.2},{x:.9,y:.9},{x:.2,y:.8}];
    expect(validCorners(c)).toBe(true);
    [[0,0],[1,0],[1,1],[0,1]].forEach(([u,v],i)=>{const p=project(c,u,v);expect(p.x).toBeCloseTo(c[i].x);expect(p.y).toBeCloseTo(c[i].y);});
  });
  it('rejects crossed corners',()=>expect(validCorners([fullCorners[0],fullCorners[2],fullCorners[1],fullCorners[3]])).toBe(false));
});
