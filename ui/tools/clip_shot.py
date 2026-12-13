# #1299: 390 px shots of 「▶ 看覺醒」 on 我的球員 (index.html#me) and of the highlight clip it opens (play.html `&hl=<seat id>`).
# The pages are served from the repo under a *.github.io host so SITE.name is 'mirror' (ui/sample-api.js); other hosts are refused,
# except three.js, which comes from THREE_DIR (the CDN is blocked in cloud sessions; npm i three@0.186.1).
# Fixture (this tool only, nothing in the repo changes): the sample player (sample-1) gets two 覺醒 wins whose roll game keys are
# { day: 3, n: 2 } and { day: 9, n: 1 }, and this browser keeps a clip only for the first (CLIPS_KEY book), so one win shows the button.
# The clip is a real guild 友誼賽 link (league/practice_guild.js practiceLink, as tests/roll_clip.check.mjs) + `me=0`.
#   THREE_DIR=.../node_modules/three/ python3 ui/tools/clip_shot.py REPO OUTDIR  -> OUTDIR/kanjuexing-390.png, OUTDIR/clip-390.jpg
import sys, os, asyncio, mimetypes, json, time
from playwright.async_api import async_playwright
REPO, OUT = sys.argv[1], sys.argv[2]
W, H = 390, 844
HOST = 'http://cloudball.github.io/'
TH = os.environ.get('THREE_DIR', 'node_modules/three/')
CLIP = 'play.html?x=2-1-0-1-7&m=1~b.3B.77.Ann%20Tester~p.SP.70.Bo%20Tester~b.2B.60.Cy%20Tester&me=0&hl=practice-1%3A0'
ROW = {'id': 'sample-1', 'name': '樣本・林小風', 'kind': 'bat', 'ovr': 58, 'free': True, 'created': 0,
       'player': {'id': 'sample-1', 'name': '樣本・林小風', 'num': 7, 'pos': 'SS', 'hand': 'R', 'age': 21, 'place': 'second', 'effort': 31,
                  'rolls': [{'k': 1, 'won': 2, 'name': 'pow', 'game': {'day': 3, 'n': 2}}, {'k': 2, 'won': 1, 'name': 'con', 'game': {'day': 9, 'n': 1}}]},
       'ratings': {'con': 62, 'pow': 48, 'eye': 55, 'spd': 66, 'arm': 58, 'def': 60, 'ovr': 58}}
NEWEST = {'made': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'players': [ROW]}
BOOK = {'3': {'2': CLIP}}

async def page(b, errs, missing):
  pg = await b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=1)
  pg.on('pageerror', lambda e: errs.append(str(e)[:160])); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text[:160]))
  async def route(r):
    u = r.request.url
    if 'cdn.jsdelivr.net/npm/three@0.186.1/' in u:
      p = TH + u.split('three@0.186.1/')[1].split('?')[0].replace('.min.js', '.js')
      return await (r.fulfill(path=p, content_type='application/javascript') if os.path.exists(p) else r.fulfill(status=404))
    if not u.startswith(HOST): return await r.abort()
    rel = u[len(HOST):].split('?')[0].split('#')[0] or 'index.html'
    if rel == 'league/site/freeagents_new.json': return await r.fulfill(body=json.dumps(NEWEST, ensure_ascii=False), content_type='application/json')
    f = os.path.join(REPO, rel)
    if not os.path.isfile(f): missing.append(rel); return await r.fulfill(status=404)
    return await r.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
  await pg.route('**/*', route)
  await pg.add_init_script("try{localStorage.setItem('zu_gl','1');localStorage.setItem('cloudball.rollClips.sample-1'," + json.dumps(json.dumps(BOOK)) + ")}catch(e){}")
  return pg

async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    errs, missing, out = [], [], {}
    pg = await page(b, errs, missing)
    await pg.goto(HOST + 'index.html#me')
    await pg.locator('.roll-log').wait_for(timeout=60000)
    await pg.screenshot(path=os.path.join(OUT, 'kanjuexing-390.png'), full_page=True)
    out['me'] = {'buttons': await pg.locator('a.roll-clip').count(), 'href': await pg.locator('a.roll-clip').first.get_attribute('href'), 'log': (await pg.locator('.roll-log').inner_text())[:200]}
    await pg.close()
    pg = await page(b, errs, missing)
    await pg.goto(HOST + CLIP)
    await pg.wait_for_function("() => !document.getElementById('enter').disabled", timeout=900000, polling=2000)   # READY: a clip enters by itself (render/game.js)
    out['segs'] = await pg.evaluate("() => (window.HL_CLIP || []).length")
    await pg.wait_for_timeout(int(os.environ.get('WAIT_MS', '20000')))
    await pg.screenshot(path=os.path.join(OUT, 'clip-390.jpg'), timeout=300000)
    out['skip'] = await pg.evaluate("() => !document.getElementById('hlSkip').hidden")
    out['errs'], out['missing'] = errs[:6], missing[:10]
    print(json.dumps(out, ensure_ascii=False), flush=True)
    await b.close()
asyncio.run(main())
