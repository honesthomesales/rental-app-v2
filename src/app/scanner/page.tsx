'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { fullCorners, renderScan, autoCorners, loadImage, type Corners, type Filter, type Adjustments, defaultAdjustments, validCorners } from '@/lib/scanner/image';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { createOcr,recognizeCanvas,addSearchLayer,suggestTitle } from '@/lib/scanner/ocr';
import type { Worker } from 'tesseract.js';
import { CloudLibrary } from '@/components/scanner/CloudLibrary';
import { LiveCamera } from '@/components/scanner/LiveCamera';
import { DocumentLibrary } from '@/components/scanner/DocumentLibrary';
import { ScannerTools } from '@/components/scanner/ScannerTools';
import { saveLocalDocument, type LocalDocument } from '@/lib/scanner/local-library';

type ProcessedPage={blob:Blob;width:number;height:number};
type ScanPage = {id:string; source:string; corners:Corners; filter:Filter; rotation:number;adjustments:Adjustments};
const filters: {value:Filter;label:string}[]=[{value:'magic',label:'Auto Magic'},{value:'original',label:'Original color'},{value:'color',label:'Enhanced color'},{value:'gray',label:'Grayscale'},{value:'bw',label:'Black & white'}];
function save(blob:Blob,name:string){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
export default function ScannerPage(){
  const {status,email,role}=useAuth();
  return status==='authenticated'&&email?<ScannerWorkspace key={email} owner={email} cloudEnabled={role==='owner'}/>:<div className="p-6">{status==='loading'?'Checking session…':'Sign in to use Scanner.'}</div>;
}
function ScannerWorkspace({owner,cloudEnabled}:{owner:string;cloudEnabled:boolean}){
  const [revision,setRevision]=useState(0);
  const [camera,setCamera]=useState(false);
  const [advanced,setAdvanced]=useState(false);
  const [tab,setTab]=useState<'capture'|'documents'|'tools'|'cloud'>('documents');
  const [openId,setOpenId]=useState('');
  const [toolDocument,setToolDocument]=useState<LocalDocument|undefined>(undefined);
  const [idMode,setIdMode]=useState(false);
  const [dateStamp,setDateStamp]=useState(false);
  const [insertAfter,setInsertAfter]=useState(false);
  const [pdfPreview,setPdfPreview]=useState('');

  const [searchable,setSearchable]=useState(true);
  const [ocrText,setOcrText]=useState('');
  const [progress,setProgress]=useState('');
  const [notice,setNotice]=useState('');
  const [libraryNotice,setLibraryNotice]=useState('');
  const [prepared,setPrepared]=useState<File|null>(null);
  useEffect(()=>{if(!prepared){setPdfPreview('');return;}const u=URL.createObjectURL(prepared);setPdfPreview(u);return()=>URL.revokeObjectURL(u);},[prepared]);
  const [pages,setPages]=useState<ScanPage[]>([]);
  const [selected,setSelected]=useState('');
  const [name,setName]=useState(()=> 'Scan '+new Date().toLocaleDateString('en-CA')+' '+new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [preview,setPreview]=useState('');
  const [quality,setQuality]=useState(.95);
  const [paper,setPaper]=useState('letter');
  const urls=useRef(new Set<string>());
  const active=pages.find(p=>p.id===selected);
  const confirmed=!!active&&active.corners.some((p,i)=>Math.abs(p.x-fullCorners[i].x)>.005||Math.abs(p.y-fullCorners[i].y)>.005);
  const processed=useRef(new Map<string,{key:string;result:Promise<ProcessedPage>}>());
  const getProcessed=useCallback((p:ScanPage)=>{
    const key=JSON.stringify([p.corners,p.filter,p.rotation,p.adjustments,quality,paper,idMode]);
    const old=processed.current.get(p.id);if(old?.key===key)return old.result;
    const result=(async()=>{
      let canvas=await renderScan(p.source,p.corners,p.filter,p.rotation,2800,p.adjustments);
      // Standard business paper is rendered on the same white sheet seen in the PDF.
      if(paper!=='original'&&!idMode){
        const portrait=paper==='letter'?8.5/11:paper==='legal'?8.5/14:210/297;
        const landscape=canvas.width>canvas.height,target=landscape?1/portrait:portrait;
        const final=document.createElement('canvas');final.width=landscape?2800:Math.round(2800*target);final.height=landscape?Math.round(2800/target):2800;
        const ctx=final.getContext('2d')!;ctx.fillStyle='#fff';ctx.fillRect(0,0,final.width,final.height);ctx.imageSmoothingQuality='high';
        const observed=canvas.width/canvas.height,near=Math.abs(Math.log(observed/target))<.20;
        // Only correct minor aspect distortion for a selected standard sheet;
        // receipts or differently shaped originals are centered without stretching.
        const confirmed=p.corners.some((v,i)=>Math.abs(v.x-fullCorners[i].x)>.005||Math.abs(v.y-fullCorners[i].y)>.005);
        if(near&&confirmed)ctx.drawImage(canvas,0,0,final.width,final.height);else{const scale=Math.min(final.width/canvas.width,final.height/canvas.height),w=canvas.width*scale,h=canvas.height*scale;ctx.drawImage(canvas,(final.width-w)/2,(final.height-h)/2,w,h);}
        canvas=final;
      }
      const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(v=>v?resolve(v):reject(Error('Unable to encode cleaned scan')),'image/jpeg',quality));
      return{blob,width:canvas.width,height:canvas.height};
    })();
    processed.current.set(p.id,{key,result});
    result.catch(()=>{if(processed.current.get(p.id)?.result===result)processed.current.delete(p.id);});
    return result;
  },[quality,paper,idMode]);
  useEffect(()=>{const current=urls.current;return()=>{current.forEach(u=>URL.revokeObjectURL(u));current.clear();}},[]);
  useEffect(()=>{let cancelled=false,url='';setPreview('');const timer=setTimeout(()=>{if(active)getProcessed(active).then(c=>{if(!cancelled){url=URL.createObjectURL(c.blob);setPreview(url);}}).catch(e=>{if(!cancelled)setError(String(e));});},100);return()=>{cancelled=true;clearTimeout(timer);if(url)URL.revokeObjectURL(url);};},[active,getProcessed]);
  async function add(files:FileList|File[]|null,liveCorners?:Corners|null){
    if(!files)return;
    const added:ScanPage[]=[];setPrepared(null);setOcrText('');setNotice('');setError('');setBusy(true);
    try{for(const f of Array.from(files)){
      if(!f.type.startsWith('image/')||f.size>30*1024*1024){setError('Only images up to 30 MB are accepted.');continue;}
      if(pages.length+added.length>=50){setError('Maximum 50 pages per document.');break;}
      const source=URL.createObjectURL(f);urls.current.add(source);
      try{await loadImage(source);}catch{URL.revokeObjectURL(source);urls.current.delete(source);setError('One image could not be decoded. Convert HEIC or unsupported images to JPEG first.');continue;}
      // A failed live estimate must not bypass the more accurate still-photo detector.
      const stillCorners=await autoCorners(source).catch(()=>null);
      const detected=stillCorners||liveCorners||null;
      added.push({id:crypto.randomUUID(),source,corners:detected||fullCorners.map(p=>({...p})) as Corners,filter:'magic',rotation:0,adjustments:{...defaultAdjustments}});
    }
    setPages(p=>{const i=insertAfter?p.findIndex(x=>x.id===selected):-1;return i>=0?[...p.slice(0,i+1),...added,...p.slice(i+1)]:[...p,...added];});if(added.length){setSelected(added[added.length-1].id);const found=added[added.length-1].corners.some((p,i)=>Math.abs(p.x-fullCorners[i].x)>.005||Math.abs(p.y-fullCorners[i].y)>.005);setAdvanced(false);if(!found){setAdvanced(false);setNotice('Paper edges could not be confirmed. Retake or open Crop to adjust.');}}}finally{setBusy(false);}
  }
  function patch(change:Partial<ScanPage>){setPrepared(null);setOcrText('');setNotice('');setPages(p=>p.map(v=>v.id===selected?{...v,...change}:v));}
  function remove(){if(!active)return;setPrepared(null);setOcrText('');setNotice('');const rest=pages.filter(p=>p.id!==selected);URL.revokeObjectURL(active.source);urls.current.delete(active.source);processed.current.delete(active.id);setPages(rest);setSelected(rest[0]?.id||'');}
  async function exportFile(kind:'pdf'|'jpg'|'share'|'original'|'library'){
    setBusy(true);setError('');setProgress('');
    let worker:Worker|undefined;
    try{
      if(kind!=='original'&&pages.some(p=>p.corners.every((v,i)=>Math.abs(v.x-fullCorners[i].x)<.005&&Math.abs(v.y-fullCorners[i].y)<.005)))throw Error('Confirm the paper edges first. Retake or adjust the crop; the full photo will not be saved as a scan.');
      const safe=name.trim().replace(/[\\/:*?"<>|]/g,'-').slice(0,120)||'Scan';
      if(idMode&&kind!=='original'&&kind!=='jpg'&&pages.length!==2)throw new Error('ID mode requires exactly two photos.');
      if(kind==='original'&&active){const blob=await (await fetch(active.source)).blob();const ext=blob.type==='image/png'?'png':blob.type==='image/webp'?'webp':blob.type==='image/heic'?'heic':'jpg';save(blob,safe+'-original.'+ext);return;}
      if(kind==='jpg'&&active){const p=await getProcessed(active);save(p.blob,safe+'.jpg');return;}
      const doc=await PDFDocument.create();
      const recognized:string[]=[],cleanedPages:Blob[]=[];let ocrWarning='';const font=searchable||dateStamp?await doc.embedFont(StandardFonts.Helvetica):null;
      const idPage=idMode?doc.addPage([612,792]):null;
      if(searchable){try{
       setProgress('Starting text recognition…');let timer:ReturnType<typeof setTimeout>|undefined,expired=false;
       const startup=createOcr(setProgress).then(w=>{if(expired){void w.terminate().catch(()=>{});throw Error('OCR startup timed out');}return w;});
       try{worker=await Promise.race([startup,new Promise<Worker>((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error('OCR startup timed out'));},15000);})]);}finally{if(timer)clearTimeout(timer);}
      }catch{ocrWarning='Text recognition unavailable; cleaned images were still saved.';}}
      for(const p of pages){
        const c=await getProcessed(p);cleanedPages.push(c.blob);
        const img=await doc.embedJpg(await c.blob.arrayBuffer());
        const size:[number,number]=paper==='letter'?[612,792]:paper==='legal'?[612,1008]:paper==='a4'?[595.28,841.89]:[c.width*.48,c.height*.48];
        if(c.width>c.height&&paper!=='original')size.reverse();
        const page=idPage||doc.addPage(size);const ratio=idPage?Math.min(480/img.width,330/img.height):Math.min(size[0]/img.width,size[1]/img.height);
        const w=img.width*ratio,h=img.height*ratio,x=idPage?(612-w)/2:(size[0]-w)/2,y=idPage?(pages.indexOf(p)===0?414:36)+(330-h)/2:(size[1]-h)/2;
        page.drawImage(img,{x,y,width:w,height:h});
        if(worker&&font){setProgress('Recognizing page '+(pages.indexOf(p)+1)+' of '+pages.length);try{const u=URL.createObjectURL(c.blob);try{const source=await loadImage(u);const canvas=document.createElement('canvas');canvas.width=c.width;canvas.height=c.height;canvas.getContext('2d')!.drawImage(source,0,0);const result=await recognizeCanvas(worker,canvas);recognized.push(result.text);addSearchLayer(page,font,result,x,y,w,h);}finally{URL.revokeObjectURL(u);}}catch{ocrWarning='Some pages could not be recognized; the cleaned images were preserved.';}}
      }
      if(dateStamp&&font)for(const page of doc.getPages()){const stamp=new Date().toLocaleDateString('en-US');page.drawRectangle({x:8,y:5,width:font.widthOfTextAtSize(stamp,10)+8,height:15,color:rgb(1,1,1),opacity:.85});page.drawText(stamp,{font,size:10,x:12,y:8,color:rgb(.15,.15,.15)});}
      const text=recognized.join('\n\n');setOcrText(text);
      const bytes=await doc.save();const blob=new Blob([new Uint8Array(bytes).buffer],{type:'application/pdf'});
      if(kind==='library'){const originals=await Promise.all(pages.map(async p=>(await fetch(p.source)).blob()));const id=await saveLocalDocument(owner,safe+'.pdf',blob,originals,text,idMode||dateStamp?[]:cleanedPages);setRevision(n=>n+1);setOpenId(id);setLibraryNotice('');setNotice('Saved cleaned PDF and preserved original photos separately.');for(const p of pages){URL.revokeObjectURL(p.source);urls.current.delete(p.source);}processed.current.clear();setPages([]);setSelected('');setPrepared(null);setAdvanced(false);setName('Scan '+new Date().toLocaleDateString('en-CA')+' '+new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}));setTab('documents');}
      else if(kind==='share'){setPrepared(new File([blob],safe+'.pdf',{type:'application/pdf'}));setNotice('PDF ready. Tap Share prepared PDF.');}
      else save(blob,safe+'.pdf');
      if(ocrWarning){setNotice(ocrWarning);if(kind==='library')setLibraryNotice(ocrWarning);}
    }catch(e){setError(e instanceof Error?e.message:String(e));}finally{if(worker)await worker.terminate().catch(()=>{});setBusy(false);setProgress('');}
  }
  function capture(c:{file:File;corners:Corners|null}){setCamera(false);void add([c.file],c.corners);}
  const button='min-h-11 rounded-lg border border-gray-300 bg-white px-4 py-3 text-sm font-semibold disabled:opacity-40';
  function newScan(){if(pages.length&&!window.confirm('Start a new scan? Unsaved pages will be discarded; saved copies are not affected.'))return;for(const p of pages){URL.revokeObjectURL(p.source);urls.current.delete(p.source);}processed.current.clear();setPages([]);setSelected('');setName('Scan '+new Date().toLocaleDateString('en-CA')+' '+new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}));setPrepared(null);setOcrText('');setNotice('');setError('');}
  return <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
    <header className="flex items-center justify-between"><h1 className="text-2xl font-bold">Scanner</h1>{tab!=='documents'&&<button className={button} disabled={busy} onClick={()=>setTab('documents')}>All documents</button>}</header>

    {camera&&<LiveCamera onClose={()=>setCamera(false)} onCapture={capture}/>}
    <div className={tab==='capture'?'space-y-4':'hidden'}><div className="flex flex-wrap items-center gap-2"><button className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-base font-bold text-white shadow-sm disabled:opacity-40" disabled={busy||pages.length>=50} onClick={()=>setCamera(true)}><span aria-hidden="true">◎</span>{pages.length?'Scan another page':'Scan document'}</button><label className={button+' cursor-pointer'}>Import photo<input className="sr-only" type="file" accept="image/*" multiple disabled={busy} onChange={e=>{void add(e.target.files);e.target.value='';}}/></label>{pages.length>0&&<button className={button} disabled={busy} onClick={newScan}>New</button>}</div>

    {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
    {pages.length>0&&<><div className="flex flex-wrap gap-2">{pages.map((p,i)=><button key={p.id} disabled={busy} className={button+(p.id===selected?' ring-2 ring-blue-600':'')} onClick={()=>setSelected(p.id)}>Page {i+1}</button>)}</div>
    {active&&<div className="space-y-3">
      <section className={(advanced?'':'hidden ')+'space-y-3 rounded-xl border bg-white p-3'}><h2 className="font-semibold">Adjust document corners</h2><div className="relative touch-none"><img src={active.source} alt="Original scan" className="block w-full"/><svg className="absolute inset-0 h-full w-full" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"><polygon points={active.corners.map(p=>p.x*1000+','+p.y*1000).join(' ')} fill="rgba(37,99,235,.12)" stroke="#2563eb" strokeWidth="5"/></svg>{active.corners.map((p,i)=><button key={i} aria-label={'Drag corner '+(i+1)} disabled={busy} className="absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-blue-600 shadow touch-none" style={{left:p.x*100+'%',top:p.y*100+'%'}} onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId))return;const rect=e.currentTarget.parentElement!.getBoundingClientRect();const corners=active.corners.map((q,j)=>j===i?{x:Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(e.clientY-rect.top)/rect.height))}:q) as Corners;if(validCorners(corners))patch({corners});}}/>)}</div>
      <button className={button} disabled={busy} onClick={()=>patch({corners:fullCorners.map(p=>({...p})) as Corners})}>Reset crop</button> <button className={button} disabled={busy} onClick={async()=>{setBusy(true);try{const c=await autoCorners(active.source);if(c)patch({corners:c});else setError('No reliable paper edges found. Adjust corners manually.');}catch(e){setError(String(e));}finally{setBusy(false);}}}>Auto crop</button></section>
      <section className="space-y-2 rounded-xl bg-white p-2"><div className="flex items-center justify-between"><h2 className="font-semibold">{confirmed?'Cleaned scan':'Review capture'}</h2><span className="rounded-full bg-green-100 px-2 py-1 text-xs font-medium text-green-800">{filters.find(f=>f.value===active.filter)?.label}</span></div>{preview?<img src={preview} alt="Processed scan" className="max-h-[72dvh] w-full object-contain bg-white"/>:<p>Processing preview…</p>}<div className="grid grid-cols-4 gap-1 border-t pt-2 text-xs font-medium"><button className="min-h-12 rounded-lg hover:bg-gray-100" disabled={busy} onClick={()=>setCamera(true)}><span className="block text-xl">＋</span>Add</button><button className="min-h-12 rounded-lg hover:bg-gray-100" disabled={busy} onClick={()=>setAdvanced(v=>!v)}><span className="block text-xl">⌗</span>{advanced?'Done':'Crop'}</button><button className="min-h-12 rounded-lg hover:bg-gray-100" disabled={busy} onClick={()=>patch({rotation:(active.rotation+90)%360})}><span className="block text-xl">↶</span>Rotate</button><button className="min-h-12 rounded-lg hover:bg-gray-100" disabled={busy} onClick={remove}><span className="block text-xl">×</span>Remove</button></div><details className="rounded border p-2"><summary className="font-semibold text-sm">Filters & enhancements</summary><div className="mt-2 flex flex-wrap gap-2">{filters.map(f=><button key={f.value} disabled={busy} className={button+(active.filter===f.value?' ring-2 ring-blue-600':'')} onClick={()=>patch({filter:f.value})}>{f.label}</button>)}</div><details className="rounded border p-2"><summary className="font-semibold">Fine adjustments</summary><div className="space-y-2 mt-2">{(['brightness','contrast','sharpness','straighten'] as const).map(k=><label key={k} className="block text-sm capitalize">{k}: {active.adjustments[k]}<input className="w-full" type="range" min={k==='sharpness'?0:k==='straighten'?-10:-50} max={k==='straighten'?10:k==='sharpness'?100:50} step={k==='straighten'?.5:1} value={active.adjustments[k]} disabled={busy} onChange={e=>patch({adjustments:{...active.adjustments,[k]:Number(e.target.value)}})}/></label>)}<label className="flex gap-2 text-sm"><input type="checkbox" checked={active.adjustments.denoise} disabled={busy} onChange={e=>patch({adjustments:{...active.adjustments,denoise:e.target.checked}})}/>Noise reduction</label><label className="flex gap-2 text-sm"><input type="checkbox" checked={active.adjustments.glare} disabled={busy} onChange={e=>patch({adjustments:{...active.adjustments,glare:e.target.checked}})}/>Highlight / glare softening</label><button className={button} disabled={busy} onClick={()=>patch({adjustments:{...defaultAdjustments}})}>Reset adjustments</button></div></details></details></section>
    </div>}
    <section className="space-y-3 rounded-xl border bg-white p-4"><h2 className="font-semibold">Finish document · {pages.length} page(s)</h2><label className="block text-sm">Document name<input className="mt-1 block w-full rounded border p-2" value={name} disabled={busy} onChange={e=>{setPrepared(null);setName(e.target.value);}}/></label><div className="flex gap-2"><button className="flex-1 rounded-xl bg-blue-700 px-4 py-4 font-bold text-white disabled:opacity-40" disabled={busy||!confirmed} onClick={()=>void exportFile('library')}>Save scan</button><button className={button} disabled={busy||!confirmed} onClick={()=>void exportFile('pdf')}>Download PDF</button></div><details className="rounded border p-3"><summary className="font-semibold text-sm">More options</summary><div className="mt-3 space-y-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={insertAfter} disabled={busy} onChange={e=>setInsertAfter(e.target.checked)}/>Insert next photos after selected page</label><div className="flex flex-wrap gap-4"><label className="text-sm">Paper size<select className="ml-2 rounded border p-2" value={paper} disabled={busy} onChange={e=>{setPrepared(null);setPaper(e.target.value);}}><option value="original">Original</option><option value="letter">Letter</option><option value="legal">Legal</option><option value="a4">A4</option></select></label><label className="text-sm">Quality<select className="ml-2 rounded border p-2" value={quality} disabled={busy} onChange={e=>{setPrepared(null);setQuality(Number(e.target.value));}}><option value=".6">Small</option><option value=".85">Standard</option><option value=".95">High</option></select></label></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={idMode} disabled={busy} onChange={e=>{setPrepared(null);setIdMode(e.target.checked);}}/>ID front and back on one Letter page (2 photos)</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={dateStamp} disabled={busy} onChange={e=>{setPrepared(null);setDateStamp(e.target.checked);}}/>Add date stamp to exported pages</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={searchable} disabled={busy} onChange={e=>{setPrepared(null);setSearchable(e.target.checked);}}/>Recognize text and make PDF searchable (English)</label><div className="flex flex-wrap gap-2"><button className={button} disabled={busy} onClick={()=>void exportFile('share')}>Prepare PDF preview / share</button><button className={button} disabled={busy} onClick={()=>void exportFile('jpg')}>Download page JPG</button><button className={button} disabled={busy} onClick={()=>void exportFile('original')}>Download original</button></div></div></details>{busy&&<p role="status">{progress||'Preparing document…'}</p>}{ocrText&&<details><summary className="font-semibold">Recognized text</summary><textarea className="w-full rounded border p-2" readOnly rows={5} value={ocrText}/><div className="flex flex-wrap gap-2"><button className={button} onClick={()=>{setName(suggestTitle(ocrText,'Scan'));setPrepared(null);}}>Suggest document name</button><button className={button} onClick={()=>void navigator.clipboard.writeText(ocrText).catch(()=>setError('Select and copy the text manually.'))}>Copy text</button></div></details>}{notice&&<p role="status" className="text-sm text-blue-800">{notice}</p>}{pdfPreview&&<a className={button+' inline-block'} href={pdfPreview} target="_blank" rel="noopener noreferrer">Open / print PDF preview</a>}{prepared&&<button className={button} onClick={async()=>{try{if(navigator.canShare?.({files:[prepared]}))await navigator.share({files:[prepared],title:prepared.name});else save(prepared,prepared.name);}catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))setError('Sharing unavailable. Download instead.');}}}>Share prepared PDF</button>}</section></>}
    </div><div className={tab==='documents'?'space-y-3':'hidden'}>{libraryNotice&&<p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="status">{libraryNotice}</p>}<DocumentLibrary owner={owner} revision={revision} openId={openId} onSaved={()=>setRevision(n=>n+1)} onScan={()=>{setLibraryNotice('');setTab('capture');setCamera(true);}} onTools={d=>{setToolDocument(d);setTab('tools');}} onCloud={cloudEnabled?()=>setTab('cloud'):undefined}/></div><div className={tab==='tools'?'':'hidden'}><ScannerTools owner={owner} revision={revision} selectedDocument={toolDocument} hideLibrary onSaved={()=>setRevision(n=>n+1)}/></div>
    {cloudEnabled&&<div className={tab==='cloud'?'':'hidden'}><CloudLibrary owner={owner} revision={revision}/></div>}
  </div>;
}
