import type {Worker} from 'tesseract.js';
import type {PDFPage,PDFFont} from 'pdf-lib';
import { TextRenderingMode, setTextRenderingMode, pushGraphicsState, popGraphicsState } from 'pdf-lib';
export type Word={text:string;bbox:{x0:number;y0:number;x1:number;y1:number}};
export type OcrResult={text:string;words:Word[];confidence:number;width:number;height:number};
export async function createOcr(onProgress:(message:string)=>void):Promise<Worker>{
  const {createWorker}=await import('tesseract.js');
  // Executable assets are served from this app's pinned npm dependencies.
  return createWorker('eng',1,{workerPath:'/scanner-assets/worker.min.js',corePath:'/scanner-assets/core',logger:m=>onProgress(m.status+' '+Math.round(m.progress*100)+'%')});
}
export async function recognizeCanvas(worker:Worker,canvas:HTMLCanvasElement):Promise<OcrResult>{
  const {data}=await worker.recognize(canvas,{}, {text:true,blocks:true});
  const words:Word[]=[];
  for(const b of data.blocks||[])for(const p of b.paragraphs)for(const l of p.lines)for(const w of l.words)if(w.text.trim())words.push({text:w.text,bbox:w.bbox});
  return {text:data.text,confidence:data.confidence,words,width:canvas.width,height:canvas.height};
}
export function addSearchLayer(page:PDFPage,font:PDFFont,result:OcrResult,x:number,y:number,w:number,h:number){
  page.pushOperators(pushGraphicsState(),setTextRenderingMode(TextRenderingMode.Invisible));
  for(const word of result.words){
    const text=word.text.normalize('NFKD').replace(/[^\x20-\x7e]/g,'').trim();
    if(!text)continue;
    const b=word.bbox;const width=(b.x1-b.x0)*w/result.width;
    const size=Math.min((b.y1-b.y0)*h/result.height, width/Math.max(.01,font.widthOfTextAtSize(text,1)));
    if(size<.5)continue;
    page.drawText(text,{font,size,x:x+b.x0*w/result.width,y:y+(result.height-b.y1)*h/result.height});
  }
  page.pushOperators(popGraphicsState());
}
export function suggestTitle(text:string,category:string){
  const line=text.split(/\r?\n/).map(l=>l.trim()).find(l=>l.length>=5&&l.length<=90&&/[a-z]/i.test(l));
  return (line||category||'Scan').replace(/[\\/:*?"<>|]/g,'-').slice(0,90)+' '+new Date().toISOString().slice(0,10);
}
