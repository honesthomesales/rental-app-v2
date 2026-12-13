import { PDFDocument } from 'pdf-lib';
export function parsePageRange(value:string,count:number):number[]{
  if(!Number.isInteger(count)||count<1)throw new Error('PDF has no pages.');
  if(!value.trim())return Array.from({length:count},(_,i)=>i);
  const out=new Set<number>();
  for(const item of value.split(',')){
    const m=/^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(item);
    if(!m)throw new Error('Use page numbers or ranges, such as 1,3-5.');
    const a=Number(m[1]),b=Number(m[2]||m[1]);
    if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b>count||a>b)throw new Error('Page range must be within 1–'+count+'.');
    for(let i=a;i<=b;i++)out.add(i-1);
  }
  return [...out];
}
export async function combinePdfs(files:Blob[],ranges:string[]=[]):Promise<Blob>{
  if(!files.length)throw new Error('Choose at least one PDF.');
  const output=await PDFDocument.create();
  for(let i=0;i<files.length;i++){
    const source=await PDFDocument.load(await files[i].arrayBuffer());
    const pages=await output.copyPages(source,parsePageRange(ranges[i]||'',source.getPageCount()));
    pages.forEach(p=>output.addPage(p));
  }
  return new Blob([new Uint8Array(await output.save()).buffer],{type:'application/pdf'});
}
export async function signPdf(file:Blob,png:string,pageNumber:number,position:'left'|'right',widthRatio:number,dateText:string,custom?:{x:number;y:number}):Promise<Blob>{
  const doc=await PDFDocument.load(await file.arrayBuffer());
  const page=doc.getPages()[pageNumber-1];if(!page)throw new Error('Choose a valid page.');
  if(page.getRotation().angle%360!==0)throw new Error('Signing rotated PDF pages is not yet supported.');
  const {x:cx,y:cy,width:pw,height:ph}=page.getCropBox();
  const image=await doc.embedPng(png);
  const scale=Math.min(pw*Math.min(.55,Math.max(.15,widthRatio))/image.width,ph*.18/image.height);
  const width=image.width*scale,height=image.height*scale,margin=Math.min(28,pw*.05,ph*.05);
  const minY=margin+(dateText?14:0),x=cx+(custom?margin+Math.max(0,Math.min(1,custom.x))*(pw-2*margin-width):position==='left'?margin:pw-margin-width),y=cy+(custom?minY+(1-Math.max(0,Math.min(1,custom.y)))*Math.max(0,ph-margin-height-minY):minY);
  page.drawImage(image,{x,y,width,height});
  if(dateText)page.drawText(dateText,{x,y:y-12,size:9});
  return new Blob([new Uint8Array(await doc.save()).buffer],{type:'application/pdf'});
}
export function downloadBlob(blob:Blob,name:string){
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
export function safeName(name:string){return name.trim().replace(/[\\/:*?"<>|]/g,'-').slice(0,120)||'Scan';}
