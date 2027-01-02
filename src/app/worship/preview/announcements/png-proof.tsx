"use client";

import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { importFinished, finishedPngErrorMessage, finishedPngMaxBytes } from "../../announcements/finished-png";
import { PreviewContext } from "@/components/preview-context";
import ui from "../../announcements/announcement-ui.module.css";

type Report = { name:string; ok:boolean; input:string; ms:number; output:string; check:string; heap:string; rgba:string };
const mib = (n:number) => (n / 1048576).toFixed(1) + " MiB";
const heapUsed = () => (performance as Performance & {memory?: {usedJSHeapSize:number}}).memory?.usedJSHeapSize;
function asPng(canvas:HTMLCanvasElement) {
  return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob ? resolve(blob) : reject(Error("encode")),"image/png"));
}
async function loadImage(src:string) {
  const image = new Image(); image.src=src;
  try { await image.decode(); return image; }
  catch (error) { image.removeAttribute("src"); throw error; }
}
async function fixture(width:number,height:number,qr:HTMLImageElement,noisy:boolean) {
  const canvas=document.createElement("canvas"); canvas.width=width; canvas.height=height;
  try {
    const ctx=canvas.getContext("2d",{alpha:false}); if(!ctx)throw Error("canvas");
    const unit=width/1920;
    ctx.fillStyle="#f5f0e4";ctx.fillRect(0,0,width,height);
    if(noisy){
      // Large enough to exercise the former 8 MiB limit, below the new 10 MiB cap.
      const patch=ctx.createImageData(1350,height);
      let r=42;
      for(let i=0;i<patch.data.length;i+=4){
        r^=r<<13;r^=r>>>17;r^=r<<5;
        patch.data[i]=r&255;patch.data[i+1]=(r>>>8)&255;patch.data[i+2]=(r>>>16)&255;patch.data[i+3]=255;
      }
      ctx.putImageData(patch,width-patch.width,0);
    }
    ctx.fillStyle="#26364a";ctx.font="bold "+(64*unit)+"px sans-serif";
    ctx.fillText("Newavely · PNG proof",70*unit,130*unit);
    ctx.fillStyle="#bf3232";ctx.fillRect(70*unit,210*unit,400*unit,48*unit);
    ctx.imageSmoothingEnabled=false;ctx.drawImage(qr,70*unit,470*unit,222*unit,222*unit);
    return new File([await asPng(canvas)],"fixture.png",{type:"image/png"});
  }finally{canvas.width=canvas.height=0;}
}

