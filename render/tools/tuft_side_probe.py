# #1465 B: the real-grass tufts with one winding (DoubleSide + un-negated up normal) vs the old doubled index (`?off=tuft1side`).
# Renders render/park_looks/turf_mesh.js alone on the WebGL 2 backend (swiftshader), from a high and a grazing camera on each side
# of the blades, and prints triangles a frame plus the mean RGB of the picture per mode. Same picture + half the triangles = pass.
# THREE_DIR=.../node_modules/three/ python3 tuft_side_probe.py REPO        (npm i three@0.186.1)
import sys,os,asyncio,mimetypes,json
from playwright.async_api import async_playwright
REPO=sys.argv[1];TH=os.environ['THREE_DIR'];BASE='http://localhost/'
ARGS=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
PAGE="""<!doctype html><meta charset=utf-8><body style="margin:0;background:#000">
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.webgpu.js","three/webgpu":"https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.webgpu.js","three/tsl":"https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.tsl.js"}}</script>
<script>window.SITE={dev:true}</script>
<script type="module">
import * as THREE from 'three/webgpu';
import { realTurf, TUFT_ONE_SIDE } from './render/park_looks/turf_mesh.js';
const r=new THREE.WebGPURenderer({antialias:false,forceWebGL:true});r.setSize(480,270);r.setPixelRatio(1);document.body.appendChild(r.domElement);await r.init();
const sc=new THREE.Scene();sc.background=new THREE.Color(0);sc.add(new THREE.HemisphereLight(0xffffff,0x334422,1.2));
const sun=new THREE.DirectionalLight(0xffffff,2.5);sun.position.set(30,60,20);sc.add(sun);
const G=realTurf({grass:[.09,.22,.05]});G.set(G.max);sc.add(G.group);
const cam=new THREE.PerspectiveCamera(40,480/270,.05,400);
const shots=[[0,6,-20,0,0,-30],[0,1.2,-22,0,.3,-30],[0,1.2,-38,0,.3,-30],[8,.5,-30,0,.2,-30]];
const out={oneSide:TUFT_ONE_SIDE,shots:[]};
for(const s of shots){cam.position.set(s[0],s[1],s[2]);cam.lookAt(s[3],s[4],s[5]);r.info.reset();r.info.autoReset=false;
  await r.renderAsync(sc,cam);const tri=r.info.render.triangles;
  const c=document.createElement('canvas');c.width=480;c.height=270;const g=c.getContext('2d');g.drawImage(r.domElement,0,0);
  const d=g.getImageData(0,0,480,270).data;let R=0,Gs=0,B=0,dark=0,cov=0;for(let i=0;i<d.length;i+=4){if(d[i]+d[i+1]+d[i+2]>0){cov++;R+=d[i];Gs+=d[i+1];B+=d[i+2];if(d[i+1]<8)dark++}}
  out.shots.push({cam:s,triangles:tri,covered:cov,mean:cov?[R/cov,Gs/cov,B/cov].map(v=>+v.toFixed(1)):null,nearBlack:dark})}
window.__out=out;
</script>"""
async def run(pg,q):
  await pg.goto(BASE+'probe.html'+q);await pg.wait_for_function('()=>window.__out',timeout=180000);return await pg.evaluate('window.__out')
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=ARGS);pg=await b.new_page()
    pg.on('pageerror',lambda e:print('pageerror',e,file=sys.stderr))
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
    print(json.dumps({'one_side':await run(pg,''),'both_windings':await run(pg,'?off=tuft1side')}));await b.close()
asyncio.run(main())
