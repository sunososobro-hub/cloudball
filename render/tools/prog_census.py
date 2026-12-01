# #236: shader program census on the WebGPU backend (headless SwiftShader, like gpu_probe.py). The boot button waits for every pipeline of
# the park; on the owner's GPU the cost is the number of distinct big (lit) fragment programs, each compiled by the driver. This lists them:
# per fragment program its WGSL size, how many pipelines use it and the objects drawn with it (BOOT.t style names, from the warm-up's own
# pipeline lookups), skinned ones marked. Merging two programs that differ only in a flag removes one driver compile on every tier.
# Part 12: also per object (object id + material id) how many big programs it was drawn with. More than one = a real second driver compile
# of the same object (a material change after the warm-up, or a second render context); objects that only share a name are different
# materials (e.g. map+emissiveMap vs map), not doubles. Exit 1 when any object has more than one.
# THREE_DIR=.../node_modules/three/ python3 prog_census.py REPO '?q=high' [BIG_CHARS]      (npm i three@0.186.1)
import sys,os,asyncio,mimetypes,re,collections
from playwright.async_api import async_playwright
REPO=sys.argv[1];Q=sys.argv[2] if len(sys.argv)>2 else '';BIG=int(sys.argv[3]) if len(sys.argv)>3 else 30000;BASE='http://localhost/'
TH=os.environ['THREE_DIR'];WAIT=int(os.environ.get('WAIT','120000'))
ARGS=['--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader','--use-webgpu-adapter=swiftshader','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']
# Wraps Pipelines.getForRender as soon as the renderer has it; game.js's warm-up wraps on top of this one, so every lookup is seen.
HOOK="""(()=>{window.__PL=[];const nm=ro=>{const m=ro.material||{},o=ro.object||{},g=o.geometry,nv=g&&g.attributes&&g.attributes.position?g.attributes.position.count:0;
  return `${m.name||m.type||'?'}/${o.name||o.type||'?'}${o.isInstancedMesh?'x'+o.count:''}/v${nv}`};
  const t=setInterval(()=>{const r=window.RENDERER,pl=r&&r._pipelines;if(!pl||pl.__census)return;pl.__census=1;clearInterval(t);const g=pl.getForRender;
    pl.getForRender=function(ro,pr){const p=g.call(this,ro,pr);try{window.__PL.push([nm(ro),p.fragmentProgram.id,!!(ro.object&&ro.object.isSkinnedMesh),(ro.object?ro.object.id:'?')+':'+(ro.material?ro.material.id:'?')])}catch(e){}return p}},5)})()"""
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=ARGS);pg=await b.new_page(viewport={'width':960,'height':540})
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
    await pg.add_init_script("try{localStorage.removeItem('zu_gl');localStorage.removeItem('zu_tier')}catch(e){}"+HOOK)
    await pg.goto(BASE+'play.html'+Q,wait_until='commit')
    await pg.wait_for_function("()=>{const e=document.getElementById('enter');return e&&!e.disabled}",timeout=WAIT)
    r=await pg.evaluate("""()=>{const P=RENDERER._pipelines,f={};let n=0;for(const [k,pl] of P.caches)if(pl.fragmentProgram)n++;
      for(const [code,pr] of P.programs.fragment)f[pr.id]=code.length;return {n,f,pl:window.__PL,be:RENDERER.backend.isWebGPUBackend,boot:BOOT.str()}}""")
    await b.close()
  if not r['be']: print('FAIL: not on the WebGPU backend');sys.exit(1)
  use=collections.defaultdict(set);sk=set()
  for name,fid,skin,_ in r['pl']:
    use[str(fid)].add(re.sub(r'x\d+/','x/',name))
    if skin: sk.add(str(fid))
  f=r['f'];big=sorted((k for k in f if f[k]>BIG),key=lambda k:f[k])
  print(f"render pipelines {r['n']}, fragment programs {len(f)}, big (> {BIG} chars) {len(big)}, of them skinned {len([k for k in big if k in sk])}")
  for k in big: print(f"f{k} {f[k]}{' S' if k in sk else ''}: "+', '.join(sorted(use[k])[:4])+(f' +{len(use[k])-4}' if len(use[k])>4 else ''))
  print('boot=',r['boot'])
  per=collections.defaultdict(set);nm={}
  for name,fid,skin,om in r['pl']:
    if str(fid) in big: per[om].add(fid);nm[om]=name
  dbl=sorted(k for k in per if len(per[k])>1)
  print(f"objects drawn with more than one big program: {len(dbl)}")
  for k in dbl[:20]: print(f"  {k} {nm[k]}: "+', '.join(f'f{i}' for i in sorted(per[k])))
  if dbl: sys.exit(1)
asyncio.run(main())
