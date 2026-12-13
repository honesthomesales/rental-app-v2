'use client';
import {useEffect,useRef,useState} from 'react';
import {detectFrame,type Corners,validCorners,loadImage} from '@/lib/scanner/image';

type Capture={file:File;corners:Corners|null};
const distance=(a:Corners,b:Corners)=>Math.max(...a.map((p,i)=>Math.hypot(p.x-b[i].x,p.y-b[i].y)));
export function LiveCamera({onCapture,onClose}:{onCapture:(capture:Capture)=>void;onClose:()=>void}){
 const stage=useRef<HTMLDivElement>(null);const [stageSize,setStageSize]=useState({w:0,h:0});
 const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),last=useRef<Corners|null>(null),recent=useRef(0),stable=useRef(0),locked=useRef(false),mounted=useRef(false);
 const [outline,setOutline]=useState<Corners|null>(null),[ready,setReady]=useState(false),[error,setError]=useState(''),[ratio,setRatio]=useState(3/4),[capturing,setCapturing]=useState(false),[steady,setSteady]=useState(false);
 useEffect(()=>{const el=stage.current;if(!el)return;const update=()=>{const r=el.getBoundingClientRect();setStageSize({w:r.width,h:r.height});};update();const observer=new ResizeObserver(update);observer.observe(el);return()=>observer.disconnect();},[]);
 useEffect(()=>{
  mounted.current=true;
  let dead=false,timer:ReturnType<typeof setTimeout>|undefined;
  const small=document.createElement('canvas');
  async function start(){
   try{
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Live camera requires HTTPS and a supported browser.');
    const media=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:2560},height:{ideal:1920}}});
    if(dead){media.getTracks().forEach(t=>t.stop());return;}
    stream.current=media;
    const track=media.getVideoTracks()[0];const capabilities=track.getCapabilities?.() as (MediaTrackCapabilities&{focusMode?:string[]})|undefined;
    if(capabilities?.focusMode?.includes('continuous'))void track.applyConstraints({advanced:[{focusMode:'continuous'} as MediaTrackConstraintSet]}).catch(()=>{});
    const v=video.current!;v.srcObject=media;await v.play();if(dead)return;
    function tick(){
     if(dead)return;
     if(v.videoWidth&&v.videoHeight){
      setRatio(v.videoWidth/v.videoHeight);setReady(true);
      if(!locked.current){
       try{
        const found=detectFrame(v,v.videoWidth,v.videoHeight,small,192);
        if(found){
         const prev=last.current,close=prev&&distance(prev,found)<.035;
         stable.current=close?stable.current+1:0;
         const smooth=close?found.map((p,i)=>({x:prev![i].x*.3+p.x*.7,y:prev![i].y*.3+p.y*.7})) as Corners:found;
         last.current=smooth;recent.current=Date.now();setOutline(smooth);setSteady(stable.current>=2);
        }else if(Date.now()-recent.current>320){last.current=null;stable.current=0;setOutline(null);setSteady(false);}
       }catch{last.current=null;setOutline(null);setSteady(false);}
      }
     }
     timer=setTimeout(tick,110);
    }tick();
   }catch(e){if(!dead){setError(e instanceof DOMException&&e.name==='NotAllowedError'?'Camera permission is blocked. Allow camera access in Chrome or use Import photo.':e instanceof Error?e.message:'Camera could not start.');}}
  }
  void start();
  return()=>{dead=true;mounted.current=false;if(timer)clearTimeout(timer);stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;};
 },[]);
 async function capture(){
  const v=video.current;if(!v||!v.videoWidth||locked.current)return;
  locked.current=true;setCapturing(true);
  try{
   const frame=document.createElement('canvas');frame.width=v.videoWidth;frame.height=v.videoHeight;frame.getContext('2d')!.drawImage(v,0,0);
   const found=detectFrame(frame,frame.width,frame.height,document.createElement('canvas'),320);
   const previous=last.current;
   // Never warp from a stale outline or an unstable/conflicting detection.
   let corners=found&&previous&&validCorners(found)&&Date.now()-recent.current<500&&stable.current>=2&&distance(found,previous)<.065?found:null;
   let blob=await new Promise<Blob>((resolve,reject)=>frame.toBlob(b=>b?resolve(b):reject(new Error('Camera capture failed')),'image/jpeg',.96));
   // Android Chromium can expose a higher resolution still image through ImageCapture.
   // Accept it only when it contains the same page, with matching framing.
   const IC=(window as unknown as {ImageCapture?:new(track:MediaStreamTrack)=>{takePhoto:()=>Promise<Blob>}}).ImageCapture;
   const track=stream.current?.getVideoTracks()[0];
   if(IC&&track&&corners){try{
    let timer:ReturnType<typeof setTimeout>|undefined;
    let still:Blob;try{still=await Promise.race([new IC(track).takePhoto(),new Promise<Blob>((_,reject)=>{timer=setTimeout(()=>reject(Error('Still capture timed out')),2500);})]);}finally{if(timer)clearTimeout(timer);}
    const u=URL.createObjectURL(still);try{const image=await loadImage(u);const width=image.naturalWidth,height=image.naturalHeight;
     if(width*height>frame.width*frame.height*1.1&&Math.abs(Math.log((width/height)/(frame.width/frame.height)))<.09){
      const refined=detectFrame(image,width,height,document.createElement('canvas'),320);
      if(refined&&distance(refined,corners)<.065&&still.type==='image/jpeg'){blob=still;corners=refined;}
     }
    }finally{URL.revokeObjectURL(u);}
   }catch{/* retain the frozen video frame */}}
   if(!mounted.current)return;stream.current?.getTracks().forEach(t=>t.stop());onCapture({file:new File([blob],'scan-'+Date.now()+'.jpg',{type:'image/jpeg'}),corners});
  }catch(e){if(mounted.current){setError(String(e));locked.current=false;setCapturing(false);}}
 }
 return <div role="dialog" aria-modal="true" aria-label="Live document camera" className="fixed inset-0 z-[100] flex flex-col bg-black text-white">
  <div className="flex items-center justify-between px-4 py-2"><button type="button" className="min-h-11 rounded-full px-3 text-lg" onClick={onClose}>✕</button><span className="font-semibold tracking-wide">Document camera</span><span className="w-10"/></div>
  <div ref={stage} className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
   <div className="relative max-h-full max-w-full" style={{width:stageSize.w&&stageSize.h?Math.min(stageSize.w,stageSize.h*ratio):'100%',aspectRatio:ratio}}>
    <video ref={video} muted playsInline autoPlay className="absolute inset-0 h-full w-full object-contain"/>
    {ready&&<svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
     {outline?<><polygon points={outline.map(p=>p.x*1000+','+p.y*1000).join(' ')} fill="rgba(34,197,94,.15)" stroke={steady?'#4ade80':'#facc15'} strokeWidth="5" vectorEffect="non-scaling-stroke"/>{outline.map((p,i)=><circle key={i} cx={p.x*1000} cy={p.y*1000} r="8" fill={steady?'#4ade80':'#facc15'}/>)}</>:<rect x="80" y="80" width="840" height="840" rx="12" fill="none" stroke="#ffffff80" strokeWidth="3" strokeDasharray="16 12"/>}
    </svg>}
    {error&&<div className="absolute inset-0 flex items-center justify-center bg-black/80 p-6 text-center"><p role="alert">{error}</p></div>}
   </div>
  </div>
  <div className="flex shrink-0 flex-col items-center gap-2 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-2">
   <p aria-live="polite" className="text-center text-sm">{error?'Close and use Import photo.':capturing?'Cleaning document…':steady?'Edges detected — tap to scan':outline?'Hold steady…':ready?'Center all four paper edges in view':'Starting camera…'}</p>
   <button type="button" aria-label="Capture document" disabled={!ready||capturing||!!error} onClick={()=>void capture()} className="h-[72px] w-[72px] rounded-full border-4 border-white bg-white/90 ring-2 ring-white ring-offset-4 ring-offset-black disabled:opacity-30"/>
   
  </div>
 </div>;
}
