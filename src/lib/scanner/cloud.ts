import {createBrowserSupabaseClient} from '@/lib/auth/browser-client';
export const categories=['General','Lease','Insurance','Property tax','Receipt','Deed','ID','Other'] as const;
export type CloudMeta={title:string;folder:string;category:string;property_id:string;tenant_id:string;lease_id:string;expires_on:string;ocr_text:string;extracted:Record<string,string>};
export type CloudDoc=CloudMeta&{id:string;created_at:string;files:{name:string;size:number;type:string}[]};
export type Catalog={documents:CloudDoc[];properties:{id:string;address:string;name:string}[];tenants:{id:string;full_name:string;first_name:string;last_name:string;property_id:string|null}[];leases:{id:string;property_id:string;tenant_id:string;status:string}[]};
export const blankMeta=(title=''):CloudMeta=>({title,folder:'General',category:'General',property_id:'',tenant_id:'',lease_id:'',expires_on:'',ocr_text:'',extracted:{}});
export async function scannerApi<T>(query='',body?:unknown):Promise<T>{
 const res=await fetch('/api/scanner'+query,{credentials:'same-origin',cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const data=await res.json().catch(()=>({error:'Unable to reach scanner cloud.'}));
 if(!res.ok)throw new Error(data.error||'Cloud request failed');return data as T;
}
export async function hashBlob(blob:Blob){const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}
export async function syncDocument(meta:CloudMeta,pdf:Blob,originals:Blob[],progress:(s:string)=>void){
 const files=[pdf,...originals],hash=await hashBlob(pdf);
 const start=await scannerApi<{id:string;ready?:boolean;duplicate?:boolean;uploads?:{path:string;done:boolean;token?:string}[]}>('',{action:'start',...meta,hash,files:files.map(f=>({type:f.type,size:f.size}))});
 if(start.ready)return start;
 const db=createBrowserSupabaseClient();
 for(let i=0;i<files.length;i++){
  const upload=start.uploads?.[i];if(!upload)throw new Error('Missing upload authorization.');
  if(upload.done)continue;progress('Uploading '+(i+1)+' of '+files.length+' files…');
  const {error}=await db.storage.from('hhs-scanner-private').uploadToSignedUrl(upload.path,upload.token!,files[i],{contentType:files[i].type,upsert:false});
  if(error)throw new Error('Upload interrupted. Retry from your saved device copy.');
 }
 await scannerApi('',{action:'finish',id:start.id});return start;
}
export function extractFields(text:string,category:string):Record<string,string>{
 const lines=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
 const match=(pattern:RegExp)=>lines.find(l=>pattern.test(l))||'';
 const fields:Record<string,string>={};
 const groups:Record<string,Record<string,RegExp>>={
 'Insurance':{'Policy number':/policy\s*(?:no|number|#)/i,'Insured':/named insured|insured:/i,'Expiration':/expir|coverage period/i,'Premium':/premium/i},
 'Property tax':{'Parcel':/parcel|tax map/i,'Tax year':/tax year/i,'Amount due':/amount due|total due/i,'Due date':/due date|pay by/i},
 'Receipt':{'Vendor':/merchant|vendor|store/i,'Total':/\btotal\b/i,'Date':/\bdate\b/i},
 'Deed':{'Grantor':/grantor/i,'Grantee':/grantee/i,'Recording':/recorded|instrument|book.*page/i,'Legal description':/legal description|parcel/i},
 'Lease':{'Rent':/monthly rent|rent amount/i,'Term':/lease term|commencement/i,'Tenant':/tenant/i}
 };
 for(const [name,pattern] of Object.entries(groups[category]||{})){const value=match(pattern);if(value)fields[name]=value.slice(0,250);}
 if(category==='Receipt'&&!fields.Vendor&&lines[0])fields.Vendor=lines[0].slice(0,120);
 return fields;
}
export function matchCatalog(text:string,catalog:Catalog){
 const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
 const hay=' '+norm(text)+' ';
 const properties=catalog.properties.filter(p=>{const address=norm(p.address||'');return address.length>=8&&hay.includes(' '+address+' ');});
 const tenants=catalog.tenants.filter(t=>{const name=norm(t.full_name||[t.first_name,t.last_name].filter(Boolean).join(' '));return name.includes(' ')&&name.length>=6&&hay.includes(' '+name+' ');});
 return {properties,tenants};
}
