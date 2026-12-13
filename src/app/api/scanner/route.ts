import { NextResponse } from 'next/server';
import { requireApiAuth,isAuthError,getAuthorizedServiceClient } from '@/lib/auth/api-auth';
export const dynamic='force-dynamic';
const TABLE='RENT_scanner_documents',BUCKET='hhs-scanner-private';
const categories=['General','Lease','Insurance','Property tax','Receipt','Deed','ID','Other'];
const mimeTypes=['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif','image/gif','image/tiff','image/bmp','image/avif'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type FileSpec={path:string;type:string;size:number;name:string};
const reply=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
function err(e:unknown){console.error('Scanner operation failed',e);return reply({error:'Scanner cloud operation failed. Your local copy is unchanged.'},500);}
async function ensureBucket(db:ReturnType<typeof getAuthorizedServiceClient>){
 const result=await db.storage.getBucket(BUCKET);
 if(result.data){if(result.data.public)throw new Error('Unsafe storage bucket');return;}
 const created=await db.storage.createBucket(BUCKET,{public:false,fileSizeLimit:50*1024*1024,allowedMimeTypes:mimeTypes});
 if(created.error){const check=await db.storage.getBucket(BUCKET);if(!check.data||check.data.public)throw created.error;}
}
export async function GET(request:Request){
 const auth=await requireApiAuth(request,{ownerOnly:true});if(isAuthError(auth))return auth;
 const db=getAuthorizedServiceClient(auth),owner=auth.user.id;
 try{
  const url=new URL(request.url),id=url.searchParams.get('id');
  if(id){
   if(!uuid.test(id))return reply({error:'Invalid document ID'},400);
   const {data,error}=await db.from(TABLE).select('id,files').eq('owner_id',owner).eq('id',id).eq('state','ready').maybeSingle();
   if(error)throw error;if(!data)return reply({error:'Document not found'},404);
   const index=Number(url.searchParams.get('file')||0),files=data.files as FileSpec[];
   if(!Number.isInteger(index)||index<0||index>=files.length)return reply({error:'Invalid file'},400);
   const {data:signed,error:signError}=await db.storage.from(BUCKET).createSignedUrl(files[index].path,120);
   if(signError||!signed)throw signError||new Error('No signed URL');
   return reply({url:signed.signedUrl,name:files[index].name});
  }
  const {data,error}=await db.from(TABLE).select('id,title,folder,category,property_id,tenant_id,lease_id,expires_on,ocr_text,extracted,files,created_at').eq('owner_id',owner).eq('state','ready').order('created_at',{ascending:false}).limit(1000);
  if(error)throw error;
  const [p,t,l]=await Promise.all([db.from('RENT_properties').select('id,address,name').order('address'),db.from('RENT_tenants').select('id,full_name,first_name,last_name,property_id').order('full_name'),db.from('RENT_leases').select('id,property_id,tenant_id,status')]);
  if(p.error||t.error||l.error)throw p.error||t.error||l.error;
  return reply({documents:data||[],properties:p.data||[],tenants:t.data||[],leases:l.data||[]});
 }catch(e){return err(e);}
}
export async function POST(request:Request){
 const auth=await requireApiAuth(request,{ownerOnly:true,write:true});if(isAuthError(auth))return auth;
 const db=getAuthorizedServiceClient(auth),owner=auth.user.id;
 try{
  // Cookie-authenticated mutations must originate on this app's host.
  const origin=request.headers.get('origin');
  if(origin&&origin!==new URL(request.url).origin)return reply({error:'Invalid origin'},403);
  const body=await request.json();
  if(body.action==='finish'){
   if(!uuid.test(String(body.id)))return reply({error:'Invalid ID'},400);
   const {data,error}=await db.from(TABLE).select('id,files,state').eq('owner_id',owner).eq('id',body.id).maybeSingle();
   if(error)throw error;if(!data)return reply({error:'Document not found'},404);
   if(data.state==='ready')return reply({id:data.id,ready:true});
   const {data:objects,error:listError}=await db.storage.from(BUCKET).list(owner+'/'+data.id,{limit:100});
   if(listError)throw listError;
   for(const f of data.files as FileSpec[]){
    const object=objects?.find(o=>o.name===f.path.split('/').pop());
    if(!object||Number(object.metadata?.size)!==f.size)return reply({error:'Upload incomplete. Retry from the saved local copy.'},409);
   }
   const {error:updateError}=await db.from(TABLE).update({state:'ready'}).eq('id',data.id).eq('owner_id',owner).eq('state','pending');
   if(updateError)throw updateError;return reply({id:data.id,ready:true});
  }
  if(body.action!=='start')return reply({error:'Unknown action'},400);
  const title=String(body.title||'').trim(),folder=String(body.folder||'General').trim(),category=String(body.category||'General'),hash=String(body.hash||'');
  if(!title||title.length>180||!folder||folder.length>100||!categories.includes(category)||!/^[a-f0-9]{64}$/.test(hash))return reply({error:'Invalid document details'},400);
  const input=body.files;
  if(!Array.isArray(input)||input.length<1||input.length>51||input[0]?.type!=='application/pdf'||input.some(f=>!f||!mimeTypes.includes(f.type)||!Number.isSafeInteger(f.size)||f.size<1||f.size>50*1024*1024))return reply({error:'Invalid file format or size (50 MB per file maximum).'},400);
  if(input.reduce((sum,f)=>sum+f.size,0)>300*1024*1024)return reply({error:'Document exceeds 300 MB total.'},400);
  const property=body.property_id||null,tenant=body.tenant_id||null,lease=body.lease_id||null;
  if([property,tenant,lease].some(v=>v!==null&&!uuid.test(String(v))))return reply({error:'Invalid rental association'},400);
  if(property){const r=await db.from('RENT_properties').select('id').eq('id',property).maybeSingle();if(r.error||!r.data)return reply({error:'Property not found'},400);}
  if(tenant){const r=await db.from('RENT_tenants').select('id,property_id').eq('id',tenant).maybeSingle();if(r.error||!r.data||(property&&r.data.property_id!==property))return reply({error:'Tenant does not match selected property'},400);}
  if(lease){const r=await db.from('RENT_leases').select('id,property_id,tenant_id').eq('id',lease).maybeSingle();if(r.error||!r.data||(property&&r.data.property_id!==property)||(tenant&&r.data.tenant_id!==tenant))return reply({error:'Lease does not match selected associations'},400);}
  const expires=body.expires_on||null;if(expires&&!/^\d{4}-\d{2}-\d{2}$/.test(expires))return reply({error:'Invalid expiration date'},400);
  await ensureBucket(db);
  const existing=await db.from(TABLE).select('id,state,files').eq('owner_id',owner).eq('content_hash',hash).maybeSingle();
  if(existing.error)throw existing.error;
  if(existing.data?.state==='ready')return reply({id:existing.data.id,ready:true,duplicate:true});
  const id=existing.data?.id||crypto.randomUUID();
  const specs:FileSpec[]=input.map((f,i)=>({path:owner+'/'+id+'/'+String(i).padStart(2,'0')+(i===0?'.pdf':'.'+(f.type.split('/')[1]==='jpeg'?'jpg':f.type.split('/')[1])),type:f.type,size:f.size,name:i===0?title.replace(/\.pdf$/i,'')+'.pdf':'original-'+i+'.'+f.type.split('/')[1].replace('jpeg','jpg')}));
  if(existing.data){
   const previous=existing.data.files as FileSpec[];
   if(previous.length!==specs.length||previous.some((f,i)=>f.size!==specs[i].size||f.type!==specs[i].type))return reply({error:'A different upload is pending for this document. Save a new local copy.'},409);
  }else{
   const extracted=body.extracted&&typeof body.extracted==='object'&&!Array.isArray(body.extracted)?body.extracted:{};
   if(JSON.stringify(extracted).length>10000)return reply({error:'Extracted fields too large'},400);
   const {error}=await db.from(TABLE).insert({id,owner_id:owner,title,folder,category,property_id:property,tenant_id:tenant,lease_id:lease,expires_on:expires,ocr_text:String(body.ocr_text||'').slice(0,200000),extracted,content_hash:hash,files:specs});
   if(error)throw error;
  }
  const {data:objects,error:listError}=await db.storage.from(BUCKET).list(owner+'/'+id,{limit:100});
  if(listError)throw listError;
  const uploads=[];
  for(const f of specs){
   const found=objects?.find(o=>o.name===f.path.split('/').pop());
   if(found){if(Number(found.metadata?.size)!==f.size)return reply({error:'An existing upload differs. Local copy preserved.'},409);uploads.push({path:f.path,done:true});continue;}
   const {data,error}=await db.storage.from(BUCKET).createSignedUploadUrl(f.path,{upsert:false});
   if(error||!data)throw error||new Error('No upload token');
   uploads.push({path:f.path,token:data.token,done:false});
  }
  return reply({id,uploads});
 }catch(e){return err(e);}
}
