# #1633 part 3: shot of the 我的 今晚 / 上一場 / 成長 tiles with a promoted / sent-down mark, on index.html#me as the GitHub Pages mirror draws it
# (ui/sample-api.js sample player, served with place 'second' so he is a 二軍 player). The first load keeps the tier this browser showed (cloudball.tierSeen); the tool rewrites that tier to FROM and
# loads again, so the page itself finds the move. Static files only, no network.
# python3 ui/tools/me_move_shot.py REPO ui/me-sum-move-390.png 390 3   (FROM = the tier to have "seen" before: 3 -> up, 1 -> down)
import sys, os, asyncio, mimetypes, json
from playwright.async_api import async_playwright
REPO, OUT = sys.argv[1], sys.argv[2]
W = int(sys.argv[3]) if len(sys.argv) > 3 else 390
FROM = int(sys.argv[4]) if len(sys.argv) > 4 else 3
HOST = 'http://cloudball.github.io/'

async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch()
    pg = await b.new_page(viewport={'width': W, 'height': 844}, device_scale_factor=2); errs, missing = [], []
    pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
    async def route(r):
      u = r.request.url
      if not u.startswith(HOST): return await r.abort()
      f = os.path.join(REPO, u[len(HOST):].split('?')[0].split('#')[0] or 'index.html')
      if not os.path.isfile(f): missing.append(u); return await r.fulfill(status=404)
      if u[len(HOST):].startswith('ui/sample-api.js'):
        t = open(f, encoding='utf8').read().replace("pos, hand: 'R', age: 21, place: 'free' }", "pos, hand: 'R', age: 21, place: 'second' }", 1)
        return await r.fulfill(status=200, content_type='text/javascript', body=t)
      return await r.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
    await pg.route('**/*', route)
    await pg.goto(HOST + 'index.html#me'); await pg.locator('.me-sum').wait_for(timeout=60000)
    kept = await pg.evaluate("() => localStorage.getItem('cloudball.tierSeen')")
    k = json.loads(kept); k['tier'] = FROM
    await pg.evaluate("t => localStorage.setItem('cloudball.tierSeen', t)", json.dumps(k))
    await pg.reload(); await pg.locator('.me-sum').wait_for(timeout=60000); await pg.wait_for_timeout(500)
    s = pg.locator('.me-sum'); await s.scroll_into_view_if_needed()
    await s.screenshot(path=OUT)
    print(json.dumps({'out': OUT, 'kept': kept, 'tiles': await s.inner_text(), 'errs': errs[:4], 'missing': missing[:6]}, ensure_ascii=False), flush=True)
    await b.close()
asyncio.run(main())
