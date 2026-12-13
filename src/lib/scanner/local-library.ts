export type LocalDocument={owner:string;id:string;name:string;created:string;pdf:Blob;originals:Blob[];ocrText?:string;cleanedPages?:Blob[]};
function open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{
  const request=indexedDB.open('hhs-scanner-local-v1',2);
  request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('documents')){const store=db.createObjectStore('documents',{keyPath:['owner','id']});store.createIndex('owner','owner');}if(!db.objectStoreNames.contains('queue')){const q=db.createObjectStore('queue',{keyPath:['owner','id']});q.createIndex('owner','owner');}};
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error||new Error('Device library unavailable.'));
});}
export async function saveLocalDocument(owner:string,name:string,pdf:Blob,originals:Blob[]=[],ocrText='',cleanedPages:Blob[]=[]):Promise<string>{
  if(!owner)throw new Error('Sign in again before saving.');
  const id=crypto.randomUUID();const db=await open();try{await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('documents','readwrite');tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||new Error('Unable to save.'));tx.onabort=()=>reject(tx.error||new Error('Save cancelled.'));
    tx.objectStore('documents').add({owner,id,name,created:new Date().toISOString(),pdf,originals,ocrText,cleanedPages} satisfies LocalDocument);
  });return id;}finally{db.close();}
}
export async function listLocalDocuments(owner:string):Promise<LocalDocument[]>{
  if(!owner)return [];const db=await open();try{return await new Promise<LocalDocument[]>((resolve,reject)=>{
    const request=db.transaction('documents','readonly').objectStore('documents').index('owner').getAll(owner);
    request.onsuccess=()=>resolve((request.result as LocalDocument[]).sort((a,b)=>b.created.localeCompare(a.created)));
    request.onerror=()=>reject(request.error||new Error('Unable to open library.'));
  });}finally{db.close();}
}

export type QueueItem={owner:string;id:string;meta:import('./cloud').CloudMeta;state:'queued'|'synced';created:string};
export async function queueUpload(item:QueueItem):Promise<void>{
 const db=await open();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('queue','readwrite');tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);tx.objectStore('queue').put(item);});}finally{db.close();}
}
export async function listQueue(owner:string):Promise<QueueItem[]>{
 const db=await open();try{return await new Promise<QueueItem[]>((resolve,reject)=>{const req=db.transaction('queue','readonly').objectStore('queue').index('owner').getAll(owner);req.onsuccess=()=>resolve(req.result as QueueItem[]);req.onerror=()=>reject(req.error);});}finally{db.close();}
}
