import {parsePageRange,combinePdfs} from '@/lib/scanner/pdf';
import {PDFDocument} from 'pdf-lib';
describe('scanner PDF tools',()=>{
 it('parses one-based inclusive ranges without duplicate pages',()=>expect(parsePageRange('1,3-5,3',5)).toEqual([0,2,3,4]));
 it('rejects invalid ranges',()=>{for(const input of ['0','5-2','2-7','abc','1,'])expect(()=>parsePageRange(input,5)).toThrow();});
 it('copies selected pages without modifying original',async()=>{const source=await PDFDocument.create();source.addPage([100,100]);source.addPage([200,200]);const bytes=await source.save();const blob=new Blob([new Uint8Array(bytes).buffer],{type:'application/pdf'});const result=await combinePdfs([blob],['2']);const doc=await PDFDocument.load(await result.arrayBuffer());expect(doc.getPageCount()).toBe(1);expect(doc.getPage(0).getWidth()).toBe(200);expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);});
});
