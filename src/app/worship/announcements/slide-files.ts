const crc = Uint32Array.from({length:256}, (_, i) => {
  for (let j=0;j<8;j++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i;
});

// Store already compressed PNGs as UTF-8 entries. This avoids uploading the archive.
export function pngZip(files: { name:string; data:ArrayBuffer }[]) {
  const body: BlobPart[] = [], index: BlobPart[] = [];
  let offset=0, length=0;
  for (const file of files) {
    const name = new TextEncoder().encode(file.name);
    const bytes = new Uint8Array(file.data);
    let sum=0xffffffff;
    for (const b of bytes) sum=(sum>>>8)^crc[(sum^b)&255];
    const header = new DataView(new ArrayBuffer(30));
    header.setUint32(0,0x04034b50,true);
    header.setUint16(4,20,true);
    header.setUint16(6,0x800,true);
    header.setUint16(12,33,true);
    header.setUint32(14,~sum,true);
    header.setUint32(18,bytes.length,true);
    header.setUint32(22,bytes.length,true);
    header.setUint16(26,name.length,true);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0,0x02014b50,true);
    entry.setUint16(4,20,true);
    new Uint8Array(entry.buffer,6,26).set(new Uint8Array(header.buffer,4));
    entry.setUint32(42,offset,true);
    body.push(header.buffer,name,file.data);
    index.push(entry.buffer,name);
    offset+=30+name.length+bytes.length;
    length+=46+name.length;
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,files.length,true);
  end.setUint16(10,files.length,true);
  end.setUint32(12,length,true);
  end.setUint32(16,offset,true);
  return new Blob([...body,...index,end.buffer],{type:"application/zip"});
}

export async function downloadSlides(date:string, assets:import("./slide-batch").SlideAsset[], urls:string[], single?:number, archive=false) {
  if(!assets.length || urls.length!==assets.length || (single!==undefined && assets.length!==1)) throw Error();
  const files=[];
  for (const [i,f] of assets.entries()) {
    if(f.n!==(single??i+1)||!Number.isInteger(f.slot)||f.slot<1||f.slot>16)throw Error();
    const n=String(f.n).padStart(2,"0");
    const url=new URL(urls[i]);
    const origin=process.env.NEXT_PUBLIC_SUPABASE_URL;
    const isPreview=origin==="https://xghrctxjtjnnhnpqvzav.supabase.co";
    if(archive&&!isPreview)throw Error();
    const bucket=archive?"nw-miri-pv-1227-v3":isPreview?"nw-slides-preview-v2":"nw-slides-prod-v2";
    if(url.origin!==origin || url.username || url.password ||
       url.pathname!=="/storage/v1/object/sign/"+bucket+"/"+f.job+"/"+String(f.slot).padStart(2,"0")+".png") throw Error();
    const r=await fetch(url,{redirect:"error",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer"});
    if(!r.ok || !r.headers.get("content-type")?.startsWith("image/png")) throw Error();
    const data=await r.arrayBuffer();
    const sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),x=>x.toString(16).padStart(2,"0")).join("");
    if(data.byteLength!==f.bytes || sha!==f.sha) throw Error();
    files.push({name:n+"_"+f.label.replace(/[^\p{L}\p{N} ._-]/gu,"")+".png",data});
  }
  if(!files.length) throw Error();
  const a=document.createElement("a");
  a.href=URL.createObjectURL(single?new Blob([files[0].data],{type:"image/png"}):pngZip(files));
  a.download=single?files[0].name:"Newavely-"+date+".zip";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
