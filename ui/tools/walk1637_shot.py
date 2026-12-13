# #1637: 390 px shots of the four items of the guild / 友誼賽 walk, as a phone draws them.
#   1 lineup  guild.html 打序與先發 (mirror host, ui/sample-api.js SAMPLE_GUILD): the seats without a member read 電腦球員
#   2 lock    guild.html on a production host: the 🔒 tag says what is locked
#   3 entry   play.html of a guild 友誼賽 link: the entry card says 友誼賽（非正式）; the in-game tag text is printed (it is hidden at 390)
#   4 reel    看精華: 下一段 / 跳到結果 / 回球團 while it plays, 回球團 under the end card, and the button lands on guild.html
# The pages are served from the repo; other hosts are refused, except three.js from THREE_DIR (npm i three@0.186.1; the CDN is blocked in cloud sessions).
#   THREE_DIR=.../node_modules/three/ python3 ui/tools/walk1637_shot.py REPO OUTDIR  -> OUTDIR/walk1637-{lineup,lock,entry,reel,reel-end}-390.*
import sys, os, asyncio, mimetypes, json
from playwright.async_api import async_playwright
REPO, OUT = sys.argv[1], sys.argv[2]
W, H = 390, 844
MIRROR, PROD = 'http://cloudball.github.io/', 'http://cloudball.org/'
TH = os.environ.get('THREE_DIR', 'node_modules/three/')
GAME = 'play.html?x=2-1-0-1-7&m=1~b.3B.77.Ann%20Tester~p.SP.70.Bo%20Tester~b.2B.60.Cy%20Tester&me=0'

async def page(b, host, errs, missing):
  pg = await b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=1)
  pg.on('pageerror', lambda e: errs.append(str(e)[:160])); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text[:160]))
  async def route(r):
    u = r.request.url
    if 'cdn.jsdelivr.net/npm/three@0.186.1/' in u:
      p = TH + u.split('three@0.186.1/')[1].split('?')[0].replace('.min.js', '.js')
      return await (r.fulfill(path=p, content_type='application/javascript') if os.path.exists(p) else r.fulfill(status=404))
    if not u.startswith(host): return await r.abort()
    f = os.path.join(REPO, u[len(host):].split('?')[0].split('#')[0] or 'index.html')
    if not os.path.isfile(f): missing.append(u[len(host):][:60]); return await r.fulfill(status=404)
    return await r.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
  await pg.route('**/*', route)
  await pg.add_init_script("try{localStorage.setItem('zu_gl','1')}catch(e){}")
  return pg

async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    errs, missing, out = [], [], {}
    # 1 lineup
    pg = await page(b, MIRROR, errs, missing)
    await pg.goto(MIRROR + 'guild.html')
    box = pg.locator('div.lineup'); await box.locator('ol.roster li').first.wait_for(timeout=60000)
    h3 = pg.locator('h3', has_text='打序與先發').first
    a, c = await h3.bounding_box(), await box.bounding_box(); sy = await pg.evaluate('scrollY')
    y = a['y'] + sy - 8
    await pg.screenshot(path=os.path.join(OUT, 'walk1637-lineup-390.png'), clip={'x': 0, 'y': y, 'width': W, 'height': c['y'] + sy + c['height'] + 8 - y}, full_page=True)
    out['lineup'] = (await box.inner_text())[:260]
    await pg.close()
    # 2 lock
    pg = await page(b, PROD, errs, missing)
    await pg.goto(PROD + 'guild.html'); await pg.locator('#guildClosed').wait_for(timeout=30000); await pg.wait_for_timeout(500)
    await pg.screenshot(path=os.path.join(OUT, 'walk1637-lock-390.png'), clip={'x': 0, 'y': 0, 'width': W, 'height': 260})
    out['lock'] = await pg.locator('#guildClosed').inner_text()
    await pg.close()
    # 3 entry, 4 reel
    pg = await page(b, MIRROR, errs, missing)
    await pg.goto(MIRROR + GAME)
    await pg.wait_for_function("() => !document.getElementById('enter').disabled", timeout=900000, polling=2000)
    await pg.screenshot(path=os.path.join(OUT, 'walk1637-entry-390.jpg'), quality=70, timeout=300000)
    out['entry'] = await pg.locator('#introNote').inner_text()
    await pg.click('#enterHl')
    await pg.wait_for_function("() => !document.getElementById('hlSkip').hidden", timeout=600000, polling=1000)
    out['step'] = await pg.locator('#hlStep').inner_text(); out['bug1'] = await pg.locator('#bug .r1').inner_text() + ' ' + await pg.locator('#bin').inner_text()
    await pg.click('#hlNext'); out['next'] = await pg.locator('#hlStep').inner_text()
    # swiftshader draws a frame every few seconds: until the first one after a jump the scorebug still holds the warm-up frame, so shoot after 下一段
    try: await pg.wait_for_function("() => { const t = document.getElementById('bin').textContent; return t && t !== '終' }", timeout=30000, polling=1000)
    except Exception: out['stale_bug'] = True
    await pg.wait_for_timeout(int(os.environ.get('WAIT_MS', '3000')))
    await pg.screenshot(path=os.path.join(OUT, 'walk1637-reel-390.jpg'), quality=70, timeout=300000)
    out['bug2'] = await pg.locator('#bug .r1').inner_text() + ' ' + await pg.locator('#bin').inner_text()
    out['tag'] = await pg.evaluate("() => document.getElementById('seedTag').textContent")
    out['reel'] = await pg.evaluate("() => ['hlNext','hlSkip','hlBack'].map(i => { const e = document.getElementById(i), r = e.getBoundingClientRect(); return [e.textContent, !e.hidden && r.width > 0, Math.round(r.top), Math.round(r.bottom)] })")
    await pg.click('#hlSkip'); await pg.wait_for_timeout(1500)
    await pg.screenshot(path=os.path.join(OUT, 'walk1637-reel-end-390.jpg'), quality=70, timeout=300000)
    out['end'] = await pg.evaluate("() => ['hlNext','hlSkip','hlBack'].map(i => { const e = document.getElementById(i), r = e.getBoundingClientRect(); return [e.textContent, !e.hidden && r.width > 0, Math.round(r.top), Math.round(r.bottom)] })")
    out['card'] = await pg.evaluate("() => { const r = document.getElementById('hlCard').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)] }")
    await pg.click('#hlBack'); await pg.wait_for_url('**/guild.html', timeout=60000); out['back'] = pg.url
    out['errs'], out['missing'] = errs[:6], missing[:10]
    print(json.dumps(out, ensure_ascii=False), flush=True)
    await b.close()
asyncio.run(main())
