export function configure(pdfLib:typeof import('pdf-lib')):void;
export function lock(bytes:Uint8Array,password:string,opts?:{algo:'aes256'}):Promise<Uint8Array>;
