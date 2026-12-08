# #1421 part 14 (owner 12-08: the crowd was upside down on his desktop and kept jumping). Bakes the impostor atlas (crowd_cards.js) on
# Chrome's swiftshader WebGL and WebGPU backends, draws a 6 x 4 block of fans at rest (excitement 0) and checks on both:
#   up:   the figure's top tenth (head, skin) is brighter than its bottom tenth (shoes, pants): a flipped atlas fails this;
#   rest: five frames a second apart, no card changes cell (only the sway moves pixels, a few px at most).
# THREE_DIR=.../node_modules/three/ [OUT=dir] python3 render/tools/crowd_flip_probe.py REPO     (npm i three@0.186.1; CDN is blocked here)
# Exit 1 on a failure. swiftshader is not the owner's GPU, but both backends go through the same three.js render-target path.
import sys,os,asyncio,mimetypes,json
from playwright.async_api import async_playwright
from PIL import Image,ImageChops
REPO=sys.argv[1];TH=os.environ['THREE_DIR'];OUT=os.environ.get('OUT','');BASE='http://localhost/'
ARGS=['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader','--use-webgpu-adapter=swiftshader','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
PAGE='''<!doctype html><html><body style="margin:0"><canvas id=c width=480 height=320></canvas>
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.webgpu.min.js","three/webgpu":"https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.webgpu.min.js","three/tsl":"https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.tsl.min.js"}}</script>
<script type="module">
import * as THREE from 'three/webgpu';
const C = await import('/render/park_looks/crowd_cards.js'), q = new URLSearchParams(location.search);
const R = new THREE.WebGPURenderer({ canvas: document.getElementById('c'), forceWebGL: q.has('gl'), antialias: false }); await R.init(); R.setSize(480, 320, false);
const one = q.has('one'), A = []; if (one) A.push(0, 0, 0, 0, 0, 1); else for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) A.push(c * 1.2 - 3, r * .5, -r * .9, 0, 0, 1);
const cc = C.cardCrowd(new Float32Array(A), false, { hex: Array.from({ length: A.length / 6 }, (_, i) => [0xc8102e, 0x1d4e9e, 0xf2f2f2, 0x2a7a3a][i % 4]) });
cc.setAtlas(C.bakeAtlas(R, false, q.has('box'))); cc.setCount(A.length / 6);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0000ff); scene.add(cc.mesh);
const cam = new THREE.PerspectiveCamera(one ? 30 : 40, 1.5, .1, 100); cam.position.set(0, one ? 1.1 : 2.5, one ? 5 : 8); cam.lookAt(0, one ? 1.1 : 1.2, -1.3);
window.frame = async t => { cc.update(cam.position.x, cam.position.z, t, 0); R.render(scene, cam); await new Promise(r => requestAnimationFrame(r)); };
window.CELLS = () => Array.from(cc.mesh.geometry.getAttribute('cell').array).join(',');
await window.frame(0); window.DONE = { webgpu: !!R.backend.isWebGPUBackend };
</script></body></html>'''
def blue(c): return c[2]>200 and c[0]<60 and c[1]<60
def upright(path):   # mean brightness of the figure's top and bottom tenth: head (skin) is bright, shoes / pants are dark
  im=Image.open(path).convert('RGB');W,H=im.size;px=[[im.getpixel((x,y)) for x in range(W)] for y in range(H)]
  ys=[y for y in range(H) if any(not blue(c) for c in px[y])];top,bot=ys[0],ys[-1];k=max(2,(bot-top)//10)
  def lum(a,b): v=[sum(c)/3 for y in range(a,b) for c in px[y] if not blue(c)];return round(sum(v)/len(v))
  return lum(top,top+k),lum(bot-k,bot+1)
async def main():
  bad=0
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=ARGS)
    for be in ('gl','gpu'):
      for body in ('box',''):
        q='?'+be+('&box' if body else '')
        pg=await b.new_page(viewport={'width':480,'height':320});logs=[]
        pg.on('pageerror',lambda e:logs.append(str(e)[:300]))
        async def route(r):
          u=r.request.url
          if 'three@0.186.1/' in u:
            path=TH+u.split('three@0.186.1/')[1].split('?')[0].replace('.min.js','.js')
            return await r.fulfill(path=path,content_type='application/javascript',headers={'access-control-allow-origin':'*'})
          if u.startswith(BASE+'probe.html'): return await r.fulfill(body=PAGE,content_type='text/html')
          if u.startswith(BASE):
            path=REPO+'/'+u[len(BASE):].split('?')[0]
            if not os.path.exists(path): return await r.fulfill(status=404)
            return await r.fulfill(path=path,content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
          return await r.abort()
        await pg.route('**/*',route)
        name=f'{be}{"_box" if body else ""}'
        await pg.goto(BASE+'probe.html'+q+'&one')
        try: await pg.wait_for_function('window.DONE',timeout=120000)
        except Exception: print(name,'FAIL: no frame',logs);bad=1;continue
        shot=os.path.join(OUT or '/tmp','crowd_up_'+name+'.png');await pg.screenshot(path=shot)
        head,feet=upright(shot);ok=head>feet;bad|=not ok
        print(name,json.loads(await pg.evaluate('JSON.stringify(window.DONE)')),'up' if ok else 'FAIL upside down',f'(top tenth luma {head}, bottom {feet})')
        await pg.goto(BASE+'probe.html'+q);await pg.wait_for_function('window.DONE',timeout=120000)
        cells=[];shots=[]
        for t in range(5):
          await pg.evaluate(f'window.frame({t})');cells.append(await pg.evaluate('CELLS()'))
          s=os.path.join(OUT or '/tmp',f'crowd_rest_{name}_{t}.png');await pg.screenshot(path=s);shots.append(s)
        same=len(set(cells))==1;bad|=not same
        d=[ImageChops.difference(Image.open(shots[0]).convert('RGB'),Image.open(s).convert('RGB')).getbbox() for s in shots[1:]]
        print(name,'rest:','no cell change' if same else 'FAIL cells changed',' pixel diff boxes vs t=0:',d)
    await b.close()
  sys.exit(bad)
asyncio.run(main())
