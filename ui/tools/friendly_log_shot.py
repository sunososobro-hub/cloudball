# #1634 part 3: shot of the 友誼賽 result card + 「最近的友誼賽」 rows on guild.html as the GitHub Pages mirror draws it (ui/sample-api.js SAMPLE_GUILD).
# The real page starts GAMES games (pick card, 「▶ 開始」; the play.html navigation is cut), then guild.html is opened again and shot.
# The mirror counts no game, so the kept entries are marked counted (n = 1..3 of 3) before the last load; everything else is the page's own.
# A pinned link asks jsDelivr for its engine: the tool answers with the working tree's engine/ (shot only, no network).
# python3 ui/tools/friendly_log_shot.py REPO ui/friendly-result-390.png 390 (and ui/friendly-result-1280.png 1280)
import sys, os, asyncio, mimetypes, json, re
from playwright.async_api import async_playwright
REPO, OUT = sys.argv[1], sys.argv[2]
W = int(sys.argv[3]) if len(sys.argv) > 3 else 390
HOST, CDN, GAMES = 'http://cloudball.github.io/', re.compile(r'^https://cdn\.jsdelivr\.net/gh/sunososobro-hub/cloudball@[0-9a-f]+/'), 3

async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch()
    pg = await b.new_page(viewport={'width': W, 'height': 844}, device_scale_factor=1); errs, missing = [], []
    pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
    async def route(r):
      u = r.request.url; m = CDN.match(u)
      if u.startswith(HOST + 'play.html'): return await r.fulfill(status=200, content_type='text/html', body='<title>play</title>')
      if not m and not u.startswith(HOST): return await r.abort()
      f = os.path.join(REPO, (u[m.end():] if m else u[len(HOST):]).split('?')[0].split('#')[0] or 'index.html')
      if not os.path.isfile(f): missing.append(u); return await r.fulfill(status=404)
      return await r.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream', headers={'access-control-allow-origin': '*'})
    await pg.route('**/*', route)
    async def ready():
      await pg.goto(HOST + 'guild.html')
      await pg.locator('div.practice.versus .moved-row').wait_for(timeout=60000)
      await pg.wait_for_function("() => !document.querySelector('div.practice.versus').textContent.includes('賠率…')", timeout=60000)
    for i in range(GAMES):
      await ready()
      await pg.locator('.pick-choice').nth(i).click()
      async with pg.expect_navigation(): await pg.locator('div.practice.versus > button.btn', has_text='開始').click()
    await pg.goto(HOST + 'guild.html')
    await pg.evaluate("""() => { for (const k of Object.keys(localStorage)) if (k.startsWith('cloudball.friendlyLog.')) {
      const a = JSON.parse(localStorage.getItem(k)); a.forEach((e, i) => { e.n = a.length - i; }); localStorage.setItem(k, JSON.stringify(a)); } }""")
    await ready()
    await pg.locator('.fr-card').wait_for(timeout=60000); await pg.locator('.fr-log li').nth(GAMES - 2).wait_for(timeout=60000)
    await pg.wait_for_timeout(500)
    h3, last = pg.locator('h3', has_text='友誼賽').first, pg.locator('.fr-list')
    await h3.scroll_into_view_if_needed()
    a, c = await h3.bounding_box(), await last.bounding_box(); sy = await pg.evaluate('scrollY')
    y = a['y'] + sy - 8; clip = {'x': 0, 'y': y, 'width': W, 'height': c['y'] + sy + c['height'] + 8 - y}
    await pg.screenshot(path=OUT, clip=clip, full_page=True)
    print(json.dumps({'out': OUT, 'card': await pg.locator('.fr-card').inner_text(), 'rows': await last.inner_text(), 'errs': errs[:4], 'missing': missing[:6]}, ensure_ascii=False), flush=True)
    await b.close()
asyncio.run(main())
