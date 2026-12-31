// Fetch only public HTTP(S) resources for imports. Resolve once, pin the
// connection to a validated address, check each redirect, and bound the body.
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import http from 'node:http';
import https from 'node:https';

export function isPublicAddress(address) {
  const version=isIP(address);
  if(version===4){
    const [a,b,c]=address.split('.').map(Number);
    return !(a===0||a===10||a===127||a>=224||a===169&&b===254||a===172&&b>=16&&b<=31||
      a===192&&b===168||a===100&&b>=64&&b<=127||a===192&&b===0||
      a===192&&b===88&&c===99||a===198&&(b===18||b===19)||a===198&&b===51&&c===100||a===203&&b===0&&c===113);
  }
  if(version===6){
    const first=parseInt(address.split(':')[0],16);
    const lower=address.toLowerCase();
    return first>=0x2000&&first<=0x3fff&&!lower.startsWith('2001:db8:')&&!lower.startsWith('2002:')&&!lower.startsWith('2001:0:');
  }
  return false;
}

export function validatePublicUrl(raw) {
  const url=new URL(raw);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.port)throw new Error('Only public HTTP(S) URLs on standard ports are supported');
  const host=url.hostname.replace(/^\[|\]$/g,'');
  if(host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local')||host.endsWith('.internal')||host.endsWith('.home.arpa')||
    (isIP(host)&&!isPublicAddress(host)))throw new Error('Private or local network addresses are not allowed for remote imports');
  return {url,host};
}

const withTimeout=(promise,ms)=>new Promise((resolve,reject)=>{
  const clock=setTimeout(()=>reject(new Error('Remote request timed out')),ms);
  promise.then(v=>{clearTimeout(clock);resolve(v);},e=>{clearTimeout(clock);reject(e);});
});

export async function fetchPublic(raw,{maxBytes=15*1024*1024,timeoutMs=12000,headers={},maxRedirects=4}={}){
  let current=raw;
  const deadline=Date.now()+timeoutMs;
  for(let step=0;step<=maxRedirects;step++){
    const {url,host}=validatePublicUrl(current);
    const remaining=deadline-Date.now();if(remaining<=0)throw new Error('Remote request timed out');
    const addresses=isIP(host)?[{address:host,family:isIP(host)}]:await withTimeout(lookup(host,{all:true,verbatim:true}),remaining);
    if(!addresses.length||addresses.some(x=>!isPublicAddress(x.address)))throw new Error('Remote host resolves to a private or reserved address');
    const pinned=addresses.find(x=>x.family===4)||addresses[0];
    const answer=await new Promise((resolve,reject)=>{
      const remaining=deadline-Date.now();if(remaining<=0){reject(new Error('Remote request timed out'));return;}
      const transport=url.protocol==='https:'?https:http;
      const req=transport.request(url,{
        method:'GET',headers:{Accept:'*/*','Accept-Encoding':'identity',...headers},
        lookup(_host,opts,done){if(opts?.all)done(null,[pinned]);else done(null,pinned.address,pinned.family);},
        signal:AbortSignal.timeout(remaining)
      },res=>{
        const status=res.statusCode||502;
        if([301,302,303,307,308].includes(status)){
          const location=res.headers.location;res.destroy();
          if(!location){reject(new Error('Redirect without a location'));return;}
          resolve({redirect:new URL(location,url).href});return;
        }
        if(res.headers['content-encoding']&&res.headers['content-encoding']!=='identity'){res.destroy();reject(new Error('Unsupported compressed remote response'));return;}
        const length=Number(res.headers['content-length']);
        if(Number.isFinite(length)&&length>maxBytes){res.destroy();reject(new Error('Remote response exceeds the configured size limit'));return;}
        const chunks=[];let size=0;
        res.on('data',chunk=>{size+=chunk.length;if(size>maxBytes){res.destroy(new Error('Remote response exceeds the configured size limit'));return;}chunks.push(chunk);});
        res.on('error',reject);res.on('aborted',()=>reject(new Error('Remote response interrupted')));
        res.on('end',()=>{
          const h=new Headers();for(const [key,value] of Object.entries(res.headers))if(value!=null)h.set(key,Array.isArray(value)?value.join(', '):String(value));
          const data=Buffer.concat(chunks);
          resolve({response:new Response([204,205,304].includes(status)?null:data,{status,headers:h})});
        });
      });req.on('error',reject);req.end();
    });
    if(answer.response)return answer.response;
    current=answer.redirect;
  }
  throw new Error('Too many remote redirects');
}
