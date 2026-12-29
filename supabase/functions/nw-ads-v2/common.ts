export const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export async function hash(str:string|Uint8Array){
  const bytes=typeof str==="string"?new TextEncoder().encode(str):str;
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new Uint8Array(bytes))),n=>n.toString(16).padStart(2,"0")).join("");
}
export function png(bytes:Uint8Array){
  if(bytes.length<45||bytes.length>5*1024*1024||
    ![137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82].every((v,i)=>bytes[i]===v))throw Error("PNG");
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(view.getUint32(16)!==1920||view.getUint32(20)!==1080||view.getUint32(bytes.length-8)!==0x49454e44)throw Error("SIZE");
}
