/* #1588 part 1: frame regression check. Serve the repo, open play.html in headless Chromium once per quality tier, press 開始,
 * freeze the page clock (Playwright fake timers) and step it by fixed amounts, take a screenshot at fixed game-clock offsets,
 * shrink each shot to a GRID_W x GRID_H grid of mean colours and compare it with the stored baseline (tests/smoke/frames/<tier>.json).
 * A cell differs when one channel moved more than CELL_TOL; the shot fails when more than MAX_SHARE of the cells differ.
 * Math.random is seeded in the page so crowd / extras placement is the same every run. Grids, not PNGs: small text baselines,
 * and the per-cell mean absorbs the few-pixel jitter of a software rasteriser.
 * Usage: node tests/smoke/frames.mjs          compare (missing baseline -> FAIL, unless FRAMES_UPDATE=1)
 *        FRAMES_UPDATE=1 node tests/smoke/frames.mjs   write the baselines from this run
 *        FRAMES_OUT=<dir> also writes each shot as a PNG there (contact sheet material); PORT=8125; OFFLINE_THREE as in play.mjs.
 * Needs `playwright` (a global install works with NODE_PATH=$(npm root -g)). */
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const BASE_DIR=path.join(ROOT,'tests/smoke/frames');
const PORT=Number(process.env.PORT||8125),UPDATE=process.env.FRAMES_UPDATE==='1',OUT=process.env.FRAMES_OUT||'';
const READY_MS=Number(process.env.FRAMES_READY_MS||180000);                 /* the start button wakes after the park compiles; software GL is slow */
const CLOCK0=Date.UTC(2026,11,1,11,0,0);   /* fixed page clock: night game lighting does not depend on the day the check runs */
const STEP_MS=1000/30;                 /* one fake-clock step = one rendered frame */
const SHOTS_S=[1,2];                   /* game-clock seconds after 開始 at which a frame is compared */
const FLY_SHOTS_S=[.5,1];              /* #1588 part 6: the opening flyover (#1601) starts over the outfield wall looking in, so the stands are in view */
const GRID_W=32,GRID_H=18;             /* 960 x 540 viewport -> 30 x 30 px cells */
const CELL_TOL=28;                     /* first guess (#1588 part 1): one channel of a cell mean may move this much (0..255) */
const MAX_SHARE=0.06;                  /* first guess: share of cells that may differ before the frame fails */
const SEED=1588;
/* #1588 part 3: a shot whose HUD-free view (cells VIEW_C0..VIEW_C1 x VIEW_R0..VIEW_R1, x 120-600 / y 90-360 px) is one flat colour
 * shows no scene at all, and a baseline of it would pass a hidden crowd: with #1587 reverted the part 1 baselines still matched 0.0% */
const VIEW_C0=4,VIEW_C1=19,VIEW_R0=3,VIEW_R1=11;
const FLAT_SHARE=0.95;                 /* the view is blank when at least this share of its cells is within CELL_TOL of its median colour */
/* tier name -> localStorage before boot, the 畫面 button clicks after boot, and the tier the HUD must then show (畫質 n/3).
 * #1588 part 6: a stored zu_tier is only a start the frame guard may undo (it sits above tierAutoFloor), so after a minutes-long software
 * boot the guard had climbed t2 back to 0 (HUD 畫質 0/3, t2 == t0 picture). One click on 畫面 (精緻 -> 順暢; WebGL has no 最高 step) is
 * setTier(2) from outside: the floor the guard never climbs past. */
const ALL_TIERS={t0:{store:{zu_gfx:'high'},clicks:0,tier:0},t2:{store:{zu_gfx:'high'},clicks:1,tier:2},
  /* t0f: tier 0 with the opening flyover on. The flyover is off under automation (navigator.webdriver), so this scenario hides the flag; its shots look at the stands and the crowd from the outfield */
  t0f:{store:{zu_gfx:'high'},clicks:0,tier:0,fly:true}};
