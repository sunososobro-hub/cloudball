# #541 part 5: contact sheet of 6 created players on the agent.html 3D preview at 390 px, chips untouched (the look hashed from the
# typed name, as the game hashes his id). Headless Chrome (swiftshader WebGL, non-max tier: plain skin tint). The CDN is blocked in cloud
# sessions: three.js comes from THREE_DIR; /api calls are refused (the preview needs none).
# THREE_DIR=.../node_modules/three/ python3 ui/tools/look6_shot.py REPO OUT.png [name,name,...]
import sys, os, asyncio, mimetypes, json
from playwright.async_api import async_playwright
from PIL import Image, ImageDraw
REPO, OUT = sys.argv[1], sys.argv[2]
NAMES = (sys.argv[3] if len(sys.argv) > 3 else '林志明,陳冠宇,王建豪,張家豪,李承恩,黃柏翰').split(',')
TH = os.environ.get('THREE_DIR', 'node_modules/three/')
W, H, DPR = 390, 844, 1

async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = await b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=DPR); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:160])); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text[:160]))
    async def route(r):
      u = r.request.url
      if 'cdn.jsdelivr.net/npm/three@0.186.1/' in u:
        f = TH + u.split('three@0.186.1/')[1].split('?')[0].replace('.min.js', '.js')
        return await (r.fulfill(path=f, content_type='application/javascript') if os.path.exists(f) else r.fulfill(status=404))
      if u.startswith('http://localhost/api/'):   # the maker only needs a signed-in account with no player yet; nothing is posted
        body = {'ok': True, 'n': 1, 'name': '試投', 'taken': False} if '/api/agent/draw' in u else {'ok': True, 'player': None, 'rows': [], 'players': []}
        return await r.fulfill(status=200, content_type='application/json', body=json.dumps(body))
      if u.startswith('http://localhost/'):
        f = REPO + '/' + u[len('http://localhost/'):].split('?')[0]
        if not os.path.isfile(f): return await r.fulfill(status=404)
        return await r.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
      return await r.abort()
    await pg.route('**/*', route)
    await pg.add_init_script("try{localStorage.setItem('cloudball.agentKey','0'.repeat(64))}catch(e){}")
    await pg.goto('http://localhost/agent.html')
    await pg.wait_for_selector('#stage.live', state='attached', timeout=240000)
    print(json.dumps(await pg.evaluate("()=>{const s=document.getElementById('stage');const r=s.getBoundingClientRect();return {hidden:s.hidden,w:r.width,h:r.height,wiz:document.getElementById('wiz')?.hidden,maker:document.getElementById('maker')?.hidden,msg:document.body.innerText.slice(0,200)}}"),ensure_ascii=False),flush=True)
    typed = pg.get_by_label('球員名字')
    tiles = []
    for i, n in enumerate(NAMES):
      await typed.fill(n); await typed.dispatch_event('input')
      await pg.wait_for_timeout(4000)
      st = pg.locator('#stage canvas.stage-canvas')
      f = f'{OUT}.{i}.png'; await st.screenshot(path=f, timeout=300000); tiles.append((n, f))
      print(json.dumps({'name': n, 'cap': await pg.locator('#stageCap').text_content()}, ensure_ascii=False), flush=True)
    await b.close()
  ims = [Image.open(f).convert('RGB') for _, f in tiles]; tw, th = ims[0].size
  sheet = Image.new('RGB', (tw * 3, (th + 18) * 2), (20, 22, 28)); d = ImageDraw.Draw(sheet)
  for i, (im, (n, f)) in enumerate(zip(ims, tiles)):
    x, y = (i % 3) * tw, (i // 3) * (th + 18); sheet.paste(im, (x, y + 18)); d.text((x + 4, y + 3), str(i + 1), fill=(230, 230, 230)); os.remove(f)
  sheet.save(OUT); print(json.dumps({'out': OUT, 'errs': errs[:4]}), flush=True)
asyncio.run(main())
