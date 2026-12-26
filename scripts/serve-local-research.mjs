/** Loopback-only static preview plus the actual aggregate research function. */
import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {gzip} from 'node:zlib';
import {promisify} from 'node:util';
import {realpath,stat,readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import trophyHandler from '../netlify/functions/trophy-data.mjs';
import speciesHandler from '../netlify/functions/species-data.mjs';
import caribouHandler from '../netlify/functions/alberta-boreal-caribou.mjs';
// A browser key is deliberately public in the deployed JS configuration.
// Prefer a developer-supplied key. Never print or persist it.
const configuredKey=process.env.GOOGLE_MAPS_API_KEY||'';
let cachedKey='',expiresAt=0,inFlight=null;
async function browserMapKey(){
  if(configuredKey)return configuredKey;
  if(cachedKey&&Date.now()<expiresAt)return cachedKey;
  // Defer the fetch until first use. A transient startup outage must not
  // poison the local server for the lifetime of the process.
  if(!inFlight){
    inFlight=(async()=>{
      try{
        const response=await fetch('https://huntsmartcanada.ca/.netlify/functions/google-maps-config',{signal:AbortSignal.timeout(8000)});
        const match=(await response.text()).trim().match(/^window\.GOOGLE_MAPS_API_KEY="(AIza[A-Za-z0-9_-]+)";$/);
        if(response.ok&&match){cachedKey=match[1];expiresAt=Date.now()+300000;return cachedKey;}
      }catch{/* A later manual retry can recover; never log the browser key. */}
      return '';
    })().finally(()=>{inFlight=null});
  }
  return inFlight;
}
const mapConfig=async()=>{
  const key=await browserMapKey();
  return new Response('window.GOOGLE_MAPS_API_KEY='+JSON.stringify(key)+';', {status:key?200:503,headers:{'content-type':'application/javascript; charset=utf-8','cache-control':'no-store'}});
};
const mapHandlers=new Map([
  ['/.netlify/functions/google-maps-config',mapConfig],
  ['/species-map/api/species-data',speciesHandler],
  ['/.netlify/functions/species-data',speciesHandler],
  ['/.netlify/functions/alberta-boreal-caribou',caribouHandler]
]);
const root=await realpath(fileURLToPath(new URL('../site/',import.meta.url)));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.geojson':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.woff':'font/woff','.woff2':'font/woff2','.pbf':'application/x-protobuf','.mvt':'application/vnd.mapbox-vector-tile','.wasm':'application/wasm','.webmanifest':'application/manifest+json','.txt':'text/plain; charset=utf-8'};
const port=Number(process.env.PORT||8080);
const send=(res,code,body)=>{res.writeHead(code,{'Content-Type':'text/plain','Cache-Control':'no-store'});res.end(body)};
// Cache only public static assets. Revalidate editable files on every request.
const compress=promisify(gzip), encoded=new Map();
function compressed(path,tag){
 const hit=encoded.get(path);
 if(hit?.tag===tag)return hit.bytes;
 if(encoded.size>=64)encoded.delete(encoded.keys().next().value);
 const bytes=readFile(path).then(raw=>compress(raw,{level:4})).catch(e=>{encoded.delete(path);throw e});
 encoded.set(path,{tag,bytes});return bytes;
}
createServer(async(req,res)=>{
 try{
  if(!['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host))return send(res,403,'Loopback only');
  const url=new URL(req.url,'http://localhost:'+port);
  if(mapHandlers.has(url.pathname)){
    if(req.method!=='GET')return send(res,405,'Method not allowed');
    if(req.headers.origin&&!['http://localhost:'+port,'http://127.0.0.1:'+port].includes(req.headers.origin))return send(res,403,'Local origin required');
    const reply=await mapHandlers.get(url.pathname)(new Request(url,{method:'GET'}));
    const headers=Object.fromEntries(reply.headers);delete headers['netlify-cdn-cache-control'];headers['cache-control']='no-store';
    res.writeHead(reply.status,headers);res.end(Buffer.from(await reply.arrayBuffer()));return;
  }
  if(url.pathname==='/.netlify/functions/trophy-data'){
    if(req.headers.origin&&!['http://localhost:'+port,'http://127.0.0.1:'+port].includes(req.headers.origin))return send(res,403,'Local origin required');
    let body='';for await(const chunk of req){body+=chunk;if(body.length>1000)return send(res,413,'Request too large')}
    const reply=await trophyHandler(new Request(url,{method:req.method,headers:{'Content-Type':'application/json'},...(req.method==='POST'?{body}:{})}));
    res.writeHead(reply.status,Object.fromEntries(reply.headers));res.end(await reply.text());return;
  }
  if(!['GET','HEAD'].includes(req.method))return send(res,405,'Method not supported in preview');
  if(url.pathname.startsWith('/.netlify/')||url.pathname.split('/').some(p=>p.startsWith('.')&&p!==''))return send(res,404,'Not found');
  const appRoutes=new Set(['/bc-leh','/alberta-draws','/interactive-map','/bc-gos','/saved']);
  const requestPath=appRoutes.has(url.pathname.replace(/\/+$/,''))?'/index.html':decodeURIComponent(url.pathname);
  const raw=resolve(root,'.'+requestPath);
  if(raw!==root&&!raw.startsWith(root+sep))return send(res,404,'Not found');
  let path=await realpath(raw).catch(()=>null);
  if(!path)return send(res,404,'Not found');
  if(path!==root&&!path.startsWith(root+sep))return send(res,404,'Not found');
  if((await stat(path)).isDirectory())path=await realpath(resolve(path,'index.html'));
  if(!path.startsWith(root+sep))return send(res,404,'Not found');
  const st=await stat(path);
  if(!st.isFile())return send(res,404,'Not found');
  const ext=extname(path), html=ext==='.html', hash=/[.-][a-f0-9]{12,64}\.json$/.test(path);
  const zip=st.size>=1024&&st.size<=10*1024*1024&&/^\.(?:m?js|json|geojson|css|svg|html|pbf|mvt)$/.test(ext)&&
    /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding']||'');
  const tag='W/"'+[st.ino,st.size,st.mtimeMs,zip?'gz':'raw'].join('-')+'"';
  const headers={'Content-Type':mime[ext]||'application/octet-stream','Cache-Control':html?'no-store':hash?'private,max-age=31536000,immutable':'private,no-cache','Vary':'Accept-Encoding','X-Content-Type-Options':'nosniff','ETag':tag};
  if(!html&&req.headers['if-none-match']===tag){res.writeHead(304,headers);res.end();return}
  const bytes=zip?await compressed(path,tag):null;
  if(zip)headers['Content-Encoding']='gzip';
  headers['Content-Length']=bytes?.length??st.size;
  res.writeHead(200,headers);
  if(req.method==='HEAD')res.end();else if(bytes)res.end(bytes);else createReadStream(path).pipe(res);
 }catch(error){if(!res.headersSent)send(res,404,'Not found');else res.end();}
}).listen(port,'127.0.0.1',()=>console.log('HuntSmart local research preview: http://localhost:'+port+'/'));