const TIERS=Object.fromEntries(Object.entries(ALL_TIERS).filter(([k])=>!process.env.FRAMES_TIER||process.env.FRAMES_TIER.split(',').includes(k)));   /* FRAMES_TIER=t0 runs one tier */
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.txt':'text/plain','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.glb':'model/gltf-binary','.bin':'application/octet-stream','.ktx2':'image/ktx2','.hdr':'application/octet-stream','.ogg':'audio/ogg','.mp3':'audio/mpeg','.wav':'audio/wav','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
  const rel=decodeURIComponent(new URL(req.url,'http://x').pathname).replace(/^\/+/,'')||'index.html',file=path.resolve(ROOT,rel);
  if(!file.startsWith(ROOT+path.sep)){res.writeHead(403).end();return}
  try{const body=await readFile(file);res.writeHead(200,{'content-type':TYPES[path.extname(file).toLowerCase()]||'application/octet-stream'}).end(body)}catch(e){res.writeHead(404).end()}
});
await new Promise(r=>server.listen(PORT,'127.0.0.1',r));
/* #1588 part 4: WebGL only, like play.mjs. With the WebGPU flags (--enable-unsafe-webgpu, --use-webgpu-adapter=swiftshader) the renderer took the WebGPU path and the canvas stayed one flat navy colour */
const ARGS=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'];
const browser=await chromium.launch({channel:'chromium',args:ARGS}).catch(()=>chromium.launch({args:ARGS}));
const bad=[];

/* mean colour per cell of a PNG, decoded by the browser (no image library needed) */
const gridOf=async(page,png)=>page.evaluate(async([b64,W,H])=>{const im=new Image();im.src='data:image/png;base64,'+b64;await im.decode();
  const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';
  /* two-step shrink keeps the mean close to a box filter */
  const m=document.createElement('canvas');m.width=W*4;m.height=H*4;m.getContext('2d').drawImage(im,0,0,m.width,m.height);x.drawImage(m,0,0,W,H);
  const d=x.getImageData(0,0,W,H).data,out=[];for(let i=0;i<d.length;i+=4)out.push(d[i],d[i+1],d[i+2]);return out},[png.toString('base64'),GRID_W,GRID_H]);
/* share of cells whose largest channel change is over tol */
/* share of the view's cells within tol of the view's per-channel median colour */
const flatShare=(g,tol)=>{const cells=[];for(let r=VIEW_R0;r<=VIEW_R1;r++)for(let c=VIEW_C0;c<=VIEW_C1;c++){const i=(r*GRID_W+c)*3;cells.push([g[i],g[i+1],g[i+2]])}
  const med=[0,1,2].map(k=>cells.map(x=>x[k]).sort((a,b)=>a-b)[cells.length>>1]);
  return cells.filter(x=>Math.max(...x.map((v,k)=>Math.abs(v-med[k])))<=tol).length/cells.length};
const diffShare=(a,b,tol)=>{let n=0;for(let i=0;i<a.length;i+=3)if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>tol)n++;return n/(a.length/3)};

