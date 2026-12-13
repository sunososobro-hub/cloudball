/* WebGPU shader check (#crowd-missing): open play.html in Chromium with WebGPU on (software Vulkan, swiftshader), press 開始, and fail on any
 * THREE.WebGPURenderer pipeline / shader error in the console (e.g. "structures must have at least one member" = an empty WGSL OutputType),
 * and when the crowd is missing: its card draw must hold more than 0 fans (the stands were empty on dev 2026-12-13).
 * No WebGPU adapter on the machine -> prints "skipped" and exits 0, unless WEBGPU_REQUIRED=1 (then it fails).
 * Usage: node tests/smoke/webgpu.mjs   (PORT=8124, SMOKE_URL=play.html; needs `playwright`; OFFLINE_THREE as in play.mjs is not supported) */
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const PORT=Number(process.env.PORT||8124),PAGE=process.env.SMOKE_URL||'play.html',REQUIRED=process.env.WEBGPU_REQUIRED==='1';
const READY_MS=180000,PLAY_MS=10000;
const BAD_RE=/THREE\.WebGPURenderer|pipeline creation failed|structures must have at least one member|Invalid ShaderModule|GPUValidationError/i;
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.glb':'model/gltf-binary','.bin':'application/octet-stream','.ktx2':'image/ktx2','.hdr':'application/octet-stream','.ogg':'audio/ogg','.mp3':'audio/mpeg','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
  const rel=decodeURIComponent(new URL(req.url,'http://x').pathname).replace(/^\/+/,'')||'index.html',file=path.resolve(ROOT,rel);
  if(!file.startsWith(ROOT+path.sep)){res.writeHead(403).end();return}
  try{const body=await readFile(file);res.writeHead(200,{'content-type':TYPES[path.extname(file).toLowerCase()]||'application/octet-stream'}).end(body)}catch(e){res.writeHead(404).end()}
});
await new Promise(r=>server.listen(PORT,'127.0.0.1',r));
const bad=[],seen=new Set();let skipped=false;
const ARGS=['--enable-unsafe-webgpu','--enable-features=Vulkan,WebGPU','--use-webgpu-adapter=swiftshader','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'];
const CH=process.env.CHROME_CHANNEL||'chromium';
const browser=await chromium.launch({channel:CH,args:ARGS}).catch(()=>chromium.launch({args:ARGS}));
try{
  const page=await browser.newPage({viewport:{width:960,height:540}});
  page.on('pageerror',e=>bad.push(`pageerror: ${e.message}`));
  page.on('console',m=>{const t=m.text();if((m.type()==='error'||m.type()==='warning')&&BAD_RE.test(t)){const k=t.replace(/_\d+/g,'_N').slice(0,160);if(!seen.has(k)){seen.add(k);bad.push(`console ${m.type()}: ${t.slice(0,300)}`)}}});
  await page.goto(`http://127.0.0.1:${PORT}/${PAGE}`,{waitUntil:'load',timeout:60000});
  const gpu=await page.evaluate(async()=>{try{return !!(navigator.gpu&&await navigator.gpu.requestAdapter())}catch(e){return false}});
  if(!gpu){skipped=true;console.log('webgpu check skipped: no WebGPU adapter here')}
  else{
    try{await page.waitForFunction(()=>{const b=document.getElementById('enter');return b&&!b.disabled},null,{timeout:READY_MS})}catch(e){bad.push(`#enter did not wake up within ${READY_MS/1000} s`)}
    const backend=await page.evaluate(()=>{const t=document.getElementById('tierTag');return (document.body.innerText.match(/WebGPU|webgl/i)||[''])[0]+(t?' '+t.textContent:'')});
    console.log('page state:',backend);
    await page.click('#enter').catch(()=>{});await page.waitForTimeout(PLAY_MS);
    const crowd=await page.evaluate(()=>{const sc=window.CB_SCENE;if(!sc)return null;let cards=null,caps=0;sc.traverse(o=>{if(o.name==='old:crowd:cards')cards=o;if(o.isInstancedMesh&&o.visible&&o.count>0&&o.parent&&!o.name)caps+=o.count});
      return {cards:cards?{visible:cards.visible,draw:cards.geometry.drawRange.count}:null,caps}});
    console.log('crowd:',JSON.stringify(crowd));
    if(!crowd)bad.push('window.CB_SCENE missing');
    else if(crowd.cards?(!crowd.cards.visible||!(crowd.cards.draw>0)):!(crowd.caps>0))bad.push(`the crowd is not drawn: ${JSON.stringify(crowd)}`);
  }
}finally{await browser.close();server.close()}
if(bad.length&&!(skipped&&!REQUIRED)){console.error('FAIL webgpu smoke:\n - '+bad.join('\n - '));process.exit(1)}
if(skipped&&REQUIRED){console.error('FAIL webgpu smoke: WEBGPU_REQUIRED=1 but no adapter');process.exit(1)}
console.log(skipped?'webgpu smoke skipped':`webgpu smoke ok: ${PAGE} compiled with no shader error and the crowd is drawn`);
