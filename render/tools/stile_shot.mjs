/* #1617: top-down 40 m x 40 m frames of the owner ground tiles, plain repeat (left) vs ground_stile.js (right); dirt on top, grass below.
 * Unlit, colour map only, 2 cm of ground per pixel (headless Chrome, swiftshader: a picture check, not a frame time).
 *   npm i three@0.186.1 (anywhere; the CDN is blocked in sessions), then
 *   THREE_DIR=.../node_modules/three [TAPS=2] node render/tools/stile_shot.mjs <repo> <out.png>   (TAPS: 3 = hex, the default; 2 = the low-tier bands) */
import {createRequire} from 'node:module';const {chromium}=createRequire(import.meta.url)('playwright');import fs from 'node:fs';import path from 'node:path';
const REPO=process.argv[2],OUT=process.argv[3],TH=process.env.THREE_DIR||'node_modules/three',TAPS=process.env.TAPS==='2'?2:3;
const PAGE=String.raw`<!doctype html><meta charset=utf-8><style>body{margin:0;background:#000}</style>
<script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js"}}</script>
<script type="module">
import * as THREE from 'three';import * as TSL from 'three/tsl';import * as M from '/repo/render/park_looks/ground_stile.js';
const P=new URLSearchParams(location.search),S=+(P.get('s')||1600);
const r=new THREE.WebGPURenderer({forceWebGL:true,antialias:false});r.setPixelRatio(1);r.setSize(S,S);document.body.appendChild(r.domElement);await r.init();
const L=new THREE.TextureLoader(),ld=u=>new Promise(k=>L.load(u,t=>{t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.anisotropy=8;k(t)}));
const [d,g]=await Promise.all([ld('/repo/assets/tex/dirt_hi_2048_c.webp'),ld('/repo/assets/tex/grass_hi_2048_c.webp')]);
const {uv,vec2,texture,step,mix,fract,dFdx,dFdy}=TSL,w=uv().mul(2),loc=fract(w).mul(40),right=step(1,w.x),top=step(1,w.y);
const one=(t,T0)=>{const u=loc.div(T0),st=M.stileSampler(TSL,u,dFdx(u),dFdy(u),+(P.get('taps')||3))(t);return mix(texture(t,u),st,right)};
const m=new THREE.MeshBasicNodeMaterial();m.colorNode=mix(one(g,2.6),one(d,3.2),top);
const sc=new THREE.Scene(),cam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),m));
await r.renderAsync(sc,cam);await r.renderAsync(sc,cam);window.DONE=1;
</script>`;
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const pg=await b.newPage({viewport:{width:1600,height:1600}});const errs=[];pg.on('pageerror',e=>errs.push(String(e)));pg.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text())});
const ty=p=>p.endsWith('.js')?'application/javascript':p.endsWith('.html')?'text/html':p.endsWith('.webp')?'image/webp':'application/octet-stream';
await pg.route('**/*',r=>{const u=new URL(r.request().url());let p=null;if(u.pathname.startsWith('/three/'))p=path.join(TH,u.pathname.slice(7));else if(u.pathname.startsWith('/repo/'))p=path.join(REPO,u.pathname.slice(6));if(u.pathname==='/page.html')return r.fulfill({body:PAGE,contentType:'text/html'});
  return p&&fs.existsSync(p)?r.fulfill({path:p,contentType:ty(p)}):r.fulfill({status:404})});
await pg.goto('http://local/page.html?taps='+TAPS);const t0=Date.now();await pg.waitForFunction('window.DONE===1',null,{timeout:180000}).catch(e=>errs.push('timeout '+e.message));
console.log('ms',Date.now()-t0);await pg.screenshot({path:OUT});console.log(errs.slice(0,12).join('\n')||'no errors');await b.close();