const runTier=async(name,{store,clicks,tier:want,fly})=>{
  const ctx=await browser.newContext({viewport:{width:960,height:540}});const page=await ctx.newPage();const errs=[];
  await page.addInitScript(([st,seed])=>{for(const k in st)try{localStorage.setItem(k,st[k])}catch(e){}
    let s=seed>>>0;Math.random=()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}},[store,SEED]);
  if(fly)await page.addInitScript(()=>{try{Object.defineProperty(Navigator.prototype,'webdriver',{get:()=>false,configurable:true})}catch(e){}});
  const local=process.env.OFFLINE_THREE;
  if(local)await page.route(u=>!u.href.startsWith(`http://127.0.0.1:${PORT}/`),async r=>{
    const m=/^https:\/\/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.+)$/.exec(r.request().url());if(!m)return r.abort();
    let f=path.join(local,m[1]);try{await readFile(f)}catch(e){f=f.replace(/\.min\.js$/,'.js')}
    try{await r.fulfill({body:await readFile(f),contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}})}catch(e){r.abort()}});
  page.on('pageerror',e=>errs.push(`pageerror: ${e.message}`));
  try{
    await page.goto(`http://127.0.0.1:${PORT}/play.html`,{waitUntil:'load',timeout:60000});
    await page.waitForFunction(()=>{const b=document.getElementById('enter');return b&&!b.disabled},null,{timeout:READY_MS});
    console.log(`${name}: booted`);
    for(let i=0;i<clicks;i++)await page.evaluate(()=>document.getElementById('gfx').click());
    if(clicks)await page.waitForFunction(n=>{const t=document.getElementById('tierTag'),b=document.getElementById('enter');return t&&t.textContent.includes(`畫質 ${n}/`)&&b&&!b.disabled},want,{timeout:READY_MS});
    await page.clock.install({time:CLOCK0});   /* #1588: installed after boot (installing before goto stalled #enter locally); real time flows until pauseAt */
    const tier=await page.evaluate(()=>{const t=document.getElementById('tierTag');return t?t.textContent:''});
    if(!tier.includes(`畫質 ${want}/`))throw new Error(`HUD says "${tier}", expected 畫質 ${want}/3`);
    await page.evaluate(()=>document.getElementById('enter').click());   /* a DOM click: Playwright's actionability wait stalls while WebGL keeps every frame busy */
    for(let lead=1500;;lead*=2){   /* a busy machine can outrun the lead ("Cannot fast-forward to the past"): read the clock again with a longer lead */
      const now=await page.evaluate(()=>Date.now());
      try{await page.clock.pauseAt(now+lead);break}catch(e){if(!/past/.test(e.message)||lead>=12000)throw e}}
    const shots=[];let t=0;
    for(const s of fly?FLY_SHOTS_S:SHOTS_S){while(t<s*1000){await page.clock.runFor(STEP_MS);t+=STEP_MS}
      console.log(`${name}: shot at ${s}s`);const png=await page.screenshot({timeout:60000});shots.push({s,png,grid:await gridOf(page,png)})}
    return {tier,shots,errs};
  }finally{await ctx.close()}
};

try{
  for(const [name,store] of Object.entries(TIERS)){
    let r;try{r=await runTier(name,store)}catch(e){bad.push(`${name}: ${e.message.split('\n')[0]}`);continue}
    console.log(`${name}: ${r.tier||'tier unknown'}`);
    for(const e of r.errs)bad.push(`${name} ${e}`);
    if(OUT){await mkdir(OUT,{recursive:true});for(const x of r.shots)await writeFile(path.join(OUT,`${name}_${x.s}s.png`),x.png)}
    let blank=false;for(const x of r.shots){const f=flatShare(x.grid,CELL_TOL);if(f>=FLAT_SHARE){blank=true;bad.push(`${name} ${x.s}s: the 3D view is blank (${(f*100).toFixed(1)}% of its cells are one flat colour)`)}}
    const file=path.join(BASE_DIR,`${name}.json`);
    if(UPDATE&&blank){console.log(`${name}: baseline not written (blank view)`);continue}
    if(UPDATE){await mkdir(BASE_DIR,{recursive:true});
      await writeFile(file,JSON.stringify({tier:r.tier,grid:[GRID_W,GRID_H],shots:Object.fromEntries(r.shots.map(x=>[x.s,x.grid]))})+'\n');
      console.log(`${name}: baseline written (${r.shots.length} frames)`);continue}
    let base;try{base=JSON.parse(await readFile(file,'utf8'))}catch(e){bad.push(`${name}: no baseline ${path.relative(ROOT,file)} (run with FRAMES_UPDATE=1)`);continue}
    for(const s of Object.keys(base.shots)){const f=flatShare(base.shots[s],CELL_TOL);if(f>=FLAT_SHARE)bad.push(`${name}: baseline ${s}s is a blank view (${(f*100).toFixed(1)}% flat); rewrite it from a run that draws the park`)}
    for(const x of r.shots){const g=base.shots[x.s];if(!g){bad.push(`${name} ${x.s}s: not in the baseline`);continue}
      const sh=diffShare(x.grid,g,CELL_TOL);console.log(`${name} ${x.s}s: ${(sh*100).toFixed(1)}% of cells differ (limit ${MAX_SHARE*100}%)`);
      if(sh>MAX_SHARE)bad.push(`${name} ${x.s}s: ${(sh*100).toFixed(1)}% of ${GRID_W}x${GRID_H} cells differ from the baseline by more than ${CELL_TOL}`)}
  }
}finally{await browser.close();server.close()}
if(bad.length){console.error('FAIL frames:\n - '+bad.join('\n - '));process.exit(1)}
console.log(UPDATE?'frames: baselines written':'frames ok: every tier matches its baseline');
