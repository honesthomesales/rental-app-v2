import {autoCorners,renderScan,fullCorners,loadImage} from '/scanner-assets/image.mjs';
const by=id=>document.getElementById(id),pages=[];let active=-1,busy=false;
const status=s=>{by('status').textContent=s;};
function toggle(value){busy=value;for(const id of ['camera','import','filter','rotate','crop','remove','pdf','original'])by(id).disabled=value;}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
function name(){return by('name').value.trim().replace(/[\\/:*?"<>|]/g,'-').slice(0,100)||'Offline scan';}
async function preview(){const list=by('pages');list.replaceChildren();pages.forEach((p,i)=>{const button=document.createElement('button');button.textContent=(active===i?'✓ ':'')+'Page '+(i+1);button.onclick=()=>{if(!busy){active=i;void preview();}};list.appendChild(button);});
 if(active<0||!pages[active]){by('preview').removeAttribute('src');return;}const p=pages[active];by('filter').value=p.filter;toggle(true);try{const c=await renderScan(p.url,p.corners,p.filter,p.rotation,900);by('preview').src=c.toDataURL('image/jpeg',.7);status(pages.length+' page(s) ready.');}catch(e){status(String(e));}finally{toggle(false);}
}
async function add(files){if(busy)return;toggle(true);try{for(const file of files){if(pages.length>=50||file.size>30*1024*1024)continue;const url=URL.createObjectURL(file);try{await loadImage(url);pages.push({file,url,corners:(await autoCorners(url).catch(()=>null))||fullCorners,filter:'magic',rotation:0});active=pages.length-1;}catch{URL.revokeObjectURL(url);}}}finally{toggle(false);}await preview();}
for(const id of ['camera','import'])by(id).onchange=e=>{const files=Array.from(e.target.files||[]);e.target.value='';void add(files);};
by('filter').onchange=e=>{if(pages[active]){pages[active].filter=e.target.value;void preview();}};
by('rotate').onclick=()=>{if(pages[active]){pages[active].rotation=(pages[active].rotation+90)%360;void preview();}};
by('crop').onclick=()=>{if(pages[active]){pages[active].corners=fullCorners;void preview();}};
by('remove').onclick=()=>{if(pages[active]){URL.revokeObjectURL(pages[active].url);pages.splice(active,1);active=pages.length?Math.min(active,pages.length-1):-1;void preview();}};
by('original').onclick=()=>{const p=pages[active];if(p)download(p.file,p.file.name||name()+'-original.jpg');};
by('pdf').onclick=async()=>{if(!pages.length||busy)return;toggle(true);try{const doc=await PDFLib.PDFDocument.create();for(let i=0;i<pages.length;i++){status('Preparing page '+(i+1)+' of '+pages.length);const p=pages[i],c=await renderScan(p.url,p.corners,p.filter,p.rotation),img=await doc.embedJpg(c.toDataURL('image/jpeg',.85)),page=doc.addPage([c.width*.48,c.height*.48]);page.drawImage(img,{x:0,y:0,width:page.getWidth(),height:page.getHeight()});}download(new Blob([await doc.save()],{type:'application/pdf'}),name()+'.pdf');status('PDF downloaded. Keep it until you can import it online.');}catch(e){status(String(e));}finally{toggle(false);}};
window.addEventListener('beforeunload',e=>{if(pages.length){e.preventDefault();e.returnValue='';}});
