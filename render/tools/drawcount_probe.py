# #1465 D1(b): draw calls a frame on the WebGL 2 backend (the owner's Linux Chrome path), and how many of them are the figures.
# Same count as the owner's desktop measurement (issue #1465): wrap WebGL2RenderingContext draw calls, count per rAF frame, median over a window.
# Then hide every figure (a scene child holding a player SkinnedMesh: players, umps, coaches) and count again: the difference is the figures' share.
# THREE_DIR=.../node_modules/three/ [AFTER=12000] [SHOT=out.png] python3 drawcount_probe.py REPO '?q=0'      (npm i three@0.186.1)
import sys,os,asyncio,mimetypes,json
from playwright.async_api import async_playwright
REPO=sys.argv[1];Q=sys.argv[2] if len(sys.argv)>2 else '';BASE='http://localhost/'
TH=os.environ['THREE_DIR'];AFTER=int(os.environ.get('AFTER','12000'));W,H=[int(v) for v in os.environ.get('SIZE','1280x720').split('x')]
ARGS=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']   # no WebGPU adapter: WebGPURenderer takes its WebGL 2 backend
HOOK="""(()=>{const P=WebGL2RenderingContext.prototype;window.__dc={n:0,frames:[]};
for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){const o=P[k];P[k]=function(...a){window.__dc.n++;return o.apply(this,a)}}
const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=cb=>raf(t=>{const d=window.__dc,n0=d.n;cb(t);if(d.n>n0)d.frames.push(d.n-n0)})})()"""
MEASURE="""async(ms)=>{const d=window.__dc;d.frames=[];await new Promise(r=>setTimeout(r,ms));const f=d.frames.slice().sort((a,b)=>a-b);return{frames:f.length,median:f[f.length>>1]||0,min:f[0]||0,max:f[f.length-1]||0}}"""
FIGS="""(on)=>{const figs=window.__figs||(window.__figs=(()=>{const out=new Set();const sc=window.CB_SCENE;if(!sc)return[];sc.traverse(o=>{if(o.isSkinnedMesh&&Array.isArray(o.material)&&o.material.length>=6){let p=o;while(p.parent&&p.parent!==sc)p=p.parent;out.add(p)}});return[...out]})());
let meshes=0,groups=0;for(const g of figs){if(on!=null)g.visible=on;g.traverseVisible(o=>{if(o.isMesh){meshes++;groups+=Array.isArray(o.material)?(o.geometry.groups.length||1):1}})}return{figures:figs.length,visibleMeshes:meshes,drawsPerPass:groups}}"""
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=ARGS)
    pg=await b.new_page(viewport={'width':W,'height':H})
    async def route(r):
      u=r.request.url
      if 'cdn.jsdelivr.net/npm/three@0.186.1/' in u:
        path=TH+u.split('three@0.186.1/')[1].split('?')[0].replace('.min.js','.js')
        return await (r.fulfill(path=path,content_type='application/javascript',headers={'access-control-allow-origin':'*'}) if os.path.exists(path) else r.fulfill(status=404))
      if u.startswith(BASE):
        path=REPO+'/'+u[len(BASE):].split('?')[0]
        if not os.path.exists(path): return await r.fulfill(status=404)
        return await r.fulfill(path=path,content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
      return await r.abort()
    await pg.route('**/*',route)
    await pg.add_init_script("try{localStorage.removeItem('zu_gl');localStorage.removeItem('zu_tier')}catch(e){}")
    await pg.add_init_script(HOOK)
    await pg.goto(BASE+'play.html'+Q,wait_until='commit')
    await pg.wait_for_function("()=>{const e=document.getElementById('enter');return e&&!e.disabled}",timeout=180000)
    await pg.click('#enter',timeout=150000);await pg.wait_for_timeout(AFTER)
    if os.environ.get('SHOT'): await pg.screenshot(path=os.environ['SHOT'],timeout=90000)
    allf=await pg.evaluate(MEASURE,4000); figs=await pg.evaluate(FIGS,None)
    await pg.evaluate(FIGS,False); nof=await pg.evaluate(MEASURE,4000); await pg.evaluate(FIGS,True)
    out={'all':allf,'no_figures':nof,'figures':figs,'figures_draws':allf['median']-nof['median']}
    print(json.dumps(out)); await b.close()
asyncio.run(main())
