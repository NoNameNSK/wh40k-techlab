import { createServer,request } from 'node:https';
import { createPrivateKey,createPublicKey,randomUUID,sign,verify,type KeyObject } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { z } from 'zod';
import type { AiRegistry } from './ai-registry.ts';
import type { Package } from './ai-package.ts';
import { tacticalPolicySchema } from './ai-tactical-policy.ts';
import { policyFingerprint } from './ai-evaluation-version.ts';

export type Status=Awaited<ReturnType<AiRegistry['status']>>;
export type Exchange=(id?:string,item?:Package)=>Promise<Status>;
const route='/v1/strategy';
const limit=1024*1024;
const packet=z.strictObject({nonce:z.uuid(),time:z.int(),id:z.uuid().optional(),item:z.unknown().optional()});
const bytes=(direction:string,body:Buffer)=>Buffer.concat([Buffer.from('ncf-v1/'+direction+'\n'),body]);
function key(file:string,secret=false):KeyObject{
  const pem=readFileSync(file);
  const k=secret?createPrivateKey(pem):createPublicKey(pem);
  if(k.asymmetricKeyType!=='ed25519') throw Error('Ed25519 required');
  return k;
}
function encode(data:unknown,direction:string,privateKey:string){
  const body=Buffer.from(JSON.stringify(data));
  if(body.length>limit) throw Error('Oversized request');
  const signature=sign(null,bytes(direction,body),key(privateKey,true)).toString('base64');
  return {body,headers:{'content-type':'application/json','content-length':body.length,'x-signature':signature}};
}
async function decode(req:IncomingMessage,direction:string,publicKey:string){
  const length=Number(req.headers['content-length']);
  if(!Number.isInteger(length)||length<1||length>limit) throw Error('Invalid size');
  const chunks:Buffer[]=[];
  let count=0;
  for await(const chunk of req){
    count+=chunk.length;
    if(count>limit) throw Error('Oversized request');
    chunks.push(chunk);
  }
  const body=Buffer.concat(chunks);
  if(count!==length||!verify(null,bytes(direction,body),key(publicKey),Buffer.from(String(req.headers['x-signature']),'base64')))
    throw Error('Bad signature');
  return JSON.parse(body.toString());
}
export type Keys={privateKey:string;peerKey:string};
export function receiver(registry:AiRegistry,keys:Keys,tls:{key:Buffer;cert:Buffer}){
  const seen=new Map<string,number>();
  return createServer({...tls,minVersion:'TLSv1.2',requestTimeout:15000},async(req,res)=>{
    try{
      if(req.url!==route||req.method!=='POST'||req.headers.origin) throw Error();
      const p=packet.parse(await decode(req,'request',keys.peerKey));
      const now=Date.now();
      for(const [k,t] of seen) if(t<now-60000) seen.delete(k);
      if(Math.abs(now-p.time)>60000||seen.has(p.nonce)) throw Error();
      seen.set(p.nonce,p.time);
      let data;
      try{
        const status=p.item===undefined?await registry.status(p.id):await registry.receive(p.item);
        data={nonce:p.nonce,status};
      }catch(e){
        const reason=e instanceof Error&&/^[a-z-]{1,48}$/.test(e.message)?e.message:'rejected';
        data={nonce:p.nonce,reason};
      }
      const {headers,body}=encode(data,'response',keys.privateKey);
      res.writeHead(200,headers).end(body);
    }catch{res.writeHead(403).end();}
  });
}
export class Rejected extends Error {}
export function client(origin:string,keys:Keys,ca?:Buffer):Exchange{
  const url=new URL(route,origin);
  if(url.protocol!=='https:'||url.username||url.password) throw Error('HTTPS required');
  return async(id,item)=>{
    const nonce=randomUUID();
    const {headers,body}=encode({nonce,id,item,time:Date.now()},'request',keys.privateKey);
    const res=await new Promise<IncomingMessage>((resolve,reject)=>{
      const req=request(url,{headers,method:'POST',ca,rejectUnauthorized:true,signal:AbortSignal.timeout(25000)},resolve);
      req.on('error',reject);
      req.end(body);
    });
    if(res.statusCode!==200){res.resume();throw Error('Service unavailable');}
    const result=await decode(res,'response',keys.peerKey);
    if(result.nonce!==nonce) throw Error('Receipt mismatch');
    if(result.reason) throw new Rejected(result.reason);
    const status=result.status as Status;
    status.policy=tacticalPolicySchema.parse(status.policy);
    if(policyFingerprint(status.policy)!==status.active||status.receipt && status.receipt.id!==(item?.id??id))
      throw Error('Invalid server state');
    return status;
  };
}
