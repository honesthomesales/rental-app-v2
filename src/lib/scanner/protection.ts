import * as pdfLib from 'pdf-lib';
export async function encryptPdf(blob:Blob,password:string):Promise<Blob>{
 if(password.length<8||new TextEncoder().encode(password).length>127)throw new Error('Use a password of at least 8 characters and no more than 127 UTF-8 bytes.');
 const engine=await import('./vendor/pdf-lib-encrypt.mjs');
 engine.configure(pdfLib);
 const bytes=await engine.lock(new Uint8Array(await blob.arrayBuffer()),password,{algo:'aes256'});
 return new Blob([new Uint8Array(bytes).buffer],{type:'application/pdf'});
}
type Vault={salt:number[];iv:number[];cipher:number[]};
async function key(pass:string,salt:Uint8Array<ArrayBuffer>){
 const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
const vaultId=(owner:string)=>'hhs-scanner-signature:'+owner;
export function hasSignature(owner:string){try{return !!localStorage.getItem(vaultId(owner));}catch{return false;}}
export async function storeSignature(owner:string,png:string,pass:string){
 if(pass.length<10)throw new Error('Use a signature passphrase of at least 10 characters.');
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(pass,salt),new TextEncoder().encode(png));
 const value:Vault={salt:[...salt],iv:[...iv],cipher:[...new Uint8Array(cipher)]};
 localStorage.setItem(vaultId(owner),JSON.stringify(value));
}
export async function unlockSignature(owner:string,pass:string){
 const saved=localStorage.getItem(vaultId(owner));if(!saved)throw new Error('No saved signature.');
 const value=JSON.parse(saved) as Vault;
 try{const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(value.iv)},await key(pass,new Uint8Array(value.salt)),new Uint8Array(value.cipher));return new TextDecoder().decode(clear);}
 catch{throw new Error('Incorrect passphrase or damaged signature vault.');}
}
export function forgetSignature(owner:string){localStorage.removeItem(vaultId(owner));}
