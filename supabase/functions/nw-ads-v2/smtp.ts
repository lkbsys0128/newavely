// Fixed envelope only. No email, message or subject parameter comes from a customer request.
// Sender and recipient are fixed for each deployment. Never accept either from a request.
import {envelope,type Channel} from "./channel.ts";
const enc=new TextEncoder();
export async function smtp(c:Channel,id:string) {
  const {sender,recipient:to}=c, msg=envelope(c,id);
  const conn=await Deno.connectTls({hostname:"smtp.gmail.com",port:465});
  const timer=setTimeout(()=>{try{conn.close()}catch{}},12000);
  let buf="";
  async function receive(code:number){
    while(true){
      while(!buf.includes("\n")){
        const a=new Uint8Array(2048),n=await conn.read(a);
        if(!n||buf.length>8192)throw Error("SMTP");
        buf+=new TextDecoder().decode(a.subarray(0,n));
      }
      const e=buf.indexOf("\n"),line=buf.slice(0,e);buf=buf.slice(e+1);
      if(Number(line.slice(0,3))!==code)throw Error(code===235?"AUTH":"SMTP");
      if(line[3]===" ")return;
    }
  }
  async function send(line:string,code:number){
    const bytes=enc.encode(line+"\r\n");
    let pos=0;
    while(pos<bytes.length)pos+=await conn.write(bytes.subarray(pos));
    await receive(code);
  }
  try{
    await receive(220);
    await send("EHLO newavely.com",250);

    const pass=(Deno.env.get(c.passwordKey)||"").replace(/\s/g,"");
    if(!/^[a-zA-Z0-9]{16}$/.test(pass))throw Error("AUTH");
    await send("AUTH PLAIN "+btoa("\0"+sender+"\0"+pass),235);
    await send("MAIL FROM:<"+sender+">",250);
    await send("RCPT TO:<"+to+">",250);
    await send("DATA",354);
    const body=["From: "+sender,"To: "+to,"Date: "+new Date().toUTCString(),
      "Message-ID: <nw-"+c.lane+"-v2-"+id+"@gmail.com>","Subject: "+msg.subject,
      "MIME-Version: 1.0","Content-Type: text/plain; charset=us-ascii","",
      msg.text,"."].join("\r\n");
    await send(body,250);
  }finally{clearTimeout(timer);try{conn.close()}catch{}}
}
