# #1465 B item 1: tuft figure shade from 4 binned figures (turf.js binFigs) vs the old loop over all 24 (`?off=figbin`).
# Renders render/park_looks/turf_mesh.js alone with 23 figure patches (a 4-figure cluster + 19 spread over the field), looking down on
# the cluster (infield grass) and on an outfielder, on the WebGL 2 backend and (where the browser gives an adapter) WebGPU, both on swiftshader.
# Prints per shot the max / mean per-pixel RGB difference between the two modes and the mean green with no figures (the shade shows).
# Same picture, darker than no figures = pass.
# THREE_DIR=.../node_modules/three/ python3 render/tools/figbin_probe.py REPO        (npm i three@0.186.1)
import sys,os,asyncio,mimetypes,json
from playwright.async_api import async_playwright
REPO=sys.argv[1];TH=os.environ['THREE_DIR'];BASE='http://localhost/'
ARGS=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-unsafe-webgpu']
PAGE="""<!doctype html><meta charset=utf-8><body style="margin:0;background:#000">
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.webgpu.js","three/webgpu":"https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.webgpu.js","three/tsl":"https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.tsl.js"}}</script>
<script>window.SITE={dev:true}</script>
<script type="module">
import * as THREE from 'three/webgpu';
import { realTurf, FIG_BINNED } from './render/park_looks/turf_mesh.js';
const W=320,H=240,gl=/gl=1/.test(location.search);
const r=new THREE.WebGPURenderer({antialias:false,forceWebGL:gl});r.setSize(W,H);r.setPixelRatio(1);document.body.appendChild(r.domElement);await r.init();
const sc=new THREE.Scene();sc.background=new THREE.Color(0);sc.add(new THREE.HemisphereLight(0xffffff,0x334422,4));
const G=realTurf({grass:[.09,.22,.05]});G.set(G.max);sc.add(G.group);
let s=1465;const rnd=()=>(s=(s*16807)%2147483647)/2147483647;
const figs=[[6,-12,.42,.45],[6.3,-11.1,.42,.45],[5.6,-10.6,.3,.45],[7.1,-11.8,.3,.45],[-15,-45,.42,.45]];
while(figs.length<23)figs.push([(rnd()-.5)*120,-rnd()*110,.3+rnd()*.2,.3+rnd()*.2]);
if(!/nofig/.test(location.search))G.figs(figs);
const cam=new THREE.PerspectiveCamera(30,W/H,.05,400);
const shots=[[7,4,-7,6,0,-11.5],[-14,4,-40,-15,0,-45]];
const out={binned:FIG_BINNED,backend:r.backend.isWebGPUBackend?'webgpu':'webgl',shots:[]};
for(const v of shots){cam.position.set(v[0],v[1],v[2]);cam.lookAt(v[3],v[4],v[5]);await r.renderAsync(sc,cam);
  const c=document.createElement('canvas');c.width=W;c.height=H;const g=c.getContext('2d');g.drawImage(r.domElement,0,0);
  out.shots.push(Array.from(g.getImageData(0,0,W,H).data))}
window.__out=out;
</script>"""
async def run(pg,q):
  await pg.goto(BASE+'probe.html'+q);await pg.wait_for_function('()=>window.__out',timeout=240000);return await pg.evaluate('window.__out')
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(args=ARGS);pg=await b.new_page()
    pg.on('pageerror',lambda e:print('pageerror',e,file=sys.stderr))
    pg.on('console',lambda m:print('console',m.text[:300],file=sys.stderr) if m.type in('error','warning') else None)
    async def route(r):
      u=r.request.url
      if 'cdn.jsdelivr.net/npm/three@0.186.1/' in u:
        path=TH+u.split('three@0.186.1/')[1].split('?')[0]
        return await (r.fulfill(path=path,content_type='application/javascript',headers={'access-control-allow-origin':'*'}) if os.path.exists(path) else r.fulfill(status=404))
      if u.startswith(BASE+'probe.html'): return await r.fulfill(body=PAGE,content_type='text/html')
      if u.startswith(BASE):
        path=REPO+'/'+u[len(BASE):].split('?')[0]
        if not os.path.exists(path): return await r.fulfill(status=404)
        return await r.fulfill(path=path,content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
      return await r.abort()
    await pg.route('**/*',route)
    res={}
    for be in (['gl=1','gl=0'] if len(sys.argv)<3 else sys.argv[2:]):
      try: a=await run(pg,'?'+be);o=await run(pg,'?'+be+'&off=figbin');z=await run(pg,'?'+be+'&nofig')
      except Exception as e: res[be]=f'failed: {str(e)[:120]}';continue
      rows=[]
      for sa,so,sz in zip(a['shots'],o['shots'],z['shots']):
        d=[abs(x-y) for i,(x,y) in enumerate(zip(sa,so)) if i%4<3];cov=sum(1 for i in range(0,len(sa),4) if sa[i]+sa[i+1]+sa[i+2]>0)
        rows.append({'max_diff':max(d),'px_differ':sum(1 for i in range(0,len(sa),4) if sa[i:i+3]!=so[i:i+3]),'mean_diff':round(sum(d)/len(d),4),'covered_px':cov,'mean_g_binned':round(sum(sa[1::4])/(len(sa)/4),2),'mean_g_loop':round(sum(so[1::4])/(len(so)/4),2),'mean_g_no_figures':round(sum(sz[1::4])/(len(sz)/4),2)})
      res[be]={'backend':a['backend'],'binned':a['binned'],'loop_binned_flag':o['binned'],'shots':rows}
    print(json.dumps(res));await b.close()
asyncio.run(main())
