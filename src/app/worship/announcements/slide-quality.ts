// Heuristic screen at 480 × 270. Only text-like bands with repeated strokes
// are considered. Illustrations can look like glyphs. This is not OCR.
export type Risk = "edge"|"gap"|"symbols"|"small"|"contrast"|"unknown";
const linear=Array.from({length:256},(_,i)=>i<11?i/3294.6:((i/255+.055)/1.055)**2.4);
export function inspectProof(data:Uint8ClampedArray,w:number,h:number,symbols:string):Risk[]{
  if(w!==480||h!==270||data.length!==w*h*4)return ["unknown"];
  const flags=new Set<Risk>();
  const lum=new Float32Array(w*h);
  for(let i=0;i<lum.length;i++){
    const j=i*4;
    lum[i]=.2126*linear[data[j]]+.7152*linear[data[j+1]]+.0722*linear[data[j+2]];
  }
  let lines=0;
  for(const dark of [false,true]){
    const mask=new Uint8Array(w*h),count=new Uint16Array(h);
    // Thin bright or dark strokes surrounded on both sides by a similar field.
    for(let i=0;i<lum.length;i++){
      const x=i%w,y=Math.floor(i/w);
      for(const d of [2,4]){
        // At the image boundary only the inward sample exists.
        const l=lum[x<d?i+d:i-d],r=lum[x>=w-d?i-d:i+d];
        const t=lum[y<d?i+w*d:i-w*d],b=lum[y>=h-d?i-w*d:i+w*d];
        const bg=dark?Math.max(Math.min(l,r),Math.min(t,b)):Math.min(Math.max(l,r),Math.max(t,b));
        if((dark?(bg+.05)/(lum[i]+.05):(lum[i]+.05)/(bg+.05))>=1.65){
          mask[i]=1;count[y]++;break;
        }
      }
    }
    for(let y=0;y<h;y++){
      if(count[y]<9)continue;
      const top=y;
      while(y<h&&count[y]>=9)y++;
      const height=y-top;
      if(height<4||height>36)continue;
      let start=-1,last=-1,strokes=0,gap=0,bright=0,total=0;
      // Count distinct runs with ink across at least half the band. A thin
      // border can extend a central line all the way to the image edge.
      let tallRuns=0,inTallRun=false,firstInk=-1,lastInk=-1;
      function finish(){
        const width=last-start;
        const line=strokes>=6&&width>=Math.max(38,height*4);
        // Small Korean glyphs can touch in the thumbnail. Allow fewer gaps
        // on long lines only when there are still six separate tall strokes.
        const dense=strokes>=3&&width>=Math.max(38,height*8);
        const vertical=top<2||y>h-2;
        const side=(start<3&&firstInk<=height)||(last>=w-3&&lastInk>=w-1-height);
        const clipped=(line||dense)&&tallRuns>=6&&(vertical||side);
        if(clipped)flags.add("edge");
        if(line||clipped)lines++;
        if(line){
          if(height<=6&&strokes>=10)flags.add("small");
          if(bright<total*.08&&total>65)flags.add("contrast");
          if(/[·•ㆍ]/.test(symbols)&&gap>=Math.max(9,height*1.15))flags.add("gap");
        }
        start=last=-1;strokes=gap=bright=total=0;
        tallRuns=0;inTallRun=false;firstInk=lastInk=-1;
      }
      for(let x=0;x<w;x++){
        let pixels=0,high=0;
        for(let k=top;k<y;k++){
          const i=k*w+x;
          if(!mask[i])continue;
          pixels++;
          const d=Math.min(x,w-1-x,4);
          const bg=dark?Math.max(lum[i-d],lum[i+d]):Math.min(lum[i-d],lum[i+d]);
          if((dark?(bg+.05)/(lum[i]+.05):(lum[i]+.05)/(bg+.05))>=3)high++;
        }
        if(pixels*2<height)inTallRun=false;
        if(!pixels)continue;
        if(last>=0&&x-last>Math.max(24,height*2.1))finish();
        if(pixels*2>=height){
          if(!inTallRun)tallRuns++;
          inTallRun=true;
          if(firstInk<0)firstInk=x;
          lastInk=x;
        }
        if(start<0){start=x;strokes++;}
        else if(x-last>1){strokes++;gap=Math.max(gap,x-last-1);}
        total+=pixels;bright+=high;last=x;
      }
      finish();
    }
  }
  if(symbols&&!flags.has("gap"))flags.add("symbols");
  if(!lines)flags.add("unknown");
  return [...flags];
}
export async function screenProof(proof:string,symbols:string):Promise<Risk[]>{
  try{
    const img=new Image();
    img.src="data:image/png;base64,"+proof;
    await img.decode();
    const canvas=document.createElement("canvas");
    canvas.width=480;canvas.height=270;
    const ctx=canvas.getContext("2d");
    if(!ctx||img.naturalWidth!==480||img.naturalHeight!==270)return ["unknown"];
    ctx.drawImage(img,0,0);
    return inspectProof(ctx.getImageData(0,0,480,270).data,480,270,symbols);
  }catch{return ["unknown"];}
}
