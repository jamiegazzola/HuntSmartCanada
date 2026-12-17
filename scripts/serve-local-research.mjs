/** Loopback-only static preview plus the actual aggregate research function. */
import {createServer} from 'node:http';
import {createReadStream} from 'node:fs';
import {realpath,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import trophyHandler from '../netlify/functions/trophy-data.mjs';
import speciesHandler from '../netlify/functions/species-data.mjs';
import caribouHandler from '../netlify/functions/alberta-boreal-caribou.mjs';
// A browser key is deliberately public in the deployed JS configuration.
// Prefer a developer-supplied key. Never print or persist it.
let key=process.env.GOOGLE_MAPS_API_KEY||'';
if(!key){
  try {
    const response=await fetch('https://huntsmartcanada.ca/.netlify/functions/google-maps-config',{signal:AbortSignal.timeout(10000)});
    const match=(await response.text()).trim().match(/^window\.GOOGLE_MAPS_API_KEY="(AIza[A-Za-z0-9_-]+)";$/);
    if(response.ok&&match)key=match[1];
  }catch{console.warn('Browser map configuration unavailable; set GOOGLE_MAPS_API_KEY locally.');}
}
const mapConfig=()=>new Response('window.GOOGLE_MAPS_API_KEY='+JSON.stringify(key)+';', {status:key?200:503,headers:{'content-type':'application/javascript; charset=utf-8','cache-control':'no-store'}});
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
  res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream','Content-Length':st.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  if(req.method==='HEAD')res.end();else createReadStream(path).pipe(res);
 }catch(error){if(!res.headersSent)send(res,404,'Not found');else res.end();}
}).listen(port,'127.0.0.1',()=>console.log('HuntSmart local research preview: http://localhost:'+port+'/'));
