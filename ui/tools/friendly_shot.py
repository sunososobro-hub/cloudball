# #1299: 390 px shot of the 友誼賽 box on guild.html as the GitHub Pages mirror draws it (ui/sample-api.js: SAMPLE_GUILD, SAMPLE_ODDS):
# drawn opponent, 預測 pick cards (risk dial + 成長 +x, part 6), 開始 and the "what moved" row (part e). Headless Chromium, the page
# is served from the repo under a *.github.io host so SITE.name is 'mirror'; nothing else is fetched (other hosts are refused).
# python3 ui/tools/friendly_shot.py REPO ui/friendly-390.png 390 (and ui/friendly-1280.png 1280); league/site/guilds/* is not in git, so the opponent is a team.
# #1307: a 4th argument is the page query: `sample=free` shoots a guildless player's (自由市場) box, ui/friendly-free-390.png.
import sys, os, asyncio, mimetypes, json
from playwright.async_api import async_playwright
REPO, OUT = sys.argv[1], sys.argv[2]
W = int(sys.argv[3]) if len(sys.argv) > 3 else 390
Q = ('?' + sys.argv[4]) if len(sys.argv) > 4 else ''
HOST = 'http://cloudball.github.io/'

async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch()
    pg = await b.new_page(viewport={'width': W, 'height': 844}, device_scale_factor=1); errs, missing = [], []
    pg.on('pageerror', lambda e: errs.append(str(e)[:160])); pg.on('console', lambda m: m.type == 'error' and errs.append(m.text[:160]))
    async def route(r):
      u = r.request.url
      if not u.startswith(HOST): return await r.abort()
      f = os.path.join(REPO, u[len(HOST):].split('?')[0].split('#')[0] or 'index.html')
      if not os.path.isfile(f): missing.append(u[len(HOST):]); return await r.fulfill(status=404)
      return await r.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
    await pg.route('**/*', route)
    await pg.goto(HOST + 'guild.html' + Q)
    box = pg.locator('div.practice.versus')
    await box.locator('.moved-row').wait_for(timeout=60000)
    await pg.wait_for_function("() => !document.querySelector('div.practice.versus').textContent.includes('賠率…')", timeout=60000)
    await pg.wait_for_timeout(500)
    h3 = pg.locator('h3', has_text='友誼賽').first
    await h3.scroll_into_view_if_needed()
    a, c = await h3.bounding_box(), await box.bounding_box(); sy = await pg.evaluate('scrollY')   # boxes are viewport-relative, the clip is page-relative
    y = a['y'] + sy - 8; clip = {'x': 0, 'y': y, 'width': W, 'height': c['y'] + sy + c['height'] + 8 - y}
    await pg.screenshot(path=OUT, clip=clip, full_page=True)
    print(json.dumps({'out': OUT, 'clip': clip, 'text': (await box.inner_text())[:400], 'errs': errs[:4], 'missing': missing}, ensure_ascii=False), flush=True)
    await b.close()
asyncio.run(main())