export function PngProof(){
  const qr=useRef<SVGSVGElement>(null);
  const lock=useRef(false);
  const [running,setRunning]=useState(false);
  const [reports,setReports]=useState<Report[]>([]);
  const [preview,setPreview]=useState("");
  const [fault,setFault]=useState("");
  async function run(){
    if(lock.current || !qr.current)return;
    lock.current=true;setRunning(true);setReports([]);setPreview("");setFault("");
    let source: HTMLImageElement | undefined;
    try{
      source=await loadImage("data:image/svg+xml;charset=utf-8,"+encodeURIComponent(new XMLSerializer().serializeToString(qr.current)));
      const matrix=document.createElement("canvas");matrix.width=222;matrix.height=222;
      const matrixCtx=matrix.getContext("2d",{willReadFrequently:true});
      if(!matrixCtx)throw Error("QR");
      matrixCtx.imageSmoothingEnabled=false;matrixCtx.drawImage(source,0,0,222,222);
      const expected=matrixCtx.getImageData(0,0,222,222).data;
      matrix.width=matrix.height=0;
      for(const [width,height,noisy] of [[1920,1080,false],[3840,2160,true],[1080,1920,false]] as const){
        const file=await fixture(width,height,source,noisy);
        // Separate test fixture generation from the timed production importer.
        await new Promise(resolve=>setTimeout(resolve,100));
        const before=heapUsed();let peak=before;
        const timer=setInterval(()=>{const used=heapUsed(); if(used!==undefined)peak=Math.max(peak??0,used);},25);
        const start=performance.now();
        let data:string;
        try{data=await importFinished(file);}
        finally{clearInterval(timer);const used=heapUsed();if(used!==undefined)peak=Math.max(peak??0,used);}
        const elapsed=Math.round(performance.now()-start);
        const image=await loadImage(data);
        const canvas=document.createElement("canvas");canvas.width=1920;canvas.height=1080;
        let check="",ok=false;
        try{
          const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("check");
          ctx.drawImage(image,0,0);
          const isFhd=image.naturalWidth===1920 && image.naturalHeight===1080;
          if(width>=height){
            const actual=ctx.getImageData(70,470,222,222).data;
            // Check every QR module center at its output scale, not merely the file name.
            let matches=0,total=0;
            for(let y=3;y<222;y+=6)for(let x=3;x<222;x+=6){
              const i=(y*222+x)*4;total++;if((expected[i]<128)===(actual[i]<128))matches++;
            }
            const color=ctx.getImageData(100,230,1,1).data;
            const red=color[0]===191 && color[1]===50 && color[2]===50;
            ok=isFhd && red && matches===total && (!noisy || (file.size>8*1048576 && file.size<=finishedPngMaxBytes));
            check="QR 모듈 "+matches+"/"+total+" · 색상 "+(red?"일치":"불일치");
          }else{
            const left=ctx.getImageData(0,540,1,1).data;
            const middle=ctx.getImageData(960,540,1,1).data;
            const right=ctx.getImageData(1919,540,1,1).data;
            const bars=left[0]===0 && right[0]===0 && middle[0]>0;
            ok=isFhd && bars;check=bars?"좌우 여백 및 이미지 확인":"여백 불일치";
          }
        }finally{canvas.width=canvas.height=0;image.removeAttribute("src");}
        if(noisy)setPreview(data);
        setReports(rows=>[...rows,{name:width+" × "+height,ok,input:mib(file.size),ms:elapsed,
          output:"1920 × 1080 · "+mib(Math.floor((data.length-22)*3/4)),check,
          heap:before===undefined || peak===undefined?"측정 API 미지원":mib(before)+" → "+mib(peak)+" (JS heap)",
          rgba:mib((width*height+1920*1080)*4)+" (입력+출력 RGBA 추정)"}]);
      }
    }catch(error){setFault(finishedPngErrorMessage(error,true));}
    finally{source?.removeAttribute("src");lock.current=false;setRunning(false);}
  }
  return <main className="main-content">
    <PreviewContext worship />
    <h1>PNG 자동 최적화 검증</h1>
    <p>합성 이미지로만 검증하며 저장·외부 전송은 하지 않습니다.</p>
    <div hidden><QRCodeSVG ref={qr} value="https://example.org/newavely-test" size={222} marginSize={4} level="M"/></div>
    <button type="button" className={ui.action} disabled={running} onClick={()=>void run()}>{running?"검증 중…":"이미지 검증 실행"}</button>
    {fault&&<p role="alert">{fault}</p>}
    <div role="status" aria-live="polite">
      {reports.map(report=><section key={report.name}>
        <h2>{report.name} · {report.ok?"통과":"실패"}</h2>
        <p>원본 {report.input} → 출력 {report.output} · {report.ms} ms</p>
        <p>{report.check}</p>
        <p>관측 JS heap: {report.heap}</p>
        <p>{report.rgba}</p>
      </section>)}
      {reports.length===3&&!running&&<p>검증 완료 · {reports.filter(report=>report.ok).length}/3</p>}
    </div>
    {preview&&<figure><figcaption>4K 변환 결과</figcaption>{/* Local data URL: never send this image to the server optimizer. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview} alt="자동 최적화된 FHD 합성 슬라이드" width={1920} height={1080} style={{maxWidth:"100%",height:"auto"}}/>
    </figure>}
  </main>;
}
